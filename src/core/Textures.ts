/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { persist } from './Persist.ts';

/**
 * Tekstury wypełnienia: wzory wbudowane (kreskowanie, kropki, szachownica...) rysowane programowo w kafelku dowolnej
 * wielkości oraz tekstury użytkownika z plików graficznych (zapamiętywane w pamięci przeglądarki albo, w aplikacji Tauri,
 * w pliku stanu użytkownika: patrz `Persist.ts`).
 *
 * Wypełnienie odwołuje się do tekstury przez `id`; kolory wzoru (`fg` na tle `bg`) są zapisane w samym wypełnieniu, żeby
 * zmiana koloru głównego nie przemalowywała istniejących obiektów. Tekstury użytkownika zachowują własne kolory.
 */

/** Wypełnienie teksturą: wybrany wzór, skala (%), kąt (°) i kolory wzoru (`bg` pusty = przezroczyste tło). */
export interface TextureFill {
  id: string;
  scale: number;
  angle: number;
  fg: string;
  bg: string;
}

export interface TexInfo {
  id: string;
  name: string;
  user: boolean;
}

interface Builtin {
  id: string;
  name: string;
  /** bok kafelka (px) przy skali 100 % */
  size: number;
  /** wysokość / szerokość kafelka */
  aspect?: number;
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void;
}

const seg = (g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
};
const diag = (g: CanvasRenderingContext2D, w: number, h: number) => {
  g.lineWidth = Math.max(1, w / 8);
  seg(g, 0, h, w, 0);
  seg(g, -w / 2, h / 2, w / 2, -h / 2);
  seg(g, w / 2, h * 1.5, w * 1.5, h / 2);
};
const bar = (v: number) => Math.max(1, Math.round(v));

