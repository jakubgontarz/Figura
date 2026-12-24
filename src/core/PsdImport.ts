/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Import plików Adobe Photoshop (.psd, .psb).
 *
 * Plik jest czytany biblioteką `ag-psd` (ładowaną dopiero przy imporcie), a wynik zamieniany na ten sam tekst projektu .ryc,
 * który czyta `loadFromFigFile` (jak przy imporcie Paint.NET). Photoshop ma wiele rzeczy, których Figura nie ma, więc każda
 * dostaje najbliższy odpowiednik; to, czego nie da się odwzorować, trafia na listę uwag zwracaną wołającemu.
 *
 * Odpowiedniki (pełna tabela jest w dokumentacji programu):
 *  - warstwy rastrowe, kształtowe, wypełnień i obiekty inteligentne  -> warstwy rastrowe (piksele zapisane w pliku PSD)
 *  - warstwy tekstowe                                                -> obiekty tekstowe (edytowalne), a gdy się nie da: piksele
 *  - grupy                                                           -> grupy (zagnieżdżone są spłaszczane do grupy głównej)
 *  - maski warstw i grup (także wektorowe)                           -> maski rastrowe (gęstość i wtopienie wliczone)
 *  - warstwy dopasowania                                             -> warstwy korekcji z korekcjami Figury
 *  - style warstwy (cień, poświata, obrys, fazowanie, satyna, nakładki) -> stylizacje warstwy
 *  - maski przycinające                                              -> przycięcie pikseli do kanału alfa warstwy bazowej
 *  - tryby mieszania                                                 -> 12 trybów Figury (reszta: najbliższy)
 */

import type { Color, Layer as PsdLayer, PixelData, Psd, BlendMode as PsdBlendMode, LayerEffectsInfo, AdjustmentLayer, EffectSolidGradient, EffectNoiseGradient } from 'ag-psd';
import { ChannelMixerRow, Correction, CorrectionType, CorrectionParamsMap, SelectiveColorRange, createCorrection, defaultParams } from './Corrections.ts';
import { LayerStyles, StyleBlend, GradStop, defaultStyles, stylesCount } from './Styles.ts';
import type { SKBlendMode } from './types.ts';
import { shapeToVectors, VecCtx } from './PsdVector.ts';
import { psdTextToVector } from './PsdText.ts';
import { clamp255, colorToHex, colorToRgb } from './PsdColor.ts';

export interface PsdImportResult {
  /** Tekst projektu .ryc */
  json: string;
  /** Rzeczy, których nie dało się wiernie odwzorować (bez powtórzeń) */
  notes: string[];
  layerCount: number;
  width: number;
  height: number;
}

/* ------------------------------------------------------------------ */
/*  Tryby mieszania                                                    */
/* ------------------------------------------------------------------ */

/** [tryb Figury, czy dokładny]. Brak dokładności = najbliższy odpowiednik. */
const BLEND: Record<string, [SKBlendMode, boolean]> = {
  'pass through': ['PassThrough', true],
  normal: ['SrcOver', true],
  dissolve: ['SrcOver', false],
  darken: ['Darken', true],
  multiply: ['Multiply', true],
  'color burn': ['ColorBurn', true],
  'linear burn': ['Multiply', false],
  'darker color': ['Darken', false],
  lighten: ['Lighten', true],
  screen: ['Screen', true],
  'color dodge': ['ColorDodge', true],
  'linear dodge': ['Screen', false],
  'lighter color': ['Lighten', false],
  overlay: ['Overlay', true],
  'soft light': ['SoftLight', true],
  'hard light': ['HardLight', true],
  'vivid light': ['HardLight', false],
  'linear light': ['HardLight', false],
  'pin light': ['HardLight', false],
  'hard mix': ['HardLight', false],
  difference: ['Difference', true],
  exclusion: ['Exclusion', true],
  subtract: ['Difference', false],
  divide: ['ColorDodge', false],
  hue: ['Hue', true],
  saturation: ['Saturation', true],
  color: ['Color', true],
  luminosity: ['Luminosity', true],
};

const BLEND_PL: Record<string, string> = {
  dissolve: 'Rozpuszczanie', 'linear burn': 'Liniowe ściemnianie', 'darker color': 'Ciemniejszy kolor', 'linear dodge': 'Liniowe rozjaśnianie',
  'lighter color': 'Jaśniejszy kolor', 'vivid light': 'Intensywne światło', 'linear light': 'Liniowe światło', 'pin light': 'Punktowe światło',
  'hard mix': 'Mieszanie twarde', subtract: 'Odejmowanie', divide: 'Dzielenie',
};
const BLEND_FIG_PL: Partial<Record<SKBlendMode, string>> = {
  SrcOver: 'Normalny', Multiply: 'Mnożenie', Darken: 'Ciemniejszy', Lighten: 'Jaśniejszy', Screen: 'Ekran', ColorDodge: 'Rozjaśnianie koloru',
  HardLight: 'Ostre światło', SoftLight: 'Łagodne światło', Overlay: 'Nakładka', Difference: 'Różnica',
};

const STYLE_BLEND: Record<string, StyleBlend> = {
  normal: 'normal', multiply: 'multiply', screen: 'screen', overlay: 'overlay', 'soft light': 'softLight', 'hard light': 'hardLight',
  darken: 'darken', lighten: 'lighten', 'color dodge': 'colorDodge', 'color burn': 'colorBurn', difference: 'difference', exclusion: 'exclusion',
  'linear burn': 'multiply', 'darker color': 'darken', 'linear dodge': 'screen', 'lighter color': 'lighten', 'vivid light': 'hardLight',
  'linear light': 'hardLight', 'pin light': 'hardLight', 'hard mix': 'hardLight', subtract: 'difference', divide: 'colorDodge',
  hue: 'softLight', saturation: 'softLight', color: 'overlay', luminosity: 'overlay',
};

