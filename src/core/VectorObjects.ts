/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  LineAndCurveSettings,
  SKBlendMode,
  SKPoint,
  ShapeGradient,
  TextCharStyle,
  TextToolSettings,
  VectorShapeSettings,
  getCanvasCompositeOperation,
} from './types.ts';
import { PenNode, cloneNodes, nearestOnPath, penAllPoints, pathWithHoles } from './PenPath.ts';
import { markWindowedContext, renderVectorLine, renderVectorPath, renderVectorShape, snapNodes, snapPoint, snapShapeBox, unmarkWindowedContext } from './VectorRenderer.ts';
import { drawSmartBitmap, getSmartBitmap } from './SmartObjects.ts';
import { DiskImageRef, drawDiskBitmap } from './DiskImages.ts';

/** Wczytuje (i waliduje) odwołanie do pliku z zapisanego dokumentu. */
function reviveDisk(d: unknown): DiskImageRef | undefined {
  const r = d as Partial<DiskImageRef> | undefined;
  if (!r || typeof r.key !== 'string' || typeof r.name !== 'string') return undefined;
  return { key: r.key, name: r.name, path: typeof r.path === 'string' ? r.path : null, w: Number(r.w) || 1, h: Number(r.h) || 1 };
}
import { TextPathData, cloneTextPath, pathTextExtent, renderPathText } from './TextOnPath.ts';
import { RichText, TextRun, getTextInnerWidth, getTextInset, getTextLayoutOptions, layoutText, pickCharStyle, renderVectorText } from './TextEngine.ts';

/**
 * Obiekty warstwy wektorowej: linia, krzywa (także z Pisaka), kształt, tekst i obiekt inteligentny. Przechowują parametry,
 * z których piksele warstwy są budowane tym samym rendererem co przy warstwie rastrowej.
 */
interface Base {
  id: string;
  /** Własna nazwa (null = nazwa automatyczna z rodzaju obiektu). */
  name: string | null;
  /** Widoczność obiektu (oko w liście). */
  visible: boolean;
}

export interface VecLine extends Base {
  kind: 'line';
  p0: SKPoint;
  p1: SKPoint;
  settings: LineAndCurveSettings;
}

export interface VecPath extends Base {
  kind: 'path';
  nodes: PenNode[];
  closed: boolean;
  settings: LineAndCurveSettings;
  /** true = narysowana Pisakiem (swobodnie) */
  freehand?: boolean;
  /** Otwory krzywej zamkniętej (zamknięte pętle wycinane z wypełnienia, obrysowane jak krzywa). Leżą wewnątrz `nodes`. */
  holes?: PenNode[][];
}

export interface VecShape extends Base {
  kind: 'shape';
  center: SKPoint;
  width: number;
  height: number;
  angle: number;
  flipX: boolean;
  flipY: boolean;
  settings: VectorShapeSettings;
}

export interface VecText extends Base {
  kind: 'text';
  center: SKPoint;
  width: number;
  height: number;
  angle: number;
  autoHeight: boolean;
  runs: TextRun[];
  settings: TextToolSettings;
  fallback: TextCharStyle;
  /** tekst wzdłuż ścieżki: ścieżka (węzły) i ułożenie liter; ramka (center/width/height) jest wtedy tylko punktem odniesienia */
  path?: TextPathData;
  /** tylko kopie przeskalowane do rysowania: oryginał w jednostkach dokumentu i łączna skala (układ tekstu liczymy w dokumencie) */
  docSrc?: { obj: VecText; S: number };
}

