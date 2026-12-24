/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SKPoint } from './types.ts';

/**
 * Lasso magnetyczne bez modeli AI: ścieżka jest najtańszą drogą (Dijkstra) po siatce pikseli, gdzie koszt kroku jest niski na
 * krawędziach obrazu (duża zmiana koloru między sąsiadami) i wysoki na jednolitych obszarach (metoda „inteligentnych nożyczek”).
 * Pole odległości liczone jest raz od punktu zaczepienia w oknie wokół niego, więc ruch myszy tylko odczytuje ścieżkę wstecz.
 */
export interface MagneticOptions {
  /** Szerokość: promień (px), w jakim kursor „przyklejany” jest do najsilniejszej krawędzi */
  width: number;
  /** Kontrast 1..100: im więcej, tym słabsze krawędzie liczą się jako krawędzie */
  contrast: number;
  /** Połowa boku okna obliczeń wokół punktu zaczepienia (px); poza nim lasso samo zakłada nowy punkt */
  radius: number;
}

const SQRT2 = Math.SQRT2;

export class MagneticField {
  readonly anchor: SKPoint;
  readonly radius: number;
  private x0 = 0;
  private y0 = 0;
  private w = 0;
  private h = 0;
  /** siła krawędzi 0..1 */
  private edge: Float32Array = new Float32Array(0);
  private dist: Float64Array = new Float64Array(0);
  private prev: Int32Array = new Int32Array(0);
  private opts: MagneticOptions;

  constructor(src: HTMLCanvasElement, anchor: SKPoint, opts: MagneticOptions) {
    this.opts = opts;
    this.radius = opts.radius;
    const cw = src.width;
    const ch = src.height;
    const r = Math.round(opts.radius);
    const ax = Math.min(cw - 1, Math.max(0, Math.floor(anchor.x)));
    const ay = Math.min(ch - 1, Math.max(0, Math.floor(anchor.y)));
    this.anchor = { x: ax + 0.5, y: ay + 0.5 };
    this.x0 = Math.max(0, ax - r);
    this.y0 = Math.max(0, ay - r);
    const x1 = Math.min(cw, ax + r + 1);
    const y1 = Math.min(ch, ay + r + 1);
    this.w = x1 - this.x0;
    this.h = y1 - this.y0;
    this.computeEdges(src);
    this.run(ax - this.x0, ay - this.y0);
  }

