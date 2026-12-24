/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/** Konwersje kolorów z plików Photoshopa (RGB, HSB, CMYK, Lab, skala szarości) do RGB 0..255. */
import type { Color } from 'ag-psd';

export const clamp255 = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

function labToRgb(L: number, a: number, b: number): [number, number, number] {
  // Lab (D50) -> XYZ (D50) -> XYZ (D65, adaptacja Bradforda) -> sRGB
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const f3 = (t: number) => (t * t * t > 0.008856 ? t * t * t : (t - 16 / 116) / 7.787);
  const X = 0.9642 * f3(fx);
  const Y = f3(fy);
  const Z = 0.8249 * f3(fz);
  const x = 0.9555766 * X - 0.0230393 * Y + 0.0631636 * Z;
  const y = -0.0282895 * X + 1.0099416 * Y + 0.0210077 * Z;
  const z = 0.0122982 * X - 0.020483 * Y + 1.3299098 * Z;
  const lin = [3.2404542 * x - 1.5371385 * y - 0.4985314 * z, -0.969266 * x + 1.8760108 * y + 0.041556 * z, 0.0556434 * x - 0.2040259 * y + 1.0572252 * z];
  const g = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(Math.max(c, 0), 1 / 2.4) - 0.055);
  return [clamp255(g(lin[0]) * 255), clamp255(g(lin[1]) * 255), clamp255(g(lin[2]) * 255)];
}

/** Dowolny kolor z pliku PSD jako RGB 0..255. */
export function colorToRgb(c: Color | undefined): { r: number; g: number; b: number } {
  const o = (c ?? {}) as Record<string, number>;
  if ('r' in o) return { r: clamp255(o.r), g: clamp255(o.g), b: clamp255(o.b) };
  if ('fr' in o) return { r: clamp255(o.fr * 255), g: clamp255(o.fg * 255), b: clamp255(o.fb * 255) };
  if ('h' in o) {
    const h = ((o.h % 1) + 1) % 1;
    const s = o.s;
    const v = o.b;
    const i = Math.floor(h * 6);
    const f = h * 6 - i;
    const p = v * (1 - s);
    const q = v * (1 - f * s);
    const t = v * (1 - (1 - f) * s);
    const m = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
    return { r: clamp255(m[0] * 255), g: clamp255(m[1] * 255), b: clamp255(m[2] * 255) };
  }
  if ('c' in o) {
    const k = 1 - o.k / 255;
    return { r: clamp255(255 * (1 - o.c / 255) * k), g: clamp255(255 * (1 - o.m / 255) * k), b: clamp255(255 * (1 - o.y / 255) * k) };
  }
  if ('l' in o) {
    const [r, g, b] = labToRgb(o.l * 100, o.a * 128, o.b * 128);
    return { r, g, b };
  }
  if ('k' in o) return { r: clamp255(o.k), g: clamp255(o.k), b: clamp255(o.k) };
  return { r: 0, g: 0, b: 0 };
}

export function colorToHex(c: Color | undefined): string {
  const { r, g, b } = colorToRgb(c);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