/** Obiekt inteligentny: bitmapa wewnętrznego dokumentu w ramce jak kształt. */
export interface VecSmart extends Base {
  kind: 'smart';
  center: SKPoint;
  width: number;
  height: number;
  angle: number;
  flipX: boolean;
  flipY: boolean;
  /** rozmiar wewnętrznego dokumentu (piksele) */
  docW: number;
  docH: number;
  /** wewnętrzny dokument (plik .ryc jako tekst); null = przezroczyste tło bez zawartości */
  fig: string | null;
  /** spłaszczony wynik wewnętrznego dokumentu (PNG data URL); null = przezroczysty */
  png: string | null;
  /** „Obraz z dysku”: odwołanie do pliku zamiast bitmapy (wtedy fig/png są null i nie są zapisywane) */
  disk?: DiskImageRef;
  settings: { blendMode: SKBlendMode };
}

export type VectorObject = VecLine | VecPath | VecShape | VecText | VecSmart;

export interface VecBounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

let idCounter = 0;
export function newVectorId(): string {
  return `vo_${Date.now().toString(36)}_${(++idCounter).toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

const cp = (p: SKPoint): SKPoint => ({ x: p.x, y: p.y });
const cloneColor = <T extends { r: number; g: number; b: number; a: number }>(c: T): T => ({ ...c });

const cloneGradient = (g: ShapeGradient | undefined): ShapeGradient | undefined => (g ? { ...g, stops: g.stops.map((x) => ({ ...x })) } : undefined);

function cloneLineSettings(s: LineAndCurveSettings): LineAndCurveSettings {
  return { ...s, strokeColor: cloneColor(s.strokeColor), fillColor: cloneColor(s.fillColor), fillGradient: cloneGradient(s.fillGradient), fillTexture: s.fillTexture ? { ...s.fillTexture } : undefined };
}
function cloneShapeSettings(s: VectorShapeSettings): VectorShapeSettings {
  return { ...s, strokeColor: cloneColor(s.strokeColor), fillColor: cloneColor(s.fillColor), fillGradient: cloneGradient(s.fillGradient), fillTexture: s.fillTexture ? { ...s.fillTexture } : undefined };
}
function cloneTextSettings(s: TextToolSettings): TextToolSettings {
  return { ...s, strokeColor: cloneColor(s.strokeColor), fillColor: cloneColor(s.fillColor) };
}

export function cloneVectorObject(o: VectorObject): VectorObject {
  switch (o.kind) {
    case 'line':
      return { ...o, p0: cp(o.p0), p1: cp(o.p1), settings: cloneLineSettings(o.settings) };
    case 'path':
      return { ...o, nodes: cloneNodes(o.nodes), holes: o.holes ? o.holes.map(cloneNodes) : undefined, settings: cloneLineSettings(o.settings) };
    case 'shape':
      return { ...o, center: cp(o.center), settings: cloneShapeSettings(o.settings) };
    case 'smart':
      return { ...o, center: cp(o.center), disk: o.disk ? { ...o.disk } : undefined, settings: { ...o.settings } };
    case 'text':
      return {
        ...o,
        center: cp(o.center),
        runs: o.runs.map((r) => ({ text: r.text, style: { ...r.style } })),
        settings: cloneTextSettings(o.settings),
        fallback: { ...o.fallback },
        path: o.path ? cloneTextPath(o.path) : undefined,
      };
  }
}

export function cloneVectorObjects(list: VectorObject[]): VectorObject[] {
  return list.map(cloneVectorObject);
}

/** Dane z pliku .ryc: uzupełnia brakujące pola i odrzuca obiekty uszkodzone. */
export function reviveVectorObjects(raw: unknown): VectorObject[] {
  if (!Array.isArray(raw)) return [];
  const out: VectorObject[] = [];
  for (const o of raw) {
    if (!o || typeof o !== 'object' || typeof o.kind !== 'string') continue;
    if (!['line', 'path', 'shape', 'text', 'smart'].includes(o.kind)) continue;
    const base = { id: typeof o.id === 'string' ? o.id : newVectorId(), name: typeof o.name === 'string' ? o.name : null, visible: o.visible !== false };
    try {
      if (o.kind === 'line') out.push({ ...(o as VecLine), ...base });
      else if (o.kind === 'path') out.push({ ...(o as VecPath), ...base });
      else if (o.kind === 'shape') out.push({ ...(o as VecShape), ...base });
      else if (o.kind === 'smart') out.push({ ...(o as VecSmart), ...base, fig: typeof o.fig === 'string' ? o.fig : null, png: typeof o.png === 'string' ? o.png : null, disk: reviveDisk((o as VecSmart).disk), settings: { blendMode: o.settings?.blendMode ?? 'SrcOver' } });
      else out.push({ ...(o as VecText), ...base });
    } catch {
      /* pomiń */
    }
  }
  return cloneVectorObjects(out);
}

export function vectorObjectBlend(o: VectorObject): SKBlendMode {
  return o.settings.blendMode;
}

export function vectorRichText(o: VecText): RichText {
  const rt = new RichText();
  rt.runs = o.runs.map((r) => ({ text: r.text, style: { ...r.style } }));
  return rt;
}

/** Rysuje obiekt na przezroczystym kontekście (tryb mieszania stosuje wołający). */
export function drawVectorObject(ctx: CanvasRenderingContext2D, o: VectorObject): void {
  switch (o.kind) {
    case 'line':
      renderVectorLine(ctx, o.p0, o.p1, { ...o.settings, blendMode: 'SrcOver' });
      break;
    case 'path':
      renderVectorPath(ctx, o.nodes, o.closed, { ...o.settings, blendMode: 'SrcOver' }, o.holes);
      break;
    case 'shape':
      renderVectorShape(ctx, o.center, o.width, o.height, o.angle, { ...o.settings, blendMode: 'SrcOver' }, o.flipX, o.flipY);
      break;
    case 'text':
      if (o.path) {
        renderPathText(ctx, o);
        break;
      }
      renderVectorText(
        ctx,
        o.center,
        o.width,
        o.height,
        o.angle,
        vectorRichText(o),
        o.settings,
        undefined,
        o.fallback,
        o.docSrc
          ? {
              S: o.docSrc.S,
              layout: () => {
                const d = o.docSrc!.obj;
                return layoutText(vectorRichText(d), getTextInnerWidth(d.width, d.settings), getTextLayoutOptions(d.settings, d.fallback ?? pickCharStyle(d.settings)));
              },
            }
          : undefined
      );
      break;
    case 'smart':
      if (o.disk) {
        drawDiskBitmap(ctx, o.disk, o.center, o.width, o.height, o.angle, o.flipX, o.flipY);
        break;
      }
      drawSmartBitmap(ctx, getSmartBitmap(o.png), o.center, o.width, o.height, o.angle, o.flipX, o.flipY);
      break;
  }
}

/** Nakłada obiekt na kontekst akumulacji tak jak przy zatwierdzaniu na warstwie rastrowej (obiekt osobno, potem tryb mieszania). */
let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCanvasCpu: HTMLCanvasElement | null = null;
/**
 * `cpu` = bufor programowy (willReadFrequently): gdy wynik trafia do kafelków warstwy (CPU), bufor na GPU wymuszałby
 * synchroniczny odczyt przy każdym przebudowaniu fragmentu (edycja obiektu w środku stosu).
 */
export function compositeVectorObject(acc: CanvasRenderingContext2D, o: VectorObject, w: number, h: number, ox: number, oy: number, windowed = false, cpu = false): void {
  let cv = cpu ? scratchCanvasCpu : scratchCanvas;
  if (!cv) {
    cv = document.createElement('canvas');
    if (cpu) scratchCanvasCpu = cv;
    else scratchCanvas = cv;
  }
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  const sctx = cpu ? cv.getContext('2d', { willReadFrequently: true })! : cv.getContext('2d')!;
  // windowed = rysowanie w skali ekranu: renderery przycinają obiekt do bufora (w x h) zamiast rasteryzować go w całości
  if (windowed) markWindowedContext(sctx);
  else unmarkWindowedContext(sctx);
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.clearRect(0, 0, w, h);
  sctx.translate(-ox, -oy);
  drawVectorObject(sctx, o);
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  acc.save();
  acc.globalCompositeOperation = getCanvasCompositeOperation(vectorObjectBlend(o));
  acc.drawImage(cv, 0, 0);
  acc.restore();
}

/**
 * Metadane obiektu zapamiętane przy jego tożsamości (WeakMap): ramka i podpisy rastra. Obiekty listy warstwy są
 * niezmienne w sensie rastra (edycja = nowy obiekt, patrz VectorLayerOps), więc ramki i sprite'y liczymy raz.
 * Jedyne miejsca zmieniające obiekt w miejscu to `translateVectorObject` i zapis obiektu inteligentnego:
 * wołają `invalidateVectorObject`.
 */
export interface VectorObjectMeta {
  bounds?: VecBounds;
  /** Dane rastrowe obiektu (prostokąt i klucz sprite'a): patrz VectorSprites. */
  raster?: unknown;
}
const objectMetaMap = new WeakMap<VectorObject, VectorObjectMeta>();
export function vectorObjectMeta(o: VectorObject): VectorObjectMeta {
  let m = objectMetaMap.get(o);
  if (!m) {
    m = {};
    objectMetaMap.set(o, m);
  }
  return m;
}
/** Unieważnia zapamiętane ramki i rastry obiektu po zmianie go w miejscu. */
export function invalidateVectorObject(o: VectorObject): void {
  objectMetaMap.delete(o);
}

/** Zachowawczy prostokąt (piksele dokumentu), poza którym obiekt niczego nie rysuje (zapamiętany przy obiekcie). */
export function vectorObjectBounds(o: VectorObject): VecBounds {
  const m = vectorObjectMeta(o);
  return m.bounds ?? (m.bounds = computeVectorObjectBounds(o));
}

function computeVectorObjectBounds(o: VectorObject): VecBounds {
  switch (o.kind) {
    case 'line': {
      const sw = o.settings.strokeWidth * (o.settings.markerSize || 1) * 4;
      const pad = Math.max(40, sw + 40);
      return { x0: Math.floor(Math.min(o.p0.x, o.p1.x) - pad), y0: Math.floor(Math.min(o.p0.y, o.p1.y) - pad), x1: Math.ceil(Math.max(o.p0.x, o.p1.x) + pad), y1: Math.ceil(Math.max(o.p0.y, o.p1.y) + pad) };
    }
    case 'path': {
      const pts = penAllPoints(o.nodes);
      const sw = o.settings.strokeWidth * (o.settings.markerSize || 1) * 4;
      const pad = Math.max(40, sw + 40);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of pts) {
        if (p.x < x0) x0 = p.x;
        if (p.y < y0) y0 = p.y;
        if (p.x > x1) x1 = p.x;
        if (p.y > y1) y1 = p.y;
      }
      if (!isFinite(x0)) return { x0: 0, y0: 0, x1: 0, y1: 0 };
      return { x0: Math.floor(x0 - pad), y0: Math.floor(y0 - pad), x1: Math.ceil(x1 + pad), y1: Math.ceil(y1 + pad) };
    }
    case 'shape': {
      const diag = Math.hypot(o.width, o.height) / 2;
      const pad = Math.max(40, o.settings.strokeWidth * 3 + 40);
      const r = diag + pad;
      return { x0: Math.floor(o.center.x - r), y0: Math.floor(o.center.y - r), x1: Math.ceil(o.center.x + r), y1: Math.ceil(o.center.y + r) };
    }
    case 'smart': {
      const r = Math.hypot(o.width, o.height) / 2 + 4;
      return { x0: Math.floor(o.center.x - r), y0: Math.floor(o.center.y - r), x1: Math.ceil(o.center.x + r), y1: Math.ceil(o.center.y + r) };
    }
    case 'text': {
      const s = o.settings;
      if (o.path) {
        const e = pathTextExtent(o, Math.max(24, s.strokeWidth * 2 + 24));
        if (e) return { x0: Math.floor(e.x0), y0: Math.floor(e.y0), x1: Math.ceil(e.x1), y1: Math.ceil(e.y1) };
      }
      const inset = getTextInset(s);
      let extH = o.height;
      let extW = o.width;
      try {
        const lay = layoutText(vectorRichText(o), getTextInnerWidth(o.width, s), getTextLayoutOptions(s, o.fallback ?? pickCharStyle(s)));
        extH = Math.max(o.height, lay.height + 2 * inset);
        extW = Math.max(o.width, getTextInnerWidth(o.width, s) + 2 * inset);
      } catch {
        /* pomiar niedostępny: zostaje rozmiar ramki */
      }
      const r = Math.hypot(extW, extH) / 2 + Math.max(24, s.strokeWidth * 2 + 24) + s.fontSize;
      return { x0: Math.floor(o.center.x - r), y0: Math.floor(o.center.y - r), x1: Math.ceil(o.center.x + r), y1: Math.ceil(o.center.y + r) };
    }
  }
}

export function unionBounds(a: VecBounds | null, b: VecBounds): VecBounds {
  if (!a) return { ...b };
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}

export function boundsIntersect(a: VecBounds, b: VecBounds): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

const SHAPE_NAMES: Record<string, string> = {
  rectangle: 'Prostokąt',
  'round-rect': 'Prostokąt zaokrąglony',
  ellipse: 'Elipsa',
  triangle: 'Trójkąt',
  star: 'Gwiazda',
  polygon: 'Wielokąt',
  arrow: 'Strzałka',
  heart: 'Serce',
};

export function vectorObjectLabel(o: VectorObject): string {
  if (o.name) return o.name;
  switch (o.kind) {
    case 'line':
      return 'Linia';
    case 'path':
      return o.freehand ? 'Pisak' : o.holes?.length ? 'Krzywa złożona' : o.closed ? 'Krzywa zamknięta' : 'Krzywa';
    case 'smart':
      return o.disk ? o.disk.name : 'Obiekt inteligentny';
    case 'shape':
      return SHAPE_NAMES[o.settings.shapeKind as string] ?? 'Kształt';
    case 'text': {
      const t = o.runs.map((r) => r.text).join('').replace(/\s+/g, ' ').trim();
      return t ? `Tekst: ${t.length > 18 ? `${t.slice(0, 18)}…` : t}` : 'Tekst';
    }
  }
}

function distToSegment(p: SKPoint, a: SKPoint, b: SKPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Czy punkt dokumentu trafia w obiekt (linie i krzywe: w pobliżu osi; kształty i tekst: wewnątrz ramki). */
export function hitTestVectorObject(o: VectorObject, p: SKPoint, tol: number): boolean {
  switch (o.kind) {
    case 'line':
      return distToSegment(p, o.p0, o.p1) <= Math.max(o.settings.strokeWidth / 2, 0) + tol;
    case 'path': {
      const hit = nearestOnPath(o.nodes, o.closed, p);
      if (hit && hit.dist <= Math.max(o.settings.strokeWidth / 2, 0) + tol) return true;
      if (o.holes) {
        for (const h of o.holes) {
          const hh = nearestOnPath(h, true, p);
          if (hh && hh.dist <= Math.max(o.settings.strokeWidth / 2, 0) + tol) return true;
        }
      }
      if (o.closed && o.nodes.length > 2 && o.settings.fillMode !== 'none') {
        const c = document.createElement('canvas').getContext('2d')!;
        return c.isPointInPath(pathWithHoles(o.nodes, o.holes), p.x, p.y);
      }
      return false;
    }
    case 'smart':
    case 'shape':
    case 'text': {
      if (o.kind === 'text' && o.path) {
        const hp = nearestOnPath(o.path.nodes, o.path.closed, p);
        return !!hp && hp.dist <= Math.abs(o.path.gap) + o.settings.fontSize * 0.8 + tol;
      }
      const dx = p.x - o.center.x;
      const dy = p.y - o.center.y;
      const c = Math.cos(-o.angle);
      const s = Math.sin(-o.angle);
      const lx = dx * c - dy * s;
      const ly = dx * s + dy * c;
      let h = o.height;
      if (o.kind === 'text') {
        try {
          const st = o.settings;
          const lay = layoutText(vectorRichText(o), getTextInnerWidth(o.width, st), getTextLayoutOptions(st, o.fallback ?? pickCharStyle(st)));
          h = Math.max(o.height, lay.height + 2 * getTextInset(st));
        } catch {
          /* zostaje wysokość ramki */
        }
      }
      return Math.abs(lx) <= o.width / 2 + tol && Math.abs(ly) <= h / 2 + tol;
    }
  }
}

/** Przesuwa obiekt o wektor (w miejscu) i zwraca go. */
export function translateVectorObject<T extends VectorObject>(o: T, dx: number, dy: number): T {
  const mv = (p: SKPoint | null | undefined) => {
    if (p) {
      p.x += dx;
      p.y += dy;
    }
  };
  switch (o.kind) {
    case 'line':
      mv(o.p0);
      mv(o.p1);
      break;
    case 'path':
      for (const n of o.nodes) {
        mv(n);
        mv(n.hin);
        mv(n.hout);
      }
      for (const h of o.holes ?? []) for (const n of h) {
        mv(n);
        mv(n.hin);
        mv(n.hout);
      }
      break;
    case 'shape':
    case 'smart':
    case 'text':
      mv(o.center);
      if (o.kind === 'text' && o.path) {
        for (const n of o.path.nodes) {
          mv(n);
          mv(n.hin);
          mv(n.hout);
        }
      }
      break;
  }
  invalidateVectorObject(o);
  return o;
}

/** Dokładny prostokąt widocznego rysunku obiektu (do ramki zaznaczenia i zaznaczania obszarem), w pikselach dokumentu. */
export function vectorObjectTightBounds(o: VectorObject): VecBounds {
  const pts: SKPoint[] = [];
  let pad = 0;
  switch (o.kind) {
    case 'line':
      pts.push(o.p0, o.p1);
      pad = o.settings.strokeWidth / 2 + (o.settings.markerSize > 1 ? o.settings.strokeWidth * (o.settings.markerSize - 1) * 2 : 0);
      break;
    case 'path':
      pts.push(...penAllPoints(o.nodes));
      pad = o.settings.strokeWidth / 2;
      break;
    case 'shape':
    case 'smart':
    case 'text': {
      if (o.kind === 'text' && o.path) {
        const e = pathTextExtent(o, 0);
        if (e) return { x0: Math.floor(e.x0), y0: Math.floor(e.y0), x1: Math.ceil(e.x1), y1: Math.ceil(e.y1) };
      }
      let h = o.height;
      let w = o.width;
      if (o.kind === 'text') {
        try {
          const st = o.settings;
          const lay = layoutText(vectorRichText(o), getTextInnerWidth(o.width, st), getTextLayoutOptions(st, o.fallback ?? pickCharStyle(st)));
          h = Math.max(o.height, lay.height + 2 * getTextInset(st));
        } catch {
          /* zostaje wysokość ramki */
        }
      }
      const c = Math.cos(o.angle);
      const s = Math.sin(o.angle);
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const lx = (sx * w) / 2;
        const ly = (sy * h) / 2;
        pts.push({ x: o.center.x + lx * c - ly * s, y: o.center.y + lx * s + ly * c });
      }
      pad = o.kind === 'smart' ? 0 : (o.settings as { strokeWidth: number }).strokeWidth / 2;
      break;
    }
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  if (!isFinite(x0)) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
}

/** Klucz niezależny od kolejności pól (do porównywania obiektów). */
function vectorObjectKey(o: VectorObject): string {
  return JSON.stringify(o, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.keys(v)
          .sort()
          .reduce((acc: Record<string, unknown>, k) => {
            acc[k] = v[k];
            return acc;
          }, {})
      : v
  );
}

/**
 * Tani odpowiednik `vectorObjectKey` do porównań klatka po klatce w trakcie edycji na żywo: długie napisy (PNG obiektu
 * inteligentnego, dokument .ryc) są skracane do długości i próbki znaków, więc klatka nie serializuje megabajtów base64.
 * Do ostatecznego porównania (zatwierdzenie edycji) nadal służy pełny `vectorObjectKey`.
 */
export function vectorObjectLiveKey(o: VectorObject): string {
  return JSON.stringify(o, (_k, v) => {
    if (typeof v === 'string') {
      if (v.length <= 200) return v;
      let sm = '';
      for (let q = 0; q < 64; q++) sm += v[Math.floor((q * (v.length - 1)) / 63)];
      return `${v.length}:${sm}`;
    }
    return v && typeof v === 'object' && !Array.isArray(v)
      ? Object.keys(v)
          .sort()
          .reduce((acc: Record<string, unknown>, k) => {
            acc[k] = v[k];
            return acc;
          }, {})
      : v;
  });
}

export function vectorObjectsEqual(a: VectorObject, b: VectorObject): boolean {
  return vectorObjectKey(a) === vectorObjectKey(b);
}

/**
 * Kopia obiektu przeskalowana o S (wszystkie wymiary w pikselach: współrzędne, grubości, promienie, rozmiary pisma)
 * i przesunięta o (dx, dy) już po skalowaniu. Pozwala narysować obiekt tymi samymi rendererami w innej
 * rozdzielczości (np. miniatura warstwy), zamiast skalować gotowe piksele.
 */
/**
 * Bez wygładzania renderer przyciąga obrys do pikseli dokumentu (patrz `snapCoord`). Widok wektorowy skaluje obiekt przed
 * renderem, więc przyciągamy tu, w pikselach dokumentu, a skalowanej kopii dajemy `noSnap` (żeby nie przyciągać drugi raz).
 */
function snapObjectToDocPixels(o: VectorObject): VectorObject {
  const c = cloneVectorObject(o);
  if (c.kind === 'line') {
    const odd = Math.max(1, Math.round(c.settings.strokeWidth)) % 2 === 1;
    c.p0 = snapPoint(c.p0, odd ? 0.5 : 0);
    c.p1 = snapPoint(c.p1, odd ? 0.5 : 0);
  } else if (c.kind === 'path') {
    const sw = Math.max(0, Math.round(c.settings.strokeWidth));
    const closed = c.closed && c.nodes.length > 2;
    const grid: 0 | 0.5 = closed ? ((c.settings.strokeAlignment ?? 'center') === 'center' && sw % 2 === 1 ? 0.5 : 0) : sw % 2 === 1 ? 0.5 : 0;
    c.nodes = snapNodes(c.nodes, grid);
    if (c.holes) c.holes = c.holes.map((h) => snapNodes(h, grid));
  } else if (c.kind === 'shape' && Math.abs(c.angle) < 0.001) {
    const b = snapShapeBox(c.center, c.width, c.height, Math.max(0, c.settings.strokeWidth), c.settings.strokeAlignment);
    c.center = b.center;
    c.width = b.width;
    c.height = b.height;
  }
  return c;
}

export function scaleVectorObject(o: VectorObject, S: number, dx = 0, dy = 0): VectorObject {
  const hard = S !== 1 && (o.kind === 'line' || o.kind === 'path' || o.kind === 'shape') && !o.settings.antiAliasing && !o.settings.noSnap;
  const c = cloneVectorObject(hard ? snapObjectToDocPixels(o) : o);
  if (hard && (c.kind === 'line' || c.kind === 'path' || c.kind === 'shape')) c.settings.noSnap = true;
  const sp = (p: SKPoint | null | undefined) => {
    if (p) {
      p.x = p.x * S + dx;
      p.y = p.y * S + dy;
    }
  };
  switch (c.kind) {
    case 'line':
      sp(c.p0);
      sp(c.p1);
      c.settings.strokeWidth *= S;
      break;
    case 'path':
      for (const n of c.nodes) {
        sp(n);
        sp(n.hin);
        sp(n.hout);
      }
      for (const h of c.holes ?? []) for (const n of h) {
        sp(n);
        sp(n.hin);
        sp(n.hout);
      }
      c.settings.strokeWidth *= S;
      if (c.settings.fillTexture) c.settings.fillTexture.scale *= S;
      break;
    case 'shape':
      sp(c.center);
      c.width *= S;
      c.height *= S;
      c.settings.strokeWidth *= S;
      c.settings.cornerRadius *= S;
      if (c.settings.fillTexture) c.settings.fillTexture.scale *= S;
      break;
    case 'smart':
      sp(c.center);
      c.width *= S;
      c.height *= S;
      break;
    case 'text':
      sp(c.center);
      c.width *= S;
      c.height *= S;
      c.settings.fontSize *= S;
      c.settings.letterSpacing *= S;
      c.settings.strokeWidth *= S;
      if (c.settings.padding) c.settings.padding *= S;
      c.fallback.fontSize *= S;
      for (const r of c.runs) r.style.fontSize *= S;
      if (c.path) {
        for (const n of c.path.nodes) {
          sp(n);
          sp(n.hin);
          sp(n.hout);
        }
        c.path.offset *= S;
        c.path.gap *= S;
      }
      // układ (łamanie wierszy, położenie wyrazów) liczymy w jednostkach dokumentu, a dopiero potem skalujemy
      c.docSrc = { obj: o.kind === 'text' && o.docSrc ? o.docSrc.obj : (o as VecText), S: (o.kind === 'text' && o.docSrc ? o.docSrc.S : 1) * S };
      break;
  }
  return c;
}


/** Przekształcenia ortogonalne warstwy: odbicie w poziomie / pionie, obrót o 90° w prawo / w lewo, obrót o 180°. */
export type LayerTransformOp = 'flipH' | 'flipV' | 'cw' | 'ccw' | 'r180';

/**
 * Przekształca obiekt (w miejscu) tym samym odbiciem lub obrotem, który `map` stosuje do punktów (współrzędne dokumentu).
 * Kształty i obiekty inteligentne dostają odbicie przez flagę flipX / flipY (i zmianę kąta), więc ich wypełnienie zostaje spójne.
 * Tekst nie jest odbijany lustrzanie (litery zostają czytelne): odbijane jest tylko jego położenie i ułożenie ramki.
 */
export function transformVectorObject(o: VectorObject, op: LayerTransformOp, map: (p: SKPoint) => void): void {
  const mp = (p: SKPoint | null | undefined) => {
    if (p) map(p);
  };
  switch (o.kind) {
    case 'line':
      mp(o.p0);
      mp(o.p1);
      break;
    case 'path':
      for (const n of o.nodes) {
        mp(n);
        mp(n.hin);
        mp(n.hout);
      }
      for (const h of o.holes ?? []) for (const n of h) {
        mp(n);
        mp(n.hin);
        mp(n.hout);
      }
      break;
    case 'shape':
    case 'smart':
    case 'text': {
      mp(o.center);
      if (o.kind === 'text' && o.path) {
        for (const n of o.path.nodes) {
          mp(n);
          mp(n.hin);
          mp(n.hout);
        }
      }
      if (op === 'flipH' || op === 'flipV') {
        o.angle = -o.angle;
        if (o.kind !== 'text') {
          if (op === 'flipH') o.flipX = !o.flipX;
          else o.flipY = !o.flipY;
        }
      } else {
        o.angle += op === 'cw' ? Math.PI / 2 : op === 'ccw' ? -Math.PI / 2 : Math.PI;
      }
      break;
    }
  }
  invalidateVectorObject(o);
}
