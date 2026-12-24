/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { getStampSet, preloadStampSet, stampCanvas } from './StampLibrary.ts';
import type { BrushAngleMode, BrushParams, BrushShape, DynMap, DynSource, StampRef } from './types.ts';

/**
 * Końcówka pędzla i dynamika: wszystko, co wspólne dla silnika pociągnięć (`BrushEngine`), podglądu w oknie pędzla
 * i kursora na płótnie. Zwykły okrągły pędzel (`isPlainParams`) omija ten moduł i rysuje starą, szybką ścieżką.
 */

export const BRUSH_SHAPES: { id: BrushShape; label: string }[] = [
  { id: 'round', label: 'Okrągły' },
  { id: 'square', label: 'Kwadrat' },
  { id: 'diamond', label: 'Romb' },
  { id: 'triangle', label: 'Trójkąt' },
  { id: 'star', label: 'Gwiazda' },
  { id: 'bristle', label: 'Włosie' },
  { id: 'chalk', label: 'Kreda' },
  { id: 'splatter', label: 'Rozprysk' },
];

export const DYN_SOURCES: { id: DynSource; label: string }[] = [
  { id: 'none', label: 'Brak' },
  { id: 'pressure', label: 'Nacisk pisaka' },
  { id: 'speed', label: 'Prędkość ruchu' },
  { id: 'tilt', label: 'Nachylenie pisaka' },
  { id: 'fade', label: 'Zanikanie' },
  { id: 'random', label: 'Losowo' },
];

const dyn = (min = 0, max = 100): DynMap => ({ src: 'none', min, max });

