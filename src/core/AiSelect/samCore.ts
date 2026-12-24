/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SamOnnxAdapter } from './samAdapter.ts';
import type { AdapterInfo, ModelConfig, ModelFiles, SamAdapter, SegmentRequest, SegmentResult } from './types.ts';

/**
 * Logika wątku roboczego modeli (bez zależności od `self`), żeby ten sam kod mógł działać w `Worker` i, awaryjnie, w
 * głównym wątku. Przetwarza jedno zadanie naraz; w kolejce mieszczą się najwyżej: jedno kodowanie, jedno żądanie sesji
 * i jeden podgląd (nowsze zastępują starsze, a zastąpione są zgłaszane jako nieaktualne). Kolejność: kodowanie, sesja, podgląd.
 */

export type ToWorker =
  | { t: 'init'; id: number; config: ModelConfig; files: ModelFiles | null; ortBase: string }
  | { t: 'encode'; id: number; key: string; w: number; h: number; buf: ArrayBuffer }
  | { t: 'segment'; id: number; key: string; req: SegmentRequest }
  | { t: 'release' }
  | { t: 'dispose' };

export type FromWorker =
  | { t: 'progress'; id: number; text: string; frac?: number }
  | { t: 'ready'; id: number; info: AdapterInfo }
  | { t: 'error'; id: number; message: string; info?: AdapterInfo }
  | { t: 'encoded'; id: number; ms: number; stale?: boolean }
  | { t: 'segmented'; id: number; result: SegmentResult | null; stale?: boolean };

type Post = (m: FromWorker, transfer?: Transferable[]) => void;

interface OrtLoaded {
  mod: typeof import('onnxruntime-web');
  base: string;
}
let ortCache: OrtLoaded | null = null;

/** Ładuje onnxruntime-web z plików aplikacji (public/ort/): bez sieci, bez CDN. */
async function loadOrt(base: string): Promise<typeof import('onnxruntime-web')> {
  if (ortCache && ortCache.base === base) return ortCache.mod;
  const mod = (await import(/* @vite-ignore */ base + 'ort.webgpu.min.mjs')) as typeof import('onnxruntime-web');
  const env = mod.env as unknown as { wasm: { wasmPaths: string; numThreads: number; proxy?: boolean } };
  env.wasm.wasmPaths = base;
  const hc = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 1 : 1;
  env.wasm.numThreads = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated ? Math.max(1, Math.min(4, hc)) : 1;
  ortCache = { mod, base };
  return mod;
}

export class SamCore {
  private adapter: SamAdapter | null = null;
  private config: ModelConfig | null = null;
  private encodedKey: string | null = null;
  private pEncode: Extract<ToWorker, { t: 'encode' }> | null = null;
  private pSession: Extract<ToWorker, { t: 'segment' }> | null = null;
  private pPreview: Extract<ToWorker, { t: 'segment' }> | null = null;
  private running = false;
  private epoch = 0;

  constructor(private readonly post: Post) {}

  handle(m: ToWorker): void {
    switch (m.t) {
      case 'init':
        void this.init(m);
        break;
      case 'encode':
        if (this.pEncode) this.post({ t: 'encoded', id: this.pEncode.id, ms: 0, stale: true });
        this.pEncode = m;
        this.pump();
        break;
      case 'segment': {
        const slot = m.req.kind === 'preview' ? 'pPreview' : 'pSession';
        const old = this[slot];
        if (old) this.post({ t: 'segmented', id: old.id, result: null, stale: true });
        this[slot] = m;
        this.pump();
        break;
      }
      case 'release':
        this.epoch++;
        this.drop();
        this.encodedKey = null;
        this.adapter?.releaseEncoded?.();
        break;
      case 'dispose':
        this.epoch++;
        this.drop();
        this.adapter?.dispose();
        this.adapter = null;
        this.encodedKey = null;
        break;
    }
  }

  private drop(): void {
    if (this.pEncode) this.post({ t: 'encoded', id: this.pEncode.id, ms: 0, stale: true });
    for (const p of [this.pSession, this.pPreview]) if (p) this.post({ t: 'segmented', id: p.id, result: null, stale: true });
    this.pEncode = this.pSession = this.pPreview = null;
  }

  private async init(m: Extract<ToWorker, { t: 'init' }>): Promise<void> {
    this.epoch++;
    this.drop();
    this.adapter?.dispose();
    this.adapter = null;
    this.encodedKey = null;
    let ad: SamAdapter | null = null;
    try {
      const cfg = m.config;
      if (!m.files) throw new Error('Brak plików modelu');
      this.post({ t: 'progress', id: m.id, text: 'Ładowanie środowiska ONNX…', frac: 0.02 });
      const ort = await loadOrt(m.ortBase);
      ad = new SamOnnxAdapter(ort, cfg, m.files);
      await ad.init((text, frac) => this.post({ t: 'progress', id: m.id, text, frac }));
      this.adapter = ad;
      this.config = cfg;
      this.post({ t: 'ready', id: m.id, info: ad.info() });
    } catch (e) {
      const info = ad?.info();
      ad?.dispose();
      this.post({ t: 'error', id: m.id, message: e instanceof Error ? e.message : String(e), info });
    }
  }

  private pump(): void {
    if (this.running) return;
    this.running = true;
    void (async () => {
      try {
        while (this.pEncode || this.pSession || this.pPreview) {
          const epoch = this.epoch;
          if (this.pEncode) {
            const m = this.pEncode;
            this.pEncode = null;
            if (!this.adapter) {
              this.post({ t: 'error', id: m.id, message: 'Model nie jest wczytany' });
              continue;
            }
            try {
              const r = await this.adapter.encode(m.key, new Uint8ClampedArray(m.buf), m.w, m.h);
              if (epoch === this.epoch) this.encodedKey = m.key;
              this.post({ t: 'encoded', id: m.id, ms: r.ms });
            } catch (e) {
              this.encodedKey = null;
              this.post({ t: 'error', id: m.id, message: e instanceof Error ? e.message : String(e) });
            }
            continue;
          }
          const m = this.pSession ?? this.pPreview!;
          if (this.pSession) this.pSession = null;
          else this.pPreview = null;
          if (!this.adapter || this.encodedKey !== m.key) {
            // obraz zmienił się (albo nie jest zakodowany): wynik nieaktualny
            this.post({ t: 'segmented', id: m.id, result: null, stale: true });
            continue;
          }
          try {
            const r = await this.adapter.segment(m.key, m.req);
            const tr: Transferable[] = [];
            if (r.crop) tr.push(r.crop.data.buffer as ArrayBuffer);
            if (r.geom) for (const poly of r.geom) for (const ring of poly) tr.push(ring.buffer as ArrayBuffer);
            if (r.lowRes) tr.push(r.lowRes.buffer as ArrayBuffer);
            this.post({ t: 'segmented', id: m.id, result: r }, tr);
          } catch (e) {
            this.post({ t: 'error', id: m.id, message: e instanceof Error ? e.message : String(e) });
          }
        }
      } finally {
        this.running = false;
      }
    })();
  }
}