/* ------------------------------------------------------------------ */
/*  Kolory i piksele                                                   */
/* ------------------------------------------------------------------ */

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** Wartość składowej z tablicy 8, 16 lub 32-bitowej (zmiennoprzecinkowa: światło liniowe -> sRGB) jako 0..255. */
function makeToByte(data: PixelData['data']): (v: number) => number {
  if (data instanceof Uint16Array) return (v) => (v + 128) / 257;
  if (data instanceof Float32Array) {
    return (v) => {
      const c = v <= 0 ? 0 : v >= 1 ? 1 : v;
      return (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255;
    };
  }
  return (v) => v;
}

/** Układa dane warstwy (RGBA, położenie względem dokumentu) w buforze 8-bitowym o rozmiarze dokumentu. Zwraca null dla pustej warstwy. */
function placeRgba(img: PixelData | undefined, left: number, top: number, W: number, H: number): Uint8ClampedArray | null {
  if (!img || img.width <= 0 || img.height <= 0) return null;
  const out = new Uint8ClampedArray(W * H * 4);
  const src = img.data;
  const direct = src instanceof Uint8ClampedArray || src instanceof Uint8Array;
  const toB = makeToByte(src);
  const x0 = Math.max(0, left);
  const x1 = Math.min(W, left + img.width);
  const y0 = Math.max(0, top);
  const y1 = Math.min(H, top + img.height);
  if (x1 <= x0 || y1 <= y0) return null;
  let any = false;
  for (let y = y0; y < y1; y++) {
    const si = ((y - top) * img.width + (x0 - left)) * 4;
    const di = (y * W + x0) * 4;
    const n = (x1 - x0) * 4;
    if (direct) {
      out.set((src as Uint8ClampedArray).subarray(si, si + n), di);
    } else {
      for (let k = 0; k < n; k++) out[di + k] = k % 4 === 3 ? (src instanceof Float32Array ? clamp255(src[si + k] * 255) : toB(src[si + k])) : toB(src[si + k]);
    }
  }
  for (let i = 3; i < out.length; i += 4) {
    if (out[i] !== 0) {
      any = true;
      break;
    }
  }
  return any ? out : null;
}

/** Maska 0..255 w rozmiarze dokumentu z jednej maski PSD (poza prostokątem maski obowiązuje kolor domyślny). */
function placeMask(m: NonNullable<PsdLayer['mask']>, layer: PsdLayer, W: number, H: number): Uint8Array | null {
  const def = m.defaultColor ?? 255;
  const out = new Uint8Array(W * H);
  out.fill(def);
  const ox = m.positionRelativeToLayer ? layer.left ?? 0 : 0;
  const oy = m.positionRelativeToLayer ? layer.top ?? 0 : 0;
  const left = (m.left ?? 0) + ox;
  const top = (m.top ?? 0) + oy;
  const img = m.imageData;
  if (img && img.width > 0 && img.height > 0) {
    const toB = makeToByte(img.data);
    const x0 = Math.max(0, left);
    const x1 = Math.min(W, left + img.width);
    const y0 = Math.max(0, top);
    const y1 = Math.min(H, top + img.height);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) out[y * W + x] = clamp255(toB(img.data[((y - top) * img.width + (x - left)) * 4]));
    }
  }
  return out;
}

function blurAlpha(mask: Uint8Array, W: number, H: number, radius: number): Uint8Array {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255;
    px[i * 4 + 3] = mask[i];
  }
  ctx.putImageData(new ImageData(px, W, H), 0, 0);
  const c2 = document.createElement('canvas');
  c2.width = W;
  c2.height = H;
  const ctx2 = c2.getContext('2d')!;
  ctx2.filter = `blur(${radius}px)`;
  ctx2.drawImage(c, 0, 0);
  const d = ctx2.getImageData(0, 0, W, H).data;
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = d[i * 4 + 3];
  c.width = c.height = c2.width = c2.height = 0;
  return out;
}

/** Maska warstwy: maska użytkownika razem z maską wektorową (jeśli obie są), z gęstością i wtopieniem. null = brak maski (w pełni widoczna). */
function buildMask(layer: PsdLayer, W: number, H: number, skipVector = false): { data: Uint8Array; disabled: boolean } | null {
  const parts: { m: NonNullable<PsdLayer['mask']>; vec: boolean }[] = [];
  if (layer.mask && !(skipVector && layer.mask.fromVectorData)) parts.push({ m: layer.mask, vec: !!layer.mask.fromVectorData });
  if (layer.realMask && !(skipVector && layer.realMask.fromVectorData)) parts.push({ m: layer.realMask, vec: !!layer.realMask.fromVectorData });
  if (!parts.length) return null;
  let data: Uint8Array | null = null;
  let disabled = true;
  for (const { m, vec } of parts) {
    let d = placeMask(m, layer, W, H);
    if (!d) continue;
    const dens = vec ? m.vectorMaskDensity ?? m.userMaskDensity : m.userMaskDensity;
    const feather = vec ? m.vectorMaskFeather ?? m.userMaskFeather : m.userMaskFeather;
    if (feather && feather > 0.5) d = blurAlpha(d, W, H, feather / 2);
    if (dens !== undefined && dens < 0.999) {
      const k = clamp(dens, 0, 1);
      for (let i = 0; i < d.length; i++) d[i] = Math.round(255 - (255 - d[i]) * k);
    }
    if (!m.disabled) disabled = false;
    if (!data) data = d;
    else for (let i = 0; i < data.length; i++) data[i] = Math.round((data[i] * d[i]) / 255);
  }
  if (!data) return null;
  let allWhite = true;
  for (let i = 0; i < data.length; i++) {
    if (data[i] !== 255) {
      allWhite = false;
      break;
    }
  }
  if (allWhite) return null;
  return { data, disabled };
}

