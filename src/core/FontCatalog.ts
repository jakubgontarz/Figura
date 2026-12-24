/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';
import { isTauri } from '../platform/index.ts';

/**
 * Katalog czcionek narzędzia Tekst. Źródła listy, od najlepszego:
 *  1. Tauri: komenda Rust `list_system_fonts` (pełna lista zainstalowanych rodzin; kod w TAURI.md),
 *  2. przeglądarka z Local Font Access (`queryLocalFonts`, Chromium): pełna lista po zgodzie użytkownika,
 *  3. wykrywanie po pomiarze typowych czcionek (zawsze dostępne, ale niepełne).
 * Rysowanie na płótnie używa czcionek po nazwie, więc działa każda zainstalowana. Katalog odświeża się sam, gdy okno
 * odzyskuje fokus (czcionka zainstalowana w trakcie pracy), a o zmianie informuje `setFontsChangedHook`.
 */

/** Rodziny ogólne - zawsze dostępne. */
const GENERIC_FONT_FAMILIES = ['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy', 'system-ui'];

/** Typowe czcionki Windows / macOS / Linux; na liście pojawiają się tylko te, które są naprawdę zainstalowane. */
const COMMON_SYSTEM_CANDIDATES = [
  'Arial', 'Arial Black', 'Arial Narrow', 'Bahnschrift', 'Book Antiqua', 'Bookman Old Style', 'Calibri', 'Cambria',
  'Candara', 'Century Gothic', 'Comic Sans MS', 'Consolas', 'Constantia', 'Corbel', 'Courier New', 'Ebrima',
  'Franklin Gothic Medium', 'Gabriola', 'Gadugi', 'Garamond', 'Georgia', 'Impact', 'Ink Free', 'Lucida Console',
  'Lucida Sans Unicode', 'Malgun Gothic', 'Microsoft Sans Serif', 'Palatino Linotype', 'Segoe Print', 'Segoe Script',
  'Segoe UI', 'Segoe UI Black', 'Segoe UI Light', 'Sitka Text', 'Sylfaen', 'Tahoma', 'Times New Roman',
  'Trebuchet MS', 'Verdana', 'Helvetica', 'Helvetica Neue', 'Avenir', 'Avenir Next', 'Baskerville', 'Didot',
  'Futura', 'Gill Sans', 'Optima', 'Palatino', 'Rockwell', 'American Typewriter', 'Menlo', 'Monaco', 'Courier',
  'Copperplate', 'Papyrus', 'Brush Script MT', 'Snell Roundhand', 'Marker Felt', 'Chalkboard', 'Noteworthy',
  'SF Pro Text', 'San Francisco', 'DejaVu Sans', 'DejaVu Serif', 'DejaVu Sans Mono', 'Liberation Sans',
  'Liberation Serif', 'Liberation Mono', 'Noto Sans', 'Noto Serif', 'Ubuntu', 'Cantarell', 'Droid Sans',
  'Algerian', 'Baskerville Old Face', 'Bauhaus 93', 'Bell MT', 'Berlin Sans FB', 'Bernard MT Condensed', 'Bodoni MT',
  'Britannic Bold', 'Broadway', 'Calisto MT', 'Castellar', 'Centaur', 'Century', 'Century Schoolbook', 'Colonna MT',
  'Cooper Black', 'Copperplate Gothic Bold', 'Curlz MT', 'Dubai', 'Edwardian Script ITC', 'Elephant', 'Engravers MT',
  'Felix Titling', 'Footlight MT Light', 'Forte', 'Freestyle Script', 'French Script MT', 'Gigi', 'Gill Sans MT',
  'Gloucester MT Extra Condensed', 'Goudy Old Style', 'Haettenschweiler', 'Harlow Solid Italic', 'Harrington',
  'High Tower Text', 'Informal Roman', 'Jokerman', 'Juice ITC', 'Kristen ITC', 'Kunstler Script', 'Leelawadee UI',
  'Lucida Bright', 'Lucida Calligraphy', 'Lucida Fax', 'Lucida Handwriting', 'Lucida Sans', 'Lucida Sans Typewriter',
  'Magneto', 'Maiandra GD', 'Matura MT Script Capitals', 'Mistral', 'Modern No. 20', 'Monotype Corsiva', 'MS Gothic',
  'MS Reference Sans Serif', 'MV Boli', 'Myanmar Text', 'Niagara Engraved', 'Niagara Solid', 'Nirmala UI', 'OCR A Extended',
  'Old English Text MT', 'Onyx', 'Palace Script MT', 'Parchment', 'Perpetua', 'Playbill', 'Poor Richard', 'Pristina',
  'Rage Italic', 'Ravie', 'Rockwell Condensed', 'Script MT Bold', 'Segoe UI Emoji', 'Segoe UI Semibold',
  'Segoe UI Symbol', 'Showcard Gothic', 'SimSun', 'Snap ITC', 'Stencil', 'Tempus Sans ITC', 'Tw Cen MT', 'Verdana Pro',
  'Viner Hand ITC', 'Vivaldi', 'Vladimir Script', 'Wide Latin', 'Wingdings', 'Yu Gothic', 'Yu Mincho',
  'Cascadia Code', 'Cascadia Mono', 'Aptos', 'Aptos Display', 'Aptos Serif', 'Calibri Light', 'Rockwell Extra Bold',
  'Trebuchet', 'Tahoma Bold', 'Open Sans', 'Roboto', 'Lato', 'Montserrat', 'Source Sans Pro', 'Fira Sans', 'Inter',
];


