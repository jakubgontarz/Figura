/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Kodowanie obrazów do PNG w osobnym wątku (patrz PngEncode.ts). Gdy wątku nie da się uruchomić, kodujemy przez
 * `canvas.toBlob` (większy plik, ale zawsze działa).
 */

let worker: Worker | null | undefined;
let seq = 0;
const waiting = new Map<number, { ok: (b: Uint8Array) => void; fail: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    const w = new Worker(new URL('./PngWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent) => {
      const r = e.data as { id: number; png?: Uint8Array; error?: string };
      const cb = waiting.get(r.id);
      if (!cb) return;
      waiting.delete(r.id);
      if (r.png) cb.ok(r.png);
      else cb.fail(new Error(r.error ?? 'PNG'));
    };
    w.onerror = () => {
      worker = null;
      for (const cb of waiting.values()) cb.fail(new Error('Wątek PNG przestał działać'));
      waiting.clear();
    };
    worker = w;
  } catch {
    worker = null;
  }
  return worker;
}

const viaBlob = (c: HTMLCanvasElement): Promise<Uint8Array> =>
  new Promise((resolve, reject) => c.toBlob((b) => (b ? b.arrayBuffer().then((x) => resolve(new Uint8Array(x)), reject) : reject(new Error('toBlob'))), 'image/png'));

/** PNG z płótna: dobrze skompresowany (wątek), a w razie kłopotów zwykły z przeglądarki. */
export async function canvasToPngBytes(c: HTMLCanvasElement): Promise<Uint8Array> {
  const w = getWorker();
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!w || !ctx || typeof CompressionStream === 'undefined') return viaBlob(c);
  try {
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const id = ++seq;
    return await new Promise<Uint8Array>((ok, fail) => {
      waiting.set(id, { ok, fail });
      w.postMessage({ id, width: img.width, height: img.height, buffer: img.data.buffer }, [img.data.buffer]);
    });
  } catch {
    return viaBlob(c);
  }
}
