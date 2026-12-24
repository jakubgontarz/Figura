/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { inpaintRGBA } from './InpaintCore.ts';

export interface InpaintJob {
  id: number;
  w: number;
  h: number;
  /** RGBA (nieprzemnożone) wycinka kontekstu */
  data: ArrayBuffer;
  /** 1 = dziura do wypełnienia (w×h) */
  mask: ArrayBuffer;
  effort: number;
}

export type InpaintOutcome =
  | { status: 'ok'; data: Uint8ClampedArray }
  /** brak treści, z której można wypełniać (np. cały wycinek zamalowany) */
  | { status: 'empty' }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

/**
 * Klient wątku roboczego Łatki. Gdy wątek nie może powstać (środowisko bez Worker), to samo liczy się w głównym
 * wątku po oddaniu sterowania pętli zdarzeń (wynik zawsze wraca asynchronicznie).
 */
export class InpaintClient {
  /** Podmiana fabryki wątku (testy) */
  public static workerFactory: (() => Worker) | null = null;

  private worker: Worker | null = null;
  private seq = 0;
  private waiting = new Map<number, { resolve: (r: InpaintOutcome) => void; onProgress?: (f: number) => void }>();
  private localCancel = new Set<number>();

  private ensure(): void {
    if (this.worker) return;
    try {
      const w = InpaintClient.workerFactory
        ? InpaintClient.workerFactory()
        : new Worker(new URL('./InpaintWorker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent) => {
        const m = e.data as { id: number; status: string; fraction?: number; data?: ArrayBuffer; message?: string };
        const cb = this.waiting.get(m.id);
        if (!cb) return;
        if (m.status === 'progress') {
          cb.onProgress?.(m.fraction ?? 0);
          return;
        }
        this.waiting.delete(m.id);
        if (m.status === 'ok') cb.resolve({ status: 'ok', data: new Uint8ClampedArray(m.data!) });
        else if (m.status === 'error') cb.resolve({ status: 'error', message: m.message ?? '' });
        else cb.resolve({ status: m.status === 'cancelled' ? 'cancelled' : 'empty' });
      };
      w.onerror = () => {
        // wątek się wysypał: oczekujące zadania kończymy błędem, kolejne liczone będą lokalnie
        this.worker = null;
        for (const [, cb] of this.waiting) cb.resolve({ status: 'error', message: 'Wątek roboczy Łatki przestał działać' });
        this.waiting.clear();
        localOnly = true;
      };
      this.worker = w;
    } catch {
      localOnly = true;
    }
  }

  public nextId(): number {
    return ++this.seq;
  }

  public cancel(id: number): void {
    if (this.worker) this.worker.postMessage({ t: 'cancel', id });
    else this.localCancel.add(id);
  }

  public run(job: Omit<InpaintJob, 'id'>, onProgress?: (fraction: number) => void): { id: number; result: Promise<InpaintOutcome> } {
    const id = this.nextId();
    const full: InpaintJob = { ...job, id };
    if (!localOnly) this.ensure();
    const result = new Promise<InpaintOutcome>((resolve) => {
      if (this.worker && !localOnly) {
        this.waiting.set(id, { resolve, onProgress });
        this.worker.postMessage({ t: 'job', job: full }, [full.data, full.mask]);
        return;
      }
      setTimeout(() => {
        try {
          const out = this.localCancel.has(id)
            ? null
            : inpaintRGBA(new Uint8ClampedArray(full.data), full.w, full.h, new Uint8Array(full.mask), {
                effort: full.effort,
                onProgress: (f) => {
                  onProgress?.(f);
                  return this.localCancel.has(id);
                },
              });
          if (out) resolve({ status: 'ok', data: out });
          else resolve({ status: this.localCancel.has(id) ? 'cancelled' : 'empty' });
        } catch (err) {
          resolve({ status: 'error', message: String(err) });
        }
        this.localCancel.delete(id);
      }, 0);
    });
    return { id, result };
  }
}

let localOnly = false;

/** Jeden wspólny klient dla wszystkich dokumentów (zadania są liczone po kolei). */
export const inpaintClient = new InpaintClient();
