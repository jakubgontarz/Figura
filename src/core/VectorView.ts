/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  VecBounds,
  VectorObject,
  boundsIntersect,
  scaleVectorObject,
  drawVectorObject,
  vectorObjectBlend,
  vectorObjectBounds,
  vectorObjectLiveKey,
} from './VectorObjects.ts';
import { blendOp, compositeObjectsRegion } from './VectorSprites.ts';
import { markWindowedContext } from './VectorRenderer.ts';

/**
 * Tryb wektorowy widoku: obiekty warstw wektorowych są rysowane w pikselach EKRANU (ostro), a nie w pikselach płótna.
 *
 * Pamięć podręczna działa w przestrzeni „dokument × zoom” (P = x * zoom), która nie zależy od przesunięcia widoku, więc
 * przesuwanie nie unieważnia niczego. Warstwa dzieli ją na jednostki UNIT x UNIT rysowane leniwie (tylko to, co widać)
 * z obiektów przeskalowanych o zoom (`scaleVectorObject`) przez te same sprite'y co składanie warstwy w pikselach dokumentu.
 * Zmiana zawartości warstwy albo zoomu zrzuca jednostki tej warstwy; najdawniej używane jednostki wypadają po przekroczeniu limitu.
 */
const UNIT = 256;
const MAX_UNITS = 480;
/**
 * Obiekt, którego ramka (piksele ekranu) jest większa, nie jest rasteryzowany w całości do „sprite'a”: przy dużym zoomie
 * (obiekt 100 px przy 2000% to 4 Mpx, a większe wchodzą w tryb „dokładnych kafelków” z buforem do 640 MB) koszt zależałby od
 * CAŁEGO obiektu, choć widać jego niewielki fragment. Taki obiekt jest rysowany okienkowo, osobno w każdej jednostce:
 * renderery przycinają wtedy ścieżki do bufora jednostki (koszt ~ widoczna powierzchnia). Małe obiekty zostają w sprite'ach,
 * bo ten sam sprite obsługuje wszystkie jednostki, które obiekt przecina, i kolejne klatki (przesuwanie o całkowite piksele).
 */
const SPRITE_AREA_MAX = UNIT * UNIT * 2;

let winScratch: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;
function drawWindowed(acc: CanvasRenderingContext2D, o: VectorObject, x0: number, y0: number): void {
  if (!winScratch) {
    const canvas = document.createElement('canvas');
    canvas.width = UNIT;
    canvas.height = UNIT;
    const ctx = canvas.getContext('2d')!;
    markWindowedContext(ctx);
    winScratch = { canvas, ctx };
  }
  const c = winScratch.ctx;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, UNIT, UNIT);
  c.translate(-x0, -y0);
  drawVectorObject(c, o);
  c.setTransform(1, 0, 0, 1, 0, 0);
  acc.save();
  acc.globalCompositeOperation = blendOp(vectorObjectBlend(o));
  acc.drawImage(winScratch.canvas, 0, 0);
  acc.restore();
}

/** Jednostka widziana przez kompozytor GPU jako kafelek powierzchni rzadkiej (pola jak w kafelku `TileGrid`). */
export interface VecTile {
  canvas: HTMLCanvasElement | null;
  ctx: CanvasRenderingContext2D | null;
  version: number;
  hasContent: boolean;
  width: number;
  height: number;
}

/** Siatka jednostek warstwy w przestrzeni „dokument × zoom”; ma kształt `TileGrid`, więc kompozytor GPU wgrywa ją jak zwykłą warstwę. */
export interface VecGrid {
  width: number;
  height: number;
  tileSize: number;
  cols: number;
  rows: number;
  tiles: VecTile[][];
}

interface Unit {
  canvas: HTMLCanvasElement | null;
  used: number;
  tile: VecTile;
}

interface Entry {
  sig: string;
  z: number;
  scaled: VectorObject[];
  bounds: VecBounds[];
  units: Map<number, Unit>;
  grid: VecGrid | null;
}