function multiplyMasks(a: Uint8Array | null, b: Uint8Array | null): Uint8Array | null {
  if (!a) return b;
  if (!b) return a;
  const o = new Uint8Array(a.length);
  for (let i = 0; i < o.length; i++) o[i] = Math.round((a[i] * b[i]) / 255);
  return o;
}

/* ------------------------------------------------------------------ */
/*  Kodowanie                                                          */
/* ------------------------------------------------------------------ */

function encodeRgba(rgba: Uint8ClampedArray, w: number, h: number): string {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  const url = c.toDataURL('image/png');
  c.width = c.height = 0;
  return url;
}

/** Maska Figury: biel, której krycie jest wartością maski. */
function encodeMask(mask: Uint8Array, w: number, h: number): string {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < mask.length; i++) {
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255;
    px[i * 4 + 3] = mask[i];
  }
  return encodeRgba(px, w, h);
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/* ------------------------------------------------------------------ */
/*  Warstwy dopasowania -> korekcje                                    */
/* ------------------------------------------------------------------ */

type Ctx = { notes: Set<string>; colorMode: number; globalAngle: number; globalAltitude: number };

function mk<T extends CorrectionType>(type: T, patch: Partial<CorrectionParamsMap[T]>): Correction {
  return createCorrection(type, { ...defaultParams(type), ...patch } as CorrectionParamsMap[T]) as Correction;
}

function curvePoints(pts: { input: number; output: number }[]): { x: number; y: number }[] {
  const p = pts.map((q) => ({ x: clamp255(q.input), y: clamp255(q.output) })).sort((a, b) => a.x - b.x);
  if (!p.length) return [{ x: 0, y: 0 }, { x: 255, y: 255 }];
  if (p[0].x > 0) p.unshift({ x: 0, y: p[0].y });
  if (p[p.length - 1].x < 255) p.push({ x: 255, y: p[p.length - 1].y });
  // powtórzone x niszczą krzywą
  return p.filter((q, i) => i === 0 || q.x > p[i - 1].x);
}

const ADJ_PL: Record<string, string> = {
  'color lookup': 'Wyszukiwanie koloru',
};

