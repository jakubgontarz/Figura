/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { modelManager } from './ModelManager.ts';
import type { ModelEntry } from './modelSources.ts';
import { SamCore, type FromWorker, type ToWorker } from './samCore.ts';
import type { AdapterInfo, ModelConfig, SegmentRequest, SegmentResult } from './types.ts';

export type ClientState = 'idle' | 'loading' | 'ready' | 'error';

/** Adres katalogu z plikami onnxruntime-web (public/ort/), absolutny: wątek roboczy nie zna adresu dokumentu. */
export function ortBaseUrl(): string {
  return new URL(import.meta.env.BASE_URL + 'ort/', document.baseURI).href;
}

/**
 * Interfejs wątku roboczego po stronie głównego wątku. Jedno zadanie danego rodzaju naraz: nowsze żądanie `segment`
 * wypiera starsze (starsze kończą się wynikiem `stale`). Gdy `Worker` jest niedostępny (albo się wysypie), te same
 * obliczenia wykonuje `SamCore` w głównym wątku.
 */
export class SamClient {
  /** Podmiana fabryki wątku (testy), jak `FillClient.workerFactory`. */
  public static workerFactory: (() => Worker) | null = null;

  private worker: Worker | null = null;
  private core: SamCore | null = null;
  private seq = 0;
  private waiting = new Map<number, (m: FromWorker) => void>();
  private progressCb = new Map<number, (text: string, frac?: number) => void>();

  public state: ClientState = 'idle';
  public error: string | null = null;
  /** Ostatni błąd obliczeń (kodowanie/dekodowanie): sesja zostaje, a komunikat trafia do paska opcji. */
  public runError: string | null = null;
  public info: AdapterInfo | null = null;
  public modelId: string | null = null;
  public config: ModelConfig | null = null;
  /** Liczniki (diagnostyka i testy). */
  public encodeCount = 0;
  public segmentCount = 0;
  public lastEncodeMs = 0;
  /** Klucz ostatnio zakodowanego obrazu (embedding w wątku). */
  public encodedKey: string | null = null;
  private encoding: Promise<unknown> | null = null;

  public onChange: (() => void) | null = null;

  /** Czy obliczenia idą w osobnym wątku. */
  public get threaded(): boolean {
    this.ensure();
    return this.worker !== null;
  }