export function defaultParams(): BrushParams {
  return {
    kind: 'param', stamp: null,
    shape: 'round', roundness: 100, angle: 0, angleMode: 'fixed', angleJitter: 0,
    flow: 100, sizeJitter: 0, scatter: 0, count: 1, grain: 0, grainScale: 100,
    smoothing: 0, sensitivity: 0, fadeLength: 400,
    dynHue: dyn(-20, 20), dynSat: dyn(-20, 20), dynLight: dyn(-20, 20),
    dynSize: dyn(10, 100), dynFlow: dyn(), dynHardness: dyn(), dynRoundness: dyn(),
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const num = (v: unknown, def: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : def);

const reviveDyn = (raw: any, def: DynMap): DynMap => ({
  src: DYN_SOURCES.some((s) => s.id === raw?.src) ? raw.src : def.src,
  min: num(raw?.min, def.min, 0, 100),
  max: num(raw?.max, def.max, 0, 100),
});

function reviveStampRef(raw: any): StampRef | null {
  if (!raw || typeof raw.setId !== 'string' || !raw.setId) return null;
  return {
    setId: raw.setId,
    mode: raw.mode === 'sequence' || raw.mode === 'random' ? raw.mode : 'index',
    index: Math.round(num(raw.index, 1, 1, 999)),
    color: raw.color === 'alpha' || raw.color === 'dark' ? raw.color : 'original',
  };
}

/** Odchylenie koloru: nowy zapis (źródło + od/do) albo starszy (jedno źródło `colorSrc` i symetryczna wartość ±`colorHue` itd.). */
function reviveColorDyn(raw: any, all: any, oldKey: string, def: DynMap, lim: number): DynMap {
  if (raw && typeof raw === 'object') {
    return { src: DYN_SOURCES.some((s) => s.id === raw.src) ? raw.src : def.src, min: num(raw.min, def.min, -lim, lim), max: num(raw.max, def.max, -lim, lim) };
  }
  const m = typeof all?.[oldKey] === 'number' ? num(all[oldKey], 0, 0, lim) : 0;
  const src: DynSource = DYN_SOURCES.some((s) => s.id === all?.colorSrc) ? all.colorSrc : 'none';
  return m > 0 && src !== 'none' ? { src, min: -m, max: m } : { src: 'none', min: def.min, max: def.max };
}

/** Dopasowuje dowolny obiekt (plik, starszy zapis) do bezpiecznych parametrów: błędne pola dostają wartości domyślne, liczby są przycinane do zakresu. */
export function reviveParams(raw: any): BrushParams {
  const d = defaultParams();
  if (!raw || typeof raw !== 'object') return d;
  const stamp = reviveStampRef(raw.stamp);
  if (stamp) preloadStampSet(stamp.setId);
  return {
    kind: raw.kind === 'stamp' && stamp ? 'stamp' : 'param',
    stamp,
    shape: BRUSH_SHAPES.some((s) => s.id === raw.shape) ? raw.shape : d.shape,
    roundness: num(raw.roundness, d.roundness, 5, 100),
    angle: num(raw.angle, d.angle, -180, 180),
    angleMode: (['fixed', 'follow', 'random'] as BrushAngleMode[]).includes(raw.angleMode) ? raw.angleMode : d.angleMode,
    angleJitter: num(raw.angleJitter, d.angleJitter, 0, 100),
    flow: num(raw.flow, d.flow, 1, 100),
    sizeJitter: num(raw.sizeJitter, d.sizeJitter, 0, 100),
    scatter: num(raw.scatter, d.scatter, 0, 300),
    count: Math.round(num(raw.count, d.count, 1, 8)),
    grain: num(raw.grain, d.grain, 0, 100),
    grainScale: num(raw.grainScale, d.grainScale, 25, 400),
    smoothing: num(raw.smoothing, d.smoothing, 0, 100),
    sensitivity: num(raw.sensitivity, d.sensitivity, -100, 100),
    fadeLength: num(raw.fadeLength, d.fadeLength, 20, 5000),
    dynHue: reviveColorDyn(raw.dynHue, raw, 'colorHue', d.dynHue, 180),
    dynSat: reviveColorDyn(raw.dynSat, raw, 'colorSat', d.dynSat, 100),
    dynLight: reviveColorDyn(raw.dynLight, raw, 'colorLight', d.dynLight, 100),
    dynSize: reviveDyn(raw.dynSize, d.dynSize),
    dynFlow: reviveDyn(raw.dynFlow, d.dynFlow),
    dynHardness: reviveDyn(raw.dynHardness, d.dynHardness),
    dynRoundness: reviveDyn(raw.dynRoundness, d.dynRoundness),
  };
}

export const cloneParams = (p: BrushParams): BrushParams => JSON.parse(JSON.stringify(p));

/** Czy parametry nie zmieniają niczego względem zwykłego okrągłego pędzla (wtedy silnik używa starej ścieżki). */
export function isPlainParams(p?: BrushParams | null): boolean {
  if (!p) return true;
  if (isStampParams(p)) return false;
  return (
    p.shape === 'round' && p.roundness >= 100 && p.flow >= 100 && p.sizeJitter === 0 && p.scatter === 0 && p.count === 1 &&
    p.grain === 0 && p.smoothing === 0 && p.angleJitter === 0 && !usesColorJitter(p) &&
    p.dynSize.src === 'none' && p.dynFlow.src === 'none' && p.dynHardness.src === 'none' && p.dynRoundness.src === 'none'
  );
}

/** Czy pędzel stempluje bitmapy (rodzaj „pieczątki” i zestaw jest w bibliotece). */
export const isStampParams = (p?: BrushParams | null): p is BrushParams & { stamp: StampRef } =>
  !!p && p.kind === 'stamp' && !!p.stamp && !!getStampSet(p.stamp.setId);

/** Czy odbitki mają odchylenie koloru (źródło ustawione i choć jedna wartość większa od zera). */
export const usesColorJitter = (p: BrushParams): boolean =>
  [p.dynHue, p.dynSat, p.dynLight].some((m) => m.src !== 'none' && (m.min !== 0 || m.max !== 0));

/** Mnożnik promienia opisanego (obrócony kwadrat sięga dalej niż koło). */
export const shapeReach = (s: BrushShape): number => (s === 'square' ? 1.42 : 1);
/** To samo dla całych parametrów: obrócona prostokątna pieczątka sięga dalej niż koło. */
export const paramsReach = (p: BrushParams): number => (isStampParams(p) ? 1.42 : shapeReach(p.shape));

// ---------------------------------------------------------------------------------------------------------------
// Losowość i szum (deterministyczne: ten sam kształt i ziarno zawsze wyglądają tak samo)
// ---------------------------------------------------------------------------------------------------------------

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash2 = (x: number, y: number): number => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Szum wartościowy; `wrap` > 0 zawija siatkę (kafel bez szwów). */
function vnoise(x: number, y: number, wrap = 0): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = smooth(x - x0), fy = smooth(y - y0);
  const w = (v: number) => (wrap ? ((v % wrap) + wrap) % wrap : v);
  const a = hash2(w(x0), w(y0)), b = hash2(w(x0 + 1), w(y0));
  const c = hash2(w(x0), w(y0 + 1)), d = hash2(w(x0 + 1), w(y0 + 1));
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const sstep = (a: number, b: number, v: number) => smooth(clamp01((v - a) / (b - a)));

// ---------------------------------------------------------------------------------------------------------------
// Dynamika: jedna odbitka
// ---------------------------------------------------------------------------------------------------------------

/** Dane wejściowe jednej odbitki (nacisk, nachylenie, prędkość: 0..1; kierunek w rad; przebyta droga w px). */
export interface DabInput { pressure: number; tilt: number; speed: number; dir: number; dist: number; /** numer odbitki od początku (pieczątki „po kolei”) */ n?: number }
/** Gotowa odbitka: środek, średnica, twardość 0..1, zwężenie 0..1, kąt w rad, krycie 0..1. */
/** `dh` (stopnie), `ds`, `dl` (ułamki): odchylenie koloru odbitki od koloru pędzla. */
export interface DabSpec { x: number; y: number; size: number; hardness: number; roundness: number; angle: number; alpha: number; dh: number; ds: number; dl: number; /** numer pieczątki (od 0) albo -1 */ stamp: number }

/** Wartość źródła 0..1 (null: źródło wyłączone). */
function srcT(m: DynMap, pr: number, inp: DabInput, p: BrushParams, rnd: () => number): number | null {
  switch (m.src) {
    case 'none': return null;
    case 'pressure': return pr;
    case 'speed': return inp.speed;
    case 'tilt': return inp.tilt;
    case 'fade': return 1 - clamp01(inp.dist / p.fadeLength);
    default: return rnd();
  }
}

function dynMul(m: DynMap, pr: number, inp: DabInput, p: BrushParams, rnd: () => number): number {
  const t = srcT(m, pr, inp, p, rnd);
  if (t === null) return 1;
  const a = m.min / 100, b = m.max / 100;
  return a + (b - a) * t;
}

/** Odchylenie składnika koloru (w jednostkach zakresu „od–do”): od + (do − od) · źródło. */
function colorDev(m: DynMap, pr: number, inp: DabInput, p: BrushParams, rnd: () => number): number {
  const t = srcT(m, pr, inp, p, rnd);
  return t === null ? 0 : m.min + (m.max - m.min) * t;
}

const shapedPressure = (p: BrushParams, pressure: number) => Math.pow(clamp01(pressure), Math.pow(2, -p.sensitivity / 50));

/** Średni mnożnik rozmiaru przy danym nacisku (bez losowości): służy do odstępu między odbitkami. */
export function sizeFactor(p: BrushParams, pressure: number, inp?: Partial<DabInput>): number {
  const m = p.dynSize;
  if (m.src === 'none') return 1;
  if (m.src === 'random') return (m.min + m.max) / 200;
  const pr = shapedPressure(p, pressure);
  const t = m.src === 'pressure' ? pr : m.src === 'speed' ? inp?.speed ?? 0.5 : m.src === 'tilt' ? inp?.tilt ?? 0 : 1 - clamp01((inp?.dist ?? 0) / p.fadeLength);
  return Math.max(0.05, (m.min + (m.max - m.min) * t) / 100);
}

/** Krok między odbitkami (px) dla bieżącego rozmiaru i odstępu. */
export const stepFor = (size: number, spacing: number, p: BrushParams | null, pressure: number, inp?: Partial<DabInput>): number =>
  Math.max(0.5, size * (p ? sizeFactor(p, pressure, inp) : 1) * (Math.max(1, spacing) / 100));

/** Zamienia środek odbitki i dane wejściowe w listę gotowych odbitek (`count` sztuk); zwraca ich liczbę. */
export function resolveDabs(x: number, y: number, size: number, hardness: number, p: BrushParams, inp: DabInput, rnd: () => number, out: DabSpec[]): number {
  const pr = shapedPressure(p, inp.pressure);
  const sMul = dynMul(p.dynSize, pr, inp, p, rnd);
  const fMul = dynMul(p.dynFlow, pr, inp, p, rnd);
  const hMul = dynMul(p.dynHardness, pr, inp, p, rnd);
  const rMul = dynMul(p.dynRoundness, pr, inp, p, rnd);
  const h = clamp01(hardness * hMul);
  const rd = clamp((p.roundness / 100) * rMul, 0.05, 1);
  const alpha = clamp01((p.flow / 100) * fMul);
  const n = Math.max(1, Math.min(8, p.count | 0));
  const colorOn = usesColorJitter(p);
  const stampCount = isStampParams(p) ? getStampSet(p.stamp.setId)!.items.length : 0;
  for (let i = 0; i < n; i++) {
    const d = out[i] ?? (out[i] = { x: 0, y: 0, size: 1, hardness: 1, roundness: 1, angle: 0, alpha: 1, dh: 0, ds: 0, dl: 0, stamp: -1 });
    let ang = p.angleMode === 'follow' ? inp.dir + (p.angle * Math.PI) / 180 : p.angleMode === 'random' ? rnd() * Math.PI * 2 : (p.angle * Math.PI) / 180;
    if (p.angleJitter > 0 && p.angleMode !== 'random') ang += (rnd() * 2 - 1) * Math.PI * (p.angleJitter / 100);
    let ox = 0, oy = 0;
    if (p.scatter > 0) {
      const rad = rnd() * (p.scatter / 100) * size;
      const th = rnd() * Math.PI * 2;
      ox = Math.cos(th) * rad;
      oy = Math.sin(th) * rad;
    }
    d.x = x + ox;
    d.y = y + oy;
    d.size = Math.max(0.5, size * sMul * (1 - (p.sizeJitter / 100) * rnd()));
    d.hardness = h;
    d.roundness = rd;
    d.angle = ang;
    d.alpha = alpha;
    d.stamp = -1;
    if (stampCount > 0 && p.stamp) {
      d.stamp = p.stamp.mode === 'random' ? Math.min(stampCount - 1, Math.floor(rnd() * stampCount)) : p.stamp.mode === 'sequence' ? ((inp.n ?? 0) + i) % stampCount : Math.min(stampCount, p.stamp.index) - 1;
    }
    if (colorOn) {
      // każdy składnik ma własne źródło i zakres od–do (losowo: niezależnie dla każdego składnika)
      d.dh = Math.round(colorDev(p.dynHue, pr, inp, p, rnd) / 5) * 5;
      d.ds = Math.round((colorDev(p.dynSat, pr, inp, p, rnd) / 100) * 32) / 32;
      d.dl = Math.round((colorDev(p.dynLight, pr, inp, p, rnd) / 200) * 32) / 32;
    } else d.dh = d.ds = d.dl = 0;
  }
  return n;
}

// ---------------------------------------------------------------------------------------------------------------
// Rysowanie końcówki
// ---------------------------------------------------------------------------------------------------------------

export interface RGB { r: number; g: number; b: number }

/** Kolor pędzla przesunięty o odchylenie odbitki (odcień w stopniach, nasycenie i jasność jako ułamki skali HSL). */
export function jitterColor(c: RGB, d: { dh: number; ds: number; dl: number }): RGB {
  if (d.dh === 0 && d.ds === 0 && d.dl === 0) return c;
  const r = c.r / 255, g = c.g / 255, b = c.b / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (mx + mn) / 2;
  const dd = mx - mn;
  if (dd > 1e-6) {
    s = dd / (1 - Math.abs(2 * l - 1));
    h = mx === r ? ((g - b) / dd) % 6 : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
    h *= 60;
  }
  h = (((h + d.dh) % 360) + 360) % 360;
  s = clamp01(s + d.ds);
  const l2 = clamp01(l + d.dl);
  const ch = (1 - Math.abs(2 * l2 - 1)) * s;
  const x = ch * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l2 - ch / 2;
  const [rr, gg, bb] = h < 60 ? [ch, x, 0] : h < 120 ? [x, ch, 0] : h < 180 ? [0, ch, x] : h < 240 ? [0, x, ch] : h < 300 ? [x, 0, ch] : [ch, 0, x];
  return { r: Math.round((rr + m) * 255), g: Math.round((gg + m) * 255), b: Math.round((bb + m) * 255) };
}

/** Miękka tarcza o promieniu `radius` ze spadkiem krycia zależnym od twardości (ten sam wygląd co zwykły pędzel). */
export function paintSoftDisc(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, h: number, c: RGB): void {
  const { r, g, b } = c;
  if (h >= 0.99) {
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  if (h <= 0.5) {
    const exponent = 2.8 - (h / 0.5) * 1.8;
    const numStops = 12;
    for (let i = 0; i <= numStops; i++) {
      const u = i / numStops;
      grad.addColorStop(u, `rgba(${r}, ${g}, ${b}, ${Math.pow(Math.max(0, 1 - u), exponent).toFixed(3)})`);
    }
  } else {
    const coreRatio = (h - 0.5) / 0.5;
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
    if (coreRatio > 0.01) grad.addColorStop(Math.min(0.99, coreRatio), `rgba(${r}, ${g}, ${b}, 1)`);
    const numStops = 8;
    for (let i = 1; i <= numStops; i++) {
      const t = i / numStops;
      const u = coreRatio + t * (1 - coreRatio);
      grad.addColorStop(Math.min(1, u), `rgba(${r}, ${g}, ${b}, ${Math.pow(Math.max(0, 1 - t), 1.3).toFixed(3)})`);
    }
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
}

/** Krycie w odległości `u` (0 = środek, 1 = brzeg) od środka: ta sama krzywa co w `paintSoftDisc`. */
function falloff(u: number, h: number): number {
  if (u >= 1) return 0;
  if (h <= 0.5) return Math.pow(1 - u, 2.8 - (h / 0.5) * 1.8);
  const core = (h - 0.5) / 0.5;
  if (u <= core) return 1;
  return Math.pow(1 - (u - core) / (1 - core), 1.3);
}

const polyVerts = (shape: BrushShape): [number, number][] => {
  if (shape === 'square') return [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  if (shape === 'diamond') return [[0, -1], [1, 0], [0, 1], [-1, 0]];
  if (shape === 'triangle') return [0, 1, 2].map((i) => [Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / 3), Math.sin(-Math.PI / 2 + (i * 2 * Math.PI) / 3)] as [number, number]);
  const v: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 1 : STAR_INNER;
    v.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return v;
};
const STAR_INNER = 0.42;

/** Zamknięta ścieżka kształtu o promieniu `r` w początku układu (kwadrat: połowa boku = r). */
export function shapePath(ctx: CanvasRenderingContext2D, shape: BrushShape, r: number): void {
  if (shape === 'round' || shape === 'bristle' || shape === 'chalk' || shape === 'splatter') {
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    return;
  }
  polyVerts(shape).forEach(([x, y], i) => (i ? ctx.lineTo(x * r, y * r) : ctx.moveTo(x * r, y * r)));
  ctx.closePath();
}

/** Odległość znormalizowana (brzeg = 1) punktu (u, v) od środka dla kształtów geometrycznych. */
function shapeDist(shape: BrushShape, u: number, v: number): number {
  switch (shape) {
    case 'square': return Math.max(Math.abs(u), Math.abs(v));
    case 'diamond': return Math.abs(u) + Math.abs(v);
    case 'triangle': {
      let m = -Infinity;
      for (let i = 0; i < 3; i++) {
        const a = Math.PI / 2 + (i * 2 * Math.PI) / 3;
        m = Math.max(m, u * Math.cos(a) + v * Math.sin(a));
      }
      return m / 0.5;
    }
    case 'star': {
      const rho = Math.hypot(u, v);
      if (rho < 1e-6) return 0;
      const sector = (2 * Math.PI) / 5;
      let phi = (Math.atan2(v, u) + Math.PI / 2 + sector * 4) % sector;
      if (phi > sector / 2) phi = sector - phi;
      const bx = STAR_INNER * Math.cos(sector / 2), by = STAR_INNER * Math.sin(sector / 2);
      const t = 1 / (Math.cos(phi) - (Math.sin(phi) * (bx - 1)) / by);
      return rho / t;
    }
    default: return Math.hypot(u, v);
  }
}

/** Krycie (0..255) kwadratowej bitmapy `res`×`res` dla danego kształtu i twardości; bitmapa obejmuje [-1, 1] w obu osiach. */
function buildAlpha(shape: BrushShape, h: number, res: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(res * res);
  const px = 2 / res;
  const at = (i: number) => -1 + (i + 0.5) * px;
  if (shape === 'bristle') {
    const rnd = mulberry32(7);
    const bs = Array.from({ length: 44 }, () => {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 0.86;
      return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: 0.07 + rnd() * 0.06, k: 0.55 + rnd() * 0.45 };
    });
    for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
      const u = at(x), v = at(y);
      let keep = 1;
      for (const b of bs) {
        const q = Math.hypot(u - b.x, v - b.y) / b.r;
        if (q < 1) keep *= 1 - b.k * (1 - q * q);
      }
      out[y * res + x] = 255 * (1 - keep) * falloff(Math.hypot(u, v), 0.6 + 0.4 * h);
    }
    return out;
  }
  if (shape === 'splatter') {
    const rnd = mulberry32(11);
    const bs = Array.from({ length: 22 }, () => {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 0.82;
      return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: 0.04 + rnd() * rnd() * 0.24 };
    });
    for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
      const u = at(x), v = at(y);
      let m = 0;
      for (const b of bs) m = Math.max(m, clamp01((b.r - Math.hypot(u - b.x, v - b.y)) / px + 0.5));
      out[y * res + x] = 255 * m;
    }
    return out;
  }
  for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
    const u = at(x), v = at(y);
    if (shape === 'chalk') {
      const n = 0.55 * vnoise(u * 13 + 40, v * 13 + 40) + 0.45 * hash2(x * 7919, y * 104729);
      out[y * res + x] = 255 * falloff(Math.hypot(u, v), h) * sstep(0.32, 0.62, n);
      continue;
    }
    const d = shapeDist(shape, u, v);
    const edge = clamp01((1 - d) / px / 1.0 + 0.5);
    out[y * res + x] = 255 * falloff(Math.min(d, 1), h) * (h >= 0.99 ? edge : 1);
  }
  return out;
}