const BUILTIN: Builtin[] = [
  { id: 'b:hatch', name: 'Kreskowanie /', size: 8, draw: diag },
  {
    id: 'b:hatchBack',
    name: 'Kreskowanie \\',
    size: 8,
    draw: (g, w, h) => {
      g.translate(w, 0);
      g.scale(-1, 1);
      diag(g, w, h);
    },
  },
  {
    id: 'b:cross',
    name: 'Kreskowanie krzyżowe',
    size: 10,
    draw: (g, w, h) => {
      diag(g, w, h);
      g.translate(w, 0);
      g.scale(-1, 1);
      diag(g, w, h);
    },
  },
  {
    id: 'b:hLines',
    name: 'Linie poziome',
    size: 6,
    draw: (g, w, h) => {
      const t = bar(h * 0.25);
      g.fillRect(0, Math.round((h - t) / 2), w, t);
    },
  },
  {
    id: 'b:vLines',
    name: 'Linie pionowe',
    size: 6,
    draw: (g, w, h) => {
      const t = bar(w * 0.25);
      g.fillRect(Math.round((w - t) / 2), 0, t, h);
    },
  },
  {
    id: 'b:grid',
    name: 'Kratka',
    size: 10,
    draw: (g, w, h) => {
      const t = bar(w * 0.12);
      g.fillRect(0, 0, w, t);
      g.fillRect(0, 0, t, h);
    },
  },
  {
    id: 'b:dots',
    name: 'Kropkowanie',
    size: 8,
    draw: (g, w, h) => {
      g.beginPath();
      g.arc(w / 2, h / 2, w * 0.2, 0, Math.PI * 2);
      g.fill();
    },
  },
  {
    id: 'b:polka',
    name: 'Kropki w przesunięciu',
    size: 12,
    draw: (g, w, h) => {
      g.beginPath();
      g.arc(w / 4, h / 4, w * 0.14, 0, Math.PI * 2);
      g.moveTo(w * 0.75 + w * 0.14, h * 0.75);
      g.arc(w * 0.75, h * 0.75, w * 0.14, 0, Math.PI * 2);
      g.fill();
    },
  },
  {
    id: 'b:checker',
    name: 'Szachownica',
    size: 16,
    draw: (g, w, h) => {
      g.fillRect(0, 0, w / 2, h / 2);
      g.fillRect(w / 2, h / 2, w / 2, h / 2);
    },
  },
  {
    id: 'b:circles',
    name: 'Kółeczka',
    size: 16,
    draw: (g, w, h) => {
      g.lineWidth = Math.max(1, w / 10);
      g.beginPath();
      g.arc(w / 2, h / 2, w * 0.33, 0, Math.PI * 2);
      g.stroke();
    },
  },
  {
    id: 'b:diamonds',
    name: 'Romby',
    size: 16,
    draw: (g, w, h) => {
      g.beginPath();
      g.moveTo(w / 2, h * 0.1);
      g.lineTo(w * 0.9, h / 2);
      g.lineTo(w / 2, h * 0.9);
      g.lineTo(w * 0.1, h / 2);
      g.closePath();
      g.fill();
    },
  },
  {
    id: 'b:zigzag',
    name: 'Zygzak',
    size: 16,
    draw: (g, w, h) => {
      g.lineWidth = Math.max(1, w / 10);
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(0, h * 0.75);
      for (let i = 1; i <= 4; i++) g.lineTo((w * i) / 4, i % 2 ? h * 0.25 : h * 0.75);
      g.stroke();
    },
  },
  {
    id: 'b:waves',
    name: 'Fale',
    size: 16,
    aspect: 0.5,
    draw: (g, w, h) => {
      g.lineWidth = Math.max(1, h / 5);
      g.beginPath();
      for (let x = 0; x <= w; x++) {
        const y = h / 2 + Math.sin((x / w) * Math.PI * 2) * h * 0.25;
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    },
  },
  {
    id: 'b:bricks',
    name: 'Cegły',
    size: 16,
    aspect: 0.5,
    draw: (g, w, h) => {
      const t = bar(w / 16);
      g.fillRect(0, 0, w, t);
      g.fillRect(0, h / 2, w, t);
      g.fillRect(0, 0, t, h / 2);
      g.fillRect(Math.round(w / 2), h / 2, t, h / 2);
    },
  },
  {
    id: 'b:triangles',
    name: 'Trójkąty',
    size: 16,
    draw: (g, w, h) => {
      g.beginPath();
      g.moveTo(w / 2, h * 0.12);
      g.lineTo(w * 0.88, h * 0.88);
      g.lineTo(w * 0.12, h * 0.88);
      g.closePath();
      g.fill();
    },
  },
  {
    id: 'b:plus',
    name: 'Plusy',
    size: 12,
    draw: (g, w, h) => {
      const t = bar(w / 6);
      const l = Math.round(w * 0.6);
      g.fillRect(Math.round((w - l) / 2), Math.round((h - t) / 2), l, t);
      g.fillRect(Math.round((w - t) / 2), Math.round((h - l) / 2), t, l);
    },
  },
];
const BUILTIN_BY_ID = new Map(BUILTIN.map((b) => [b.id, b]));
export const DEFAULT_TEXTURE_ID = BUILTIN[0].id;

// ---------------------------------------------------------------------------------------------------------------
// Biblioteka tekstur użytkownika
// ---------------------------------------------------------------------------------------------------------------

interface UserTex {
  id: string;
  name: string;
  w: number;
  h: number;
  png: string;
  /** z otwartego dokumentu: działa, ale nie jest zapisywana w pamięci programu */
  transient?: boolean;
  /** usunięta z biblioteki (listy wyboru), ale zostaje w pamięci, bo obiekty w otwartych dokumentach mogą jej używać */
  hidden?: boolean;
}

const KEY = 'figura.textures.v1';
/** Najdłuższy bok zapamiętanej tekstury (px): pamięć przeglądarki jest ograniczona. */
export const TEXTURE_MAX_SIDE = 256;
const MAX_USER = 40;
const MAX_TILE = 2048;

const user = new Map<string, UserTex>();
const decoded = new Map<string, HTMLCanvasElement>();
const listeners = new Set<() => void>();
let version = 0;
let loaded = false;

const notify = () => {
  version++;
  listeners.forEach((f) => f());
};
export const subscribeTextures = (f: () => void): (() => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const textureVersion = (): number => version;

function loadStore(): void {
  if (loaded) return;
  loaded = true;
  try {
    const arr = JSON.parse(persist.get(KEY) || '[]');
    if (Array.isArray(arr)) {
      for (const r of arr) {
        if (r && typeof r.id === 'string' && typeof r.png === 'string' && r.png.startsWith('data:image/') && Number.isFinite(r.w) && Number.isFinite(r.h)) {
          user.set(r.id, { id: r.id, name: typeof r.name === 'string' ? r.name.slice(0, 80) : 'Tekstura', w: r.w, h: r.h, png: r.png });
        }
      }
    }
  } catch {
    /* uszkodzony zapis: biblioteka startuje pusta */
  }
}

function saveStore(): boolean {
  try {
    persist.set(KEY, JSON.stringify([...user.values()].filter((t) => !t.transient).map(({ id, name, w, h, png }) => ({ id, name, w, h, png }))));
    return true;
  } catch {
    return false; // brak miejsca w pamięci przeglądarki: tekstura działa do końca sesji
  }
}

function decodeTex(t: UserTex): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || t.w;
      c.height = img.naturalHeight || t.h;
      c.getContext('2d')!.drawImage(img, 0, 0);
      decoded.set(t.id, c);
      resolve();
    };
    img.onerror = () => resolve();
    img.src = t.png;
  });
}

