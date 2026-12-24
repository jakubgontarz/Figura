/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { WandCrop } from '../WandCore.ts';

/** 0 = tło (punkt ujemny), 1 = obiekt (punkt dodatni). */
export type PromptLabel = 0 | 1;
/** Punkt w pikselach dokumentu. */
export interface PointPrompt {
  x: number;
  y: number;
  label: PromptLabel;
}
/** Ramka w pikselach dokumentu. */
export interface BoxPrompt {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Rodzina modeli: wybiera wariant logiki dekodera. */
export type ModelFamily = 'sam1' | 'sam2';
/** `squash` = skalowanie do kwadratu bez zachowania proporcji (SAM 2), `letterbox` = dłuższy bok = rozmiar wejścia, dopełnienie z prawej i z dołu (SAM 1). */
export type ResizeMode = 'squash' | 'letterbox';

export interface ModelConfig {
  id: string;
  /** Nazwa do wyświetlenia (domyślnie id). */
  title: string;
  family: ModelFamily;
  encoder: { file: string; fallbackFile?: string };
  decoder: { file: string };
  inputSize: number;
  resize: ResizeMode;
  normalize: { mean: [number, number, number]; std: [number, number, number]; scale: number };
  tensors: {
    encoderIn: string;
    encoderOut: string[];
    decoderIn: {
      embed: string;
      feats0?: string;
      feats1?: string;
      pointCoords: string;
      pointLabels: string;
      maskInput: string;
      hasMaskInput: string;
      /** Opcjonalne wejście [wysokość, szerokość] oryginału (SAM 1 z `orig_im_size`). */
      origSize?: string;
    };
    decoderOut: { masks: string; scores: string };
  };
  maskThreshold: number;
  lowResSize: number;
  /** Czy przekazywać poprzednie logity jako `mask_input` (domyślnie nie: patrz diagnostyka). */
  useMaskFeedback: boolean;
  /** Czy do punktów bez ramki dopisywać punkt „padding” z etykietą −1 (SAM 1). Domyślnie: tak dla `sam1`. */
  padPoint: boolean;
  /** Wymuszenie dostawcy wykonania: domyślnie najpierw WebGPU, potem WASM. */
  providers?: ('webgpu' | 'wasm')[];
  /** Poziom optymalizacji grafu kodera: 'disabled' bywa potrzebny dla kodera SAM 2 na WebGPU. */
  encoderGraphOptimization?: 'disabled' | 'basic' | 'extended' | 'all';
}

export interface SegmentRequest {
  points: PointPrompt[];
  box: BoxPrompt | null;
  /** Poprzednie niskorozdzielcze logity (używane tylko przy `useMaskFeedback`). */
  prevLowRes?: Float32Array | null;
  /** Wymuszenie konkretnego kandydata maski (Tab). null = wybór automatyczny. */
  variant?: number | null;
  /** `preview` = tylko niskorozdzielcza maska do podglądu (bez pełnego `WandCrop`). */
  kind: 'session' | 'preview';
}

/** Prostokąt w pikselach dokumentu pokryty przez siatkę niskorozdzielczą (dla `letterbox` sięga poza dokument). */
export interface GridRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SegmentResult {
  /** Maska 0/255 w układzie dokumentu; null = nic nie zaznaczono (lub podgląd). */
  crop: WandCrop | null;
  /** Wielokąty po krawędziach pikseli (liczone w wątku roboczym); null = kontur zbyt złożony. */
  geom: Float64Array[][] | null;
  /** Niskorozdzielcze logity wybranej maski (do podglądu i sprzężenia zwrotnego). */
  lowRes: Float32Array | null;
  lowResW: number;
  lowResH: number;
  /** Obszar dokumentu, który pokrywa siatka `lowRes`. */
  grid: GridRect;
  score: number;
  /** Liczba kandydatów maski i indeks wybranego. */
  candidates: number;
  chosen: number;
  ms: number;
  /** Wynik nieaktualny (wyprzedziło go nowsze żądanie). */
  stale?: boolean;
}

/** Opis jednej pozycji wejścia/wyjścia sesji ONNX (do ekranu diagnostycznego). */
export interface IoReport {
  role: string;
  /** Nazwa oczekiwana z model.json. */
  expected: string;
  found: boolean;
  /** Podpowiedź automatycznego dopasowania (po podciągu), gdy nie znaleziono. */
  suggestion?: string;
  dims?: string;
}

export interface SessionReport {
  session: 'encoder' | 'decoder';
  file: string;
  loadMs: number;
  provider: string;
  inputNames: string[];
  outputNames: string[];
  inputShapes: Record<string, string>;
  outputShapes: Record<string, string>;
  io: IoReport[];
  /** Pierwsze, czytelne wyjaśnienie niezgodności (po polsku). */
  problems: string[];
}

export interface AdapterInfo {
  backend: 'webgpu' | 'wasm';
  reports: SessionReport[];
  ortVersion?: string;
}

/** Pliki modelu przekazywane do wątku roboczego (bufory są przenoszone). */
export interface ModelFiles {
  encoder: ArrayBuffer;
  /** Nazwa, z której pochodzi bufor kodera (do raportu). */
  encoderName: string;
  encoderFallback?: { buf: ArrayBuffer; name: string } | null;
  decoder: ArrayBuffer;
}

export interface SamAdapter {
  readonly id: string;
  readonly backend: 'webgpu' | 'wasm';
  /** Wczytuje sesje; zgłasza czytelny błąd, gdy brakuje plików. */
  init(onProgress: (s: string, frac?: number) => void): Promise<void>;
  /**
   * Liczy embedding. `rgba` to obraz już dopasowany do wejścia modelu (kwadrat `inputSize`×`inputSize`, dla `letterbox` z
   * dopełnieniem), `docW`×`docH` to rozmiar dokumentu. Wynik jest pamiętany pod `key`.
   */
  encode(key: string, rgba: Uint8ClampedArray, docW: number, docH: number): Promise<{ ms: number }>;
  /** Dekoduje maskę dla promptów na ostatnio zakodowanym obrazie. */
  segment(key: string, req: SegmentRequest): Promise<SegmentResult>;
  info(): AdapterInfo;
  /** Zwalnia embedding (sesje zostają). */
  releaseEncoded?(): void;
  dispose(): void;
}
