/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { persist } from './Persist.ts';
import type { GradStop } from './Styles.ts';
import type { FillGradientType } from './types.ts';

/** Preset gradientu narzędzia: lista punktów koloru i krycia (ten sam model co w „Nakładce gradientu”). */
export interface GradientPreset {
  id: string;
  name: string;
  stops: GradStop[];
  builtin?: boolean;
}

/** Specjalny wybór: zwykły gradient z koloru głównego do dodatkowego (bez własnych punktów). */
export const COLORS_GRADIENT_ID = 'colors';

const PRESETS_KEY = 'figura.gradientPresets.v1';
const CURRENT_KEY = 'figura.gradient.v1';
const FILE_FORMAT = 'figura-gradients';

const g = (id: string, name: string, ...s: [number, string, number?][]): GradientPreset => ({
  id, name, builtin: true, stops: s.map(([pos, color, alpha = 100]) => ({ pos, color, alpha })),
});

/** Gradienty wbudowane. */
export const BUILTIN_GRADIENTS: GradientPreset[] = [
  g('g-bw', 'Czarny → biały', [0, '#000000'], [100, '#ffffff']),
  g('g-wb', 'Biały → czarny', [0, '#ffffff'], [100, '#000000']),
  g('g-fade', 'Czarny → przezroczysty', [0, '#000000'], [100, '#000000', 0]),
  g('g-fadew', 'Biały → przezroczysty', [0, '#ffffff'], [100, '#ffffff', 0]),
  g('g-rainbow', 'Tęcza', [0, '#ff0000'], [17, '#ffff00'], [33, '#00ff00'], [50, '#00ffff'], [67, '#0000ff'], [83, '#ff00ff'], [100, '#ff0000']),
  g('g-sunset', 'Zachód słońca', [0, '#2b1055'], [35, '#a8326f'], [65, '#f26b3a'], [100, '#ffd36b']),
  g('g-ocean', 'Ocean', [0, '#012a4a'], [50, '#0077b6'], [100, '#90e0ef']),
  g('g-forest', 'Las', [0, '#0b3d20'], [55, '#2d8a3e'], [100, '#c6e48b']),
  g('g-fire', 'Ogień', [0, '#1a0000'], [30, '#b01c0a'], [65, '#ff8c00'], [100, '#fff3a0']),
  g('g-neon', 'Neon', [0, '#00f5ff'], [50, '#7a00ff'], [100, '#ff00c8']),
  g('g-gold', 'Złoto', [0, '#7a5200'], [25, '#ffd700'], [50, '#fff6b0'], [75, '#e0a800'], [100, '#7a5200']),
  g('g-copper', 'Miedź', [0, '#5c2a0e'], [30, '#c87533'], [55, '#f3c19a'], [80, '#b4602a'], [100, '#4a1f08']),
  g('g-chrome', 'Chrom', [0, '#f5f7fa'], [30, '#7d8590'], [50, '#2b2f36'], [70, '#9aa3ad'], [100, '#ffffff']),
  g('g-steel', 'Stal', [0, '#4a4f57'], [35, '#d7dbe0'], [65, '#8a9099'], [100, '#3b3f45']),
  g('g-pastel', 'Pastele', [0, '#ffd1dc'], [50, '#d7c5ff'], [100, '#bde0fe']),
];

