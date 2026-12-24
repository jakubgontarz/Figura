/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { buildPromptTensors, makeInputMap, type InputMap } from './preprocess.ts';
import { gridRectFor, makeResult } from './postprocess.ts';
import type { AdapterInfo, ModelConfig, SamAdapter, SegmentRequest, SegmentResult } from './types.ts';

/**
 * ATRAPA modelu do testów (bez ONNX), deterministyczna. „Koder” zapamiętuje obraz zmniejszony do siatki niskorozdzielczej,
 * a „dekoder” robi wypełnienie z tolerancją koloru wokół punktów dodatnich (minus okolice punktów ujemnych) albo bierze
 * prostokąt ramki. Przechodzi przez ten sam potok co prawdziwy model (te same mapowania współrzędnych i postprocess),
 * więc cały tor można testować end-to-end bez pliku modelu.
 */
export class StubAdapter implements SamAdapter {
  readonly id: string;
  readonly backend = 'stub' as const;
  private map: InputMap | null = null;
  private key: string | null = null;
  /** kolory komórek siatki: R,G,B (0..255), a przy komórkach poza obrazem (dopełnienie) 0xFFFF w kanale R */
  private cells: Uint8Array | null = null;
  private valid: Uint8Array | null = null;
  private readonly L: number;
  /** Tolerancja koloru (maksymalna różnica na kanale) przy wypełnianiu. */
  public tolerance = 36;

  constructor(private readonly cfg: ModelConfig) {
    this.id = cfg.id;
    this.L = cfg.lowResSize;
  }

  async init(onProgress: (s: string, frac?: number) => void): Promise<void> {
    onProgress('Atrapa modelu gotowa', 1);
  }

  async encode(key: string, rgba: Uint8ClampedArray, docW: number, docH: number): Promise<{ ms: number }> {
    const t0 = performance.now();
    const map = makeInputMap(this.cfg.resize, this.cfg.inputSize, docW, docH);
    const L = this.L;
    const grid = gridRectFor(this.cfg.resize, docW, docH, false);
    const cells = new Uint8Array(L * L * 3);
    const valid = new Uint8Array(L * L);
    const S = map.S;
    for (let v = 0; v < L; v++) {
      for (let u = 0; u < L; u++) {
        // środek komórki w dokumencie -> piksel kwadratu modelu
        const dx = grid.x + ((u + 0.5) / L) * grid.w;
        const dy = grid.y + ((v + 0.5) / L) * grid.h;
        if (dx >= docW || dy >= docH) continue;
        const mx = map.mode === 'squash' ? (dx * S) / docW : dx * map.s;
        const my = map.mode === 'squash' ? (dy * S) / docH : dy * map.s;
        const px = Math.min(S - 1, Math.max(0, Math.floor(mx)));
        const py = Math.min(S - 1, Math.max(0, Math.floor(my)));
        const q = (py * S + px) * 4;
        const o = (v * L + u) * 3;
        cells[o] = rgba[q];
        cells[o + 1] = rgba[q + 1];
        cells[o + 2] = rgba[q + 2];
        valid[v * L + u] = 1;
      }
    }
    this.map = map;
    this.cells = cells;
    this.valid = valid;
    this.key = key;
    return { ms: performance.now() - t0 };
  }

  private flood(seedU: number, seedV: number, out: Uint8Array, inBox: ((u: number, v: number) => boolean) | null): void {
    const L = this.L;
    const cells = this.cells!;
    const valid = this.valid!;
    if (seedU < 0 || seedV < 0 || seedU >= L || seedV >= L || !valid[seedV * L + seedU]) return;
    const so = (seedV * L + seedU) * 3;
    const sr = cells[so], sg = cells[so + 1], sb = cells[so + 2];
    const tol = this.tolerance;
    const seen = new Uint8Array(L * L);
    const stack: number[] = [seedV * L + seedU];
    seen[seedV * L + seedU] = 1;
    while (stack.length) {
      const idx = stack.pop()!;
      const u = idx % L;
      const v = (idx - u) / L;
      out[idx] = 1;
      const nb = [u > 0 ? idx - 1 : -1, u < L - 1 ? idx + 1 : -1, v > 0 ? idx - L : -1, v < L - 1 ? idx + L : -1];
      for (const n of nb) {
        if (n < 0 || seen[n] || !valid[n]) continue;
        seen[n] = 1;
        const o = n * 3;
        if (Math.abs(cells[o] - sr) > tol || Math.abs(cells[o + 1] - sg) > tol || Math.abs(cells[o + 2] - sb) > tol) continue;
        if (inBox && !inBox(n % L, Math.floor(n / L))) continue;
        stack.push(n);
      }
    }
  }

  async segment(key: string, req: SegmentRequest): Promise<SegmentResult> {
    const t0 = performance.now();
    if (!this.map || !this.cells || !this.valid) throw new Error('Atrapa: obraz nie został zakodowany');
    if (key !== this.key) throw new Error('Atrapa: nieaktualny klucz obrazu');
    const map = this.map;
    const L = this.L;
    const grid = gridRectFor(this.cfg.resize, map.docW, map.docH, false);
    // sprawdza, czy prompty dają się zapisać tensorami (ten sam kod co w prawdziwym adapterze)
    buildPromptTensors(map, req, this.cfg.padPoint);
    const cellOf = (x: number, y: number): [number, number] => [Math.floor(((x - grid.x) / grid.w) * L), Math.floor(((y - grid.y) / grid.h) * L)];
    const box = req.box;
    let inBox: ((u: number, v: number) => boolean) | null = null;
    if (box) {
      const bx0 = Math.min(box.x0, box.x1), bx1 = Math.max(box.x0, box.x1);
      const by0 = Math.min(box.y0, box.y1), by1 = Math.max(box.y0, box.y1);
      inBox = (u, v) => {
        const cx = grid.x + ((u + 0.5) / L) * grid.w;
        const cy = grid.y + ((v + 0.5) / L) * grid.h;
        return cx >= bx0 && cx <= bx1 && cy >= by0 && cy <= by1;
      };
    }
    const pos = new Uint8Array(L * L);
    const neg = new Uint8Array(L * L);
    const positives = req.points.filter((p) => p.label === 1);
    for (const p of positives) {
      const [u, v] = cellOf(p.x, p.y);
      this.flood(u, v, pos, inBox);
    }
    if (box && positives.length === 0 && inBox) {
      // sama ramka: wszystkie obrazowe komórki w ramce
      for (let v = 0; v < L; v++) for (let u = 0; u < L; u++) if (this.valid[v * L + u] && inBox(u, v)) pos[v * L + u] = 1;
    }
    for (const p of req.points) {
      if (p.label !== 0) continue;
      const [u, v] = cellOf(p.x, p.y);
      this.flood(u, v, neg, null);
    }
    const low = new Float32Array(L * L);
    let count = 0;
    for (let i = 0; i < low.length; i++) {
      const on = pos[i] === 1 && neg[i] === 0;
      low[i] = on ? 8 : -8;
      if (on) count++;
    }
    return makeResult({ low, lw: L, lh: L, grid, docW: map.docW, docH: map.docH, thr: this.cfg.maskThreshold, kind: req.kind, score: count > 0 ? 0.9 : 0, candidates: 1, chosen: 0, t0 });
  }

  info(): AdapterInfo {
    return { backend: 'stub', reports: [] };
  }

  releaseEncoded(): void {
    this.cells = null;
    this.valid = null;
    this.map = null;
    this.key = null;
  }

  dispose(): void {
    this.cells = null;
    this.valid = null;
    this.map = null;
    this.key = null;
  }
}