export class VectorViewCache {
  private entries = new Map<string, Entry>();
  private unitCount = 0;
  private tick = 0;
  private sigMemo = new Map<string, string>();

  /** Podpisy zawartości liczymy raz na klatkę / prośbę (serializacja obiektów); wołane przez renderer. */
  public resetMemo(): void {
    this.sigMemo.clear();
  }

  private signature(layerId: string, objs: readonly VectorObject[]): string {
    let s = this.sigMemo.get(layerId);
    if (s === undefined) {
      s = objs.map((o) => `${o.id}:${o.visible ? 1 : 0}:${vectorObjectLiveKey(o)}`).join('|');
      this.sigMemo.set(layerId, s);
    }
    return s;
  }

  private entry(layerId: string, objs: readonly VectorObject[], z: number): Entry {
    const sig = this.signature(layerId, objs);
    let e = this.entries.get(layerId);
    if (e && e.sig === sig && e.z === z) return e;
    if (e) this.dropEntry(e);
    const scaled = objs.map((o) => scaleVectorObject(o, z));
    e = { sig, z, scaled, bounds: scaled.map((o) => vectorObjectBounds(o)), units: new Map(), grid: null };
    this.entries.set(layerId, e);
    return e;
  }

  private dropEntry(e: Entry): void {
    for (const u of e.units.values()) {
      if (u.canvas) u.canvas.width = 0;
      u.tile.hasContent = false;
      this.unitCount--;
    }
    e.units.clear();
  }

  public dropLayer(layerId: string): void {
    const e = this.entries.get(layerId);
    if (e) this.dropEntry(e);
    this.entries.delete(layerId);
  }

  public dropAll(): void {
    for (const e of this.entries.values()) this.dropEntry(e);
    this.entries.clear();
    this.sigMemo.clear();
  }

  private evict(): void {
    if (this.unitCount <= MAX_UNITS) return;
    const all: Array<{ e: Entry; k: number; used: number }> = [];
    for (const e of this.entries.values()) for (const [k, u] of e.units) all.push({ e, k, used: u.used });
    all.sort((a, b) => a.used - b.used);
    for (const a of all) {
      if (this.unitCount <= MAX_UNITS * 0.8) break;
      const u = a.e.units.get(a.k);
      if (u?.canvas) u.canvas.width = 0;
      if (u) u.tile.hasContent = false;
      a.e.units.delete(a.k);
      this.unitCount--;
    }
  }

  private unit(e: Entry, ux: number, uy: number): HTMLCanvasElement | null {
    const key = uy * 100000 + ux;
    let u: Unit | undefined = e.units.get(key);
    if (u) {
      u.used = ++this.tick;
      return u.canvas;
    }
    const x0 = ux * UNIT;
    const y0 = uy * UNIT;
    const region: VecBounds = { x0, y0, x1: x0 + UNIT, y1: y0 + UNIT };
    const hits: number[] = [];
    for (let i = 0; i < e.scaled.length; i++) if (boundsIntersect(e.bounds[i], region)) hits.push(i);
    let canvas: HTMLCanvasElement | null = null;
    if (hits.length > 0) {
      canvas = document.createElement('canvas');
      canvas.width = UNIT;
      canvas.height = UNIT;
      const c = canvas.getContext('2d')!;
      for (const i of hits) {
        const b = e.bounds[i];
        if ((b.x1 - b.x0) * (b.y1 - b.y0) <= SPRITE_AREA_MAX) compositeObjectsRegion(c, [e.scaled[i]], x0, y0, UNIT, UNIT);
        else drawWindowed(c, e.scaled[i], x0, y0);
      }
    }
    u = { canvas, used: ++this.tick, tile: { canvas, ctx: canvas ? canvas.getContext('2d') : null, version: 1, hasContent: !!canvas, width: UNIT, height: UNIT } };
    e.units.set(key, u);
    this.unitCount++;
    this.evict();
    return canvas;
  }

