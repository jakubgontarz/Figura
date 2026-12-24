/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ModelConfig, ModelFamily, ResizeMode } from './types.ts';

/**
 * Wczytanie i walidacja `model.json` (konfiguracja jednego modelu). Wszystko, co zależy od konkretnego eksportu ONNX,
 * jest w tym pliku, a nie w kodzie. Błędy mają polskie, konkretne komunikaty (pokazywane przy modelu na liście).
 */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isTriple = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every(isNum);

/** Nazwy pliku, z których można czytać: tylko nazwa w folderze modelu, bez ścieżek i `..`. */
export const isSafeFileName = (n: string): boolean => /^[^\\/:*?"<>|]+$/.test(n) && n !== '.' && n !== '..' && !n.includes('..');

const DEFAULT_TENSORS_SAM2: ModelConfig['tensors'] = {
  encoderIn: 'image',
  encoderOut: ['image_embed', 'high_res_feats_0', 'high_res_feats_1'],
  decoderIn: {
    embed: 'image_embed',
    feats0: 'high_res_feats_0',
    feats1: 'high_res_feats_1',
    pointCoords: 'point_coords',
    pointLabels: 'point_labels',
    maskInput: 'mask_input',
    hasMaskInput: 'has_mask_input',
  },
  decoderOut: { masks: 'masks', scores: 'iou_predictions' },
};

const DEFAULT_TENSORS_SAM1: ModelConfig['tensors'] = {
  encoderIn: 'input_image',
  encoderOut: ['image_embeddings'],
  decoderIn: {
    embed: 'image_embeddings',
    pointCoords: 'point_coords',
    pointLabels: 'point_labels',
    maskInput: 'mask_input',
    hasMaskInput: 'has_mask_input',
    origSize: 'orig_im_size',
  },
  decoderOut: { masks: 'masks', scores: 'iou_predictions' },
};

/**
 * Parsuje i waliduje konfigurację. `fallbackId` (nazwa podfolderu) jest używane, gdy w pliku brak `id`.
 * Rzuca `Error` z polskim komunikatem przy błędzie.
 */
export function parseModelConfig(raw: unknown, fallbackId: string): ModelConfig {
  if (!isObj(raw)) throw new Error('model.json musi być obiektem JSON');
  const family = raw.family;
  if (family !== 'sam1' && family !== 'sam2') throw new Error('pole "family" musi mieć wartość "sam1" albo "sam2"');
  const fam = family as ModelFamily;
  const id = isStr(raw.id) ? raw.id : fallbackId;
  if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error(`niedozwolone znaki w identyfikatorze "${id}" (litery, cyfry, . _ -)`);

  const inputSize = raw.inputSize === undefined ? 1024 : raw.inputSize;
  if (!isNum(inputSize) || inputSize < 64 || inputSize > 4096 || Math.round(inputSize) !== inputSize) throw new Error('"inputSize" musi być liczbą całkowitą 64..4096');

  const resizeRaw = raw.resize === undefined ? (fam === 'sam1' ? 'letterbox' : 'squash') : raw.resize;
  if (resizeRaw !== 'squash' && resizeRaw !== 'letterbox') throw new Error('"resize" musi być "squash" albo "letterbox"');

  const encRaw = raw.encoder;
  const decRaw = raw.decoder;
  if (!isObj(encRaw) || !isStr(encRaw.file)) throw new Error('brak pola encoder.file');
  if (!isObj(decRaw) || !isStr(decRaw.file)) throw new Error('brak pola decoder.file');
  const encoderFile = isObj(encRaw) && isStr(encRaw.file) ? encRaw.file : '';
  const decoderFile = isObj(decRaw) && isStr(decRaw.file) ? decRaw.file : '';
  const fallbackFile = isObj(encRaw) && isStr(encRaw.fallbackFile) ? encRaw.fallbackFile : undefined;
  for (const n of [encoderFile, decoderFile, fallbackFile]) {
    if (n && !isSafeFileName(n)) throw new Error(`niedozwolona nazwa pliku "${n}" (tylko nazwa pliku w folderze modelu)`);
  }

  const defNorm = fam === 'sam1' ? { mean: [123.675, 116.28, 103.53] as [number, number, number], std: [58.395, 57.12, 57.375] as [number, number, number], scale: 1 } : { mean: [0.485, 0.456, 0.406] as [number, number, number], std: [0.229, 0.224, 0.225] as [number, number, number], scale: 255 };
  let normalize = defNorm;
  if (raw.normalize !== undefined) {
    const n = raw.normalize;
    if (!isObj(n) || !isTriple(n.mean) || !isTriple(n.std) || !isNum(n.scale) || n.scale <= 0) throw new Error('"normalize" musi mieć mean[3], std[3] i scale > 0');
    if (n.std.some((s) => s === 0)) throw new Error('"normalize.std" nie może zawierać zera');
    normalize = { mean: n.mean, std: n.std, scale: n.scale };
  }

  const def = fam === 'sam1' ? DEFAULT_TENSORS_SAM1 : DEFAULT_TENSORS_SAM2;
  let tensors = def;
  if (raw.tensors !== undefined) {
    const t = raw.tensors;
    if (!isObj(t)) throw new Error('"tensors" musi być obiektem');
    const din = isObj(t.decoderIn) ? t.decoderIn : {};
    const dout = isObj(t.decoderOut) ? t.decoderOut : {};
    const str = (v: unknown, d: string) => (isStr(v) ? v : d);
    const opt = (v: unknown, d: string | undefined) => (isStr(v) ? v : d);
    const encOut = Array.isArray(t.encoderOut) && t.encoderOut.every(isStr) && t.encoderOut.length > 0 ? (t.encoderOut as string[]) : def.encoderOut;
    tensors = {
      encoderIn: str(t.encoderIn, def.encoderIn),
      encoderOut: encOut,
      decoderIn: {
        embed: str(din.embed, def.decoderIn.embed),
        feats0: opt(din.feats0, def.decoderIn.feats0),
        feats1: opt(din.feats1, def.decoderIn.feats1),
        pointCoords: str(din.pointCoords, def.decoderIn.pointCoords),
        pointLabels: str(din.pointLabels, def.decoderIn.pointLabels),
        maskInput: str(din.maskInput, def.decoderIn.maskInput),
        hasMaskInput: str(din.hasMaskInput, def.decoderIn.hasMaskInput),
        origSize: opt(din.origSize, def.decoderIn.origSize),
      },
      decoderOut: { masks: str(dout.masks, def.decoderOut.masks), scores: str(dout.scores, def.decoderOut.scores) },
    };
  }

  const lowResSize = raw.lowResSize === undefined ? 256 : raw.lowResSize;
  if (!isNum(lowResSize) || lowResSize < 16 || lowResSize > 2048 || Math.round(lowResSize) !== lowResSize) throw new Error('"lowResSize" musi być liczbą całkowitą 16..2048');
  const maskThreshold = raw.maskThreshold === undefined ? 0 : raw.maskThreshold;
  if (!isNum(maskThreshold)) throw new Error('"maskThreshold" musi być liczbą');

  let providers: ModelConfig['providers'];
  if (raw.providers !== undefined) {
    if (!Array.isArray(raw.providers) || raw.providers.some((p) => p !== 'webgpu' && p !== 'wasm')) throw new Error('"providers" może zawierać tylko "webgpu" i "wasm"');
    providers = raw.providers as ('webgpu' | 'wasm')[];
  }
  const go = raw.encoderGraphOptimization;
  if (go !== undefined && go !== 'disabled' && go !== 'basic' && go !== 'extended' && go !== 'all') throw new Error('"encoderGraphOptimization" musi być: disabled, basic, extended albo all');

  return {
    id,
    title: isStr(raw.title) ? raw.title : id,
    family: fam,
    encoder: { file: encoderFile, fallbackFile },
    decoder: { file: decoderFile },
    inputSize,
    resize: resizeRaw as ResizeMode,
    normalize,
    tensors,
    maskThreshold,
    lowResSize,
    useMaskFeedback: raw.useMaskFeedback === true,
    padPoint: raw.padPoint === undefined ? fam === 'sam1' : raw.padPoint === true,
    providers,
    encoderGraphOptimization: go as ModelConfig['encoderGraphOptimization'],
  };
}

/** Parsuje tekst `model.json`; błędy składni zamienia na czytelny komunikat. */
export function parseModelConfigText(text: string, fallbackId: string): ModelConfig {
  let raw: unknown;
  try {
    // dopuszczamy komentarze // i /* */ (jak w przykładach w dokumentacji), ale nie ruszamy ciągów znaków
    raw = JSON.parse(stripJsonComments(text.replace(/^﻿/, '')));
  } catch (e) {
    throw new Error(`model.json nie jest poprawnym plikiem JSON (${(e as Error).message})`);
  }
  return parseModelConfig(raw, fallbackId);
}

/** Usuwa komentarze `//` i `/* *​/` poza ciągami znaków (JSONC). */
export function stripJsonComments(src: string): string {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"') {
      let j = i + 1;
      while (j < n && src[j] !== '"') j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
    } else if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
    } else if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** Pliki, które model musi mieć w folderze. */
export function requiredFiles(c: ModelConfig): string[] {
  return [c.encoder.file, c.decoder.file];
}