const VECTOR_SHAPES = new Set<BrushShape>(['square', 'diamond', 'triangle', 'star']);
const GRAIN_TILE = 256;

/** Rysuje odbitki z użyciem buforowanych bitmap końcówek i wzoru ziarna związanego z dokumentem (jak faktura papieru). */
export class TipRenderer {
  private sprites = new Map<string, HTMLCanvasElement>();
  private dabCv: HTMLCanvasElement | null = null;
  private grainCache: { key: string; pattern: CanvasPattern } | null = null;
  private grainTile: HTMLCanvasElement | null = null;
  private grainScaled: HTMLCanvasElement | null = null;

  private sprite(shape: BrushShape, h: number, size: number, c: RGB): HTMLCanvasElement {
    const res = [16, 32, 48, 64, 96, 128, 192, 256].find((r) => r >= size) ?? 256;
    const hq = Math.round(h * 20) / 20;
    const key = `${shape}|${hq}|${res}|${c.r},${c.g},${c.b}`;
    const hit = this.sprites.get(key);
    if (hit) return hit;
    if (this.sprites.size > 96) this.sprites.delete(this.sprites.keys().next().value as string);
    const cv = document.createElement('canvas');
    cv.width = cv.height = res;
    const cx = cv.getContext('2d')!;
    const img = cx.createImageData(res, res);
    const a = buildAlpha(shape, hq, res);
    for (let i = 0; i < a.length; i++) {
      img.data[i * 4] = c.r; img.data[i * 4 + 1] = c.g; img.data[i * 4 + 2] = c.b; img.data[i * 4 + 3] = a[i];
    }
    cx.putImageData(img, 0, 0);
    this.sprites.set(key, cv);
    return cv;
  }

