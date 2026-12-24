/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { persist } from './Persist.ts';

/** Jedna pieczątka: przycięta do zawartości bitmapa (PNG jako data URL) z nazwą warstwy, z której pochodzi. */
export interface StampItem {
  name: string;
  w: number;
  h: number;
  png: string;
}

/** Zestaw pieczątek (np. warstwy jednego pliku .ryc). Pędzle odwołują się do zestawu przez `id`. */
export interface StampSetData {
  id: string;
  name: string;
  items: StampItem[];
}

/** Najdłuższy bok zapamiętanej pieczątki (px) i największa liczba pieczątek w zestawie: pamięć przeglądarki jest ograniczona. */
export const STAMP_MAX_SIDE = 384;
export const STAMP_MAX_COUNT = 64;

const KEY = 'figura.stampSets.v1';
const sets = new Map<string, StampSetData>();
let loaded = false;
const decoded = new Map<string, HTMLCanvasElement | 'loading' | 'bad'>();
const listeners = new Set<() => void>();
let version = 0;

const notify = () => {
  version++;
  listeners.forEach((f) => f());
};
/** Zmiana (zestaw dodany albo bitmapa zdekodowana): okna i miniatury odświeżają się, gdy pieczątki są już gotowe. */
export const subscribeStamps = (f: () => void): (() => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const stampVersion = (): number => version;

const reviveItem = (r: any): StampItem | null =>
  r && typeof r.png === 'string' && r.png.startsWith('data:image/') && Number.isFinite(r.w) && Number.isFinite(r.h) && r.w > 0 && r.h > 0
    ? { name: typeof r.name === 'string' ? r.name.slice(0, 80) : '', w: Math.round(r.w), h: Math.round(r.h), png: r.png }
    : null;

export function reviveSet(r: any): StampSetData | null {
  if (!r || typeof r.id !== 'string' || !Array.isArray(r.items)) return null;
  const items = r.items.map(reviveItem).filter((x: StampItem | null): x is StampItem => !!x).slice(0, STAMP_MAX_COUNT);
  return items.length ? { id: r.id, name: typeof r.name === 'string' ? r.name.slice(0, 80) : 'Pieczątki', items } : null;
}

function ensureLoadedFromStore(): void {
  if (loaded) return;
  loaded = true;
  try {
    const arr = JSON.parse(persist.get(KEY) || '[]');
    if (Array.isArray(arr)) for (const r of arr) { const s = reviveSet(r); if (s) sets.set(s.id, s); }
  } catch {
    /* uszkodzony zapis: biblioteka startuje pusta */
  }
}

function save(): boolean {
  try {
    persist.set(KEY, JSON.stringify([...sets.values()]));
    return true;
  } catch {
    return false; // brak miejsca w pamięci przeglądarki: zestaw działa do końca sesji
  }
}

export const getStampSet = (id: string | undefined | null): StampSetData | null => {
  ensureLoadedFromStore();
  return id ? sets.get(id) ?? null : null;
};

/** Dodaje (lub podmienia) zestaw w bibliotece; zwraca false, gdy nie udało się go zapisać na stałe. */
export function addStampSet(s: StampSetData): boolean {
  ensureLoadedFromStore();
  sets.set(s.id, s);
  for (let i = 0; i < s.items.length; i++) decoded.delete(`${s.id}:${i}`);
  const ok = save();
  notify();
  return ok;
}

/** Usuwa zestawy, do których nie odwołuje się żaden pędzel (`keep` = identyfikatory w użyciu). */
export function pruneStampSets(keep: Set<string>): void {
  ensureLoadedFromStore();
  let changed = false;
  for (const id of [...sets.keys()]) {
    if (!keep.has(id)) {
      sets.delete(id);
      for (const k of [...decoded.keys()]) if (k.startsWith(id + ':')) decoded.delete(k);
      changed = true;
    }
  }
  if (changed) save();
}

export const newStampSetId = (): string => `s-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** Bitmapa pieczątki gotowa do rysowania (null, dopóki się nie zdekodowała: wtedy zaczyna się dekodowanie). */
export function stampCanvas(setId: string, idx: number): HTMLCanvasElement | null {
  const key = `${setId}:${idx}`;
  const c = decoded.get(key);
  if (c && c !== 'loading' && c !== 'bad') return c;
  if (c) return null;
  const item = getStampSet(setId)?.items[idx];
  if (!item) return null;
  decoded.set(key, 'loading');
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement('canvas');
    cv.width = item.w;
    cv.height = item.h;
    cv.getContext('2d')!.drawImage(img, 0, 0, item.w, item.h);
    decoded.set(key, cv);
    notify();
  };
  img.onerror = () => decoded.set(key, 'bad');
  img.src = item.png;
  return null;
}

/** Zaczyna dekodować wszystkie pieczątki zestawu (przed pierwszym pociągnięciem). */
export function preloadStampSet(setId: string | undefined | null): void {
  const s = getStampSet(setId);
  if (s) for (let i = 0; i < s.items.length; i++) stampCanvas(s.id, i);
}

const loadImage = (url: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

export interface RycImport {
  set: StampSetData;
  /** warstwy pominięte: grupy, korekcje, wektorowe (nie mają zapisanej bitmapy) i puste */
  skipped: number;
  /** warstw nie wczytano z powodu limitu pieczątek w zestawie */
  overLimit: number;
}

/**
 * Wczytuje warstwy rastrowe pliku .ryc jako pieczątki: każda niepusta warstwa jest przycinana do swojej zawartości
 * i (gdy trzeba) zmniejszana do `STAMP_MAX_SIDE`. Kolejność jak w pliku (od dolnej warstwy). Zwraca null, gdy to nie jest plik .ryc.
 */
export async function importStampsFromRyc(data: Uint8Array, fileName: string): Promise<RycImport | null> {
  let doc: any;
  try {
    doc = JSON.parse(new TextDecoder().decode(data));
  } catch {
    return null;
  }
  if (!doc || !Array.isArray(doc.layers)) return null;
  const W = Math.max(1, doc.width | 0), H = Math.max(1, doc.height | 0);
  const items: StampItem[] = [];
  let skipped = 0, overLimit = 0;
  const work = document.createElement('canvas');
  work.width = W;
  work.height = H;
  const wctx = work.getContext('2d', { willReadFrequently: true })!;
  for (const l of doc.layers) {
    if (!l || l.isGroup || l.isAdjustment || l.isVector || typeof l.dataUrl !== 'string' || !l.dataUrl) { skipped++; continue; }
    const img = await loadImage(l.dataUrl);
    if (!img) { skipped++; continue; }
    wctx.clearRect(0, 0, W, H);
    wctx.drawImage(img, 0, 0);
    const px = wctx.getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) {
      const row = y * W * 4;
      for (let x = 0; x < W; x++) {
        if (px[row + x * 4 + 3] > 0) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) { skipped++; continue; }
    if (items.length >= STAMP_MAX_COUNT) { overLimit++; continue; }
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
    const k = Math.min(1, STAMP_MAX_SIDE / Math.max(cw, ch));
    const w = Math.max(1, Math.round(cw * k)), h = Math.max(1, Math.round(ch * k));
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const octx = out.getContext('2d')!;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(work, x0, y0, cw, ch, 0, 0, w, h);
    items.push({ name: typeof l.name === 'string' ? l.name.slice(0, 80) : `Pieczątka ${items.length + 1}`, w, h, png: out.toDataURL('image/png') });
  }
  work.width = work.height = 0;
  if (!items.length) return { set: { id: '', name: '', items: [] }, skipped, overLimit };
  return { set: { id: newStampSetId(), name: fileName.replace(/\.[^/.]+$/, '') || 'Pieczątki', items }, skipped, overLimit };
}
