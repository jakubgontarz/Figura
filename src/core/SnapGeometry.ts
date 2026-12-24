/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SKPoint, VectorShapeSettings } from './types.ts';
import type { VectorObject } from './VectorObjects.ts';
import { nearestOnPath } from './PenPath.ts';
import { shapeSnapPoints } from './VectorRenderer.ts';

/**
 * Geometria przyciągania kursora do obiektów wektorowych (logika bez interfejsu):
 *  - `corner`: narożniki i wierzchołki (znacznik: kwadrat),
 *  - `mid`: środki boków (znacznik: trójkąt),
 *  - `center`: środek obiektu (znacznik: krzyżyk),
 *  - `edge`: dowolny punkt wzdłuż boku obrysu (znacznik: kółko, tak jak przy prowadnicach).
 * Znaczniki rysuje `CanvasViewport`; tu liczymy tylko, do jakich punktów i boków kursor może się przyciągnąć.
 */

export type SnapPointKind = 'corner' | 'mid' | 'center';

export interface SnapPoint extends SKPoint {
  kind: SnapPointKind;
}

/** Punkt na boku obiektu najbliższy kursorowi i jego odległość od kursora. */
export interface EdgeHit {
  x: number;
  y: number;
  d: number;
}

/** Punkty charakterystyczne i boki obiektu we współrzędnych lokalnych (środek w (0, 0), bez obrotu i odbić). */
interface LocalModel {
  corners: SKPoint[];
  mids: SKPoint[];
  /** zamknięte obrysy (ostatni punkt łączy się z pierwszym) */
  loops: SKPoint[][];
  /** otwarte odcinki / łamane */
  lines: SKPoint[][];
}

const ELLIPSE_STEPS = 96;
const HEART_STEPS = 32;

const mid = (a: SKPoint, b: SKPoint): SKPoint => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Środki wszystkich boków zamkniętego wielokąta. */
export function loopMidpoints(loop: SKPoint[]): SKPoint[] {
  const out: SKPoint[] = [];
  for (let i = 0; i < loop.length; i++) out.push(mid(loop[i], loop[(i + 1) % loop.length]));
  return out;
}

function frameModel(width: number, height: number): LocalModel {
  const hw = Math.max(1, width / 2);
  const hh = Math.max(1, height / 2);
  const corners = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
  return { corners, mids: loopMidpoints(corners), loops: [corners], lines: [] };
}

function polygonModel(verts: SKPoint[]): LocalModel {
  return { corners: verts, mids: loopMidpoints(verts), loops: [verts], lines: [] };
}

/** Model kształtu. Punkty bierzemy z `shapeSnapPoints` (indeks 0 to środek), żeby przyciąganie zgadzało się z rysowaniem. */
export function shapeLocalModel(shapeKind: VectorShapeSettings['shapeKind'], width: number, height: number, settings: VectorShapeSettings): LocalModel {
  const pts = shapeSnapPoints(shapeKind, width, height, settings);
  if (!pts) return frameModel(width, height); // prostokąt
  const hw = Math.max(1, width / 2);
  const hh = Math.max(1, height / 2);
  switch (shapeKind) {
    case 'triangle':
      return polygonModel(pts.slice(1, 4));
    case 'diamond':
      return polygonModel(pts.slice(1, 5));
    case 'star':
    case 'polygon':
      return polygonModel(pts.slice(1));
    case 'arrow':
      return polygonModel(pts.slice(1, 8));
    case 'ellipse': {
      const loop: SKPoint[] = [];
      for (let i = 0; i < ELLIPSE_STEPS; i++) {
        const a = (i * Math.PI * 2) / ELLIPSE_STEPS;
        loop.push({ x: Math.cos(a) * hw, y: Math.sin(a) * hh });
      }
      return { corners: [], mids: pts.slice(1, 5), loops: [loop], lines: [] };
    }
    case 'round-rect': {
      // pts: środek, 4 skrajne punkty, potem 8 punktów styku łuków z prostymi bokami (kolejność zgodna z ruchem wskazówek zegara)
      const t = pts.slice(5);
      return { corners: t, mids: pts.slice(1, 5), loops: [], lines: [[t[0], t[1]], [t[2], t[3]], [t[4], t[5]], [t[6], t[7]]] };
    }
    case 'heart': {
      // ta sama krzywa co w `traceShapePath` (serce)
      const tip = { x: 0, y: hh * 0.7 };
      const notch = { x: 0, y: -hh * 0.35 };
      const c1 = { x: -hw * 0.9, y: -hh * 0.2 };
      const c2 = { x: -hw, y: -hh * 0.9 };
      const left: SKPoint[] = [];
      for (let i = 0; i <= HEART_STEPS; i++) {
        const t = i / HEART_STEPS;
        const u = 1 - t;
        left.push({
          x: u * u * u * tip.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * notch.x,
          y: u * u * u * tip.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * notch.y,
        });
      }
      const right = left
        .slice()
        .reverse()
        .map((p) => ({ x: -p.x, y: p.y }));
      // tip → lewy płat → notch → prawy płat → tip (pierwszy i ostatni punkt prawego płata to notch i tip: pomijamy duplikaty)
      const loop = [...left, ...right.slice(1, -1)];
      // pts: środek, tip, notch, lewy skraj, prawy skraj, lewy szczyt, prawy szczyt
      return { corners: [pts[1], pts[2]], mids: pts.slice(3, 7), loops: [loop], lines: [] };
    }
    default:
      return frameModel(width, height);
  }
}

