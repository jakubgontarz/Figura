/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Kodowanie PNG z doborem filtra dla każdego wiersza (jak optymalizatory PNG). Przeglądarkowe `canvas.toDataURL` / `toBlob`
 * używa jednego filtra i słabej kompresji, więc obrazy w plikach .ryc wychodzą nawet kilka razy większe. Ten kod działa w
 * osobnym wątku (`PngWorker.ts`), żeby zapis dużego dokumentu nie blokował interfejsu.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf: Uint8Array, start = 0, end = buf.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Filtruje piksele RGBA (4 bajty/piksel) wiersz po wierszu: dla każdego wiersza wybiera filtr o najmniejszej sumie bezwzględnych wartości. */
export function filterRows(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const bpp = 4;
  const stride = width * bpp;
  const out = new Uint8Array((stride + 1) * height);
  const cand = [new Uint8Array(stride), new Uint8Array(stride), new Uint8Array(stride), new Uint8Array(stride), new Uint8Array(stride)];
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    const prev = row - stride; // poprzedni wiersz (dla y=0 traktowany jako zera)
    let best = 0;
    let bestScore = Infinity;
    for (let f = 0; f < 5; f++) {
      const c = cand[f];
      let score = 0;
      for (let i = 0; i < stride; i++) {
        const x = rgba[row + i];
        const a = i >= bpp ? rgba[row + i - bpp] : 0;
        const b = y > 0 ? rgba[prev + i] : 0;
        let v: number;
        switch (f) {
          case 0:
            v = x;
            break;
          case 1:
            v = (x - a) & 255;
            break;
          case 2:
            v = (x - b) & 255;
            break;
          case 3:
            v = (x - ((a + b) >> 1)) & 255;
            break;
          default: {
            const cc = y > 0 && i >= bpp ? rgba[prev + i - bpp] : 0;
            const pa = Math.abs(b - cc);
            const pb = Math.abs(a - cc);
            const pc = Math.abs(a + b - 2 * cc);
            const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : cc;
            v = (x - pr) & 255;
          }
        }
        c[i] = v;
        score += v < 128 ? v : 256 - v;
      }
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
      if (score === 0) break;
    }
    const o = y * (stride + 1);
    out[o] = best;
    out.set(cand[best], o + 1);
  }
  return out;
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Koduje RGBA (nieprzemnożone) do pliku PNG. */
export async function encodePngRgba(rgba: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const z = await deflate(filterRows(rgba, width, height));
  const out = new Uint8Array(8 + 25 + 12 + z.length + 12);
  const dv = new DataView(out.buffer);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  let p = 8;
  const chunk = (type: string, body: Uint8Array) => {
    dv.setUint32(p, body.length);
    for (let i = 0; i < 4; i++) out[p + 4 + i] = type.charCodeAt(i);
    out.set(body, p + 8);
    dv.setUint32(p + 8 + body.length, crc32(out, p + 4, p + 8 + body.length));
    p += 12 + body.length;
  };
  const ihdr = new Uint8Array(13);
  const hv = new DataView(ihdr.buffer);
  hv.setUint32(0, width);
  hv.setUint32(4, height);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8 bitów, RGBA, bez przeplotu
  chunk('IHDR', ihdr);
  chunk('IDAT', z);
  chunk('IEND', new Uint8Array(0));
  return out;
}