/** Korekcje Figury odpowiadające warstwie dopasowania Photoshopa (pusta lista = brak odpowiednika). */
function adjustmentToCorrections(adj: AdjustmentLayer, ctx: Ctx, layerName: string): Correction[] {
  const approx = (what: string) => ctx.notes.add(`Korekcja „${layerName}”: ${what} (przybliżenie)`);
  switch (adj.type) {
    case 'brightness/contrast':
      return [mk('brightnessContrast', { brightness: clamp(Math.round(((adj.brightness ?? 0) * 100) / 150), -100, 100), contrast: clamp(Math.round(adj.contrast ?? 0), -100, 100) })];
    case 'levels': {
      const ch = adj.channels ?? [];
      const rgbMode = ctx.colorMode === 3;
      const conv = (c?: (typeof ch)[number]) =>
        c
          ? {
              inBlack: clamp(Math.round(c.shadowInput), 0, 254),
              inWhite: clamp(Math.round(c.highlightInput), 1, 255),
              outBlack: clamp(Math.round(c.shadowOutput), 0, 255),
              outWhite: clamp(Math.round(c.highlightOutput), 0, 255),
              gamma: clamp(c.midtoneInput ?? 1, 0.1, 9.99),
            }
          : undefined;
      const d = defaultParams('levels');
      const comp = conv(ch[0]);
      if (comp) d.channels.rgb = comp;
      if (rgbMode) {
        const r = conv(ch[1]);
        const g = conv(ch[2]);
        const b = conv(ch[3]);
        if (r) d.channels.r = r;
        if (g) d.channels.g = g;
        if (b) d.channels.b = b;
      } else if (ch.length > 1) approx('poziomy pojedynczych kanałów pominięte');
      return [createCorrection('levels', d) as Correction];
    }
    case 'curves': {
      const d = defaultParams('curves');
      const src = adj.values && adj.values.some((v) => v && v.length)
        ? adj.values.map((v) => (v && v.length ? Array.from({ length: 17 }, (_, i) => ({ input: Math.min(255, i * 16), output: v[Math.min(255, i * 16)] })) : []))
        : adj.channels ?? [];
      if (src[0]?.length) d.channels.rgb = curvePoints(src[0]);
      if (ctx.colorMode === 3) {
        if (src[1]?.length) d.channels.r = curvePoints(src[1]);
        if (src[2]?.length) d.channels.g = curvePoints(src[2]);
        if (src[3]?.length) d.channels.b = curvePoints(src[3]);
      } else if (src.length > 1) approx('krzywe pojedynczych kanałów pominięte');
      return [createCorrection('curves', d) as Correction];
    }
    case 'exposure':
      return [mk('exposure', { exposure: clamp(adj.exposure ?? 0, -5, 5), offset: clamp(adj.offset ?? 0, -0.5, 0.5), gamma: clamp(adj.gamma ?? 1, 0.1, 4), linear: true })];
    case 'vibrance': {
      const out: Correction[] = [mk('vibrance', { amount: clamp(Math.round(adj.vibrance ?? 0), -100, 100) })];
      if (adj.saturation) out.push(mk('hueSaturation', { hue: 0, saturation: clamp(Math.round(adj.saturation), -100, 100), lightness: 0 }));
      return out;
    }
    case 'hue/saturation': {
      const m = adj.master ?? { hue: 0, saturation: 0, lightness: 0 };
      const out: Correction[] = [];
      const others = [adj.reds, adj.yellows, adj.greens, adj.cyans, adj.blues, adj.magentas].some((c) => c && (c.hue || c.saturation || c.lightness));
      if (others) approx('Barwa/Nasycenie dla pojedynczych zakresów kolorów pominięte, zostały ustawienia główne');
      if (adj.colorize && adj.colorization) {
        approx('Koloryzacja zamieniona na skalę szarości z przesunięciem barwy');
        out.push(mk('grayscale', {}));
        out.push(mk('hueSaturation', { hue: clamp(Math.round(adj.colorization.hue - 180), -180, 180), saturation: clamp(Math.round(adj.colorization.saturation), -100, 100), lightness: clamp(Math.round(adj.colorization.lightness), -100, 100) }));
        return out;
      }
      return [mk('hueSaturation', { hue: clamp(Math.round(m.hue), -180, 180), saturation: clamp(Math.round(m.saturation), -100, 100), lightness: clamp(Math.round(m.lightness), -100, 100) })];
    }
    case 'color balance': {
      const z = { cyanRed: 0, magentaGreen: 0, yellowBlue: 0 };
      const r = (v?: typeof z) => (v ? { cyanRed: clamp(v.cyanRed, -100, 100), magentaGreen: clamp(v.magentaGreen, -100, 100), yellowBlue: clamp(v.yellowBlue, -100, 100) } : z);
      return [mk('colorBalance', { shadows: r(adj.shadows), midtones: r(adj.midtones), highlights: r(adj.highlights), preserveLuminosity: adj.preserveLuminosity !== false })];
    }
    case 'black & white': {
      const w = (v: number | undefined, def: number) => clamp(Math.round(v ?? def), -100, 200);
      if (adj.useTint) approx('odcień (tint) czarno-białego pominięty');
      approx('Czarno-białe: uwzględniono tylko kanały czerwony, zielony i niebieski');
      return [mk('grayscale', { method: 'custom', weightR: w(adj.reds, 40), weightG: w(adj.greens, 40), weightB: w(adj.blues, 20), amount: 100 })];
    }
    case 'photo filter': {
      const c = colorToRgb(adj.color);
      const dens = clamp(adj.density ?? 0.25, 0, 1);
      approx('Filtr fotograficzny zamieniony na temperaturę i odcień');
      return [mk('temperatureTint', { temperature: clamp(Math.round(((c.r - c.b) / 255) * dens * 100), -100, 100), tint: clamp(Math.round(((c.g - (c.r + c.b) / 2) / 255) * -dens * 100), -100, 100), preserveLuminosity: adj.preserveLuminosity !== false })];
    }
    case 'channel mixer': {
      const row = (c: { red: number; green: number; blue: number; constant: number } | undefined, def: ChannelMixerRow): ChannelMixerRow =>
        c ? { red: clamp(Math.round(c.red), -200, 200), green: clamp(Math.round(c.green), -200, 200), blue: clamp(Math.round(c.blue), -200, 200), constant: clamp(Math.round(c.constant), -100, 100) } : def;
      const d = defaultParams('channelMixer');
      return [
        mk('channelMixer', {
          monochrome: !!adj.monochrome,
          red: row(adj.red, d.red),
          green: row(adj.green, d.green),
          blue: row(adj.blue, d.blue),
          gray: row(adj.gray, d.gray),
        }),
      ];
    }
    case 'gradient map': {
      if (adj.gradientType !== 'solid' || !adj.colorStops?.length) {
        approx('gradient szumowy zamieniony na czarno-biały');
        return [mk('gradientMap', { reverse: !!adj.reverse })];
      }
      // położenia punktów w pliku mają skalę 0..4096
      const unitLoc = (l: number) => clamp(l > 1 ? l / 4096 : l, 0, 1);
      const sorted = [...adj.colorStops].sort((a, b) => unitLoc(a.location) - unitLoc(b.location));
      const stops = sorted.map((st) => {
        const c = st.color ? colorToRgb(st.color) : { r: 0, g: 0, b: 0 };
        return { pos: Math.round(unitLoc(st.location) * 1000) / 10, color: `#${[c.r, c.g, c.b].map((v) => clamp255(v).toString(16).padStart(2, '0')).join('')}`, alpha: 100 };
      });
      if (stops.length === 1) stops.push({ ...stops[0], pos: 100 });
      return [mk('gradientMap', { stops, reverse: !!adj.reverse })];
    }
    case 'selective color': {
      const r = (v?: { c: number; m: number; y: number; k: number }): SelectiveColorRange =>
        v ? { cyan: clamp(Math.round(v.c), -100, 100), magenta: clamp(Math.round(v.m), -100, 100), yellow: clamp(Math.round(v.y), -100, 100), black: clamp(Math.round(v.k), -100, 100) } : { cyan: 0, magenta: 0, yellow: 0, black: 0 };
      approx('algorytm kolorów selektywnych Figury różni się od Photoshopa, wynik może się nieco różnić');
      return [
        mk('selectiveColor', {
          mode: adj.mode === 'absolute' ? 'absolute' : 'relative',
          reds: r(adj.reds), yellows: r(adj.yellows), greens: r(adj.greens), cyans: r(adj.cyans), blues: r(adj.blues),
          magentas: r(adj.magentas), whites: r(adj.whites), neutrals: r(adj.neutrals), blacks: r(adj.blacks),
        }),
      ];
    }
    case 'invert':
      return [mk('invert', {})];
    case 'posterize':
      return [mk('posterize', { levels: clamp(Math.round(adj.levels ?? 4), 2, 64), mode: 'channels' })];
    case 'threshold':
      return [mk('threshold', { level: clamp(Math.round(adj.level ?? 128), 0, 255), mode: 'luminance' })];
    default:
      return [];
  }
}

/* ------------------------------------------------------------------ */
/*  Style warstwy                                                      */
/* ------------------------------------------------------------------ */

const unit = (v: { value: number } | undefined, def = 0): number => (v && Number.isFinite(v.value) ? v.value : def);
const pct = (v: number | undefined, def = 1): number => clamp(Math.round((v ?? def) * 100), 0, 100);
const sBlend = (b: string | undefined, def: StyleBlend = 'normal'): StyleBlend => (b ? STYLE_BLEND[b] ?? def : def);