  /**
   * Wzór ziarna w docelowej skali, przeskalowany raz i zbuforowany: wzór rysowany z macierzą skali próbkowałby (interpolował)
   * każdy piksel każdej odbitki, co przy szybkim ruchu myszy (setki odbitek na zdarzenie) mocno spowalniało pędzel.
   * Dzięki temu wypełnienie wzorem to samo kopiowanie pikseli z całkowitym przesunięciem.
   */
  private grainPattern(ctx: CanvasRenderingContext2D, strength: number, scale: number): CanvasPattern {
    const side = Math.max(16, Math.min(1024, Math.round(GRAIN_TILE * scale)));
    const key = `${Math.round(strength)}|${side}`;
    if (this.grainCache?.key === key) return this.grainCache.pattern;
    const base = this.baseGrain(Math.round(strength));
    let src: HTMLCanvasElement = base;
    if (side !== GRAIN_TILE) {
      if (!this.grainScaled) this.grainScaled = document.createElement('canvas');
      const sc = this.grainScaled;
      sc.width = sc.height = side;
      const sx = sc.getContext('2d')!;
      sx.imageSmoothingEnabled = true;
      sx.drawImage(base, 0, 0, side, side);
      src = sc;
    }
    const pattern = ctx.createPattern(src, 'repeat')!;
    this.grainCache = { key, pattern };
    return pattern;
  }