interface Frame {
  center: SKPoint;
  angle: number;
  flipX: boolean;
  flipY: boolean;
}

const toDoc = (f: Frame, q: SKPoint): SKPoint => {
  const lx = f.flipX ? -q.x : q.x;
  const ly = f.flipY ? -q.y : q.y;
  const ca = Math.cos(f.angle);
  const sa = Math.sin(f.angle);
  return { x: f.center.x + lx * ca - ly * sa, y: f.center.y + lx * sa + ly * ca };
};

const toLocal = (f: Frame, p: SKPoint): SKPoint => {
  const dx = p.x - f.center.x;
  const dy = p.y - f.center.y;
  const ca = Math.cos(f.angle);
  const sa = Math.sin(f.angle);
  const lx = dx * ca + dy * sa;
  const ly = -dx * sa + dy * ca;
  return { x: f.flipX ? -lx : lx, y: f.flipY ? -ly : ly };
};

/** Rzut punktu na odcinek: najbliższy punkt odcinka. */
export function nearestOnSegment(a: SKPoint, b: SKPoint, p: SKPoint): SKPoint {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-12) return { x: a.x, y: a.y };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return { x: a.x + t * dx, y: a.y + t * dy };
}

function nearestOnModel(m: LocalModel, p: SKPoint): EdgeHit | null {
  let best: EdgeHit | null = null;
  const test = (a: SKPoint, b: SKPoint) => {
    const q = nearestOnSegment(a, b, p);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (!best || d < best.d) best = { x: q.x, y: q.y, d };
  };
  for (const loop of m.loops) for (let i = 0; i < loop.length; i++) test(loop[i], loop[(i + 1) % loop.length]);
  for (const line of m.lines) for (let i = 0; i + 1 < line.length; i++) test(line[i], line[i + 1]);
  return best;
}

/** Narożniki i środki boków obszaru rysowania (krawędzie płótna przyciągają osobno, jak prowadnice). */
export function canvasSnapPoints(width: number, height: number): SnapPoint[] {
  return [
    { x: 0, y: 0, kind: 'corner' },
    { x: width, y: 0, kind: 'corner' },
    { x: width, y: height, kind: 'corner' },
    { x: 0, y: height, kind: 'corner' },
    { x: width / 2, y: 0, kind: 'mid' },
    { x: width, y: height / 2, kind: 'mid' },
    { x: width / 2, y: height, kind: 'mid' },
    { x: 0, y: height / 2, kind: 'mid' },
  ];
}

/** Punkty charakterystyczne odcinka: końce i środek. */
export function lineSnapPoints(p0: SKPoint, p1: SKPoint): SnapPoint[] {
  const m = mid(p0, p1);
  return [
    { x: p0.x, y: p0.y, kind: 'corner' },
    { x: p1.x, y: p1.y, kind: 'corner' },
    { ...m, kind: 'mid' },
  ];
}

/** Punkty charakterystyczne krzywej: węzły oraz środki prostych odcinków (środek krzywej leżałby poza krzywą). */
export function pathSnapPoints(nodes: PenNodeLike[], closed: boolean): SnapPoint[] {
  const points: SnapPoint[] = [];
  const n = nodes.length;
  for (let i = 0; i < n; i++) {
    const a = nodes[i];
    points.push({ x: a.x, y: a.y, kind: 'corner' });
    const b = nodes[i + 1] ?? (closed ? nodes[0] : undefined);
    if (b && !a.hout && !b.hin) points.push({ ...mid(a, b), kind: 'mid' });
  }
  return points;
}
type PenNodeLike = { x: number; y: number; hin?: SKPoint | null; hout?: SKPoint | null };

/**
 * Wszystkie punkty charakterystyczne ramki (kształt, tekst, obiekt inteligentny) w układzie dokumentu: narożniki, środki boków i środek.
 * `shapeSettings` podaje się tylko dla kształtu (inaczej ramka jest prostokątem).
 */
export function frameSnapPoints(
  center: SKPoint,
  width: number,
  height: number,
  angle: number,
  flipX: boolean,
  flipY: boolean,
  shapeSettings?: VectorShapeSettings
): SnapPoint[] {
  const frame: Frame = { center, angle, flipX, flipY };
  const model = shapeSettings ? shapeLocalModel(shapeSettings.shapeKind, width, height, shapeSettings) : frameModel(width, height);
  const out: SnapPoint[] = [];
  for (const q of model.corners) out.push({ ...toDoc(frame, q), kind: 'corner' });
  for (const q of model.mids) out.push({ ...toDoc(frame, q), kind: 'mid' });
  out.push({ x: center.x, y: center.y, kind: 'center' });
  return out;
}