function colorAt(stops: { color: Color; location: number }[], t: number): { r: number; g: number; b: number } {
  const s = [...stops].sort((a, b) => a.location - b.location);
  if (t <= s[0].location) return colorToRgb(s[0].color);
  if (t >= s[s.length - 1].location) return colorToRgb(s[s.length - 1].color);
  for (let i = 1; i < s.length; i++) {
    if (t <= s[i].location) {
      const a = colorToRgb(s[i - 1].color);
      const b = colorToRgb(s[i].color);
      const k = (t - s[i - 1].location) / Math.max(1e-6, s[i].location - s[i - 1].location);
      return { r: a.r + (b.r - a.r) * k, g: a.g + (b.g - a.g) * k, b: a.b + (b.b - a.b) * k };
    }
  }
  return colorToRgb(s[s.length - 1].color);
}

function alphaAt(stops: { opacity: number; location: number }[], t: number): number {
  if (!stops.length) return 1;
  const s = [...stops].sort((a, b) => a.location - b.location);
  if (t <= s[0].location) return s[0].opacity;
  if (t >= s[s.length - 1].location) return s[s.length - 1].opacity;
  for (let i = 1; i < s.length; i++) {
    if (t <= s[i].location) {
      const k = (t - s[i - 1].location) / Math.max(1e-6, s[i].location - s[i - 1].location);
      return s[i - 1].opacity + (s[i].opacity - s[i - 1].opacity) * k;
    }
  }
  return s[s.length - 1].opacity;
}

function gradientStops(g: EffectSolidGradient | EffectNoiseGradient | undefined, ctx: Ctx, what: string): GradStop[] | null {
  if (!g) return null;
  if (g.type !== 'solid' || !g.colorStops?.length) {
    ctx.notes.add(`${what}: gradient szumowy zamieniony na domyślny`);
    return null;
  }
  const pos = new Set<number>([0, 1]);
  for (const s of g.colorStops) pos.add(clamp(s.location, 0, 1));
  for (const s of g.opacityStops ?? []) pos.add(clamp(s.location, 0, 1));
  return [...pos]
    .sort((a, b) => a - b)
    .map((p) => {
      const c = colorAt(g.colorStops, p);
      return { pos: Math.round(p * 1000) / 10, color: `#${[c.r, c.g, c.b].map((v) => clamp255(v).toString(16).padStart(2, '0')).join('')}`, alpha: clamp(Math.round(alphaAt(g.opacityStops ?? [], p) * 100), 0, 100) };
    });
}