  private baseGrain(key: number): HTMLCanvasElement {
    if (!this.grainTile) this.grainTile = document.createElement('canvas');
    const t = this.grainTile;
    if (this.baseKey === key && t.width === GRAIN_TILE) return t;
    this.baseKey = key;
    t.width = t.height = GRAIN_TILE;
    const tc = t.getContext('2d')!;
    const img = tc.createImageData(GRAIN_TILE, GRAIN_TILE);
    const g = key / 100;
    for (let y = 0; y < GRAIN_TILE; y++) for (let x = 0; x < GRAIN_TILE; x++) {
      const n = 0.5 * vnoise(x / 16, y / 16, 16) + 0.3 * vnoise(x / 8, y / 8, 32) + 0.2 * vnoise(x / 4, y / 4, 64);
      const T = sstep(0.3, 0.7, n);
      const i = (y * GRAIN_TILE + x) * 4;
      img.data[i + 3] = 255 * (1 - g * (1 - T));
    }
    tc.putImageData(img, 0, 0);
    return t;
  }
  private baseKey = -1;

  private tints = new Map<string, HTMLCanvasElement>();

  /** Bitmapa pieczątki w wybranym trybie koloru (z pamięci podręcznej); null, gdy jeszcze się dekoduje. */
  private stampImage(ref: StampRef, idx: number, c: RGB): HTMLCanvasElement | null {
    const src = stampCanvas(ref.setId, idx);
    if (!src || ref.color === 'original') return src;
    const key = `${ref.setId}:${idx}:${ref.color}:${c.r},${c.g},${c.b}`;
    const hit = this.tints.get(key);
    if (hit) return hit;
    if (this.tints.size > 64) this.tints.delete(this.tints.keys().next().value as string);
    const cv = document.createElement('canvas');
    cv.width = src.width;
    cv.height = src.height;
    const cx = cv.getContext('2d', { willReadFrequently: true })!;
    cx.drawImage(src, 0, 0);
    const img = cx.getImageData(0, 0, cv.width, cv.height);
    const px = img.data;
    for (let i = 0; i < px.length; i += 4) {
      const a = px[i + 3];
      const lum = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255;
      px[i + 3] = ref.color === 'dark' ? Math.round(a * (1 - lum)) : a;
      px[i] = c.r; px[i + 1] = c.g; px[i + 2] = c.b;
    }
    cx.putImageData(img, 0, 0);
    this.tints.set(key, cv);
    return cv;
  }

