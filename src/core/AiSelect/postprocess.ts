/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { pixelGeomOfCrop, type WandCrop } from '../WandCore.ts';
import type { GridRect, ResizeMode, SegmentResult } from './types.ts';

/**
 * Logity maski -> `WandCrop` (dokładnie format używany przez Różdżkę). Skalowanie jest dwuliniowe na logitach, a próg
 * stosowany dopiero na rozdzielczości wynikowej (skalowanie po progowaniu daje schodki). Liczone tylko w prostokącie
 * otaczającym maskę, więc koszt nie rośnie z rozmiarem dokumentu.
 */

/** Obszar dokumentu pokryty przez siatkę logitów. `docSpace` = maska jest już w rozmiarze dokumentu (SAM 1 z `orig_im_size`). */
export function gridRectFor(mode: ResizeMode, docW: number, docH: number, docSpace: boolean): GridRect {
  if (docSpace || mode === 'squash') return { x: 0, y: 0, w: docW, h: docH };
  const m = Math.max(docW, docH);
  return { x: 0, y: 0, w: m, h: m };
}

/** Najlepszy kandydat: pojedynczy punkt (bez ramki) przy ≥4 kandydatach pomija indeks 0 (maska „pojedyncza”); w pozostałych przypadkach najwyższa ocena. */
export function chooseMask(scores: ArrayLike<number>, nCand: number, nPrompts: number, hasBox: boolean, variant?: number | null): number {
  if (nCand <= 1) return 0;
  if (variant !== null && variant !== undefined && variant >= 0 && variant < nCand) return variant;
  const single = nPrompts <= 1 && !hasBox;
  const from = single && nCand >= 4 ? 1 : 0;
  let best = from;
  for (let i = from + 1; i < nCand; i++) if (scores[i] > scores[best]) best = i;
  return best;
}

/** Kolejny kandydat przy przełączaniu wariantu maski (Tab). */
export function nextVariant(cur: number, nCand: number, skipFirst: boolean): number {
  const from = skipFirst && nCand >= 4 ? 1 : 0;
  const span = nCand - from;
  if (span <= 1) return cur;
  return from + ((cur - from + 1) % span);
}

/** Wartość logitu dwuliniowo w punkcie środka piksela dokumentu (px + 0.5, py + 0.5). */
export function sampleLogit(low: Float32Array, lw: number, lh: number, grid: GridRect, dx: number, dy: number): number {
  const u = Math.min(lw - 1, Math.max(0, ((dx - grid.x) / grid.w) * lw - 0.5));
  const v = Math.min(lh - 1, Math.max(0, ((dy - grid.y) / grid.h) * lh - 0.5));
  const u0 = Math.floor(u);
  const v0 = Math.floor(v);
  const u1 = Math.min(lw - 1, u0 + 1);
  const v1 = Math.min(lh - 1, v0 + 1);
  const fu = u - u0;
  const fv = v - v0;
  const a = low[v0 * lw + u0] * (1 - fu) + low[v0 * lw + u1] * fu;
  const b = low[v1 * lw + u0] * (1 - fu) + low[v1 * lw + u1] * fu;
  return a * (1 - fv) + b * fv;
}

/**
 * Przeskalowuje logity do dokumentu i progowuje. Zwraca ciasny `WandCrop` (0/255) albo null, gdy nic nie zaznaczono.
 * `margin` – zapas (px dokumentu) wokół prostokąta wyznaczonego na masce niskorozdzielczej.
 */