/** Style warstwy Photoshopa jako zestaw stylizacji Figury. Figura trzyma po jednej stylizacji każdego rodzaju. */
function effectsToStyles(fx: LayerEffectsInfo, ctx: Ctx, layerName: string): LayerStyles | null {
  const s = defaultStyles();
  s.globalAngle = ctx.globalAngle;
  s.globalAltitude = ctx.globalAltitude;
  if (fx.disabled) s.visible = false;
  const first = <T extends { enabled?: boolean }>(a: T[] | undefined, what: string): T | undefined => {
    const on = (a ?? []).filter((x) => x && x.enabled !== false);
    if (on.length > 1) ctx.notes.add(`„${layerName}”: ${what} – Figura ma jedną stylizację tego rodzaju, użyto pierwszej`);
    return on[0];
  };

  const ds = first(fx.dropShadow, 'cień');
  if (ds) {
    if (ds.blendMode && !['normal', 'multiply'].includes(ds.blendMode)) ctx.notes.add(`„${layerName}”: tryb cienia „${ds.blendMode}” zastąpiony zwykłym kolorem`);
    s.dropShadow = { ...s.dropShadow, enabled: true, color: colorToHex(ds.color), opacity: pct(ds.opacity), useGlobalLight: ds.useGlobalLight !== false, angle: ds.angle ?? 120, distance: unit(ds.distance), spread: clamp(unit(ds.choke), 0, 100), size: unit(ds.size) };
  }
  const is = first(fx.innerShadow, 'cień wewnątrz');
  if (is) s.innerShadow = { ...s.innerShadow, enabled: true, blend: sBlend(is.blendMode, 'multiply'), color: colorToHex(is.color), opacity: pct(is.opacity), useGlobalLight: is.useGlobalLight !== false, angle: is.angle ?? 120, distance: unit(is.distance), choke: clamp(unit(is.choke), 0, 100), size: unit(is.size) };
  const og = fx.outerGlow && fx.outerGlow.enabled !== false ? fx.outerGlow : undefined;
  if (og) {
    const gs = og.gradient ? gradientStops(og.gradient, ctx, `„${layerName}”: poświata`) : null;
    s.outerGlow = { ...s.outerGlow, enabled: true, color: gs ? gs[gs.length - 1].color : colorToHex(og.color), opacity: pct(og.opacity), spread: clamp(unit(og.choke), 0, 100), size: unit(og.size) };
    if (gs) ctx.notes.add(`„${layerName}”: poświata z gradientem dostała jeden kolor`);
  }
  const ig = fx.innerGlow && fx.innerGlow.enabled !== false ? fx.innerGlow : undefined;
  if (ig) s.innerGlow = { ...s.innerGlow, enabled: true, blend: sBlend(ig.blendMode, 'screen'), color: colorToHex(ig.color), opacity: pct(ig.opacity), source: ig.source === 'center' ? 'center' : 'edge', choke: clamp(unit(ig.choke), 0, 100), size: unit(ig.size) };
  const bv = fx.bevel && fx.bevel.enabled !== false ? fx.bevel : undefined;
  if (bv) {
    const kind = bv.style === 'outer bevel' ? 'outer' : bv.style === 'pillow emboss' ? 'pillow' : bv.style === 'emboss' || bv.style === 'stroke emboss' ? 'emboss' : 'inner';
    if (bv.style === 'stroke emboss') ctx.notes.add(`„${layerName}”: fazowanie „stroke emboss” zamienione na wytłoczenie`);
    s.bevel = {
      ...s.bevel, enabled: true, kind, direction: bv.direction === 'down' ? 'down' : 'up', size: unit(bv.size), soften: unit(bv.soften), depth: clamp(Math.round((bv.strength ?? 1) * 100), 1, 300),
      useGlobalLight: bv.useGlobalLight !== false, angle: bv.angle ?? 120, altitude: bv.altitude ?? 30,
      highlightColor: colorToHex(bv.highlightColor), highlightBlend: sBlend(bv.highlightBlendMode, 'screen'), highlightOpacity: pct(bv.highlightOpacity),
      shadowColor: colorToHex(bv.shadowColor), shadowBlend: sBlend(bv.shadowBlendMode, 'multiply'), shadowOpacity: pct(bv.shadowOpacity),
    };
    if (bv.useTexture) ctx.notes.add(`„${layerName}”: tekstura fazowania pominięta`);
  }
  const sa = fx.satin && fx.satin.enabled !== false ? fx.satin : undefined;
  if (sa) s.satin = { ...s.satin, enabled: true, blend: sBlend(sa.blendMode, 'multiply'), color: colorToHex(sa.color), opacity: pct(sa.opacity), angle: sa.angle ?? 19, distance: unit(sa.distance), size: unit(sa.size), invert: sa.invert !== false };
  const sf = first(fx.solidFill, 'nakładka koloru');
  if (sf) s.colorOverlay = { ...s.colorOverlay, enabled: true, blend: sBlend(sf.blendMode), color: colorToHex(sf.color), opacity: pct(sf.opacity) };
  const st = first(fx.stroke, 'obrys');
  if (st) {
    let color = colorToHex(st.color);
    if (st.fillType === 'gradient' && st.gradient && 'colorStops' in st.gradient && st.gradient.colorStops?.length) {
      color = colorToHex(st.gradient.colorStops[0].color);
      ctx.notes.add(`„${layerName}”: obrys z gradientem dostał jeden kolor`);
    } else if (st.fillType === 'pattern') ctx.notes.add(`„${layerName}”: obrys ze wzorem dostał kolor domyślny`);
    s.stroke = { ...s.stroke, enabled: true, color, opacity: pct(st.opacity), width: Math.max(1, unit(st.size, 3)), position: st.position === 'inside' ? 'inside' : st.position === 'center' ? 'center' : 'outside', blend: sBlend(st.blendMode) };
  }
  const go = first(fx.gradientOverlay, 'nakładka gradientu');
  if (go) {
    const stops = gradientStops(go.gradient, ctx, `„${layerName}”`);
    s.gradientOverlay = {
      ...s.gradientOverlay, enabled: true, blend: sBlend(go.blendMode), opacity: pct(go.opacity),
      stops: stops && stops.length >= 2 ? stops : s.gradientOverlay.stops,
      shape: go.type ?? 'linear', angle: go.angle ?? 90, scale: clamp(Math.round((go.scale ?? 1) * 100), 10, 400), reverse: !!go.reverse, align: go.align === false ? 'document' : 'layer',
    };
  }
  if (fx.patternOverlay && fx.patternOverlay.enabled !== false) ctx.notes.add(`„${layerName}”: nakładka wzoru pominięta (wzory Photoshopa nie są przenoszone)`);
  return stylesCount(s) > 0 ? s : null;
}

/* ------------------------------------------------------------------ */
/*  Drzewo warstw                                                      */
/* ------------------------------------------------------------------ */

interface OutLayer {
  id: string;
  name: string;
  visible: boolean;
  locked?: boolean;
  isGroup?: boolean;
  isAdjustment?: boolean;
  isVector?: boolean;
  vectorObjects?: unknown[];
  groupId: string | null;
  expanded?: boolean;
  opacity: number;
  blendMode: SKBlendMode;
  dataUrl: string;
  maskDataUrl?: string;
  maskEnabled?: boolean;
  maskLinked?: boolean;
  corrections?: Correction[];
  styles?: LayerStyles;
}

interface Inherit {
  groupId: string | null;
  hidden: boolean;
  opacity: number;
  mask: Uint8Array | null;
  nested: boolean;
}

function blendOf(mode: PsdBlendMode | undefined, name: string, ctx: Ctx, isGroup: boolean): SKBlendMode {
  const key = mode ?? 'normal';
  const e = BLEND[key];
  if (!e) {
    ctx.notes.add(`„${name}”: nieznany tryb mieszania „${key}” → Normalny`);
    return 'SrcOver';
  }
  if (!e[1]) ctx.notes.add(`Tryb mieszania „${BLEND_PL[key] ?? key}” → ${BLEND_FIG_PL[e[0]] ?? e[0]} (przybliżenie)`);
  if (isGroup && e[0] === 'PassThrough') return 'PassThrough';
  return e[0] === 'PassThrough' ? 'SrcOver' : e[0];
}

function layerAlpha(rgba: Uint8ClampedArray, mask: Uint8Array | null): Uint8Array {
  const a = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < a.length; i++) a[i] = mask ? Math.round((rgba[i * 4 + 3] * mask[i]) / 255) : rgba[i * 4 + 3];
  return a;
}