/** Wczytuje zapamiętane tekstury użytkownika i dekoduje je; wołane raz przy starcie (renderery pobierają bitmapy synchronicznie). */
export async function initTextures(): Promise<void> {
  loadStore();
  await Promise.all([...user.values()].map(decodeTex));
  notify();
}

export function listTextures(): TexInfo[] {
  loadStore();
  return [
    ...BUILTIN.map((b) => ({ id: b.id, name: b.name, user: false })),
    ...[...user.values()].filter((t) => !t.hidden).map((t) => ({ id: t.id, name: t.name, user: true })),
  ];
}

export const hasTexture = (id: string): boolean => BUILTIN_BY_ID.has(id) || decoded.has(id);
export const isUserTexture = (id: string): boolean => id.startsWith('u:');
export const textureName = (id: string): string => BUILTIN_BY_ID.get(id)?.name ?? user.get(id)?.name ?? 'Tekstura';

/** Dodaje teksturę z obrazu (zmniejszoną do `TEXTURE_MAX_SIDE`); zwraca jej id. */
export async function addTextureFromSource(src: CanvasImageSource & { width: number; height: number }, name: string): Promise<string | null> {
  loadStore();
  if ([...user.values()].filter((t) => !t.hidden && !t.transient).length >= MAX_USER || !src.width || !src.height) return null;
  const k = Math.min(1, TEXTURE_MAX_SIDE / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * k));
  const h = Math.max(1, Math.round(src.height * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  const id = `u:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const t: UserTex = { id, name: name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Tekstura', w, h, png: c.toDataURL('image/png') };
  user.set(id, t);
  decoded.set(id, c);
  saveStore();
  notify();
  return id;
}

/** Wczytuje tekstury z plików graficznych; zwraca id ostatniej dodanej. */
export async function importTextureFiles(files: File[]): Promise<string | null> {
  let last: string | null = null;
  for (const f of files) {
    try {
      const bmp = await createImageBitmap(f);
      last = (await addTextureFromSource(bmp, f.name)) ?? last;
      bmp.close();
    } catch {
      /* plik nie jest obrazem, który przeglądarka potrafi odczytać */
    }
  }
  return last;
}

/**
 * Usuwa teksturę z biblioteki (lista wyboru i pamięć programu). Bitmapa zostaje w pamięci do końca sesji, więc obiekty,
 * które jej używają, nadal ją rysują i zapisują w pliku .ryc (tekstury są osadzane w pliku, więc po otwarciu go na innym
 * komputerze działają bez biblioteki). Nie ma więc obiektów z „osieroconą” teksturą.
 */
export function removeTexture(id: string): void {
  const t = user.get(id);
  if (!t || t.hidden) return;
  t.hidden = true;
  t.transient = true;
  saveStore();
  notify();
}

/** Identyfikatory tekstur użytkownika użyte w obiektach wektorowych i stylizacjach warstw (do osadzenia w pliku .ryc). */
export function usedUserTextureIds(layers: { vectorObjects?: any[]; maskObjects?: any[]; styles?: any }[]): Set<string> {
  const out = new Set<string>();
  const add = (id: unknown) => {
    if (typeof id === 'string' && isUserTexture(id)) out.add(id);
  };
  for (const l of layers) {
    for (const o of [...(l.vectorObjects ?? []), ...(l.maskObjects ?? [])]) add(o?.settings?.fillTexture?.id);
    add(l.styles?.patternOverlay?.id);
  }
  return out;
}

export function embedTextures(ids: Set<string>): { id: string; name: string; w: number; h: number; png: string }[] {
  const out: { id: string; name: string; w: number; h: number; png: string }[] = [];
  for (const id of ids) {
    const t = user.get(id);
    if (t) out.push({ id, name: t.name, w: t.w, h: t.h, png: t.png });
  }
  return out;
}

/** Tekstury zapisane w pliku: brakujące w bibliotece są dodawane na czas sesji. */
export async function registerTextures(list: unknown): Promise<void> {
  loadStore();
  if (!Array.isArray(list)) return;
  for (const r of list) {
    if (!r || typeof r.id !== 'string' || typeof r.png !== 'string' || !r.png.startsWith('data:image/') || user.has(r.id)) continue;
    const t: UserTex = { id: r.id, name: typeof r.name === 'string' ? r.name.slice(0, 80) : 'Tekstura', w: r.w | 0, h: r.h | 0, png: r.png, transient: true };
    user.set(t.id, t);
    await decodeTex(t);
  }
  notify();
}

// ---------------------------------------------------------------------------------------------------------------
// Kafelki i wzorki
// ---------------------------------------------------------------------------------------------------------------

const tiles = new Map<string, HTMLCanvasElement>();
const pixels = new Map<string, { w: number; h: number; data: Uint8ClampedArray }>();
const TILE_LIMIT = 48;

const clampSide = (v: number, lo: number) => Math.max(lo, Math.min(MAX_TILE, Math.round(v)));

/** Kafelek tekstury w skali `fill.scale * mul` (px urządzenia); null, gdy tekstury nie ma (jeszcze) w pamięci. */
export function textureTile(f: TextureFill, mul = 1): HTMLCanvasElement | null {
  const sc = Math.max(0.02, (f.scale / 100) * mul);
  const b = BUILTIN_BY_ID.get(f.id);
  const src = b ? null : decoded.get(f.id);
  if (!b && !src) return null;
  const key = b ? `${f.id}|${sc.toFixed(3)}|${f.fg}|${f.bg}` : `${f.id}|${sc.toFixed(3)}`;
  const hit = tiles.get(key);
  if (hit) {
    tiles.delete(key);
    tiles.set(key, hit);
    return hit;
  }
  const c = document.createElement('canvas');
  if (b) {
    c.width = clampSide(b.size * sc, 2);
    c.height = clampSide(c.width * (b.aspect ?? 1), 1);
    const g = c.getContext('2d')!;
    if (f.bg) {
      g.fillStyle = f.bg;
      g.fillRect(0, 0, c.width, c.height);
    }
    g.fillStyle = f.fg;
    g.strokeStyle = f.fg;
    b.draw(g, c.width, c.height);
  } else {
    c.width = clampSide(src!.width * sc, 1);
    c.height = clampSide(src!.height * sc, 1);
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(src!, 0, 0, c.width, c.height);
  }
  tiles.set(key, c);
  if (tiles.size > TILE_LIMIT) {
    const first = tiles.keys().next().value as string;
    tiles.get(first)!.width = 0;
    tiles.delete(first);
    pixels.delete(first);
  }
  return c;
}

/**
 * Dokładny (niezaokrąglony) okres wzoru w px urządzenia przy skali `fill.scale * mul`. Kafelek ma całkowity rozmiar,
 * więc wzorek i próbkowanie skalują go do tego okresu: dzięki temu rozstaw wzoru jest proporcjonalny do skali przy każdym
 * powiększeniu (w trybie wektorowym zoom zmienia skalę, a zaokrąglanie kafelka zmieniałoby rozstaw).
 */
export function textureExactSize(f: TextureFill, mul = 1): { w: number; h: number } | null {
  const sc = Math.max(0.02, (f.scale / 100) * mul);
  const b = BUILTIN_BY_ID.get(f.id);
  if (b) return { w: b.size * sc, h: b.size * sc * (b.aspect ?? 1) };
  const src = decoded.get(f.id);
  return src ? { w: src.width * sc, h: src.height * sc } : null;
}

/** Wzorek canvasa z kafelka: kotwica w (ax, ay) układu współrzędnych kontekstu, obrót o kąt tekstury. */
export function texturePattern(c: CanvasRenderingContext2D, f: TextureFill, ax = 0, ay = 0): CanvasPattern | null {
  const tile = textureTile(f);
  if (!tile) return null;
  const p = c.createPattern(tile, 'repeat');
  const ex = textureExactSize(f)!;
  p?.setTransform(new DOMMatrix().translate(ax, ay).rotate(f.angle || 0).scale(ex.w / tile.width, ex.h / tile.height));
  return p;
}

/** Piksele kafelka (do próbkowania na procesorze). */
export function texturePixels(f: TextureFill, mul = 1): { w: number; h: number; data: Uint8ClampedArray } | null {
  const tile = textureTile(f, mul);
  if (!tile) return null;
  const sc = Math.max(0.02, (f.scale / 100) * mul);
  const key = BUILTIN_BY_ID.has(f.id) ? `${f.id}|${sc.toFixed(3)}|${f.fg}|${f.bg}` : `${f.id}|${sc.toFixed(3)}`;
  let p = pixels.get(key);
  if (!p) {
    p = { w: tile.width, h: tile.height, data: tile.getContext('2d')!.getImageData(0, 0, tile.width, tile.height).data };
    pixels.set(key, p);
  }
  return p;
}

/** Klucz wypełnienia (do rozpoznawania zmian podglądu). */
export const textureKey = (f: TextureFill): string => `${f.id}|${f.scale}|${f.angle}|${f.fg}|${f.bg}|${version}`;

const thumbs = new Map<string, string>();
/** Miniatura tekstury do wyboru z listy (jasny wzór na ciemnym tle; tekstury użytkownika w oryginalnych kolorach). */
export function textureThumb(id: string, side = 40): string {
  const key = `${id}|${side}|${version}`;
  let u = thumbs.get(key);
  if (u) return u;
  const c = document.createElement('canvas');
  c.width = side;
  c.height = side;
  const g = c.getContext('2d')!;
  const b = BUILTIN_BY_ID.get(id);
  const src = decoded.get(id);
  if (b) {
    const p = texturePattern(g, { id, scale: 250, angle: 0, fg: '#e6e6e6', bg: '#2b2b2b' });
    if (p) {
      g.fillStyle = p;
      g.fillRect(0, 0, side, side);
    }
  } else if (src) {
    g.fillStyle = '#2b2b2b';
    g.fillRect(0, 0, side, side);
    const k = Math.min(side / src.width, side / src.height);
    g.drawImage(src, (side - src.width * k) / 2, (side - src.height * k) / 2, src.width * k, src.height * k);
  }
  u = c.toDataURL('image/png');
  if (thumbs.size > 200) thumbs.clear();
  thumbs.set(key, u);
  return u;
}