  private paintStamp(ctx: CanvasRenderingContext2D, x: number, y: number, d: DabSpec, ref: StampRef, c: RGB): void {
    const img = d.stamp >= 0 ? this.stampImage(ref, d.stamp, c) : null;
    if (!img) return;
    const k = d.size / Math.max(img.width, img.height);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(d.angle);
    ctx.scale(1, d.roundness);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (-img.width * k) / 2, (-img.height * k) / 2, img.width * k, img.height * k);
    ctx.restore();
  }

  private paintShape(ctx: CanvasRenderingContext2D, x: number, y: number, d: DabSpec, shape: BrushShape, c: RGB): void {
    const r = d.size / 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(d.angle);
    ctx.scale(1, d.roundness);
    if (shape === 'round') {
      paintSoftDisc(ctx, 0, 0, Math.max(0.5, r), d.hardness, c);
    } else if (VECTOR_SHAPES.has(shape) && d.hardness >= 0.99) {
      ctx.fillStyle = `rgb(${c.r}, ${c.g}, ${c.b})`;
      ctx.beginPath();
      shapePath(ctx, shape, r);
      ctx.fill();
    } else {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.sprite(shape, d.hardness, Math.ceil(d.size), c), -r, -r, d.size, d.size);
    }
    ctx.restore();
  }

  /** Rysuje jedną odbitkę na `ctx` (współrzędne = współrzędne dokumentu, bo bufor pociągnięcia zaczyna się w (0,0)). */
  draw(ctx: CanvasRenderingContext2D, d: DabSpec, p: BrushParams, base: RGB): void {
    if (d.size <= 0 || d.alpha <= 0) return;
    const stamp = isStampParams(p) ? p.stamp : null;
    // pieczątki w oryginalnych kolorach nie przyjmują odchylenia koloru pędzla
    const c = stamp && stamp.color === 'original' ? base : jitterColor(base, d);
    const paint = (cx: CanvasRenderingContext2D, x: number, y: number) => (stamp ? this.paintStamp(cx, x, y, d, stamp, c) : this.paintShape(cx, x, y, d, p.shape, c));
    if (p.grain <= 0) {
      ctx.save();
      ctx.globalAlpha = d.alpha;
      paint(ctx, d.x, d.y);
      ctx.restore();
      return;
    }
    const half = Math.ceil((d.size / 2) * paramsReach(p)) + 2;
    const side = half * 2 + 1;
    const ox = Math.floor(d.x) - half, oy = Math.floor(d.y) - half;
    if (!this.dabCv) this.dabCv = document.createElement('canvas');
    const cv = this.dabCv;
    if (cv.width < side || cv.height < side) {
      cv.width = Math.max(cv.width, side);
      cv.height = Math.max(cv.height, side);
    }
    const dc = cv.getContext('2d', { willReadFrequently: true })!;
    dc.globalCompositeOperation = 'source-over';
    dc.globalAlpha = 1;
    dc.clearRect(0, 0, side, side);
    paint(dc, d.x - ox, d.y - oy);
    const pat = this.grainPattern(dc, p.grain, p.grainScale / 100);
    pat.setTransform?.({ a: 1, b: 0, c: 0, d: 1, e: -ox, f: -oy });
    dc.globalCompositeOperation = 'destination-in';
    dc.fillStyle = pat;
    dc.fillRect(0, 0, side, side);
    dc.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.globalAlpha = d.alpha;
    ctx.drawImage(cv, 0, 0, side, side, ox, oy, side, side);
    ctx.restore();
  }
}

