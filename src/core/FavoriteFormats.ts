/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';
import { persist } from './Persist.ts';
import { LENGTH_UNITS, UNIT_LABEL, type LengthUnit, unitToPx } from './Units.ts';

/**
 * Ulubione formaty nowego dokumentu (okno „Nowy dokument” → „Dodaj do ulubionych”, ekran powitalny → karty „Ulubione formaty”).
 * Wymiary są zapamiętane w jednostce, w której użytkownik je wpisał (np. 210 × 297 mm), a nie w pikselach, żeby wracały
 * dokładnie takie same przy każdej rozdzielczości. Klucz `figura.*` sprawia, że lista wchodzi też do eksportu/importu ustawień.
 */
export interface FavoriteFormat {
  id: string;
  /** Nazwa nadana przez użytkownika (opcjonalna) */
  name?: string;
  /** Wymiary w jednostce `unit` */
  width: number;
  height: number;
  /** Jednostka domyślna formatu */
  unit: LengthUnit;
  dpi: number;
}

const KEY = 'figura.favorites.v1';
const MAX = 24;
const MAX_NAME = 60;

let items: FavoriteFormat[] | null = null;
const listeners = new Set<() => void>();

const sanitize = (raw: unknown): FavoriteFormat[] => {
  if (!Array.isArray(raw)) return [];
  const out: FavoriteFormat[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const { id, name, width, height, unit, dpi } = r as Record<string, unknown>;
    if (typeof id !== 'string' || !id) continue;
    if (typeof width !== 'number' || typeof height !== 'number' || !(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) continue;
    if (typeof unit !== 'string' || !(LENGTH_UNITS as readonly string[]).includes(unit)) continue;
    if (typeof dpi !== 'number' || !(dpi >= 1 && dpi <= 2400)) continue;
    const n = typeof name === 'string' ? name.trim().slice(0, MAX_NAME) : '';
    out.push({ id, ...(n ? { name: n } : {}), width, height, unit: unit as LengthUnit, dpi });
    if (out.length >= MAX) break;
  }
  return out;
};

const load = (): FavoriteFormat[] => {
  if (items) return items;
  try {
    items = sanitize(JSON.parse(persist.get(KEY) || '[]'));
  } catch {
    items = [];
  }
  return items;
};

/** Zapisuje NOWĄ tablicę (niezmienną), żeby `useSyncExternalStore` zauważył zmianę. */
const commit = (next: FavoriteFormat[]) => {
  items = next;
  persist.set(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
};

const same = (a: FavoriteFormat, b: Pick<FavoriteFormat, 'width' | 'height' | 'unit' | 'dpi'>) =>
  a.unit === b.unit && a.dpi === b.dpi && Math.abs(a.width - b.width) < 1e-6 && Math.abs(a.height - b.height) < 1e-6;

export const favorites = {
  list(): FavoriteFormat[] {
    return load();
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  /** Ulubiony format o tych samych wymiarach, jednostce i dpi (albo undefined). */
  find(f: Pick<FavoriteFormat, 'width' | 'height' | 'unit' | 'dpi'>): FavoriteFormat | undefined {
    return load().find((x) => same(x, f));
  },
  /** Dodaje format na koniec listy; ten sam format (wymiary + jednostka + dpi) nie powtarza się, tylko dostaje nową nazwę. */
  add(f: Omit<FavoriteFormat, 'id'>): void {
    const name = f.name?.trim().slice(0, MAX_NAME);
    const cur = load();
    const dup = cur.find((x) => same(x, f));
    if (dup) {
      if ((dup.name ?? '') !== (name ?? '')) commit(cur.map((x) => (x === dup ? { ...x, name: name || undefined } : x)));
      return;
    }
    const entry: FavoriteFormat = { id: `fav_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...(name ? { name } : {}), width: f.width, height: f.height, unit: f.unit, dpi: f.dpi };
    commit([...cur, entry].slice(-MAX));
  },
  remove(id: string): void {
    const cur = load();
    if (cur.some((x) => x.id === id)) commit(cur.filter((x) => x.id !== id));
  },
};

/** Lista ulubionych jako hook (odświeża komponent przy każdej zmianie). */
export const useFavoriteFormats = (): FavoriteFormat[] => useSyncExternalStore(favorites.subscribe, favorites.list, favorites.list);

const DECIMALS: Record<LengthUnit, number> = { px: 0, mm: 2, cm: 3, in: 3 };
const fmtNum = (v: number, unit: LengthUnit): string => {
  const k = 10 ** DECIMALS[unit];
  return String(Math.round(v * k) / k).replace('.', ',');
};

/** „210 × 297 mm” */
export const favoriteDims = (f: FavoriteFormat): string => `${fmtNum(f.width, f.unit)} × ${fmtNum(f.height, f.unit)} ${UNIT_LABEL[f.unit]}`;

/** Wymiary w pikselach dokumentu (przy rozdzielczości formatu). */
export const favoritePx = (f: FavoriteFormat): { w: number; h: number } => ({
  w: Math.max(1, Math.round(unitToPx(f.width, f.unit, f.dpi))),
  h: Math.max(1, Math.round(unitToPx(f.height, f.unit, f.dpi))),
});
