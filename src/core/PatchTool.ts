/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Layer } from './Layer.ts';
import type { EndStrokeResult } from './BrushEngine.ts';
import type { PatchSettings, SKPoint, SKRectI } from './types.ts';
import { distanceToMask, planInpaintCrop } from './InpaintCore.ts';
import { inpaintClient } from './InpaintClient.ts';

/**
 * Narzędzie Łatka (inpainting): pociągnięcie pędzlem zaznacza maskę (nie zmienia jeszcze pikseli), a po puszczeniu
 * przycisku `applyPatch` wypełnia zamalowane miejsce treścią z otoczenia (klasyczny PatchMatch, `InpaintCore.ts`).
 * Ten plik łączy narzędzie z warstwą: zamienia pociągnięcie na maskę, czyta kontekst z kafelków, wysyła zadanie do wątku
 * roboczego i zapisuje wynik w kafelkach, zwracając stany „przed” i „po” do historii (tak jak inne narzędzia pędzlowe).
 */

/** Pociągnięcie maski w trakcie malowania (współrzędne dokumentu). */
export interface PatchStroke {
  pts: SKPoint[];
  size: number;
}

export function patchStrokeBounds(st: PatchStroke, docW: number, docH: number): SKRectI | null {
  if (st.pts.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of st.pts) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  const r = st.size / 2 + 1;
  const left = Math.max(0, Math.floor(x0 - r));
  const top = Math.max(0, Math.floor(y0 - r));
  const right = Math.min(docW, Math.ceil(x1 + r));
  const bottom = Math.min(docH, Math.ceil(y1 + r));
  if (right <= left || bottom <= top) return null;
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/** Rysuje pociągnięcie jako maskę 0/1 w prostokącie `b` (okrągły pędzel o średnicy `size`). */
export function rasterizePatchStroke(st: PatchStroke, b: SKRectI): Uint8Array {
  const c = document.createElement('canvas');
  c.width = b.width;
  c.height = b.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#000';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = st.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const p0 = st.pts[0];
  ctx.moveTo(p0.x - b.left, p0.y - b.top);
  if (st.pts.length === 1) ctx.lineTo(p0.x - b.left + 0.01, p0.y - b.top);
  for (let i = 1; i < st.pts.length; i++) ctx.lineTo(st.pts[i].x - b.left, st.pts[i].y - b.top);
  ctx.stroke();
  const d = ctx.getImageData(0, 0, b.width, b.height).data;
  const m = new Uint8Array(b.width * b.height);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] >= 128 ? 1 : 0;
  return m;
}

/** Czyta prostokąt pikseli warstwy (RGBA, nieprzemnożone). */
function readRect(layer: Layer, x: number, y: number, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const grid = layer.tileGrid;
  for (const t of grid.getTilesIntersectingRect({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h })) {
    if (!t.hasContent) continue;
    const ix0 = Math.max(x, t.pixelX);
    const iy0 = Math.max(y, t.pixelY);
    const ix1 = Math.min(x + w, t.pixelX + t.width);
    const iy1 = Math.min(y + h, t.pixelY + t.height);
    if (ix1 <= ix0 || iy1 <= iy0) continue;
    const img = t.ctx.getImageData(ix0 - t.pixelX, iy0 - t.pixelY, ix1 - ix0, iy1 - iy0);
    for (let row = 0; row < iy1 - iy0; row++) {
      out.set(img.data.subarray(row * (ix1 - ix0) * 4, (row + 1) * (ix1 - ix0) * 4), ((iy0 - y + row) * w + (ix0 - x)) * 4);
    }
  }
  return out;
}

export interface PatchRun {
  /** Przerywa liczenie (wynik: null) */
  cancel: () => void;
  /** null = nic się nie zmieniło (brak treści do wypełnienia, przerwanie, błąd) */
  result: Promise<{ done: EndStrokeResult | null; error?: string }>;
}

/**
 * Wypełnia zamalowany obszar. `selection` (opcjonalnie) ogranicza zmiany do zaznaczenia (z jego miękkimi brzegami).
 * Zmiany trafiają do warstwy dopiero po zakończeniu obliczeń; tym samym użytkownik nie czeka na zmrożonym interfejsie.
 */
