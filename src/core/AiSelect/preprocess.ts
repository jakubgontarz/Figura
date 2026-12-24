/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { BoxPrompt, ModelConfig, PointPrompt, ResizeMode, SegmentRequest } from './types.ts';

/**
 * Przygotowanie wejścia modelu: obraz -> tensor kodera oraz mapowanie współrzędnych dokumentu <-> przestrzeń modelu.
 * Funkcje poza `renderModelInput` są czyste (bez DOM), więc działają w wątku roboczym i w testach.
 */

/** Odwzorowanie dokument <-> kwadrat wejściowy modelu. */
export interface InputMap {
  mode: ResizeMode;
  /** Bok kwadratu wejściowego (np. 1024). */
  S: number;
  docW: number;
  docH: number;
  /** `letterbox`: współczynnik skali S / max(W, H). Dla `squash` nieużywany (osobno dla osi: S/W, S/H). */
  s: number;
  /** Część kwadratu zajęta przez obraz (reszta to dopełnienie), w pikselach modelu. */
  validW: number;
  validH: number;
}

export function makeInputMap(mode: ResizeMode, S: number, docW: number, docH: number): InputMap {
  const s = S / Math.max(docW, docH);
  if (mode === 'letterbox') {
    return { mode, S, docW, docH, s, validW: Math.max(1, Math.min(S, Math.round(docW * s))), validH: Math.max(1, Math.min(S, Math.round(docH * s))) };
  }
  return { mode, S, docW, docH, s, validW: S, validH: S };
}

/** Punkt dokumentu -> piksele modelu. */
export function docToModel(m: InputMap, x: number, y: number): [number, number] {
  return m.mode === 'squash' ? [(x * m.S) / m.docW, (y * m.S) / m.docH] : [x * m.s, y * m.s];
}

/** Piksele modelu -> punkt dokumentu (funkcja odwrotna do `docToModel`). */
export function modelToDoc(m: InputMap, px: number, py: number): [number, number] {
  return m.mode === 'squash' ? [(px * m.docW) / m.S, (py * m.docH) / m.S] : [px / m.s, py / m.s];
}

/**
 * Obraz RGBA (8 bit, kwadrat S×S) -> tensor Float32 [1,3,S,S] w układzie CHW: (piksel/scale - mean) / std na kanał.
 * Dla `letterbox` dopełnienie (poza validW×validH) to zera po normalizacji.
 */
export function rgbaToTensorData(rgba: Uint8ClampedArray, map: InputMap, norm: ModelConfig['normalize']): Float32Array {
  const S = map.S;
  if (rgba.length < S * S * 4) throw new Error(`obraz wejściowy ma ${rgba.length} bajtów, a model oczekuje ${S}×${S}×4`);
  const plane = S * S;
  const out = new Float32Array(3 * plane);
  const { mean, std, scale } = norm;
  const k0 = 1 / (scale * std[0]);
  const k1 = 1 / (scale * std[1]);
  const k2 = 1 / (scale * std[2]);
  const o0 = mean[0] / std[0];
  const o1 = mean[1] / std[1];
  const o2 = mean[2] / std[2];
  // (px/scale - mean)/std = px*(1/(scale*std)) - mean/std
  for (let y = 0; y < map.validH; y++) {
    let p = y * S;
    let q = p * 4;
    for (let x = 0; x < map.validW; x++, p++, q += 4) {
      out[p] = rgba[q] * k0 - o0;
      out[plane + p] = rgba[q + 1] * k1 - o1;
      out[2 * plane + p] = rgba[q + 2] * k2 - o2;
    }
  }
  return out;
}

/**
 * Rysuje obraz dokumentu do kwadratu S×S (wątek główny; `drawImage`, bez `getImageData` na całym dokumencie).
 * Tło neutralnie szare (#808080), żeby przezroczystość nie była widziana jako czerń. Zwraca piksele RGBA kwadratu.
 */
export function renderModelInput(src: HTMLCanvasElement, map: InputMap): Uint8ClampedArray {
  const cv = document.createElement('canvas');
  cv.width = map.S;
  cv.height = map.S;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, map.S, map.S);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (map.mode === 'squash') ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, map.S, map.S);
  else ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, map.validW, map.validH);
  const data = ctx.getImageData(0, 0, map.S, map.S).data;
  cv.width = 0;
  cv.height = 0;
  return data;
}

/** Etykiety punktów w konwencji SAM: 0 = tło, 1 = obiekt, 2 = lewy górny róg ramki, 3 = prawy dolny róg ramki, −1 = dopełnienie. */
export interface PromptTensors {
  coords: Float32Array; // [N*2], (x, y) w pikselach modelu
  labels: Float32Array; // [N]
  n: number;
}

/**
 * Prompty -> tensory dekodera: punkty w pikselach modelu (punkty zwykłe, potem rogi ramki jak w oficjalnym przykładzie ONNX).
 * SAM 1 bez ramki: dopisuje punkt „padding” (0,0) z etykietą −1 (`padPoint`).
 */
export function buildPromptTensors(map: InputMap, req: Pick<SegmentRequest, 'points' | 'box'>, padPoint: boolean): PromptTensors {
  const pts: PointPrompt[] = req.points;
  const box: BoxPrompt | null = req.box;
  const coords: number[] = [];
  const labels: number[] = [];
  for (const p of pts) {
    const [mx, my] = docToModel(map, p.x, p.y);
    coords.push(mx, my);
    labels.push(p.label === 1 ? 1 : 0);
  }
  if (box) {
    const [ax, ay] = docToModel(map, Math.min(box.x0, box.x1), Math.min(box.y0, box.y1));
    const [bx, by] = docToModel(map, Math.max(box.x0, box.x1), Math.max(box.y0, box.y1));
    coords.push(ax, ay, bx, by);
    labels.push(2, 3);
  } else if (padPoint) {
    coords.push(0, 0);
    labels.push(-1);
  }
  return { coords: Float32Array.from(coords), labels: Float32Array.from(labels), n: labels.length };
}
