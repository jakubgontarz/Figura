/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { inpaintRGBA } from './InpaintCore.ts';
import type { InpaintJob } from './InpaintClient.ts';

/**
 * Wątek roboczy narzędzia Łatka: wypełnianie dziury (PatchMatch, patrz InpaintCore.ts) poza głównym wątkiem,
 * żeby interfejs nie zamarzał przy dużych obszarach. Zadania są liczone po kolei; w trakcie raportowany jest postęp,
 * a komunikat `cancel` przerywa bieżące obliczenie.
 */

interface WorkerScope {
  onmessage: ((e: { data: any }) => void) | null;
  postMessage(msg: unknown, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;
const cancelled = new Set<number>();
const queue: InpaintJob[] = [];
let running = false;

function drain(): void {
  if (running) return;
  running = true;
  const job = queue.shift();
  if (!job) {
    running = false;
    return;
  }
  try {
    let lastReport = 0;
    const out = cancelled.has(job.id)
      ? null
      : inpaintRGBA(new Uint8ClampedArray(job.data), job.w, job.h, new Uint8Array(job.mask), {
          effort: job.effort,
          onProgress: (f) => {
            const now = Date.now();
            if (now - lastReport > 120) {
              lastReport = now;
              scope.postMessage({ id: job.id, status: 'progress', fraction: f });
            }
            return cancelled.has(job.id);
          },
        });
    if (out) scope.postMessage({ id: job.id, status: 'ok', data: out.buffer }, [out.buffer as ArrayBuffer]);
    else scope.postMessage({ id: job.id, status: cancelled.has(job.id) ? 'cancelled' : 'empty' });
  } catch (err) {
    scope.postMessage({ id: job.id, status: 'error', message: String(err) });
  }
  cancelled.delete(job.id);
  running = false;
  setTimeout(drain, 0);
}

scope.onmessage = (e) => {
  const m = e.data;
  if (m.t === 'job') {
    queue.push(m.job as InpaintJob);
    setTimeout(drain, 0);
  } else if (m.t === 'cancel') {
    cancelled.add(m.id);
    const i = queue.findIndex((j) => j.id === m.id);
    if (i >= 0) {
      queue.splice(i, 1);
      scope.postMessage({ id: m.id, status: 'cancelled' });
      cancelled.delete(m.id);
    }
  }
};