  /**
   * Siatka jednostek dla kompozytora GPU: okno [px0, px0 + w) x [py0, py0 + h) przestrzeni „dokument × zoom” (przycięte do
   * dokumentu). Brakujące jednostki są dorysowywane w granicach `budgetMs`; gdy nadal czegoś brakuje, zwraca null (obraz
   * złoży wtedy ścieżka procesorowa, która dorysowuje jednostki stopniowo). Pusta warstwa daje 'empty'.
   */
  public gridFor(
    layerId: string,
    objs: readonly VectorObject[],
    z: number,
    px0: number,
    py0: number,
    w: number,
    h: number,
    docW: number,
    docH: number,
    budgetMs: number
  ): VecGrid | 'empty' | null {
    if (objs.length === 0) return 'empty';
    const e = this.entry(layerId, objs, z);
    const gw = Math.round(docW * z);
    const gh = Math.round(docH * z);
    const cols = Math.max(1, Math.ceil(gw / UNIT));
    const rows = Math.max(1, Math.ceil(gh / UNIT));
    let g = e.grid;
    if (!g || g.width !== gw || g.height !== gh) {
      g = { width: gw, height: gh, tileSize: UNIT, cols, rows, tiles: [] };
      for (let r = 0; r < rows; r++) g.tiles.push(new Array<VecTile>(cols));
      e.grid = g;
    }
    const ux0 = Math.max(0, Math.floor(px0 / UNIT));
    const uy0 = Math.max(0, Math.floor(py0 / UNIT));
    const ux1 = Math.min(cols - 1, Math.floor((px0 + w - 1) / UNIT));
    const uy1 = Math.min(rows - 1, Math.floor((py0 + h - 1) / UNIT));
    const t0 = performance.now();
    for (let uy = uy0; uy <= uy1; uy++) {
      for (let ux = ux0; ux <= ux1; ux++) {
        const key = uy * 100000 + ux;
        let u = e.units.get(key);
        if (!u) {
          if (performance.now() - t0 > budgetMs) return null;
          this.unit(e, ux, uy);
          u = e.units.get(key);
          if (!u) return null;
        } else u.used = ++this.tick;
        g.tiles[uy][ux] = u.tile;
      }
    }
    return g;
  }

  /**
   * Rysuje okno [px0, px0 + w) x [py0, py0 + h) przestrzeni „dokument × zoom” w prostokącie (dx, dy, w, h) kontekstu `c`.
   * Poza dokumentem (docW x docH) nic nie jest rysowane, tak jak przy pikselach płótna.
   */
  public draw(
    c: CanvasRenderingContext2D,
    layerId: string,
    objs: readonly VectorObject[],
    z: number,
    px0: number,
    py0: number,
    w: number,
    h: number,
    docW: number,
    docH: number,
    dx = 0,
    dy = 0
  ): void {
    if (objs.length === 0 || w <= 0 || h <= 0) return;
    const e = this.entry(layerId, objs, z);
    c.save();
    c.beginPath();
    // przecięcie okna z dokumentem (w układzie celu)
    const cx0 = Math.max(dx, dx - px0);
    const cy0 = Math.max(dy, dy - py0);
    const cx1 = Math.min(dx + w, dx - px0 + Math.round(docW * z));
    const cy1 = Math.min(dy + h, dy - py0 + Math.round(docH * z));
    if (cx1 <= cx0 || cy1 <= cy0) {
      c.restore();
      return;
    }
    c.rect(cx0, cy0, cx1 - cx0, cy1 - cy0);
    c.clip();
    c.imageSmoothingEnabled = false;
    const ux0 = Math.max(0, Math.floor(px0 / UNIT));
    const uy0 = Math.max(0, Math.floor(py0 / UNIT));
    const ux1 = Math.floor((px0 + w - 1) / UNIT);
    const uy1 = Math.floor((py0 + h - 1) / UNIT);
    for (let uy = uy0; uy <= uy1; uy++) {
      for (let ux = ux0; ux <= ux1; ux++) {
        const cv = this.unit(e, ux, uy);
        if (cv) c.drawImage(cv, dx + ux * UNIT - px0, dy + uy * UNIT - py0);
      }
    }
    c.restore();
  }
}
