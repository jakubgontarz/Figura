/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';
import { persist } from './Persist.ts';

/**
 * Biblioteka palet próbek kolorów. Palety wbudowane są tylko do odczytu; własne (dodane, zduplikowane, zaimportowane)
 * zapisują się w pamięci aplikacji: w przeglądarce w `localStorage`, w Tauri w pliku stanu w folderze użytkownika
 * (patrz `Persist.ts`). Zapamiętywana jest też wybrana paleta.
 */
export interface Palette {
  id: string;
  name: string;
  /** kolory jako #RRGGBB */
  colors: string[];
  builtin?: boolean;
}

const MAX_PALETTE_COLORS = 256;

// Domyślna 32-kolorowa paleta Paint.NET
const DEFAULT_PALETTE_HEX = [
  '#000000', '#404040', '#FF0000', '#FF6A00', '#FFD800', '#B6FF00', '#4CFF00', '#00FF21',
  '#00FF90', '#00FFFF', '#0094FF', '#0026FF', '#4800FF', '#B200FF', '#FF00DC', '#FF006E',
  '#FFFFFF', '#808080', '#7F0000', '#7F3300', '#7F6A00', '#5B7F00', '#267F00', '#007F0E',
  '#007F46', '#007F7F', '#004A7F', '#00137F', '#24007F', '#59007F', '#7F006E', '#7F0037',
];

const hsl = (h: number, s: number, l: number): string => {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const x = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${x(f(0))}${x(f(8))}${x(f(4))}`.toUpperCase();
};

const GRAYS = Array.from({ length: 16 }, (_, i) => {
  const v = Math.round((i / 15) * 255).toString(16).padStart(2, '0');
  return `#${v}${v}${v}`.toUpperCase();
});
const PASTELS = Array.from({ length: 24 }, (_, i) => hsl((i * 15) % 360, 70, i < 12 ? 80 : 68));
const EARTH = ['#3B2A1E', '#5A3D2B', '#7B5A3C', '#9C7A54', '#BFA07A', '#DCC7A1', '#F1E6CC', '#4F5B3A', '#6F7F4B', '#8FA05E', '#B5C285', '#D8E0B4', '#5B6770', '#7C8B96', '#A3B1BA', '#CBD5DA'];
const SKIN = ['#FFE0D1', '#F8CDB5', '#EDB896', '#DDA07B', '#C98B66', '#B27553', '#94603F', '#774B30', '#5C3A25', '#432A1A'];

const BUILTIN_PALETTES: Palette[] = [
  { id: 'builtin-default', name: 'Domyślna', colors: DEFAULT_PALETTE_HEX, builtin: true },
  { id: 'builtin-grays', name: 'Odcienie szarości', colors: GRAYS, builtin: true },
  { id: 'builtin-pastel', name: 'Pastelowe', colors: PASTELS, builtin: true },
  { id: 'builtin-earth', name: 'Ziemia i natura', colors: EARTH, builtin: true },
  { id: 'builtin-skin', name: 'Odcienie skóry', colors: SKIN, builtin: true },
];

const KEY = 'figura.palettes.v1';
const hexOk = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

interface State {
  user: Palette[];
  activeId: string;
}

let state: State | null = null;
const listeners = new Set<() => void>();
let snapshot: { all: Palette[]; active: Palette; activeId: string } | null = null;

function load(): State {
  if (state) return state;
  state = { user: [], activeId: BUILTIN_PALETTES[0].id };
  try {
    const r = JSON.parse(persist.get(KEY) || 'null');
    if (r && Array.isArray(r.user)) {
      state.user = r.user
        .filter((p: any) => p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.colors))
        .map((p: any) => ({ id: p.id, name: p.name, colors: p.colors.filter(hexOk).map((c: string) => c.toUpperCase()).slice(0, MAX_PALETTE_COLORS) }));
    }
    if (r && typeof r.activeId === 'string') state.activeId = r.activeId;
  } catch {
    /* uszkodzony zapis: zaczynamy od domyślnej palety */
  }
  return state;
}