/** Wykrywanie po pomiarze: czy `family` różni się szerokością tekstu od rodzin zastępczych (czyli jest zainstalowana). */
const PROBE = 'mmmmmmmmmmlliWWWW@#0123456789ąęśćżźół';
let probeCtx: CanvasRenderingContext2D | null = null;
function measureInstalled(family: string): boolean {
  if (!probeCtx) probeCtx = document.createElement('canvas').getContext('2d');
  const ctx = probeCtx;
  if (!ctx) return false;
  const bases = ['monospace', 'sans-serif', 'serif'];
  const q = `"${family.replace(/"/g, '')}"`;
  return bases.some((b) => {
    ctx.font = `72px ${b}`;
    const w0 = ctx.measureText(PROBE).width;
    ctx.font = `72px ${q}, ${b}`;
    return Math.abs(ctx.measureText(PROBE).width - w0) > 0.01;
  });
}

/** Jeden współdzielony komparator: `localeCompare` z argumentami tworzy go przy każdym porównaniu, co przy tysiącu czcionek wyraźnie spowalniało. */
const collator = new Intl.Collator('pl', { sensitivity: 'base' });

interface State {
  families: string[];
  /** lista pełna (Tauri / Local Font Access), a nie tylko wykryte typowe czcionki */
  full: boolean;
  epoch: number;
}
let state: State = { families: [], full: false, epoch: 0 };
let lowerSet = new Set<string>();
const listeners = new Set<() => void>();
let changedHook: (() => void) | null = null;
let initialized = false;

function detectCommon(): string[] {
  return COMMON_SYSTEM_CANDIDATES.filter(measureInstalled);
}

function setFamilies(families: string[], full: boolean): boolean {
  const sorted = [...new Set(families)].sort(collator.compare);
  const same = sorted.length === state.families.length && sorted.every((f, i) => f === state.families[i]) && full === state.full;
  if (same) return false;
  const changedList = sorted.length !== state.families.length || sorted.some((f, i) => f !== state.families[i]);
  state = { families: sorted, full, epoch: state.epoch + (changedList && initialized ? 1 : 0) };
  lowerSet = new Set(sorted.map((f) => f.toLowerCase()));
  listeners.forEach((l) => l());
  if (changedList && initialized) changedHook?.();
  return changedList;
}

async function listFromTauri(): Promise<string[] | null> {
  try {
    const inv = (window as any).__TAURI__?.core?.invoke ?? (window as any).__TAURI_INTERNALS__?.invoke;
    if (!inv) return null;
    const r = await inv('list_system_fonts');
    return Array.isArray(r) && r.length ? r.filter((x) => typeof x === 'string') : null;
  } catch {
    return null; // komenda nie jest zarejestrowana w tej wersji aplikacji
  }
}