export const newGradientId = (): string => `ug-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const HEX = /^#[0-9a-f]{6}$/i;
const clampN = (v: unknown, def: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : def);

/** Bezpieczne punkty gradientu z dowolnego obiektu; mniej niż 2 poprawne punkty daje null. */
export function reviveStops(raw: any): GradStop[] | null {
  if (!Array.isArray(raw)) return null;
  const out = raw
    .filter((s) => s && typeof s.color === 'string' && HEX.test(s.color.trim()))
    .slice(0, 32)
    .map((s) => ({ pos: clampN(s.pos, 0), color: s.color.trim().toLowerCase(), alpha: clampN(s.alpha, 100) }));
  return out.length >= 2 ? out : null;
}

export function revivePreset(raw: any, id?: string): GradientPreset | null {
  const stops = reviveStops(raw?.stops);
  if (!stops || typeof raw?.name !== 'string' || !raw.name.trim()) return null;
  return { id: id ?? (typeof raw.id === 'string' && raw.id ? raw.id : newGradientId()), name: raw.name.trim().slice(0, 80), stops };
}

export function loadUserGradients(): GradientPreset[] {
  try {
    const arr = JSON.parse(persist.get(PRESETS_KEY) || '[]');
    return Array.isArray(arr) ? arr.map((r) => revivePreset(r)).filter((p): p is GradientPreset => !!p) : [];
  } catch {
    return [];
  }
}

export function saveUserGradients(list: GradientPreset[]): void {
  try {
    persist.set(PRESETS_KEY, JSON.stringify(list.map(({ id, name, stops }) => ({ id, name, stops }))));
  } catch {
    /* brak dostępu do pamięci: presety działają do końca sesji okna */
  }
}

/** Czy punkty są takie same (do znacznika „zmieniony”). */
export const sameStops = (a: GradStop[] | undefined, b: GradStop[]): boolean => !!a && JSON.stringify(a) === JSON.stringify(b);

/** Bieżący wybór gradientu (wraca po restarcie): `stops` null = kolor główny → dodatkowy. */
export function loadCurrentGradient(): { stops: GradStop[] | null; presetId: string } {
  try {
    const raw = JSON.parse(persist.get(CURRENT_KEY) || 'null');
    const stops = reviveStops(raw?.stops);
    return stops ? { stops, presetId: typeof raw?.presetId === 'string' ? raw.presetId : '' } : { stops: null, presetId: COLORS_GRADIENT_ID };
  } catch {
    return { stops: null, presetId: COLORS_GRADIENT_ID };
  }
}

let currentTimer: ReturnType<typeof setTimeout> | null = null;
export function saveCurrentGradient(stops: GradStop[] | undefined, presetId: string): void {
  if (currentTimer) clearTimeout(currentTimer);
  currentTimer = setTimeout(() => {
    currentTimer = null;
    persist.set(CURRENT_KEY, JSON.stringify({ stops: stops ?? null, presetId }));
  }, 300);
}

/** Wartość CSS paska gradientu (do miniatur; krycie punktów widać na szachownicy pod spodem). */
export function gradientCss(stops: GradStop[]): string {
  const s = [...stops].sort((a, b) => a.pos - b.pos);
  return `linear-gradient(to right, ${s.map((x) => `rgba(${parseInt(x.color.slice(1, 3), 16)},${parseInt(x.color.slice(3, 5), 16)},${parseInt(x.color.slice(5, 7), 16)},${x.alpha / 100}) ${x.pos}%`).join(',')})`;
}

export const GRADIENT_FILE_FILTERS = [{ name: 'Gradienty Figura (.fgrad, .json)', extensions: ['fgrad', 'json'] }];

export function gradientsToFile(list: GradientPreset[]): Uint8Array {
  return new TextEncoder().encode(JSON.stringify({ format: FILE_FORMAT, version: 1, gradients: list.map(({ name, stops }) => ({ name, stops })) }, null, 2));
}

export function gradientsFromFile(data: Uint8Array): GradientPreset[] {
  try {
    const obj = JSON.parse(new TextDecoder().decode(data));
    const arr = Array.isArray(obj) ? obj : obj?.format === FILE_FORMAT && Array.isArray(obj.gradients) ? obj.gradients : [];
    return arr.map((r: any) => revivePreset(r, newGradientId())).filter((p: GradientPreset | null): p is GradientPreset => !!p);
  } catch {
    return [];
  }
}

/** Opcje gradientu wypełnienia figur i zamkniętych krzywych (punkty pochodzą z aktualnie wybranego gradientu). */
export interface FillGradientOpts {
  type: FillGradientType;
  angle: number;
  reverse: boolean;
}
export const DEFAULT_FILL_GRADIENT_OPTS: FillGradientOpts = { type: 'linear', angle: 0, reverse: false };
