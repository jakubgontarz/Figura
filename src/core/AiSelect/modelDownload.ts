/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { settings } from '../Settings.ts';
import { modelManager } from './ModelManager.ts';

/**
 * OPCJONALNE pobieranie modelu na wyraźne życzenie użytkownika (przycisk w Ustawieniach). To jedyne miejsce, w którym
 * narzędzie AI korzysta z sieci; podczas zwykłej pracy program niczego nie pobiera. Adres bazowy jest w Ustawieniach
 * (`aiDownloadBase`), więc można go zmienić bez przebudowy programu. Pliki trafiają do folderu modeli obok gotowego model.json.
 */

export interface DownloadPreset {
  id: string;
  title: string;
  /** Pliki do pobrania względem adresu bazowego. */
  files: string[];
  /** Zawartość model.json zapisywana obok. */
  modelJson: object;
  approxMb: number;
}

export const SAM2_TINY_PRESET: DownloadPreset = {
  id: 'sam2-tiny',
  title: 'SAM 2 Tiny (ONNX)',
  // encoder.onnx tego modelu nie wczytuje się w onnxruntime-web (ShapeInferenceError); autor wskazuje wersję .ort dla WebGPU
  files: ['encoder.with_runtime_opt.ort', 'decoder.onnx'],
  approxMb: 160,
  modelJson: {
    id: 'sam2-tiny',
    title: 'SAM 2 Tiny',
    family: 'sam2',
    encoder: { file: 'encoder.with_runtime_opt.ort' },
    decoder: { file: 'decoder.onnx' },
    inputSize: 1024,
    resize: 'squash',
    normalize: { mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225], scale: 255 },
    maskThreshold: 0.0,
    lowResSize: 256,
    useMaskFeedback: false,
  },
};

/** Pobiera pliki presetu strumieniowo (z postępem) i zapisuje je w źródle modeli. Zwraca komunikat błędu albo null. */
export async function downloadPreset(preset: DownloadPreset, onProgress: (text: string, frac: number) => void): Promise<string | null> {
  const base = settings.get().aiDownloadBase.trim();
  if (!/^https:\/\//i.test(base)) return 'Adres pobierania musi zaczynać się od https://';
  const root = base.endsWith('/') ? base : base + '/';
  const useTauri = modelManager.tauri.available();
  try {
    const total = preset.files.length;
    for (let i = 0; i < total; i++) {
      const name = preset.files[i];
      const r = await fetch(root + name);
      if (!r.ok || !r.body) return `Nie udało się pobrać ${name} (HTTP ${r.status}). Pobierz pliki ręcznie i wrzuć je do folderu modelu.`;
      const len = Number(r.headers.get('content-length') ?? 0);
      const reader = r.body.getReader();
      const chunks: Uint8Array[] = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        onProgress(`Pobieranie ${name}…`, (i + (len ? got / len : 0.5)) / total);
      }
      const all = new Uint8Array(got);
      let o = 0;
      for (const c of chunks) {
        all.set(c, o);
        o += c.length;
      }
      if (useTauri) await modelManager.tauri.writeFile(preset.id, name, all);
      else await modelManager.browser.putFile(preset.id, name, new Blob([all.buffer as ArrayBuffer]));
    }
    const json = new TextEncoder().encode(JSON.stringify(preset.modelJson, null, 2));
    if (useTauri) await modelManager.tauri.writeFile(preset.id, 'model.json', json);
    else await modelManager.browser.putFile(preset.id, 'model.json', new Blob([json]));
    onProgress('Gotowe', 1);
    await modelManager.refresh();
    return null;
  } catch (e) {
    return `Pobieranie nie powiodło się: ${(e as Error)?.message ?? e}. Możesz pobrać pliki ręcznie (patrz docs/MODELE_AI.md).`;
  }
}