/** Wszystkie punkty charakterystyczne obiektu wektorowego (do przyciągania przenoszonego obiektu albo jako cele przyciągania). */
export function objectSnapPoints(o: VectorObject): SnapPoint[] {
  if (o.kind === 'line') return lineSnapPoints(o.p0, o.p1);
  if (o.kind === 'path') return pathSnapPoints(o.nodes, o.closed);
  return frameSnapPoints(o.center, o.width, o.height, o.angle, o.kind !== 'text' ? o.flipX : false, o.kind !== 'text' ? o.flipY : false, o.kind === 'shape' ? o.settings : undefined);
}

/** Prosty indeks siatkowy punktów: zapytanie zwraca punkty z sąsiednich komórek (komórka ≥ promień zapytania). */
export class SnapIndex {
  private cells = new Map<string, SnapPoint[]>();
  constructor(points: SnapPoint[], private cell: number) {
    for (const p of points) {
      const k = this.key(Math.floor(p.x / cell), Math.floor(p.y / cell));
      const list = this.cells.get(k);
      if (list) list.push(p);
      else this.cells.set(k, [p]);
    }
  }
  private key(i: number, j: number): string {
    return i + ',' + j;
  }
  /** Punkty w promieniu `r` (≤ rozmiar komórki) od (x, y). */
  near(x: number, y: number, r: number): SnapPoint[] {
    const out: SnapPoint[] = [];
    const ci = Math.floor(x / this.cell);
    const cj = Math.floor(y / this.cell);
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++) {
        const list = this.cells.get(this.key(i, j));
        if (list) for (const p of list) if (Math.hypot(p.x - x, p.y - y) <= r) out.push(p);
      }
    return out;
  }
}

export interface SnapCandidates {
  points: SnapPoint[];
  /** najbliższy punkt na boku obiektu w promieniu `tol` (null = brak lub nie żądano) */
  edge: EdgeHit | null;
}

/**
 * Punkty i bok obiektu, do których kursor `pt` może się przyciągnąć w promieniu `tol` (jednostki dokumentu).
 * Obiekty wyraźnie za daleko są pomijane bez budowania modelu, bo funkcja działa przy każdym ruchu myszy.
 */
export function snapCandidates(o: VectorObject, pt: SKPoint, tol: number, wantEdge: boolean): SnapCandidates {
  const none: SnapCandidates = { points: [], edge: null };
  const near = (x: number, y: number) => Math.hypot(x - pt.x, y - pt.y) <= tol;
  const asEdge = (h: EdgeHit | null): EdgeHit | null => (wantEdge && h && h.d <= tol ? h : null);

  if (o.kind === 'line') {
    const points = lineSnapPoints(o.p0, o.p1).filter((q) => near(q.x, q.y));
    const q = nearestOnSegment(o.p0, o.p1, pt);
    return { points, edge: asEdge({ x: q.x, y: q.y, d: Math.hypot(q.x - pt.x, q.y - pt.y) }) };
  }

  if (o.kind === 'path') {
    const points = pathSnapPoints(o.nodes, o.closed).filter((q) => near(q.x, q.y));
    const n = o.nodes.length;
    let edge: EdgeHit | null = null;
    if (wantEdge && n >= 2) {
      const h = nearestOnPath(o.nodes, o.closed, pt);
      if (h) edge = asEdge({ x: h.point.x, y: h.point.y, d: h.dist });
    }
    return { points, edge };
  }

  // kształt, tekst, obiekt inteligentny: ramka w obróconym układzie
  const frame: Frame = { center: o.center, angle: o.angle, flipX: o.kind !== 'text' ? o.flipX : false, flipY: o.kind !== 'text' ? o.flipY : false };
  const reach = Math.hypot(o.width, o.height) / 2 + tol;
  if (Math.hypot(pt.x - o.center.x, pt.y - o.center.y) > reach) return none;
  const model = o.kind === 'shape' ? shapeLocalModel(o.settings.shapeKind, o.width, o.height, o.settings) : frameModel(o.width, o.height);
  const points: SnapPoint[] = [];
  const add = (list: SKPoint[], kind: SnapPointKind) => {
    for (const q of list) {
      const d = toDoc(frame, q);
      if (near(d.x, d.y)) points.push({ x: d.x, y: d.y, kind });
    }
  };
  add(model.corners, 'corner');
  add(model.mids, 'mid');
  if (near(o.center.x, o.center.y)) points.push({ x: o.center.x, y: o.center.y, kind: 'center' });
  let edge: EdgeHit | null = null;
  if (wantEdge) {
    const h = nearestOnModel(model, toLocal(frame, pt));
    if (h) {
      const d = toDoc(frame, h);
      edge = asEdge({ x: d.x, y: d.y, d: h.d });
    }
  }
  return { points, edge };
}
