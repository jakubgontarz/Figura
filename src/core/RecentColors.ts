/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';
import { persist } from './Persist.ts';

/**
 * Ostatnio używane kolory (panel „Kolor”, rząd próbek pod wybierakiem). Najnowszy kolor jest pierwszy, powtórzenia są
 * przesuwane na początek, lista ma `MAX` pozycji i jest zapamiętywana między uruchomieniami (`Persist`).
 * Zapisuje się sam kolor (#RRGGBB); przezroczystość zostaje taka, jaka jest w polu, do którego kolor wstawiamy.
 */
const KEY = 'figura.colors.v1';
export const MAX_RECENT_COLORS = 24;

type Listener = () => void;

let items: string[] | null = null;
const listeners = new Set<Listener>();

function load(): string[] {
  if (items) return items;
  try {
    const r = JSON.parse(persist.get(KEY) || '[]');
    items = Array.isArray(r) ? r.filter((x): x is string => typeof x === 'string' && /^#[0-9A-F]{6}$/.test(x)).slice(0, MAX_RECENT_COLORS) : [];
  } catch {
    items = [];
  }
  return items;
}

function emit(): void {
  persist.set(KEY, JSON.stringify(items ?? []));
  listeners.forEach((l) => l());
}

/** Dodaje kolor (#RRGGBB, wielkie litery) na początek listy. */
export function pushRecentColor(hex: string): void {
  const h = hex.toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(h)) return;
  const cur = load();
  if (cur[0] === h) return;
  items = [h, ...cur.filter((x) => x !== h)].slice(0, MAX_RECENT_COLORS);
  emit();
}

export function clearRecentColors(): void {
  items = [];
  emit();
}

function subscribe(cb: Listener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Hook: bieżąca lista (nowa tablica po każdej zmianie, więc nadaje się do `useSyncExternalStore`). */
export function useRecentColors(): string[] {
  return useSyncExternalStore(subscribe, load, load);
}
