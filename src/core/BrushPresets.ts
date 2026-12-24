/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { persist } from './Persist.ts';
import type { BrushParams, BrushSettings, DynMap } from './types.ts';
import { cloneParams, defaultParams, reviveParams } from './BrushTip.ts';
import { addStampSet, getStampSet, reviveSet, type StampSetData } from './StampLibrary.ts';

/** Preset pędzla: kształt, rozmiar, twardość, odstęp i pełna dynamika (bez koloru i trybu mieszania). */
export interface BrushPreset {
  id: string;
  name: string;
  size: number;
  hardness: number;
  spacing: number;
  antiAliasing: boolean;
  params: BrushParams;
  /** Wbudowany (tylko do odczytu) */
  builtin?: boolean;
}

/** Część ustawień pędzla zapisywana w presecie. */
export type BrushCore = Pick<BrushSettings, 'size' | 'hardness' | 'spacing' | 'antiAliasing' | 'params'>;

const PRESETS_KEY = 'figura.brushPresets.v1';
const CURRENT_KEY = 'figura.brush.v1';
const FILE_FORMAT = 'figura-brushes';

const dm = (src: DynMap['src'], min = 0, max = 100): DynMap => ({ src, min, max });
const mk = (id: string, name: string, size: number, hardness: number, spacing: number, o: Partial<BrushParams> = {}, antiAliasing = true): BrushPreset => ({
  id, name, size, hardness, spacing, antiAliasing, builtin: true, params: { ...defaultParams(), ...o },
});

/** Pędzle wbudowane: od podstawowych po artystyczne (większość reaguje na nacisk pisaka). */
export const BUILTIN_BRUSHES: BrushPreset[] = [
  mk('b-hard', 'Okrągły twardy', 20, 90, 15),
  mk('b-soft', 'Okrągły miękki', 40, 20, 15),
  mk('b-airbrush', 'Aerograf', 70, 0, 8, { flow: 14, dynFlow: dm('pressure', 0, 100) }),
  mk('b-pen', 'Pióro (nacisk → rozmiar)', 12, 100, 4, { dynSize: dm('pressure', 8, 100), smoothing: 25 }),
  mk('b-ink', 'Tusz (prędkość i nacisk)', 14, 100, 3, { dynSize: dm('pressure', 15, 100), dynFlow: dm('speed', 100, 70), smoothing: 35, sensitivity: 20 }),
  mk('b-pencil', 'Ołówek', 8, 85, 6, { grain: 65, grainScale: 55, flow: 55, dynFlow: dm('pressure', 10, 100), dynSize: dm('pressure', 55, 100), roundness: 90 }),
  mk('b-charcoal', 'Węgiel', 30, 60, 5, { shape: 'chalk', grain: 70, grainScale: 80, flow: 65, dynFlow: dm('pressure', 15, 100), angleMode: 'random' }),
  mk('b-chalk', 'Kreda', 36, 70, 6, { shape: 'chalk', grain: 45, flow: 80, angleMode: 'random', dynSize: dm('pressure', 50, 100) }),
  mk('b-marker', 'Marker', 26, 100, 4, { shape: 'square', angle: 35, roundness: 55, flow: 90, dynFlow: dm('none') }),
  mk('b-calligraphy', 'Kaligrafia', 30, 100, 3, { roundness: 22, angle: 40, dynSize: dm('pressure', 35, 100) }),
  mk('b-flat', 'Pędzel płaski (włosie)', 54, 85, 2, { shape: 'bristle', roundness: 38, angle: 90, angleMode: 'follow', flow: 85, dynFlow: dm('pressure', 40, 100), smoothing: 15 }),
  mk('b-oil', 'Pędzel olejny', 46, 80, 3, { shape: 'bristle', roundness: 70, angle: 90, angleMode: 'follow', angleJitter: 8, flow: 92, grain: 25, grainScale: 70, dynSize: dm('pressure', 55, 100), sizeJitter: 6 }),
  mk('b-watercolor', 'Akwarela', 60, 25, 6, { flow: 22, grain: 40, grainScale: 150, sizeJitter: 10, dynFlow: dm('pressure', 15, 100), dynSize: dm('pressure', 60, 100) }),
  mk('b-spray', 'Spray', 80, 40, 12, { flow: 35, scatter: 70, count: 6, sizeJitter: 85, dynFlow: dm('pressure', 20, 100) }),
  mk('b-splatter', 'Rozpryski', 36, 100, 40, { shape: 'splatter', angleMode: 'random', scatter: 40, count: 2, sizeJitter: 30 }),
  mk('b-stars', 'Gwiazdki', 24, 100, 90, { shape: 'star', angleMode: 'random', scatter: 90, count: 2, sizeJitter: 60, dynSize: dm('pressure', 30, 100) }),
  mk('b-hatch', 'Szrafowanie', 40, 100, 5, { shape: 'diamond', roundness: 12, angle: 45, flow: 70, dynFlow: dm('pressure', 20, 100) }),
];

// ---------------------------------------------------------------------------------------------------------------
// Presety użytkownika (Persist: plik stanu w folderze użytkownika w Tauri, localStorage w przeglądarce)
// ---------------------------------------------------------------------------------------------------------------

const num = (v: unknown, def: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);