export function applyPatch(layer: Layer, stroke: PatchStroke, settings: PatchSettings, selection: HTMLCanvasElement | null, onProgress?: (f: number) => void): PatchRun | null {
  const grid = layer.tileGrid;
  const docW = grid.width;
  const docH = grid.height;
  const b = patchStrokeBounds(stroke, docW, docH);
  if (!b) return null;
  const grow = Math.max(0, Math.round(settings.grow));
  const feather0 = Math.min(64, Math.round(((100 - Math.max(0, Math.min(100, settings.hardness))) / 100) * settings.size * 0.5));
  // wycinek kontekstu obejmuje też poszerzenie maski
  const ext = grow + feather0 + 1;
  const gb = { x0: Math.max(0, b.left - ext), y0: Math.max(0, b.top - ext), x1: Math.min(docW, b.right + ext), y1: Math.min(docH, b.bottom + ext) };
  const crop = planInpaintCrop(gb.x0, gb.y0, gb.x1, gb.y1, docW, docH);

  const raw = rasterizePatchStroke(stroke, b);
  const mask = new Uint8Array(crop.w * crop.h);
  let any = false;
  for (let y = 0; y < b.height; y++) {
    const cy = b.top + y - crop.y;
    if (cy < 0 || cy >= crop.h) continue;
    for (let x = 0; x < b.width; x++) {
      if (!raw[y * b.width + x]) continue;
      const cx = b.left + x - crop.x;
      if (cx < 0 || cx >= crop.w) continue;
      mask[cy * crop.w + cx] = 1;
      any = true;
    }
  }
  if (!any) return null;

  // zaznaczenie: tylko jego wnętrze może się zmienić; maska nie obejmuje wtedy zaznaczonych pikseli „nie do ruszenia”
  let selA: Uint8ClampedArray | null = null;
  if (selection) {
    const sd = selection.getContext('2d')!.getImageData(crop.x, crop.y, crop.w, crop.h).data;
    selA = new Uint8ClampedArray(crop.w * crop.h);
    for (let i = 0; i < selA.length; i++) selA[i] = sd[i * 4 + 3];
    let inside = false;
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] && selA[i] > 0) {
        inside = true;
        break;
      }
    }
    if (!inside) return null;
    // poza zaznaczeniem nic nie zostanie zmienione, więc to, co użytkownik zamalował poza nim, jest znaną treścią
    for (let i = 0; i < mask.length; i++) if (mask[i] && selA[i] === 0) mask[i] = 0;
  }
  // Miękki brzeg (twardość < 100): maska rdzenia (zamalowane + poszerzenie) ma pełną siłę, a pas o szerokości `feather`
  // wokół niej też jest wypełniany, ale wynik jest tam mieszany z oryginałem (od 1 do 0), więc nie ma widocznego szwu.
  const feather = feather0;
  const dist = distanceToMask(mask, crop.w, crop.h);
  const hole = new Uint8Array(crop.w * crop.h);
  const weight = new Float32Array(crop.w * crop.h);
  const lim = grow + 0.5;
  for (let i = 0; i < hole.length; i++) {
    const d = dist[i];
    if (d > lim + feather) continue;
    if (selA && selA[i] === 0) continue;
    hole[i] = 1;
    if (d <= lim || feather <= 0) weight[i] = 1;
    else {
      const t = 1 - (d - lim) / feather; // 1 przy rdzeniu, 0 na zewnętrznej krawędzi pasa
      weight[i] = t * t * (3 - 2 * t);
    }
  }

  const pixels = readRect(layer, crop.x, crop.y, crop.w, crop.h);
  const orig = pixels.slice();
  const run = inpaintClient.run({ w: crop.w, h: crop.h, data: pixels.buffer as ArrayBuffer, mask: hole.slice().buffer as ArrayBuffer, effort: settings.quality === 'high' ? 2 : settings.quality === 'fast' ? 0.5 : 1 }, onProgress);

  const result = run.result.then((r): { done: EndStrokeResult | null; error?: string } => {
    if (r.status === 'error') return { done: null, error: r.message };
    if (r.status !== 'ok') return { done: null, error: r.status === 'empty' ? 'empty' : undefined };
    const res = r.data;
    // zmiany tylko w dziurze; na brzegu zaznaczenia mieszamy według jego krycia
    let minX = crop.w;
    let minY = crop.h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < crop.h; y++) {
      for (let x = 0; x < crop.w; x++) {
        const i = y * crop.w + x;
        if (!hole[i]) continue;
        const o = i * 4;
        const k = weight[i] * (selA ? selA[i] / 255 : 1);
        if (k < 1) for (let c = 0; c < 4; c++) res[o + c] = Math.round(orig[o + c] * (1 - k) + res[o + c] * k);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) return { done: null };
    const dirty: SKRectI = { left: crop.x + minX, top: crop.y + minY, right: crop.x + maxX + 1, bottom: crop.y + maxY + 1, width: maxX - minX + 1, height: maxY - minY + 1 };
    const before: EndStrokeResult['before'] = [];
    const after: EndStrokeResult['after'] = [];
    for (const t of grid.getTilesIntersectingRect(dirty)) {
      const prev = t.ctx.getImageData(0, 0, t.width, t.height);
      const next = new ImageData(new Uint8ClampedArray(prev.data), t.width, t.height);
      let changed = false;
      const ix0 = Math.max(dirty.left, t.pixelX);
      const iy0 = Math.max(dirty.top, t.pixelY);
      const ix1 = Math.min(dirty.right, t.pixelX + t.width);
      const iy1 = Math.min(dirty.bottom, t.pixelY + t.height);
      for (let gy = iy0; gy < iy1; gy++) {
        for (let gx = ix0; gx < ix1; gx++) {
          const ci = (gy - crop.y) * crop.w + (gx - crop.x);
          if (!hole[ci]) continue;
          const to = ((gy - t.pixelY) * t.width + (gx - t.pixelX)) * 4;
          const so = ci * 4;
          next.data[to] = res[so];
          next.data[to + 1] = res[so + 1];
          next.data[to + 2] = res[so + 2];
          next.data[to + 3] = res[so + 3];
          changed = true;
        }
      }
      if (!changed) continue;
      before.push({ tx: t.tileX, ty: t.tileY, imgData: prev, hasContent: t.hasContent });
      t.ctx.putImageData(next, 0, 0);
      let has = false;
      for (let i = 3; i < next.data.length; i += 4) {
        if (next.data[i] !== 0) {
          has = true;
          break;
        }
      }
      t.hasContent = has;
      t.isDirty = true;
      after.push({ tx: t.tileX, ty: t.tileY, imgData: next, hasContent: has });
    }
    if (before.length === 0) return { done: null };
    layer.updateThumbnail();
    return { done: { dirtyRect: dirty, before, after } };
  });
  return { cancel: () => inpaintClient.cancel(run.id), result };
}