/** Obrys końcówki na kursorze (przestrzeń ekranu): okrąg albo kształt z uwzględnieniem zwężenia i kąta. */
export function tipOutlinePath(ctx: CanvasRenderingContext2D, cx: number, cy: number, rScreen: number, p?: BrushParams | null, dir = 0): void {
  ctx.beginPath();
  const stampTip = isStampParams(p);
  if (!p || (!stampTip && p.shape === 'round' && p.roundness >= 100)) {
    ctx.arc(cx, cy, rScreen, 0, Math.PI * 2);
    return;
  }
  ctx.save();
  ctx.translate(cx, cy);
  // kąt podążający: obrys obraca się z kierunkiem ruchu kursora (także bez pociągnięcia)
  ctx.rotate(p.angleMode === 'random' ? 0 : (p.angle * Math.PI) / 180 + (p.angleMode === 'follow' ? dir : 0));
  ctx.scale(1, Math.max(0.05, p.roundness / 100));
  shapePath(ctx, stampTip ? 'square' : p.shape, rScreen);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------------------
// Pociągnięcie do podglądu (okno pędzla, miniatury presetów)
// ---------------------------------------------------------------------------------------------------------------

export interface WalkBrush { size: number; hardness: number; spacing: number; antiAliasing: boolean; color: RGB; params: BrushParams }

/**
 * Kładzie odbitki wzdłuż łamanej z zachowaniem odstępów, dynamiki i kierunku (jak silnik, ale bez warstw i kafelków).
 * Używane tylko do podglądu: prawdziwe pociągnięcia obsługuje `BrushEngine`.
 */
export class DabWalker {
  private last: { x: number; y: number; p: number; tilt: number; t: number } | null = null;
  private residual = 0;
  private dist = 0;
  private dir = 0;
  private speed = 0.4;
  private dirInit = false;
  private n = 0;
  private rnd: () => number;
  private buf: DabSpec[] = [];
  constructor(private ctx: CanvasRenderingContext2D, private b: WalkBrush, private tips: TipRenderer, seed = 1) {
    this.rnd = mulberry32(seed);
  }
  private dab(x: number, y: number, p: number, tilt: number): number {
    const b = this.b;
    const inp: DabInput = { pressure: p, tilt, speed: this.speed, dir: this.dir, dist: this.dist, n: this.n };
    const n = resolveDabs(x, y, b.size, b.antiAliasing ? b.hardness / 100 : 1, b.params, inp, this.rnd, this.buf);
    for (let i = 0; i < n; i++) this.tips.draw(this.ctx, this.buf[i], b.params, b.color);
    this.n += n;
    return stepFor(b.size, b.spacing, b.params, p, inp);
  }
  add(x: number, y: number, pressure = 1, tilt = 0, t = 0): void {
    const l = this.last;
    if (!l) {
      this.dab(x, y, pressure, tilt);
      this.last = { x, y, p: pressure, tilt, t };
      return;
    }
    const dx = x - l.x, dy = y - l.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.2) return;
    if (t > l.t) this.speed = this.speed * 0.7 + clamp01(len / (t - l.t) / 2.5) * 0.3;
    const tgt = Math.atan2(dy, dx);
    let diff = tgt - this.dir;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.dir += this.dirInit ? diff * 0.5 : diff;
    this.dirInit = true;
    let step = stepFor(this.b.size, this.b.spacing, this.b.params, l.p);
    let pos = step - this.residual;
    while (pos <= len) {
      const f = pos / len;
      step = this.dab(l.x + dx * f, l.y + dy * f, l.p + (pressure - l.p) * f, l.tilt + (tilt - l.tilt) * f);
      this.dist += step;
      pos += step;
    }
    this.residual = len - (pos - step);
    this.last = { x, y, p: pressure, tilt, t };
  }
}

/** Rysuje na płótnie `cv` przykładowe pociągnięcie w kształcie litery S z nakładającym się narastaniem nacisku. */
export function renderSampleStroke(cv: HTMLCanvasElement, b: WalkBrush, tips: TipRenderer, seed = 3): void {
  const ctx = cv.getContext('2d')!;
  ctx.clearRect(0, 0, cv.width, cv.height);
  const w = cv.width, h = cv.height;
  const padX = Math.min(w * 0.12, 24);
  const walker = new DabWalker(ctx, b, tips, seed);
  const N = 120;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    walker.add(padX + t * (w - 2 * padX), h / 2 + Math.sin(t * Math.PI * 2) * h * 0.24, Math.pow(Math.sin(Math.PI * t), 0.7) * 0.95 + 0.05, 0.3, i * 8);
  }
}