function commit(next: State): void {
  state = next;
  snapshot = null;
  persist.set(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

function getSnapshot() {
  if (snapshot) return snapshot;
  const s = load();
  const all = [...BUILTIN_PALETTES, ...s.user];
  const active = all.find((p) => p.id === s.activeId) ?? all[0];
  snapshot = { all, active, activeId: active.id };
  return snapshot;
}

const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function uniqueName(base: string): string {
  const names = new Set(getSnapshot().all.map((p) => p.name));
  if (!names.has(base)) return base;
  for (let n = 2; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`;
}

export const palettes = {
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  snapshot: getSnapshot,
  select(id: string): void {
    if (getSnapshot().all.some((p) => p.id === id)) commit({ ...load(), activeId: id });
  },
  /** Nowa pusta (albo z podanymi kolorami) paleta, od razu wybrana. */
  create(name: string, colors: string[] = []): Palette {
    const p: Palette = { id: newId(), name: uniqueName(name.trim() || 'Nowa paleta'), colors: colors.filter(hexOk).map((c) => c.toUpperCase()).slice(0, MAX_PALETTE_COLORS) };
    commit({ user: [...load().user, p], activeId: p.id });
    return p;
  },
  duplicate(id: string): Palette | null {
    const src = getSnapshot().all.find((p) => p.id === id);
    return src ? palettes.create(src.builtin ? `${src.name} (kopia)` : `${src.name} (kopia)`, src.colors) : null;
  },
  rename(id: string, name: string): void {
    const s = load();
    const n = name.trim();
    if (!n) return;
    commit({ ...s, user: s.user.map((p) => (p.id === id ? { ...p, name: n } : p)) });
  },
  remove(id: string): void {
    const s = load();
    if (!s.user.some((p) => p.id === id)) return;
    commit({ user: s.user.filter((p) => p.id !== id), activeId: s.activeId === id ? BUILTIN_PALETTES[0].id : s.activeId });
  },
  /**
   * Dodaje kolor na początek aktywnej palety. Paleta wbudowana jest tylko do odczytu, więc kolor trafia do jej kopii
   * („Moja paleta”), która zostaje aktywna. Zwraca false, gdy kolor już jest albo paleta jest pełna.
   */
  addColor(hex: string): boolean {
    if (!hexOk(hex)) return false;
    const c = hex.toUpperCase();
    const act = getSnapshot().active;
    if (act.colors.includes(c) || act.colors.length >= MAX_PALETTE_COLORS) return false;
    if (act.builtin) {
      palettes.create(uniqueName('Moja paleta'), [c, ...act.colors]);
      return true;
    }
    const s = load();
    commit({ ...s, user: s.user.map((p) => (p.id === act.id ? { ...p, colors: [c, ...p.colors] } : p)) });
    return true;
  },
  /** Usuwa kolor z aktywnej palety własnej (wbudowanych nie zmienia). */
  removeColor(hex: string): boolean {
    const act = getSnapshot().active;
    if (act.builtin) return false;
    const s = load();
    commit({ ...s, user: s.user.map((p) => (p.id === act.id ? { ...p, colors: p.colors.filter((x) => x !== hex.toUpperCase()) } : p)) });
    return true;
  },
};

/** Zestaw palet i aktywna paleta (odświeża komponent przy zmianie). */
export function usePalettes() {
  return useSyncExternalStore(palettes.subscribe, getSnapshot, getSnapshot);
}

// ---- Format GIMP (.gpl) ----

export function paletteToGpl(p: Palette): string {
  const lines = ['GIMP Palette', `Name: ${p.name}`, 'Columns: 8', '#'];
  for (const c of p.colors) {
    const n = parseInt(c.slice(1), 16);
    lines.push(`${String((n >> 16) & 255).padStart(3)} ${String((n >> 8) & 255).padStart(3)} ${String(n & 255).padStart(3)}\t${c}`);
  }
  return lines.join('\n') + '\n';
}

export function paletteFromGpl(text: string, fallbackName: string): { name: string; colors: string[] } | null {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  if (!/^GIMP Palette/i.test(lines[0] ?? '')) return null;
  let name = fallbackName;
  const colors: string[] = [];
  for (const l of lines.slice(1)) {
    const nm = /^Name:\s*(.+)$/i.exec(l);
    if (nm) {
      name = nm[1].trim();
      continue;
    }
    const m = /^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})/.exec(l);
    if (m) {
      const [r, g, b] = [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)));
      const hex = '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
      if (!colors.includes(hex)) colors.push(hex);
    }
  }
  return colors.length ? { name, colors: colors.slice(0, MAX_PALETTE_COLORS) } : null;
}
