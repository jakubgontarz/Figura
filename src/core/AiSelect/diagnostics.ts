/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { modelManager } from './ModelManager.ts';
import { cropArea } from './postprocess.ts';
import { makeInputMap, renderModelInput } from './preprocess.ts';
import { samClient } from './AiSelectSession.ts';
import type { SamClient } from './SamClient.ts';
import type { AdapterInfo } from './types.ts';

/** Dane ekranu diagnostycznego „Test modelu”: środowisko, pliki, nazwy tensorów, test na obrazku wzorcowym. */

export interface DiagEnv {
  webgpu: 'dostępne' | 'brak' | 'niedostępne (brak adaptera)';
  gpuAdapter?: string;
  gpuLimits?: Record<string, number>;
  crossOriginIsolated: boolean;
  hardwareConcurrency: number;
  ortVersion?: string;
  userAgent: string;
  threaded: boolean;
}

export interface DiagTest {
  ran: boolean;
  encodeMs?: number;
  decodeMs?: number;
  expectedArea?: number;
  maskArea?: number;
  /** stosunek pola wykrytej maski do oczekiwanego (powinien być ok. 1) */
  ratio?: number;
  ok?: boolean;
  /** podgląd: obrazek i maska (data URL) */
  imageUrl?: string;
  maskUrl?: string;
  error?: string;
}

export interface DiagReport {
  when: string;
  env: DiagEnv;
  modelId: string | null;
  family?: string;
  files: { name: string; mb: number }[];
  info: AdapterInfo | null;
  loadError: string | null;
  test: DiagTest;
}

export async function collectEnv(client: SamClient): Promise<DiagEnv> {
  const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ limits?: Record<string, number>; info?: { vendor?: string; architecture?: string; description?: string } } | null> } };
  let webgpu: DiagEnv['webgpu'] = 'brak';
  let gpuAdapter: string | undefined;
  let gpuLimits: Record<string, number> | undefined;
  if (nav.gpu) {
    try {
      const a = await nav.gpu.requestAdapter();
      if (a) {
        webgpu = 'dostępne';
        const i = a.info;
        gpuAdapter = i ? [i.vendor, i.architecture, i.description].filter(Boolean).join(' ') : undefined;
        const l = a.limits as unknown as Record<string, number> | undefined;
        if (l) {
          gpuLimits = {};
          for (const k of ['maxBufferSize', 'maxStorageBufferBindingSize', 'maxComputeWorkgroupStorageSize', 'maxTextureDimension2D']) if (typeof l[k] === 'number') gpuLimits[k] = l[k];
        }
      } else webgpu = 'niedostępne (brak adaptera)';
    } catch {
      webgpu = 'niedostępne (brak adaptera)';
    }
  }
  return {
    webgpu,
    gpuAdapter,
    gpuLimits,
    crossOriginIsolated: typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated,
    hardwareConcurrency: navigator.hardwareConcurrency || 1,
    ortVersion: client.info?.ortVersion,
    userAgent: navigator.userAgent,
    threaded: client.threaded,
  };
}

/** Obrazek wzorcowy: jasne koło na ciemnym tle, 512×512. */
export function makeTestImage(): { canvas: HTMLCanvasElement; cx: number; cy: number; r: number } {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#202428';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#f2e9c8';
  ctx.beginPath();
  ctx.arc(256, 256, 130, 0, Math.PI * 2);
  ctx.fill();
  return { canvas: cv, cx: 256, cy: 256, r: 130 };
}

/** Wczytuje wybrany model (jeśli trzeba) i robi test na obrazku wzorcowym. */
export async function runDiagnostics(onStep: (s: string) => void = () => {}): Promise<DiagReport> {
  const client = samClient;
  const entry = modelManager.selected();
  const report: DiagReport = {
    when: new Date().toISOString(),
    env: await collectEnv(client),
    modelId: entry?.id ?? null,
    family: entry?.config.family,
    files: entry ? entry.files.map((f) => ({ name: f.name, mb: Math.round((f.size / 1048576) * 10) / 10 })) : [],
    info: null,
    loadError: null,
    test: { ran: false },
  };
  if (!entry) {
    report.loadError = 'Nie wybrano modelu (brak modeli w folderze modeli).';
    return report;
  }
  if (client.state !== 'ready' || client.modelId !== entry.id) {
    onStep('Wczytywanie modelu…');
    const ok = await client.load(entry, (t) => onStep(t));
    if (!ok) report.loadError = client.error;
  }
  report.info = client.info;
  report.env = await collectEnv(client);
  if (client.state !== 'ready') return report;
  try {
    const cfg = client.config!;
    const { canvas, cx, cy, r } = makeTestImage();
    const map = makeInputMap(cfg.resize, cfg.inputSize, canvas.width, canvas.height);
    const rgba = renderModelInput(canvas, map);
    onStep('Kodowanie obrazka testowego…');
    const key = `diag-${Date.now()}`;
    const enc = await client.encode(key, rgba, canvas.width, canvas.height);
    if (!enc.ok) throw new Error(client.runError ?? 'kodowanie nie powiodło się');
    onStep('Dekodowanie…');
    const dec = await client.segment(key, { points: [{ x: cx, y: cy, label: 1 }], box: null, kind: 'session' });
    if (!dec) throw new Error(client.runError ?? 'dekodowanie nie powiodło się');
    const expected = Math.PI * r * r;
    const area = cropArea(dec.crop);
    const ratio = area / expected;
    // podglądy
    const mc = document.createElement('canvas');
    mc.width = canvas.width;
    mc.height = canvas.height;
    const mctx = mc.getContext('2d')!;
    if (dec.crop) {
      const img = mctx.createImageData(dec.crop.w, dec.crop.h);
      for (let i = 0; i < dec.crop.data.length; i++) {
        const v = dec.crop.data[i];
        img.data[i * 4] = v;
        img.data[i * 4 + 1] = v;
        img.data[i * 4 + 2] = v;
        img.data[i * 4 + 3] = 255;
      }
      mctx.fillStyle = '#000';
      mctx.fillRect(0, 0, mc.width, mc.height);
      mctx.putImageData(img, dec.crop.x, dec.crop.y);
    }
    report.test = {
      ran: true,
      encodeMs: Math.round(enc.ms),
      decodeMs: Math.round(dec.ms),
      expectedArea: Math.round(expected),
      maskArea: area,
      ratio: Math.round(ratio * 1000) / 1000,
      ok: ratio > 0.7 && ratio < 1.4,
      imageUrl: canvas.toDataURL('image/png'),
      maskUrl: mc.toDataURL('image/png'),
    };
  } catch (e) {
    report.test = { ran: true, ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  return report;
}

/** Tekst „Raport do wysłania” (JSON bez obrazków). */
export function reportText(r: DiagReport): string {
  const t = { ...r.test, imageUrl: undefined, maskUrl: undefined };
  return JSON.stringify({ ...r, test: t }, null, 2);
}