/** Odtwarza preset z dowolnego obiektu (plik, starszy zapis); zwraca null, gdy to nie jest preset. */
export function revivePreset(raw: any, id?: string): BrushPreset | null {
  if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string' || !raw.name.trim()) return null;
  return {
    id: id ?? (typeof raw.id === 'string' && raw.id ? raw.id : newId()),
    name: raw.name.trim().slice(0, 80),
    size: num(raw.size, 20, 1, 2000),
    hardness: num(raw.hardness, 90, 0, 100),
    spacing: num(raw.spacing, 15, 1, 500),
    antiAliasing: typeof raw.antiAliasing === 'boolean' ? raw.antiAliasing : true,
    params: reviveParams(raw.params),
  };
}

export const newId = (): string => `u-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function loadUserBrushes(): BrushPreset[] {
  try {
    const arr = JSON.parse(persist.get(PRESETS_KEY) || '[]');
    if (!Array.isArray(arr)) return [];
    return arr.map((r) => revivePreset(r)).filter((p): p is BrushPreset => !!p);
  } catch {
    return [];
  }
}

export function saveUserBrushes(list: BrushPreset[]): void {
  try {
    persist.set(PRESETS_KEY, JSON.stringify(list.map(({ id, name, size, hardness, spacing, antiAliasing, params }) => ({ id, name, size, hardness, spacing, antiAliasing, params }))));
  } catch {
    /* brak dostępu do pamięci: presety działają do końca sesji okna */
  }
}

export const brushCoreOf = (p: BrushPreset): BrushCore => ({ size: p.size, hardness: p.hardness, spacing: p.spacing, antiAliasing: p.antiAliasing, params: cloneParams(p.params) });

/** Czy ustawienia pędzla są takie same jak w presecie (do znacznika „zmodyfikowany”). */
export function sameAsPreset(s: BrushCore, p: BrushPreset): boolean {
  return s.size === p.size && s.hardness === p.hardness && s.spacing === p.spacing && s.antiAliasing === p.antiAliasing && JSON.stringify(s.params ?? defaultParams()) === JSON.stringify(p.params);
}

// ---------------------------------------------------------------------------------------------------------------
// Bieżący pędzel (przywracany po ponownym uruchomieniu)
// ---------------------------------------------------------------------------------------------------------------

export function loadCurrentBrush(): { core: BrushCore; presetId: string } | null {
  try {
    const raw = JSON.parse(persist.get(CURRENT_KEY) || 'null');
    const p = revivePreset({ name: 'x', ...raw });
    if (!p) return null;
    return { core: brushCoreOf(p), presetId: typeof raw?.presetId === 'string' ? raw.presetId : '' };
  } catch {
    return null;
  }
}

let currentTimer: ReturnType<typeof setTimeout> | null = null;
/** Zapamiętuje bieżący pędzel z krótkim opóźnieniem (przeciąganie suwaka nie zapisuje się przy każdym kroku). */
export function saveCurrentBrush(s: BrushCore, presetId: string): void {
  if (currentTimer) clearTimeout(currentTimer);
  currentTimer = setTimeout(() => {
    currentTimer = null;
    try {
      persist.set(CURRENT_KEY, JSON.stringify({ size: s.size, hardness: s.hardness, spacing: s.spacing, antiAliasing: s.antiAliasing, params: s.params ?? defaultParams(), presetId }));
    } catch {
      /* brak dostępu do pamięci: pędzel działa do końca sesji */
    }
  }, 300);
}

// ---------------------------------------------------------------------------------------------------------------
// Eksport i import (plik JSON)
// ---------------------------------------------------------------------------------------------------------------

export const BRUSH_FILE_FILTERS = [{ name: 'Pędzle Figura (.fbrush, .json)', extensions: ['fbrush', 'json'] }];

export function brushesToFile(list: BrushPreset[]): Uint8Array {
  const brushes = list.map(({ name, size, hardness, spacing, antiAliasing, params }) => ({ name, size, hardness, spacing, antiAliasing, params }));
  // pieczątki są w bibliotece, a pędzel tylko się do nich odwołuje: do pliku dołączamy używane zestawy
  const stampSets: StampSetData[] = [];
  for (const b of brushes) {
    const set = getStampSet(b.params.stamp?.setId);
    if (set && !stampSets.some((x) => x.id === set.id)) stampSets.push(set);
  }
  return new TextEncoder().encode(JSON.stringify({ format: FILE_FORMAT, version: 2, brushes, ...(stampSets.length ? { stampSets } : {}) }, null, 2));
}

/** Odczytuje plik z pędzlami; zwraca presety z nowymi identyfikatorami (puste, gdy to nie jest plik pędzli). */
export function brushesFromFile(data: Uint8Array): BrushPreset[] {
  try {
    const obj = JSON.parse(new TextDecoder().decode(data));
    if (Array.isArray(obj?.stampSets)) for (const r of obj.stampSets) { const set = reviveSet(r); if (set && !getStampSet(set.id)) addStampSet(set); }
    const arr = Array.isArray(obj) ? obj : obj?.format === FILE_FORMAT && Array.isArray(obj.brushes) ? obj.brushes : [];
    return arr.map((r: any) => revivePreset(r, newId())).filter((p: BrushPreset | null): p is BrushPreset => !!p);
  } catch {
    return [];
  }
}
