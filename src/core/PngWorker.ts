/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { encodePngRgba } from './PngEncode.ts';

/** Wątek kodujący PNG: dostaje `{ id, width, height, buffer }` (RGBA), odsyła `{ id, png }` albo `{ id, error }`. */
self.onmessage = async (e: MessageEvent) => {
  const { id, width, height, buffer } = e.data as { id: number; width: number; height: number; buffer: ArrayBuffer };
  try {
    const png = await encodePngRgba(new Uint8Array(buffer), width, height);
    (self as any).postMessage({ id, png }, [png.buffer]);
  } catch (err: any) {
    (self as any).postMessage({ id, error: String(err?.message ?? err) });
  }
};