  /** Siła krawędzi: największa zmiana kanału (Sobel) w oknie, przeskalowana kontrastem. */
  private computeEdges(src: HTMLCanvasElement): void {
    const { w, h } = this;
    // margines 1 px na jądro Sobela
    const mx0 = Math.max(0, this.x0 - 1);
    const my0 = Math.max(0, this.y0 - 1);
    const mx1 = Math.min(src.width, this.x0 + w + 1);
    const my1 = Math.min(src.height, this.y0 + h + 1);
    const mw = mx1 - mx0;
    const mh = my1 - my0;
    const data = src.getContext('2d', { willReadFrequently: true })!.getImageData(mx0, my0, mw, mh).data;
    // przezroczystość traktujemy jak kolor: krawędź obiektu na przezroczystym tle to też krawędź (4 kanały)
    const px = (x: number, y: number, c: number): number => {
      const xx = Math.min(mw - 1, Math.max(0, x - mx0));
      const yy = Math.min(mh - 1, Math.max(0, y - my0));
      const i = (yy * mw + xx) * 4;
      return c === 3 ? data[i + 3] : (data[i + c] * data[i + 3]) / 255;
    };
    const T = 0.5 - 0.46 * (Math.min(100, Math.max(1, this.opts.contrast)) / 100); // próg „pełnej” krawędzi
    const e = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const X = this.x0 + x;
        const Y = this.y0 + y;
        let best = 0;
        for (let c = 0; c < 4; c++) {
          const gx = px(X + 1, Y - 1, c) + 2 * px(X + 1, Y, c) + px(X + 1, Y + 1, c) - px(X - 1, Y - 1, c) - 2 * px(X - 1, Y, c) - px(X - 1, Y + 1, c);
          const gy = px(X - 1, Y + 1, c) + 2 * px(X, Y + 1, c) + px(X + 1, Y + 1, c) - px(X - 1, Y - 1, c) - 2 * px(X, Y - 1, c) - px(X + 1, Y - 1, c);
          const g = Math.hypot(gx, gy) / 1020;
          if (g > best) best = g;
        }
        e[y * w + x] = Math.min(1, best / T);
      }
    }
    this.edge = e;
  }

  /** Dijkstra z kopcem binarnym (leniwe usuwanie): `dist` i `prev` dla całego okna. */
  private run(sx: number, sy: number): void {
    const { w, h, edge } = this;
    const n = w * h;
    // Float64: przy Float32 zaokrąglenia psują monotoniczność kolejki i liczba relaksacji rośnie lawinowo
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    // koszt wejścia w piksel: silna krawędź ≈ tanio, jednolity obszar ≈ drogo
    const cost = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const q = 1 - edge[i];
      cost[i] = 0.03 + q * q;
    }
    let hk = new Float64Array(1024);
    let hi = new Int32Array(1024);
    let size = 0;
    const push = (k: number, v: number) => {
      if (size === hk.length) {
        const nk = new Float64Array(size * 2);
        nk.set(hk);
        hk = nk;
        const ni = new Int32Array(size * 2);
        ni.set(hi);
        hi = ni;
      }
      let c = size++;
      while (c > 0) {
        const p = (c - 1) >> 1;
        if (hk[p] <= k) break;
        hk[c] = hk[p];
        hi[c] = hi[p];
        c = p;
      }
      hk[c] = k;
      hi[c] = v;
    };
    const s = sy * w + sx;
    dist[s] = 0;
    push(0, s);
    while (size > 0) {
      const k = hk[0];
      const u = hi[0];
      size--;
      if (size > 0) {
        const lk = hk[size];
        const li = hi[size];
        let c = 0;
        for (;;) {
          let ch = 2 * c + 1;
          if (ch >= size) break;
          if (ch + 1 < size && hk[ch + 1] < hk[ch]) ch++;
          if (hk[ch] >= lk) break;
          hk[c] = hk[ch];
          hi[c] = hi[ch];
          c = ch;
        }
        hk[c] = lk;
        hi[c] = li;
      }
      if (k > dist[u]) continue;
      const ux = u % w;
      const uy = (u - ux) / w;
      for (let dy = -1; dy <= 1; dy++) {
        const vy = uy + dy;
        if (vy < 0 || vy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const vx = ux + dx;
          if (vx < 0 || vx >= w) continue;
          const v = vy * w + vx;
          const nd = k + cost[v] * (dx !== 0 && dy !== 0 ? SQRT2 : 1);
          if (nd < dist[v]) {
            dist[v] = nd;
            prev[v] = u;
            push(nd, v);
          }
        }
      }
    }
    this.dist = dist;
    this.prev = prev;
  }

  /** Czy punkt leży w oknie obliczeń (poza nim ścieżki nie ma). */
  contains(x: number, y: number): boolean {
    return x >= this.x0 && y >= this.y0 && x < this.x0 + this.w && y < this.y0 + this.h;
  }

  /** Najsilniejsza krawędź w promieniu `width` od punktu (z lekką preferencją bliższych); bez krawędzi – punkt bez zmian. */
  snap(x: number, y: number): SKPoint {
    const r = Math.round(this.opts.width);
    const cx = Math.floor(x) - this.x0;
    const cy = Math.floor(y) - this.y0;
    let bx = cx;
    let by = cy;
    let bs = 0.12; // słabsze krawędzie nie przyciągają
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const px = cx + dx;
        const py = cy + dy;
        if (px < 0 || py < 0 || px >= this.w || py >= this.h) continue;
        const d = Math.hypot(dx, dy);
        if (d > r) continue;
        const sc = this.edge[py * this.w + px] * (1 - 0.35 * (d / (r + 1)));
        if (sc > bs) {
          bs = sc;
          bx = px;
          by = py;
        }
      }
    }
    return { x: this.x0 + Math.min(this.w - 1, Math.max(0, bx)) + 0.5, y: this.y0 + Math.min(this.h - 1, Math.max(0, by)) + 0.5 };
  }

  /** Ścieżka od punktu zaczepienia do (x, y) – środki pikseli, lekko wygładzona; pusta, gdy punkt poza oknem. */
  pathTo(x: number, y: number): SKPoint[] {
    const px = Math.floor(x) - this.x0;
    const py = Math.floor(y) - this.y0;
    if (px < 0 || py < 0 || px >= this.w || py >= this.h) return [];
    let i = py * this.w + px;
    if (!Number.isFinite(this.dist[i])) return [];
    const rev: SKPoint[] = [];
    while (i >= 0) {
      const ix = i % this.w;
      rev.push({ x: this.x0 + ix + 0.5, y: this.y0 + (i - ix) / this.w + 0.5 });
      i = this.prev[i];
    }
    rev.reverse();
    return smooth(rev);
  }
}

/** Trzypunktowa średnia (końce bez zmian), usuwająca „schodki” siatki pikseli. */
function smooth(p: SKPoint[]): SKPoint[] {
  if (p.length < 4) return p;
  const out: SKPoint[] = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    out.push({ x: (p[i - 1].x + 2 * p[i].x + p[i + 1].x) / 4, y: (p[i - 1].y + 2 * p[i].y + p[i + 1].y) / 4 });
  }
  out.push(p[p.length - 1]);
  return out;
}

/** Punkt ścieżki w odległości `len` (px) liczonej wzdłuż niej od początku: indeks pierwszego punktu, który ją osiąga. */
export function indexAtLength(path: SKPoint[], len: number): number {
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    acc += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    if (acc >= len) return i;
  }
  return path.length - 1;
}