export function logitsToCrop(low: Float32Array, lw: number, lh: number, grid: GridRect, docW: number, docH: number, thr: number, margin = 2): WandCrop | null {
  // 1. prostokąt otaczający na masce niskorozdzielczej (komórki powyżej progu)
  let bu0 = lw, bu1 = -1, bv0 = lh, bv1 = -1;
  for (let v = 0; v < lh; v++) {
    const row = v * lw;
    for (let u = 0; u < lw; u++) {
      if (low[row + u] > thr) {
        if (u < bu0) bu0 = u;
        if (u > bu1) bu1 = u;
        if (v < bv0) bv0 = v;
        if (v > bv1) bv1 = v;
      }
    }
  }
  if (bu1 < 0) return null;
  const cw = grid.w / lw;
  const ch = grid.h / lh;
  // dwuliniowa interpolacja może przekroczyć próg najdalej o jedną komórkę od komórki, która go przekracza
  const x0 = Math.max(0, Math.floor(grid.x + (bu0 - 1) * cw) - margin);
  const y0 = Math.max(0, Math.floor(grid.y + (bv0 - 1) * ch) - margin);
  const x1 = Math.min(docW, Math.ceil(grid.x + (bu1 + 2) * cw) + margin);
  const y1 = Math.min(docH, Math.ceil(grid.y + (bv1 + 2) * ch) + margin);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0) return null;

  // 2. wstępnie policzone współczynniki kolumn i wierszy
  const cu0 = new Int32Array(w);
  const cu1 = new Int32Array(w);
  const cfu = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const u = Math.min(lw - 1, Math.max(0, ((x0 + i + 0.5 - grid.x) / grid.w) * lw - 0.5));
    const a = Math.floor(u);
    cu0[i] = a;
    cu1[i] = Math.min(lw - 1, a + 1);
    cfu[i] = u - a;
  }
  const data = new Uint8Array(w * h);
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let j = 0; j < h; j++) {
    const v = Math.min(lh - 1, Math.max(0, ((y0 + j + 0.5 - grid.y) / grid.h) * lh - 0.5));
    const v0 = Math.floor(v);
    const v1 = Math.min(lh - 1, v0 + 1);
    const fv = v - v0;
    const r0 = v0 * lw;
    const r1 = v1 * lw;
    const o = j * w;
    for (let i = 0; i < w; i++) {
      const a = cu0[i];
      const b = cu1[i];
      const f = cfu[i];
      const top = low[r0 + a] * (1 - f) + low[r0 + b] * f;
      const bot = low[r1 + a] * (1 - f) + low[r1 + b] * f;
      if (top * (1 - fv) + bot * fv > thr) {
        data[o + i] = 255;
        if (i < minX) minX = i;
        if (i > maxX) maxX = i;
        if (j < minY) minY = j;
        if (j > maxY) maxY = j;
      }
    }
  }
  if (maxX < 0) return null;
  // 3. przycięcie do rzeczywistego prostokąta maski
  const tw = maxX - minX + 1;
  const th = maxY - minY + 1;
  if (tw === w && th === h) return { x: x0, y: y0, w, h, data };
  const tight = new Uint8Array(tw * th);
  for (let j = 0; j < th; j++) tight.set(data.subarray((minY + j) * w + minX, (minY + j) * w + minX + tw), j * tw);
  return { x: x0 + minX, y: y0 + minY, w: tw, h: th, data: tight };
}

/** Liczba zaznaczonych pikseli maski (do diagnostyki). */
export function cropArea(c: WandCrop | null): number {
  if (!c) return 0;
  let n = 0;
  for (let i = 0; i < c.data.length; i++) if (c.data[i] === 255) n++;
  return n;
}

/**
 * Wybiera z wyjścia dekodera wybraną maskę: tensor [1,N,H,W] (lub [N,H,W]) -> kopia Float32Array H*W.
 * Zwraca też rozmiary i liczbę kandydatów.
 */
export function pickMask(masks: Float32Array, dims: readonly number[], idx: number): { data: Float32Array; w: number; h: number; n: number } {
  const w = dims[dims.length - 1];
  const h = dims[dims.length - 2];
  const n = dims.length >= 4 ? dims[1] : dims.length === 3 ? dims[0] : 1;
  const size = w * h;
  return { data: masks.slice(idx * size, (idx + 1) * size), w, h, n };
}

/**
 * Składa `SegmentResult` z logitów wybranej maski. Dla `preview` pomija kosztowne przeskalowanie do dokumentu
 * (podgląd rysowany jest z siatki niskorozdzielczej).
 */
export function makeResult(args: {
  low: Float32Array;
  lw: number;
  lh: number;
  grid: GridRect;
  docW: number;
  docH: number;
  thr: number;
  kind: 'session' | 'preview';
  score: number;
  candidates: number;
  chosen: number;
  t0: number;
}): SegmentResult {
  const { low, lw, lh, grid, docW, docH, thr, kind } = args;
  let crop: WandCrop | null = null;
  let geom: Float64Array[][] | null = null;
  if (kind === 'session') {
    crop = logitsToCrop(low, lw, lh, grid, docW, docH, thr);
    geom = crop ? pixelGeomOfCrop(crop) : null;
  }
  return { crop, geom, lowRes: low, lowResW: lw, lowResH: lh, grid, score: args.score, candidates: args.candidates, chosen: args.chosen, ms: performance.now() - args.t0 };
}