export async function importPsd(data: Uint8Array, title: string): Promise<PsdImportResult> {
  const ag = await import('ag-psd');
  const opts = { useImageData: true, skipThumbnail: true, skipLinkedFilesData: true, skipCompositeImageData: true, imageResourcesWhitelist: ['resolutionInfo', 'gridAndGuidesInformation', 'globalAngle', 'globalAltitude'] as const };
  let psd: Psd;
  try {
    psd = ag.readPsd(data, { ...opts, imageResourcesWhitelist: [...opts.imageResourcesWhitelist] });
  } catch (e: any) {
    throw new Error(String(e?.message ?? e).replace(/^Error:\s*/, ''));
  }
  const W = psd.width;
  const H = psd.height;
  if (!(W > 0 && H > 0)) throw new Error('Plik PSD ma nieprawidłowy rozmiar');

  const ctx: Ctx = {
    notes: new Set(),
    colorMode: psd.colorMode ?? 3,
    globalAngle: psd.imageResources?.globalAngle ?? 120,
    globalAltitude: psd.imageResources?.globalAltitude ?? 30,
  };
  const res0 = psd.imageResources?.resolutionInfo;
  let dpi0 = res0 ? (res0.horizontalResolutionUnit === 'PPCM' ? res0.horizontalResolution * 2.54 : res0.horizontalResolution) : 72;
  if (!(dpi0 > 0) || dpi0 > 5000) dpi0 = 72;
  const vctx: VecCtx = { notes: ctx.notes, ptScale: dpi0 / 72, grad: (g, what) => gradientStops(g, ctx, what) };
  const out: OutLayer[] = [];
  let seq = 0;
  const newId = (p: string) => `${p}_psd_${++seq}`;

  /** Warstwa płaskiego pliku (bez warstw): obraz złożony. */
  if (!psd.children || psd.children.length === 0) {
    const flat = ag.readPsd(data, { ...opts, skipCompositeImageData: false, skipLayerImageData: true, imageResourcesWhitelist: [] });
    const rgba = placeRgba(flat.imageData, 0, 0, W, H);
    if (!rgba) throw new Error('Plik PSD nie zawiera obrazu');
    out.push({ id: newId('layer'), name: 'Tło', visible: true, groupId: null, opacity: 1, blendMode: 'SrcOver', dataUrl: encodeRgba(rgba, W, H) });
  } else {
    await walk(psd.children, { groupId: null, hidden: false, opacity: 1, mask: null, nested: false });
  }

  async function walk(list: PsdLayer[], inh: Inherit): Promise<void> {
    /** Ostatnia warstwa bazowa na tym poziomie (dla masek przycinających) */
    let base: { entry: OutLayer | null; alpha: Uint8Array | null; hidden: boolean } | null = null;
    for (let i = 0; i < list.length; i++) {
      const L = list[i];
      const name = L.name || 'Warstwa';
      const clipped = !!L.clipping;
      if (L.children) {
        const gid = inh.nested || inh.groupId ? inh.groupId : newId('group');
        const groupMask = buildMask(L, W, H);
        if (inh.groupId) {
          // zagnieżdżona grupa: Figura ma tylko jeden poziom grup, więc dzieci trafiają do grupy głównej z wliczonymi cechami grupy
          if (L.blendMode && L.blendMode !== 'pass through' && L.blendMode !== 'normal') ctx.notes.add(`Zagnieżdżona grupa „${name}”: tryb mieszania pominięty`);
          if (L.effects && Object.keys(L.effects).length) ctx.notes.add(`Grupa „${name}”: style grupy pominięte`);
          await walk(L.children, {
            groupId: inh.groupId, hidden: inh.hidden || !!L.hidden, opacity: inh.opacity * (L.opacity ?? 1),
            mask: multiplyMasks(inh.mask, groupMask && !groupMask.disabled ? groupMask.data : null), nested: true,
          });
          base = null;
          continue;
        }
        await walk(L.children, { groupId: gid, hidden: false, opacity: 1, mask: null, nested: false });
        if (L.effects && Object.keys(L.effects).length) ctx.notes.add(`Grupa „${name}”: style grupy pominięte`);
        const g: OutLayer = {
          id: gid!, name, visible: !L.hidden, locked: L.protected?.all || L.protected?.composite || undefined, isGroup: true, groupId: null, expanded: L.opened !== false,
          opacity: clamp(L.opacity ?? 1, 0, 1), blendMode: blendOf(L.blendMode, name, ctx, true), dataUrl: '',
        };
        if (groupMask) {
          g.maskDataUrl = encodeMask(groupMask.data, W, H);
          g.maskEnabled = !groupMask.disabled;
          g.maskLinked = false;
        }
        out.push(g);
        if (clipped) ctx.notes.add(`Grupa „${name}” z maską przycinającą: przycięcie pominięte`);
        base = { entry: g, alpha: null, hidden: !!L.hidden };
        await tick();
        continue;
      }

      const visible = !L.hidden && !inh.hidden;
      const effOpacityBase = clamp(L.opacity ?? 1, 0, 1) * inh.opacity;
      // kształt (maska wektorowa + wypełnienie / obrys): obiekty wektorowe Figury zamiast pikseli
      const shapeVecs = !L.text && !L.adjustment && !L.placedLayer && L.vectorMask ? shapeToVectors(L, vctx) : null;
      const mask = buildMask(L, W, H, !!shapeVecs);
      let maskData: Uint8Array | null = mask && !mask.disabled ? mask.data : null;
      const lock = L.protected?.all || L.protected?.composite || undefined;

      // ----- warstwa dopasowania -----
      if (L.adjustment) {
        const corr = adjustmentToCorrections(L.adjustment, ctx, name);
        if (!corr.length) {
          ctx.notes.add(`Warstwa dopasowania „${name}” (${ADJ_PL[L.adjustment.type] ?? L.adjustment.type}) pominięta: brak odpowiednika`);
          continue;
        }
        if (clipped && base?.entry && !base.entry.isGroup && !base.entry.isAdjustment) {
          // przycięta do warstwy: korekcje stają się korekcjami tej warstwy
          if (mask || effOpacityBase < 0.999) ctx.notes.add(`Korekcja „${name}” przycięta do warstwy: maska i krycie korekcji pominięte`);
          if (!visible) continue;
          base.entry.corrections = [...(base.entry.corrections ?? []), ...corr];
          continue;
        }
        const e: OutLayer = { id: newId('layer'), name, visible, locked: lock, isAdjustment: true, groupId: inh.groupId, opacity: effOpacityBase, blendMode: blendOf(L.blendMode, name, ctx, false), dataUrl: '', corrections: corr };
        const em = multiplyMasks(maskData, inh.mask);
        if (em) {
          e.maskDataUrl = encodeMask(em, W, H);
          e.maskEnabled = true;
          e.maskLinked = false;
        }
        out.push(e);
        base = null;
        continue;
      }

      // ----- warstwa z pikselami (rastrowa, kształt, wypełnienie, obiekt inteligentny, tekst) -----
      let rgba = placeRgba(L.imageData, L.left ?? 0, L.top ?? 0, W, H);
      if (!rgba && L.vectorFill && L.vectorFill.type === 'color' && !L.imageData) {
        // wypełnienie jednolite bez zapisanych pikseli: cały dokument w tym kolorze
        const c = colorToRgb(L.vectorFill.color);
        rgba = new Uint8ClampedArray(W * H * 4);
        for (let k = 0; k < rgba.length; k += 4) {
          rgba[k] = c.r;
          rgba[k + 1] = c.g;
          rgba[k + 2] = c.b;
          rgba[k + 3] = 255;
        }
      }
      if (L.placedLayer) ctx.notes.add('Obiekty inteligentne zamienione na warstwy rastrowe (jak w pliku PSD)');
      const styles = L.effects && Object.keys(L.effects).length ? effectsToStyles(L.effects, ctx, name) : null;
      let opacity = effOpacityBase;
      const fill = L.fillOpacity ?? 1;
      if (fill < 0.999) {
        if (styles) ctx.notes.add(`„${name}”: krycie wypełnienia (Fill) pominięte, bo warstwa ma style`);
        else opacity *= clamp(fill, 0, 1);
      }
      const entry: OutLayer = {
        id: newId('layer'), name, visible, locked: lock, groupId: inh.groupId, opacity: clamp(opacity, 0, 1),
        blendMode: blendOf(L.blendMode, name, ctx, false), dataUrl: '',
      };
      if (styles) entry.styles = styles;

      // maska przycinająca: piksele ograniczone do kanału alfa warstwy bazowej (a ukrycie bazy ukrywa i tę warstwę)
      if (clipped && base) {
        if (base.hidden) entry.visible = false;
        if (base.alpha && rgba) {
          for (let k = 0; k < base.alpha.length; k++) rgba[k * 4 + 3] = Math.round((rgba[k * 4 + 3] * base.alpha[k]) / 255);
        } else if (!base.alpha) ctx.notes.add(`Maska przycinająca „${name}”: baza bez pikseli, przycięcie pominięte`);
      }

      // tekst: obiekt tekstowy Figury (edytowalny), jeśli da się go wiernie odwzorować
      if (L.text) {
        const vec = psdTextToVector(L, W, H, ctx.notes);
        if (vec) {
          entry.isVector = true;
          entry.vectorObjects = [vec];
        }
      }
      if (shapeVecs) {
        entry.isVector = true;
        entry.vectorObjects = shapeVecs;
      }
      if (!entry.isVector && rgba) entry.dataUrl = encodeRgba(rgba, W, H);

      const em = multiplyMasks(maskData, inh.mask);
      if (em) {
        entry.maskDataUrl = encodeMask(em, W, H);
        entry.maskEnabled = true;
        entry.maskLinked = false;
        if (entry.isVector) (entry as OutLayer & { maskRaster?: boolean }).maskRaster = true;
      }
      out.push(entry);

      if (!clipped) {
        // nowa baza: alfa warstwy z maską (tylko gdy następna warstwa jest przycięta do niej)
        const next = list[i + 1];
        base = { entry, alpha: next?.clipping && rgba ? layerAlpha(rgba, em) : null, hidden: !visible };
        if (next?.clipping && !rgba && !entry.isVector) base.alpha = null;
        if (next?.clipping && entry.isVector && !base.alpha) ctx.notes.add(`Maska przycinająca nad tekstem „${name}”: przycięcie pominięte`);
      }
      rgba = null;
      if (i % 4 === 3) await tick();
    }
  }

  // wymiary i dokument
  const res = psd.imageResources?.resolutionInfo;
  let dpi = res ? (res.horizontalResolutionUnit === 'PPCM' ? res.horizontalResolution * 2.54 : res.horizontalResolution) : 96;
  if (!(dpi > 0) || dpi > 5000) dpi = 96;
  const guides = (psd.imageResources?.gridAndGuidesInformation?.guides ?? [])
    .filter((g) => Number.isFinite(g.location))
    .map((g, i) => ({ id: `guide_psd_${i}`, axis: g.direction === 'horizontal' ? 'h' : 'v', pos: g.location }));
  if (psd.colorMode !== undefined && psd.colorMode !== 3) ctx.notes.add(`Tryb kolorów dokumentu (${['Bitmapa', 'Skala szarości', 'Indeksowany', 'RGB', 'CMYK', '', '', 'Wielokanałowy', 'Duotone', 'Lab'][psd.colorMode] ?? psd.colorMode}) zamieniony na RGB`);
  if (psd.bitsPerChannel && psd.bitsPerChannel !== 8) ctx.notes.add(`Głębia ${psd.bitsPerChannel} bitów na kanał zamieniona na 8 bitów`);

  const project = {
    format: 'FIGURA_PROJECT',
    version: '1.0',
    title: `${title}.ryc`,
    width: W,
    height: H,
    dpi: Math.round(dpi * 100) / 100,
    guides: guides.length ? guides : undefined,
    activeLayerIndex: Math.max(0, out.length - 1),
    layers: out,
  };
  return { json: JSON.stringify(project), notes: [...ctx.notes], layerCount: out.length, width: W, height: H };
}