  private ensure(): void {
    if (this.worker || this.core) return;
    try {
      const w = SamClient.workerFactory ? SamClient.workerFactory() : new Worker(new URL('./SamWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent) => this.onMessage(e.data as FromWorker);
      w.onerror = () => {
        // wątek się wysypał: dalej liczymy lokalnie, oczekujące zadania kończymy jako nieaktualne
        this.worker = null;
        this.core = this.makeCore();
        this.encodedKey = null;
        for (const [id, cb] of this.waiting) cb({ t: 'segmented', id, result: null, stale: true });
        this.waiting.clear();
        if (this.state === 'ready') this.setState('error', 'Wątek roboczy przerwał pracę. Wczytaj model ponownie.');
      };
      this.worker = w;
    } catch {
      this.core = this.makeCore();
    }
  }

  private makeCore(): SamCore {
    return new SamCore((m) => queueMicrotask(() => this.onMessage(m)));
  }

  private onMessage(m: FromWorker): void {
    if (m.t === 'progress') {
      this.progressCb.get(m.id)?.(m.text, m.frac);
      return;
    }
    const cb = this.waiting.get(m.id);
    if (cb) {
      this.waiting.delete(m.id);
      cb(m);
    }
  }

  private setState(s: ClientState, err: string | null = null): void {
    this.state = s;
    this.error = err;
    this.onChange?.();
  }

  private send<R extends FromWorker>(m: ToWorker & { id: number }, transfer: Transferable[] = []): Promise<R> {
    this.ensure();
    return new Promise((resolve) => {
      this.waiting.set(m.id, resolve as (x: FromWorker) => void);
      if (this.worker) this.worker.postMessage(m, transfer);
      else this.core!.handle(m);
    });
  }

  /**
   * Wczytuje model: pliki czyta główny wątek (tam jest API Tauri i IndexedDB), a sesje powstają w wątku roboczym.
   * Przy błędzie kodera próbuje pliku zapasowego (`encoder.fallbackFile`).
   */
  public async load(entry: ModelEntry, onProgress: (text: string, frac?: number) => void = () => {}): Promise<boolean> {
    this.unload();
    this.runError = null;
    this.setState('loading');
    this.modelId = entry.id;
    this.config = entry.config;
    let tryFallback = false;
    let lastMsg = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      let files = null;
      try {
        files = await modelManager.loadFiles(entry, onProgress, tryFallback);
      } catch (e) {
        lastMsg = `Nie udało się wczytać plików modelu: ${(e as Error)?.message ?? e}`;
        break;
      }
      const id = ++this.seq;
      this.progressCb.set(id, onProgress);
      const tr: Transferable[] = files ? [files.encoder, files.decoder] : [];
      const r = await this.send<Extract<FromWorker, { t: 'ready' | 'error' }>>({ t: 'init', id, config: entry.config, files, ortBase: ortBaseUrl() }, tr);
      this.progressCb.delete(id);
      if (r.t === 'ready') {
        this.info = r.info;
        this.setState('ready');
        return true;
      }
      lastMsg = r.t === 'error' ? r.message : 'Nieznany błąd';
      if (r.t === 'error') this.info = r.info ?? this.info;
      if (!tryFallback && files && modelManager.hasFallback(entry, files.encoderName)) {
        tryFallback = true;
        continue;
      }
      break;
    }
    this.setState('error', lastMsg);
    return false;
  }

  /** Zwalnia tylko embedding (sesje modelu zostają). */
  public releaseEmbedding(): void {
    this.encodedKey = null;
    this.encoding = null;
    if (this.state !== 'ready') return;
    if (this.worker) this.worker.postMessage({ t: 'release' } satisfies ToWorker);
    else this.core?.handle({ t: 'release' });
  }

  /** Zwalnia model, embedding i sesje. */
  public unload(): void {
    if (this.worker) this.worker.postMessage({ t: 'dispose' } satisfies ToWorker);
    else this.core?.handle({ t: 'dispose' });
    this.encodedKey = null;
    this.encoding = null;
    this.info = null;
    this.modelId = null;
    this.config = null;
    if (this.state !== 'idle') this.setState('idle');
  }

  public dispose(): void {
    this.unload();
    this.worker?.terminate();
    this.worker = null;
    this.core = null;
  }

  /** Koduje obraz (embedding zostaje w wątku roboczym). `rgba` jest przenoszony (nie używaj go po wywołaniu). */
  public async encode(key: string, rgba: Uint8ClampedArray, w: number, h: number): Promise<{ ok: boolean; ms: number }> {
    if (this.state !== 'ready') return { ok: false, ms: 0 };
    const id = ++this.seq;
    this.encodeCount++;
    this.encodedKey = null;
    const p = this.send<Extract<FromWorker, { t: 'encoded' | 'error' }>>({ t: 'encode', id, key, w, h, buf: rgba.buffer as ArrayBuffer }, [rgba.buffer as ArrayBuffer]);
    this.encoding = p;
    const r = await p;
    if (r.t === 'error') {
      if (this.encoding === p) this.encoding = null;
      this.runError = `Analiza obrazu nie powiodła się: ${r.message}`;
      this.onChange?.();
      return { ok: false, ms: 0 };
    }
    if (r.stale) return { ok: false, ms: 0 };
    this.runError = null;
    if (this.encoding === p) {
      this.encodedKey = key;
      this.lastEncodeMs = r.ms;
      this.encoding = null;
    }
    this.onChange?.();
    return { ok: true, ms: r.ms };
  }

  /** Czy trwa kodowanie. */
  public get isEncoding(): boolean {
    return this.encoding !== null;
  }

  /** Dekoduje maskę. Zwraca null dla wyniku nieaktualnego (wyprzedzonego przez nowsze żądanie). */
  public async segment(key: string, req: SegmentRequest): Promise<SegmentResult | null> {
    if (this.state !== 'ready') return null;
    const id = ++this.seq;
    this.segmentCount++;
    const r = await this.send<Extract<FromWorker, { t: 'segmented' | 'error' }>>({ t: 'segment', id, key, req });
    if (r.t === 'error') {
      this.runError = `Błąd obliczeń modelu: ${r.message}`;
      this.onChange?.();
      return null;
    }
    if (r.stale || !r.result) return null;
    this.runError = null;
    return r.result;
  }
}