async function listFromBrowser(interactive: boolean): Promise<string[] | null> {
  const q = (window as any).queryLocalFonts;
  if (typeof q !== 'function') return null;
  try {
    if (!interactive) {
      // bez gestu użytkownika nie wolno prosić o zgodę: korzystamy tylko z już udzielonej
      const st = await (navigator as any).permissions?.query({ name: 'local-fonts' });
      if (!st || st.state !== 'granted') return null;
    }
    const fonts: { family: string }[] = await q.call(window);
    return fonts.map((f) => f.family);
  } catch {
    return null; // odmowa zgody lub brak uprawnienia
  }
}

export type FontRefreshResult = 'changed' | 'same' | 'limited';

/**
 * Odczytuje listę czcionek systemowych od nowa. `interactive` (wywołanie z kliknięcia) pozwala przeglądarce zapytać
 * o zgodę na pełną listę. Zwraca `limited`, gdy dostępna jest tylko lista typowych czcionek.
 */
export async function refreshFonts(interactive = false): Promise<FontRefreshResult> {
  const fromApp = (isTauri() ? await listFromTauri() : null) ?? (await listFromBrowser(interactive));
  const changed = fromApp ? setFamilies(fromApp, true) : setFamilies(detectCommon(), false);
  return changed ? 'changed' : fromApp ? 'same' : 'limited';
}

/** Start (leniwy: przy pierwszym użyciu listy, np. wejściu w narzędzie Tekst): szybka lista z pomiaru od razu, pełna (jeśli możliwa) zaraz potem; odświeżanie przy powrocie do okna. */
export function initFontCatalog(): void {
  if (initialized) return;
  setFamilies(detectCommon(), false);
  initialized = true;
  void refreshFonts(false);
  let last = Date.now();
  const onBack = () => {
    if (document.visibilityState === 'hidden' || Date.now() - last < 3000) return;
    last = Date.now();
    void refreshFonts(false);
  };
  window.addEventListener('focus', onBack);
  document.addEventListener('visibilitychange', onBack);
}

/** Wywoływane po zmianie zestawu zainstalowanych czcionek (przerysowanie tekstów). */
export function setFontsChangedHook(fn: (() => void) | null): void {
  changedHook = fn;
}

/** Czy czcionka jest dostępna w systemie (rodziny ogólne zawsze są). */
export function isFontAvailable(family: string): boolean {
  if (!family) return false;
  if (GENERIC_FONT_FAMILIES.includes(family)) return true;
  if (lowerSet.has(family.toLowerCase())) return true;
  return measureInstalled(family); // spoza listy typowych albo zainstalowana przed chwilą
}

/** Czcionki do pokazania na liście. */
function getSystemFontList(): string[] {
  if (!initialized) initFontCatalog();
  return state.families;
}

/** Jedna lista alfabetyczna: zainstalowane czcionki + rodziny ogólne (+ aktualnie użyta, gdyby jej brakowało). */
export function getAllFontFamilies(current?: string): string[] {
  const base = getSystemFontList();
  // lista jest liczona raz na stan katalogu (i bieżącą czcionkę), a nie przy każdym renderze paska opcji; ta sama tablica = memoizacja w React
  if (allCache?.base !== base) allCache = { base, byCurrent: new Map() };
  const key = current ?? '';
  let hit = allCache.byCurrent.get(key);
  if (!hit) {
    const set = new Set<string>([...base, ...GENERIC_FONT_FAMILIES]);
    if (current) set.add(current);
    hit = [...set].sort(collator.compare);
    allCache.byCurrent.set(key, hit);
  }
  return hit;
}
let allCache: { base: string[]; byCurrent: Map<string, string[]> } | null = null;

/** Stan katalogu w komponencie: odświeża się po wczytaniu pełnej listy i po zmianie zestawu czcionek. */
export function useFontCatalog(): { epoch: number; full: boolean } {
  const s = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
    () => state
  );
  return { epoch: s.epoch, full: s.full };
}
