/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import polygonClipping from 'polygon-clipping';
import type { MultiPolygon, Pair, Polygon, Ring } from 'polygon-clipping';
import type { LineAndCurveSettings, SKPoint, VectorShapeSettings } from './types.ts';
import { PenNode, cloneNodes, penCurveBounds, penSignedArea, reversePenNodes } from './PenPath.ts';
import {
  VecBounds,
  VecLine,
  VecPath,
  VecShape,
  VecText,
  VectorObject,
  cloneVectorObject,
  newVectorId,
  transformVectorObject,
  translateVectorObject,
  vectorObjectTightBounds,
} from './VectorObjects.ts';
import { shapeLocalModel } from './SnapGeometry.ts';
import { offsetNodes, outsideSide, type OffsetSide } from './PathEdit.ts';

/**
 * Operacje na zaznaczonych obiektach wektorowych (logika bez interfejsu): operacje logiczne na kształtach i krzywych zamkniętych
 * (dodaj, odejmij, część wspólna, wyklucz), łączenie krzywych otwartych, zamiana kształtu na krzywą, rozdzielanie krzywej z otworami,
 * odbicia, powielanie w siatce i na okręgu, wyrównywanie i rozmieszczanie.
 *
 * Każda operacja dostaje obiekty od najniższego do najwyższego w kolejności warstwy i zwraca plan zmiany (`ToolPlan`):
 * które obiekty usunąć i jakie dodać. Zastosowanie planu (jedna akcja historii) robi `VectorLayerOps.applyPlan`.
 */
export interface ToolPlan {
  /** id obiektów, które znikają */
  remove: string[];
  /** nowe obiekty (wstawiane w miejsce najwyższego usuniętego albo tuż nad najwyższym obiektem wejściowym) */
  add: VectorObject[];
  /** obiekty, które mają zostać na miejscu, ale zmieniły się (np. wyrównanie): podmieniane po id */
  replace?: VectorObject[];
  /** nowy obiekt (id) → id usuwanego obiektu, w którego miejscu w kolejności ma stanąć (domyślnie: nad najwyższym wejściowym) */
  place?: Record<string, string>;
}

export type BooleanOp = 'union' | 'intersect' | 'xor' | 'minus-front' | 'minus-back';

const r2 = (v: number) => Math.round(v * 100) / 100;

// ---------- Zamiana obiektów na krzywe ----------

/** Ustawienia krzywej odpowiadające ustawieniom kształtu (obrys i wypełnienie wyglądają tak samo). */
export function shapeToPathSettings(s: VectorShapeSettings): LineAndCurveSettings {
  return {
    strokeWidth: s.strokeWidth,
    strokeColor: { ...s.strokeColor },
    dashStyle: 'solid',
    startMarker: 'none',
    endMarker: 'none',
    markerSize: 1,
    antiAliasing: s.antiAliasing,
    blendMode: s.blendMode,
    lineCap: 'butt',
    cornerJoin: s.strokeCornerJoin,
    fillMode: s.fillMode === 'stroke-and-fill' ? 'secondary' : s.fillMode,
    fillColor: { ...s.fillColor },
    fillTexture: s.fillTexture ? { ...s.fillTexture } : undefined,
    fillGradient: s.fillGradient ? { ...s.fillGradient, stops: s.fillGradient.stops.map((x) => ({ ...x })) } : undefined,
    strokeAlignment: s.strokeAlignment ?? 'center',
  };
}

const KAPPA = 0.5522847498307936;

/** Kształt jako zamknięta krzywa (węzły w układzie dokumentu): wielokąty dokładnie, elipsa, zaokrąglony prostokąt i serce krzywymi Beziera. */
export function shapeToNodes(o: VecShape): PenNode[] {
  const s = o.settings;
  const hw = Math.max(1, o.width / 2);
  const hh = Math.max(1, o.height / 2);
  const nd = (x: number, y: number, hin?: [number, number], hout?: [number, number]): PenNode => ({
    x,
    y,
    hin: hin ? { x: hin[0], y: hin[1] } : null,
    hout: hout ? { x: hout[0], y: hout[1] } : null,
  });
  let local: PenNode[];
  switch (s.shapeKind) {
    case 'ellipse': {
      const kx = hw * KAPPA;
      const ky = hh * KAPPA;
      local = [
        nd(0, -hh, [-kx, -hh], [kx, -hh]),
        nd(hw, 0, [hw, -ky], [hw, ky]),
        nd(0, hh, [kx, hh], [-kx, hh]),
        nd(-hw, 0, [-hw, ky], [-hw, -ky]),
      ];
      break;
    }
    case 'round-rect': {
      const r = Math.max(0, Math.min(Math.min(hw, hh), Math.round(s.cornerRadius ?? 16)));
      if (r < 0.5) {
        local = [nd(-hw, -hh), nd(hw, -hh), nd(hw, hh), nd(-hw, hh)];
        break;
      }
      const k = r * (1 - KAPPA);
      local = [
        nd(-hw + r, -hh, [-hw + k, -hh], undefined),
        nd(hw - r, -hh, undefined, [hw - k, -hh]),
        nd(hw, -hh + r, [hw, -hh + k], undefined),
        nd(hw, hh - r, undefined, [hw, hh - k]),
        nd(hw - r, hh, [hw - k, hh], undefined),
        nd(-hw + r, hh, undefined, [-hw + k, hh]),
        nd(-hw, hh - r, [-hw, hh - k], undefined),
        nd(-hw, -hh + r, undefined, [-hw, -hh + k]),
      ];
      break;
    }
    case 'heart': {
      // dwa łuki Beziera; krzywa zamknięta potrzebuje co najmniej trzech węzłów, więc każdy łuk dzielimy w połowie (de Casteljau)
      const P = (x: number, y: number): SKPoint => ({ x, y });
      const lerp = (a: SKPoint, b: SKPoint): SKPoint => P((a.x + b.x) / 2, (a.y + b.y) / 2);
      const seg = (a: SKPoint, c1: SKPoint, c2: SKPoint, b: SKPoint) => {
        const ab = lerp(a, c1), bc = lerp(c1, c2), cd = lerp(c2, b);
        const abc = lerp(ab, bc), bcd = lerp(bc, cd);
        const m = lerp(abc, bcd);
        return { ab, abc, m, bcd, cd };
      };
      const tip = P(0, hh * 0.7), notch = P(0, -hh * 0.35);
      const L = seg(tip, P(-hw * 0.9, -hh * 0.2), P(-hw, -hh * 0.9), notch);
      const Rr = seg(notch, P(hw, -hh * 0.9), P(hw * 0.9, -hh * 0.2), tip);
      const n = (p: SKPoint, hin: SKPoint | null, hout: SKPoint | null): PenNode => ({ x: p.x, y: p.y, hin, hout });
      local = [
        n(tip, Rr.cd, L.ab),
        n(L.m, L.abc, L.bcd),
        n(notch, L.cd, Rr.ab),
        n(Rr.m, Rr.abc, Rr.bcd),
      ];
      break;
    }
    default: {
      const loop = shapeLocalModel(s.shapeKind, o.width, o.height, s).loops[0] ?? [];
      local = loop.map((p) => nd(p.x, p.y));
    }
  }
  const ca = Math.cos(o.angle);
  const sa = Math.sin(o.angle);
  const toDoc = (p: SKPoint): SKPoint => {
    const lx = o.flipX ? -p.x : p.x;
    const ly = o.flipY ? -p.y : p.y;
    return { x: r2(o.center.x + lx * ca - ly * sa), y: r2(o.center.y + lx * sa + ly * ca) };
  };
  let out = local.map((n) => {
    const p = toDoc(n);
    return { x: p.x, y: p.y, hin: n.hin ? toDoc(n.hin) : null, hout: n.hout ? toDoc(n.hout) : null };
  });
  // wielokąty z kształtu nie mają uchwytów, więc kierunek nie wpływa na wygląd; jedno odbicie odwraca obieg, więc go prostujemy
  if (o.flipX !== o.flipY) out = reversePenNodes(out);
  return out;
}

/** Czy obiekt jest zamkniętym obszarem (kształt albo krzywa zamknięta), do którego mają zastosowanie operacje logiczne. */
export function isAreaObject(o: VectorObject): boolean {
  return o.kind === 'shape' || (o.kind === 'path' && o.closed && o.nodes.length > 2);
}

/** Zamyka krzywą otwartą / linię jako obiekt do łączenia: kształt, linia i krzywa dają listę węzłów (kształt zawsze zamknięty). */
function objectNodes(o: VectorObject): { nodes: PenNode[]; closed: boolean } | null {
  switch (o.kind) {
    case 'path':
      return { nodes: cloneNodes(o.nodes), closed: o.closed && o.nodes.length > 2 };
    case 'line':
      return {
        nodes: [
          { x: o.p0.x, y: o.p0.y, hin: null, hout: null },
          { x: o.p1.x, y: o.p1.y, hin: null, hout: null },
        ],
        closed: false,
      };
    case 'shape':
      return { nodes: shapeToNodes(o), closed: true };
    default:
      return null;
  }
}

/** Ustawienia obiektu jako ustawienia krzywej (wynik operacji przejmuje wygląd wskazanego obiektu). */
function pathSettingsOf(o: VectorObject): LineAndCurveSettings | null {
  if (o.kind === 'path' || o.kind === 'line') return JSON.parse(JSON.stringify(o.settings));
  if (o.kind === 'shape') return shapeToPathSettings(o.settings);
  return null;
}

function makePath(nodes: PenNode[], closed: boolean, settings: LineAndCurveSettings, holes?: PenNode[][], name: string | null = null): VecPath {
  return { id: newVectorId(), name, visible: true, kind: 'path', nodes, closed, settings, holes: holes && holes.length ? holes : undefined };
}

/** Zamienia kształty (i linie) na krzywe; krzywe zostają. Tekst i obiekty inteligentne nie mają odpowiednika krzywej. */
export function convertToCurves(objs: VectorObject[]): ToolPlan | null {
  const remove: string[] = [];
  const add: VectorObject[] = [];
  for (const o of objs) {
    if (o.kind === 'shape') {
      const p = makePath(shapeToNodes(o), true, shapeToPathSettings(o.settings), undefined, o.name);
      p.visible = o.visible;
      add.push(p);
      remove.push(o.id);
    }
  }
  return add.length ? { remove, add } : null;
}

// ---------- Tekst wzdłuż ścieżki ----------

/** Węzły linii, krzywej albo kształtu jako ścieżka dla tekstu (null: obiekt nie może być ścieżką). */
function pathSourceOf(o: VectorObject): { nodes: PenNode[]; closed: boolean } | null {
  if (o.kind === 'line') return { nodes: [{ x: o.p0.x, y: o.p0.y, hin: null, hout: null }, { x: o.p1.x, y: o.p1.y, hin: null, hout: null }], closed: false };
  if (o.kind === 'path') return o.nodes.length >= 2 ? { nodes: cloneNodes(o.nodes), closed: o.closed } : null;
  if (o.kind === 'shape') return { nodes: shapeToNodes(o), closed: true };
  return null;
}

/** Zaznaczenie to dokładnie jeden tekst i jedna linia, krzywa lub kształt (tekst może już być ułożony na innej ścieżce). */
export function canTextOnPath(objs: VectorObject[]): boolean {
  if (objs.length !== 2) return false;
  const t = objs.filter((o) => o.kind === 'text');
  return t.length === 1 && objs.some((o) => o !== t[0] && pathSourceOf(o) !== null);
}

/** Układa tekst na zaznaczonej ścieżce (ścieżka zostaje wchłonięta; tekst już ułożony dostaje nową ścieżkę, zachowując przesunięcie i odstęp). */
export function textOnPath(objs: VectorObject[]): ToolPlan | null {
  if (!canTextOnPath(objs)) return null;
  const t = objs.find((o) => o.kind === 'text') as VecText;
  const src = objs.find((o) => o !== t)!;
  const ps = pathSourceOf(src);
  if (!ps) return null;
  const n = cloneVectorObject(t) as VecText;
  n.path = { nodes: ps.nodes, closed: ps.closed, offset: t.path?.offset ?? 0, gap: t.path?.gap ?? 0 };
  n.center = { x: ps.nodes[0].x, y: ps.nodes[0].y };
  n.width = 1;
  n.height = 1;
  n.angle = 0;
  n.autoHeight = false;
  if (!t.path) n.settings.align = 'justify';
  n.docSrc = undefined;
  return { remove: [src.id], add: [], replace: [n] };
}

/** Zwalnia teksty ze ścieżek: zwykły tekst w ramce nad ścieżką oraz osobna krzywa. */
export function releaseTextPath(objs: VectorObject[]): ToolPlan | null {
  const remove: string[] = [];
  const add: VectorObject[] = [];
  const replace: VectorObject[] = [];
  for (const o of objs) {
    if (o.kind !== 'text' || !o.path) continue;
    const cb = penCurveBounds(o.path.nodes, o.path.closed);
    if (!cb) continue;
    const t = cloneVectorObject(o) as VecText;
    t.path = undefined;
    t.docSrc = undefined;
    t.center = { x: (cb.x0 + cb.x1) / 2, y: (cb.y0 + cb.y1) / 2 };
    t.width = Math.max(120, cb.x1 - cb.x0);
    t.height = Math.max(20, o.settings.fontSize * 1.3);
    t.autoHeight = true;
    t.settings.align = o.settings.align === 'justify' ? 'center' : o.settings.align;
    replace.push(t);
    const ls: LineAndCurveSettings = {
      strokeWidth: 1,
      strokeColor: { ...o.settings.strokeColor },
      dashStyle: 'solid',
      startMarker: 'none',
      endMarker: 'none',
      markerSize: 1,
      antiAliasing: true,
      blendMode: 'SrcOver',
      lineCap: 'butt',
      cornerJoin: 'round',
      fillMode: 'none',
      fillColor: { ...o.settings.fillColor },
      strokeAlignment: 'center',
    };
    add.push(makePath(cloneNodes(o.path.nodes), o.path.closed, ls));
  }
  return replace.length ? { remove, add, replace } : null;
}

// ---------- Spłaszczanie krzywych do wielokątów (z zapamiętaniem źródła każdego odcinka) ----------

type V2 = [number, number];
type Bez4 = [V2, V2, V2, V2];
/** Jeden segment krzywej wejściowej (odcinek albo Bezier); wspólny dla wszystkich jego odcinków po spłaszczeniu. */
interface FlatSeg {
  bez: Bez4;
  curved: boolean;
  /** numer segmentu w obiekcie (od węzła o tym numerze do następnego) */
  idx: number;
}
/** Odcinek łamanej powstały ze spłaszczenia fragmentu `t0..t1` segmentu. */
interface FlatEdge {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  seg: FlatSeg;
  t0: number;
  t1: number;
}

const bezPoint = (b: Bez4, t: number): V2 => {
  const u = 1 - t;
  return [
    u * u * u * b[0][0] + 3 * u * u * t * b[1][0] + 3 * u * t * t * b[2][0] + t * t * t * b[3][0],
    u * u * u * b[0][1] + 3 * u * u * t * b[1][1] + 3 * u * t * t * b[2][1] + t * t * t * b[3][1],
  ];
};
const bezD1 = (b: Bez4, t: number): V2 => {
  const u = 1 - t;
  return [
    3 * u * u * (b[1][0] - b[0][0]) + 6 * u * t * (b[2][0] - b[1][0]) + 3 * t * t * (b[3][0] - b[2][0]),
    3 * u * u * (b[1][1] - b[0][1]) + 6 * u * t * (b[2][1] - b[1][1]) + 3 * t * t * (b[3][1] - b[2][1]),
  ];
};
const bezD2 = (b: Bez4, t: number): V2 => {
  const u = 1 - t;
  return [
    6 * u * (b[2][0] - 2 * b[1][0] + b[0][0]) + 6 * t * (b[3][0] - 2 * b[2][0] + b[1][0]),
    6 * u * (b[2][1] - 2 * b[1][1] + b[0][1]) + 6 * t * (b[3][1] - 2 * b[2][1] + b[1][1]),
  ];
};
const lerp2 = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Dzieli Beziera w punkcie t (de Casteljau): [lewa, prawa]. */
function splitBez(b: Bez4, t: number): [Bez4, Bez4] {
  const p01 = lerp2(b[0], b[1], t);
  const p12 = lerp2(b[1], b[2], t);
  const p23 = lerp2(b[2], b[3], t);
  const p012 = lerp2(p01, p12, t);
  const p123 = lerp2(p12, p23, t);
  const m = lerp2(p012, p123, t);
  return [
    [b[0], p01, p012, m],
    [m, p123, p23, b[3]],
  ];
}

/** Fragment Beziera od ta do tb (także malejąco: wtedy w odwróconym kierunku). */
function subBez(b: Bez4, ta: number, tb: number): Bez4 {
  const rev = ta > tb;
  const lo = rev ? tb : ta;
  const hi = rev ? ta : tb;
  let part = hi < 1 ? splitBez(b, hi)[0] : b;
  if (lo > 0) part = splitBez(part, hi > 0 ? lo / hi : 0)[1];
  return rev ? [part[3], part[2], part[1], part[0]] : part;
}

/** Poprawia parametr t tak, by punkt krzywej leżał jak najbliżej `p` (kilka kroków Newtona na odległości). */
function refineT(b: Bez4, t: number, p: V2): number {
  let cur = t;
  for (let i = 0; i < 4; i++) {
    const q = bezPoint(b, cur);
    const d1 = bezD1(b, cur);
    const d2 = bezD2(b, cur);
    const ex = q[0] - p[0];
    const ey = q[1] - p[1];
    const num = ex * d1[0] + ey * d1[1];
    const den = d1[0] * d1[0] + d1[1] * d1[1] + ex * d2[0] + ey * d2[1];
    if (Math.abs(den) < 1e-12) break;
    cur = Math.min(1, Math.max(0, cur - num / den));
  }
  const q = bezPoint(b, cur);
  return Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5 ? cur : t;
}

/** Przybliża pętlę krzywych Beziera łamaną; do `edges` dopisuje źródło każdego odcinka (segment i zakres t). */
export function flattenRing(nodes: PenNode[], edges?: FlatEdge[], closed = true): Ring {
  const out: Pair[] = [];
  const n = nodes.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % n];
    const c1 = a.hout ?? a;
    const c2 = b.hin ?? b;
    const curved = !!(a.hout || b.hin);
    const seg: FlatSeg = { bez: [[a.x, a.y], [c1.x, c1.y], [c2.x, c2.y], [b.x, b.y]], curved, idx: i };
    out.push([a.x, a.y]);
    if (!curved) {
      edges?.push({ x0: a.x, y0: a.y, x1: b.x, y1: b.y, seg, t0: 0, t1: 1 });
      continue;
    }
    const len = Math.hypot(c1.x - a.x, c1.y - a.y) + Math.hypot(c2.x - c1.x, c2.y - c1.y) + Math.hypot(b.x - c2.x, b.y - c2.y);
    const steps = Math.min(240, Math.max(8, Math.ceil(len / 1.5)));
    let prev: V2 = [a.x, a.y];
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const q: V2 = k === steps ? [b.x, b.y] : bezPoint(seg.bez, t);
      edges?.push({ x0: prev[0], y0: prev[1], x1: q[0], y1: q[1], seg, t0: (k - 1) / steps, t1: t });
      if (k < steps) out.push(q);
      prev = q;
    }
  }
  return out;
}

/** Obszar obiektu (kształt albo krzywa zamknięta z otworami) jako wielokąt z otworami do operacji logicznych. */
export function objectPolygon(o: VectorObject, edges?: FlatEdge[]): Polygon | null {
  if (o.kind === 'shape') return [flattenRing(shapeToNodes(o), edges)];
  if (o.kind === 'path' && o.closed && o.nodes.length > 2) return [flattenRing(o.nodes, edges), ...(o.holes ?? []).map((h) => flattenRing(h, edges))];
  return null;
}

/** Dla odcinka wyniku P→Q szuka odcinka łamanej wejściowej, na którym leży, i zwraca zakres t jego krzywej źródłowej. */
function locateEdge(edges: FlatEdge[], P: V2, Q: V2): { seg: FlatSeg; ta: number; tb: number } | null {
  const TOL = 1e-4;
  let straight: boolean = false;
  for (const e of edges) {
    if (Math.min(P[0], Q[0]) < Math.min(e.x0, e.x1) - TOL || Math.max(P[0], Q[0]) > Math.max(e.x0, e.x1) + TOL) continue;
    if (Math.min(P[1], Q[1]) < Math.min(e.y0, e.y1) - TOL || Math.max(P[1], Q[1]) > Math.max(e.y0, e.y1) + TOL) continue;
    const dx = e.x1 - e.x0;
    const dy = e.y1 - e.y0;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-12) continue;
    const l = Math.sqrt(l2);
    const dP = Math.abs(dy * (P[0] - e.x0) - dx * (P[1] - e.y0)) / l;
    const dQ = Math.abs(dy * (Q[0] - e.x0) - dx * (Q[1] - e.y0)) / l;
    if (dP > TOL || dQ > TOL) continue;
    const lp = ((P[0] - e.x0) * dx + (P[1] - e.y0) * dy) / l2;
    const lq = ((Q[0] - e.x0) * dx + (Q[1] - e.y0) * dy) / l2;
    if (lp < -1e-6 || lp > 1 + 1e-6 || lq < -1e-6 || lq > 1 + 1e-6 || Math.abs(lp - lq) < 1e-9) continue;
    if (!e.seg.curved) {
      straight = true;
      continue;
    }
    const cl = (v: number) => Math.min(1, Math.max(0, v));
    return { seg: e.seg, ta: e.t0 + (e.t1 - e.t0) * cl(lp), tb: e.t0 + (e.t1 - e.t0) * cl(lq) };
  }
  void straight;
  return null;
}

/**
 * Pętla wynikowa (wielokąt z operacji logicznej) → węzły krzywej. Odcinki łamanej, które powstały ze spłaszczenia jednego
 * Beziera i następują po sobie, scalamy w jeden fragment oryginalnej krzywej (de Casteljau), więc zostają krzywe, a nie łamana;
 * węzły są tylko w narożnikach (miejscach przecięcia) i w oryginalnych węzłach. Odcinki proste zostają prostymi.
 */
function ringToCurveNodes(ring: Ring, edges: FlatEdge[]): PenNode[] {
  const pts: V2[] = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? (ring.slice(0, -1) as V2[]) : (ring as V2[]);
  const n = pts.length;
  const loc = pts.map((p, i) => locateEdge(edges, p, pts[(i + 1) % n]));
  // czy wierzchołek i jest granicą między fragmentami (inaczej leży w środku jednego fragmentu krzywej)
  const boundary = pts.map((_, i) => {
    const a = loc[(i + n - 1) % n];
    const b = loc[i];
    if (!a || !b || a.seg !== b.seg) return true;
    return Math.abs(a.tb - b.ta) > 1e-6 || Math.sign(a.tb - a.ta) !== Math.sign(b.tb - b.ta);
  });
  let start = boundary.findIndex((v) => v);
  if (start < 0) start = 0;
  const marks: number[] = [];
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    if (boundary[i] || k === 0) marks.push(i);
  }
  const nodes: PenNode[] = marks.map((i) => ({ x: r2(pts[i][0]), y: r2(pts[i][1]), hin: null, hout: null }));
  for (let m = 0; m < marks.length; m++) {
    const i = marks[m];
    const j = marks[(m + 1) % marks.length];
    const first = loc[i];
    // ostatni odcinek fragmentu: poprzedzający wierzchołek j
    const last = loc[(j + n - 1) % n];
    if (!first || !last || first.seg !== last.seg) continue;
    const seg = first.seg;
    const ta = refineT(seg.bez, first.ta, pts[i]);
    const tb = refineT(seg.bez, last.tb, pts[j]);
    if (Math.abs(tb - ta) < 1e-6) continue;
    const sb = subBez(seg.bez, ta, tb);
    nodes[m].hout = { x: r2(sb[1][0]), y: r2(sb[1][1]) };
    nodes[(m + 1) % nodes.length].hin = { x: r2(sb[2][0]), y: r2(sb[2][1]) };
  }
  return nodes;
}

/** Wynik operacji na wielokątach → obiekty-krzywe (jeden na rozłączny obszar, z otworami) o danym wyglądzie. */
function multiPolygonToPaths(mp: MultiPolygon, settings: LineAndCurveSettings, edges: FlatEdge[]): VecPath[] {
  const out: VecPath[] = [];
  for (const poly of mp) {
    const outer = ringToCurveNodes(poly[0], edges);
    if (outer.length < 3 || Math.abs(penSignedArea(outer)) < 0.05) continue;
    const holes: PenNode[][] = [];
    for (let i = 1; i < poly.length; i++) {
      const h = ringToCurveNodes(poly[i], edges);
      if (h.length >= 3 && Math.abs(penSignedArea(h)) >= 0.05) holes.push(h);
    }
    out.push(makePath(outer, true, JSON.parse(JSON.stringify(settings)), holes));
  }
  return out;
}

/**
 * Operacja logiczna na kształtach i krzywych zamkniętych (`objs` od najniższego do najwyższego):
 *  - union: suma wszystkich, wygląd najwyższego,
 *  - intersect: część wspólna wszystkich, wygląd najwyższego,
 *  - xor: obszary należące do nieparzystej liczby obiektów, wygląd najwyższego,
 *  - minus-front: z najniższego odejmujemy wszystkie wyższe (górne wycinają dolny), zostaje wygląd najniższego,
 *  - minus-back: z najwyższego odejmujemy wszystkie niższe (dolne wycinają górny), zostaje wygląd najwyższego.
 * Obiekty, które nie są obszarami (tekst, linie), zostają nietknięte.
 */
export function booleanOp(objs: VectorObject[], op: BooleanOp): ToolPlan | null {
  const areas = objs.filter(isAreaObject);
  if (areas.length < 2) return null;
  const edges: FlatEdge[] = [];
  const polys = areas.map((o) => objectPolygon(o, edges)!);
  const top = areas[areas.length - 1];
  const bottom = areas[0];
  let result: MultiPolygon;
  let styleFrom: VectorObject = top;
  switch (op) {
    case 'union':
      result = polygonClipping.union(polys[0], ...polys.slice(1));
      break;
    case 'intersect':
      result = polygonClipping.intersection(polys[0], ...polys.slice(1));
      break;
    case 'xor':
      result = polygonClipping.xor(polys[0], ...polys.slice(1));
      break;
    case 'minus-front':
      result = polygonClipping.difference(polys[0], ...polys.slice(1));
      styleFrom = bottom;
      break;
    case 'minus-back':
      result = polygonClipping.difference(polys[polys.length - 1], ...polys.slice(0, -1));
      break;
  }
  const settings = pathSettingsOf(styleFrom)!;
  const add = multiPolygonToPaths(result, settings, edges);
  if (add.length > 0 && styleFrom.name) add[0].name = styleFrom.name;
  return { remove: areas.map((o) => o.id), add };
}

/** Krzywa z otworami → osobne krzywe zamknięte (zewnętrzna i każdy otwór o tym samym wyglądzie). */
export function releaseCompound(objs: VectorObject[]): ToolPlan | null {
  const remove: string[] = [];
  const add: VectorObject[] = [];
  for (const o of objs) {
    if (o.kind !== 'path' || !o.holes || o.holes.length === 0) continue;
    remove.push(o.id);
    add.push(makePath(cloneNodes(o.nodes), true, JSON.parse(JSON.stringify(o.settings)), undefined, o.name));
    for (const h of o.holes) add.push(makePath(cloneNodes(h), true, JSON.parse(JSON.stringify(o.settings))));
  }
  return add.length ? { remove, add } : null;
}

// ---------- Łączenie krzywych otwartych ----------

interface Chain {
  nodes: PenNode[];
  /** obiekty, z których powstał łańcuch (do wyboru wyglądu: najwyższy) */
  members: VectorObject[];
}

const dist = (a: SKPoint, b: SKPoint) => Math.hypot(a.x - b.x, a.y - b.y);

/** Sklejenie końca `a` z początkiem `b` w jednym węźle: uchwyt wejściowy z `a`, wyjściowy z `b`. */
function glue(a: PenNode[], b: PenNode[]): PenNode[] {
  const last = a[a.length - 1];
  const first = b[0];
  const mid: PenNode = { x: last.x, y: last.y, hin: last.hin, hout: first.hout };
  return [...a.slice(0, -1), mid, ...b.slice(1)];
}

/** Czy zestaw zawiera krzywe/linie otwarte, które można połączyć (stykają się końcami albo są dokładnie dwie). */
export function canJoin(objs: VectorObject[], tol = 2): boolean {
  return joinPaths(objs, tol) !== null;
}

/**
 * Łączy krzywe i linie otwarte, których końce stykają się (w granicach `tol` pikseli); łańcuch, którego końce się spotykają,
 * staje się krzywą zamkniętą. Wygląd przejmuje najwyższy obiekt łańcucha. Gdy nic się nie styka, a zaznaczone są dokładnie
 * dwie otwarte krzywe, łączy ich najbliższe końce prostym odcinkiem.
 */
export function joinPaths(objs: VectorObject[], tol = 2): ToolPlan | null {
  const open = objs.filter((o) => (o.kind === 'line' || (o.kind === 'path' && !(o.closed && o.nodes.length > 2))) && !!objectNodes(o));
  if (open.length < 2) return null;
  const chains: Chain[] = open.map((o) => ({ nodes: objectNodes(o)!.nodes, members: [o] }));
  let merged = false;
  let progress = true;
  while (progress) {
    progress = false;
    outer: for (let i = 0; i < chains.length; i++) {
      for (let j = i + 1; j < chains.length; j++) {
        const A = chains[i];
        const B = chains[j];
        const aS = A.nodes[0];
        const aE = A.nodes[A.nodes.length - 1];
        const bS = B.nodes[0];
        const bE = B.nodes[B.nodes.length - 1];
        let nodes: PenNode[] | null = null;
        if (dist(aE, bS) <= tol) nodes = glue(A.nodes, B.nodes);
        else if (dist(aE, bE) <= tol) nodes = glue(A.nodes, reversePenNodes(B.nodes));
        else if (dist(aS, bE) <= tol) nodes = glue(B.nodes, A.nodes);
        else if (dist(aS, bS) <= tol) nodes = glue(reversePenNodes(B.nodes), A.nodes);
        if (nodes) {
          chains[i] = { nodes, members: [...A.members, ...B.members] };
          chains.splice(j, 1);
          progress = merged = true;
          break outer;
        }
      }
    }
  }
  if (!merged && open.length === 2) {
    // brak styku: prosty odcinek między najbliższymi końcami
    const [A, B] = chains;
    const combos: { d: number; nodes: PenNode[] }[] = [
      { d: dist(A.nodes[A.nodes.length - 1], B.nodes[0]), nodes: [...A.nodes, ...B.nodes] },
      { d: dist(A.nodes[A.nodes.length - 1], B.nodes[B.nodes.length - 1]), nodes: [...A.nodes, ...reversePenNodes(B.nodes)] },
      { d: dist(A.nodes[0], B.nodes[B.nodes.length - 1]), nodes: [...B.nodes, ...A.nodes] },
      { d: dist(A.nodes[0], B.nodes[0]), nodes: [...reversePenNodes(B.nodes), ...A.nodes] },
    ];
    combos.sort((p, q) => p.d - q.d);
    chains[0] = { nodes: combos[0].nodes, members: [...A.members, ...B.members] };
    chains.length = 1;
    merged = true;
  }
  if (!merged) return null;
  const remove: string[] = [];
  const add: VectorObject[] = [];
  const order = new Map(objs.map((o, i) => [o.id, i]));
  open.forEach((o) => {
    if (chains.some((c) => c.members.length > 1 && c.members.includes(o))) remove.push(o.id);
  });
  for (const c of chains) {
    if (c.members.length < 2) continue;
    const topMember = c.members.reduce((a, b) => ((order.get(b.id) ?? 0) > (order.get(a.id) ?? 0) ? b : a));
    let nodes = c.nodes;
    let closed = false;
    if (nodes.length > 2 && dist(nodes[0], nodes[nodes.length - 1]) <= tol) {
      // końce łańcucha się spotykają: krzywa zamknięta (ostatni i pierwszy węzeł łączymy w jeden)
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      nodes = [{ x: first.x, y: first.y, hin: last.hin, hout: first.hout }, ...nodes.slice(1, -1)];
      closed = nodes.length > 2;
    }
    const settings = pathSettingsOf(topMember)!;
    const p = makePath(nodes, closed, settings, undefined, topMember.name);
    if (topMember.kind === 'path' && topMember.freehand) p.freehand = false;
    add.push(p);
  }
  return add.length ? { remove, add } : null;
}

/** Strona odsunięcia: `a` = zewnątrz (krzywa zamknięta) albo lewa strona biegu (otwarta), `b` = wewnątrz albo prawa strona. */
export type OffsetChoice = 'a' | 'b' | 'both';

/** Czy zaznaczenie zawiera obiekt, który można odsunąć (linia, krzywa, kształt). */
export function canOffsetObjects(objs: VectorObject[]): boolean {
  return objs.some((o) => o.kind === 'line' || o.kind === 'shape' || (o.kind === 'path' && o.nodes.length >= 2));
}

/**
 * „Odsuń”: dla każdej linii, krzywej i kształtu tworzy krzywą równoległą w odległości `dist` (px). Oryginały zostają.
 * Kopia ma wygląd oryginału bez wypełnienia (to krzywa pomocnicza, a nie powielony obszar). Otwory krzywej są pomijane.
 */
export function offsetObjects(objs: VectorObject[], dist: number, side: OffsetChoice): ToolPlan | null {
  if (!(dist > 0)) return null;
  const add: VectorObject[] = [];
  for (const o of objs) {
    if (o.kind !== 'line' && o.kind !== 'shape' && o.kind !== 'path') continue;
    const src = objectNodes(o);
    if (!src || src.nodes.length < 2) continue;
    const settings = pathSettingsOf(o);
    if (!settings) continue;
    const outside: OffsetSide = src.closed ? outsideSide(src.nodes) : 'left';
    const inside: OffsetSide = outside === 'left' ? 'right' : 'left';
    const sides = side === 'both' ? [outside, inside] : [side === 'a' ? outside : inside];
    for (const s of sides) {
      const nodes = offsetNodes(src.nodes, src.closed, dist, s);
      if (!nodes) continue;
      if (o.kind === 'line' && nodes.length === 2) {
        const l = cloneVectorObject(o) as VecLine;
        l.id = newVectorId();
        l.name = null;
        l.p0 = { x: nodes[0].x, y: nodes[0].y };
        l.p1 = { x: nodes[1].x, y: nodes[1].y };
        add.push(l);
        continue;
      }
      const st: LineAndCurveSettings = { ...settings, fillMode: 'none' };
      add.push(makePath(nodes, src.closed, st, undefined, null));
    }
  }
  return add.length ? { remove: [], add } : null;
}

/** Zamyka krzywe otwarte (ostatni węzeł łączy się z pierwszym prostym odcinkiem). */
export function closePaths(objs: VectorObject[]): ToolPlan | null {
  const replace: VectorObject[] = [];
  for (const o of objs) {
    if (o.kind === 'path' && !o.closed && o.nodes.length > 2) {
      const c = cloneVectorObject(o) as VecPath;
      c.closed = true;
      replace.push(c);
    } else if (o.kind === 'text' && o.path && !o.path.closed && o.path.nodes.length > 2) {
      const c = cloneVectorObject(o) as VecText;
      c.path!.closed = true;
      replace.push(c);
    }
  }
  return replace.length ? { remove: [], add: [], replace } : null;
}

/** Odwraca kierunek ścieżki tekstu: tekst biegnie od drugiego końca, po drugiej stronie krzywej. */
export function reverseTextPath(objs: VectorObject[]): ToolPlan | null {
  const replace: VectorObject[] = [];
  for (const o of objs) {
    if (o.kind !== 'text' || !o.path) continue;
    const c = cloneVectorObject(o) as VecText;
    c.path!.nodes = reversePenNodes(c.path!.nodes);
    replace.push(c);
  }
  return replace.length ? { remove: [], add: [], replace } : null;
}

// ---------- Przekształcenia geometryczne ----------

/** Prostokąt wspólny widocznego rysunku obiektów (z grubością obrysu). */
export function groupBounds(objs: VectorObject[]): VecBounds | null {
  let b: VecBounds | null = null;
  for (const o of objs) {
    const t = vectorObjectTightBounds(o);
    b = b ? { x0: Math.min(b.x0, t.x0), y0: Math.min(b.y0, t.y0), x1: Math.max(b.x1, t.x1), y1: Math.max(b.y1, t.y1) } : { ...t };
  }
  return b;
}

function eachPoint(o: VectorObject, f: (p: SKPoint) => void): void {
  const g = (p: SKPoint | null | undefined) => {
    if (p) f(p);
  };
  switch (o.kind) {
    case 'line':
      g(o.p0);
      g(o.p1);
      break;
    case 'path':
      for (const ring of [o.nodes, ...(o.holes ?? [])]) for (const n of ring) {
        g(n);
        g(n.hin);
        g(n.hout);
      }
      break;
    default:
      g(o.center);
      if (o.kind === 'text' && o.path) {
        for (const n of o.path.nodes) {
          g(n);
          g(n.hin);
          g(n.hout);
        }
      }
  }
}

/** Obiekt odbity względem pionowej (axis 'x') albo poziomej (axis 'y') prostej o podanym położeniu. */
export function mirrorObject(o: VectorObject, axis: 'x' | 'y', at: number): VectorObject {
  const c = cloneVectorObject(o);
  const map = axis === 'x' ? (p: SKPoint) => void (p.x = 2 * at - p.x) : (p: SKPoint) => void (p.y = 2 * at - p.y);
  transformVectorObject(c, axis === 'x' ? 'flipH' : 'flipV', map);
  return c;
}

/** Odbicie zaznaczonych obiektów w miejscu (względem środka ich wspólnej ramki). */
export function flipInPlace(objs: VectorObject[], axis: 'x' | 'y'): ToolPlan | null {
  const b = groupBounds(objs);
  if (!b) return null;
  const at = axis === 'x' ? (b.x0 + b.x1) / 2 : (b.y0 + b.y1) / 2;
  return { remove: [], add: [], replace: objs.map((o) => withId(mirrorObject(o, axis, at), o.id)) };
}

function withId<T extends VectorObject>(o: T, id: string): T {
  o.id = id;
  return o;
}

export type MirrorSide = 'left' | 'right' | 'up' | 'down' | 'all';

/** Lustrzane kopie przylegające do krawędzi zaznaczenia (lewa, prawa, górna, dolna albo wszystkie cztery strony – symetria). */
export function mirrorCopies(objs: VectorObject[], side: MirrorSide): ToolPlan | null {
  const b = groupBounds(objs);
  if (!b) return null;
  const copy = (list: VectorObject[], axis: 'x' | 'y', at: number) =>
    list.map((o) => {
      const m = mirrorObject(o, axis, at);
      m.id = newVectorId();
      m.name = null;
      return m;
    });
  const add: VectorObject[] = [];
  const sides: MirrorSide[] = side === 'all' ? ['right'] : [side];
  for (const s of sides) {
    const axis = s === 'left' || s === 'right' ? 'x' : 'y';
    const at = s === 'left' ? b.x0 : s === 'right' ? b.x1 : s === 'up' ? b.y0 : b.y1;
    add.push(...copy(objs, axis, at));
  }
  if (side === 'all') {
    // druga oś: odbicie oryginałów i ich kopii względem dolnej krawędzi
    add.push(...copy([...objs, ...add], 'y', b.y1));
  }
  return { remove: [], add };
}

export interface GridParams {
  cols: number;
  rows: number;
  /** odstęp poziomy / pionowy w pikselach (może być ujemny: kopie w lewo / w górę albo nachodzące) */
  dx: number;
  dy: number;
  /** 'gap': przerwa między krawędziami kopii; 'step': przesunięcie od jednej kopii do następnej (krok siatki) */
  mode: 'gap' | 'step';
}

export const MAX_COPIES = 2000;

/** Powielenie zaznaczenia w siatce (kolumny × wiersze); oryginał zostaje w komórce (0, 0). */
export function gridCopies(objs: VectorObject[], p: GridParams): ToolPlan | null {
  const b = groupBounds(objs);
  if (!b) return null;
  const cols = Math.max(1, Math.round(p.cols));
  const rows = Math.max(1, Math.round(p.rows));
  if (cols * rows < 2 || cols * rows > MAX_COPIES) return null;
  const stepX = p.mode === 'gap' ? (b.x1 - b.x0) * Math.sign(p.dx || 1) + p.dx : p.dx;
  const stepY = p.mode === 'gap' ? (b.y1 - b.y0) * Math.sign(p.dy || 1) + p.dy : p.dy;
  const add: VectorObject[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (r === 0 && c === 0) continue;
      for (const o of objs) {
        const k = cloneVectorObject(o);
        k.id = newVectorId();
        k.name = null;
        add.push(translateVectorObject(k, c * stepX, r * stepY));
      }
    }
  return { remove: [], add };
}

export interface CircleParams {
  /** łączna liczba obiektów na okręgu (z oryginałem) */
  count: number;
  /** łuk w stopniach (360 = pełny okrąg) */
  arc: number;
  /** odległość środka okręgu od środka zaznaczenia (px) */
  radius: number;
  /** kierunek od zaznaczenia do środka okręgu, stopnie (0 = w prawo, 90 = w dół) */
  direction: number;
  /** czy kopie obracają się razem z okręgiem (nie – tylko przesuwają) */
  rotate: boolean;
}

/** Obrót obiektu o kąt wokół punktu (kształty, tekst i obiekty inteligentne dostają także zmianę kąta ramki). */
export function rotateObject(o: VectorObject, ang: number, pivot: SKPoint): void {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  eachPoint(o, (p) => {
    const x = p.x - pivot.x;
    const y = p.y - pivot.y;
    p.x = pivot.x + x * ca - y * sa;
    p.y = pivot.y + x * sa + y * ca;
  });
  if (o.kind === 'shape' || o.kind === 'text' || o.kind === 'smart') o.angle += ang;
}

/** Powielenie zaznaczenia na okręgu: kopie rozmieszczone równomiernie na pełnym okręgu albo na łuku. */
export function circleCopies(objs: VectorObject[], p: CircleParams): ToolPlan | null {
  const b = groupBounds(objs);
  if (!b) return null;
  const count = Math.max(2, Math.round(p.count));
  if (count > MAX_COPIES) return null;
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  const dir = (p.direction * Math.PI) / 180;
  const pivot = { x: cx + Math.cos(dir) * p.radius, y: cy + Math.sin(dir) * p.radius };
  const full = Math.abs(p.arc) >= 359.999;
  const step = ((p.arc * Math.PI) / 180) / (full ? count : count - 1);
  const add: VectorObject[] = [];
  for (let i = 1; i < count; i++) {
    const a = step * i;
    for (const o of objs) {
      const k = cloneVectorObject(o);
      k.id = newVectorId();
      k.name = null;
      if (p.rotate) rotateObject(k, a, pivot);
      else {
        const nx = pivot.x + (cx - pivot.x) * Math.cos(a) - (cy - pivot.y) * Math.sin(a);
        const ny = pivot.y + (cx - pivot.x) * Math.sin(a) + (cy - pivot.y) * Math.cos(a);
        translateVectorObject(k, nx - cx, ny - cy);
      }
      add.push(k);
    }
  }
  return { remove: [], add };
}

export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

/** Wyrównanie do wspólnej ramki zaznaczenia (przy jednym obiekcie: do płótna `page`). */
export function alignObjects(objs: VectorObject[], mode: AlignMode, page: { width: number; height: number }): ToolPlan | null {
  if (objs.length === 0) return null;
  const target: VecBounds = objs.length === 1 ? { x0: 0, y0: 0, x1: page.width, y1: page.height } : groupBounds(objs)!;
  const replace: VectorObject[] = [];
  for (const o of objs) {
    const t = vectorObjectTightBounds(o);
    let dx = 0;
    let dy = 0;
    if (mode === 'left') dx = target.x0 - t.x0;
    else if (mode === 'right') dx = target.x1 - t.x1;
    else if (mode === 'hcenter') dx = (target.x0 + target.x1) / 2 - (t.x0 + t.x1) / 2;
    else if (mode === 'top') dy = target.y0 - t.y0;
    else if (mode === 'bottom') dy = target.y1 - t.y1;
    else dy = (target.y0 + target.y1) / 2 - (t.y0 + t.y1) / 2;
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) continue;
    replace.push(translateVectorObject(cloneVectorObject(o), dx, dy));
  }
  return replace.length ? { remove: [], add: [], replace } : null;
}

/** Równe odstępy między obiektami (po środkach), skrajne zostają na miejscu; wymaga co najmniej trzech obiektów. */
export function distributeObjects(objs: VectorObject[], axis: 'x' | 'y'): ToolPlan | null {
  if (objs.length < 3) return null;
  const info = objs.map((o) => {
    const t = vectorObjectTightBounds(o);
    return { o, c: axis === 'x' ? (t.x0 + t.x1) / 2 : (t.y0 + t.y1) / 2 };
  });
  info.sort((a, b) => a.c - b.c);
  const first = info[0].c;
  const last = info[info.length - 1].c;
  const replace: VectorObject[] = [];
  info.forEach((it, i) => {
    const want = first + ((last - first) * i) / (info.length - 1);
    const d = want - it.c;
    if (Math.abs(d) < 1e-6) return;
    replace.push(translateVectorObject(cloneVectorObject(it.o), axis === 'x' ? d : 0, axis === 'y' ? d : 0));
  });
  return replace.length ? { remove: [], add: [], replace } : null;
}

// ---------- Podział w miejscach przecięcia ----------

/** Punkty przecięcia dwóch odcinków: parametry (u na pierwszym, v na drugim) albo null. */
function segCross(a: FlatEdge, b: FlatEdge): [number, number] | null {
  const rx = a.x1 - a.x0;
  const ry = a.y1 - a.y0;
  const sx = b.x1 - b.x0;
  const sy = b.y1 - b.y0;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = b.x0 - a.x0;
  const qy = b.y0 - a.y0;
  const u = (qx * sy - qy * sx) / den;
  const v = (qx * ry - qy * rx) / den;
  const E = 1e-9;
  return u >= -E && u <= 1 + E && v >= -E && v <= 1 + E ? [Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v))] : null;
}

/** Fragment obiektu od pozycji a do b (pozycja = numer segmentu + t; w pętli b może przekraczać liczbę segmentów) jako osobna krzywa otwarta. */
function extractPiece(nodes: PenNode[], a: number, b: number): PenNode[] {
  const n = nodes.length;
  const out: PenNode[] = [];
  for (let k = Math.floor(a + 1e-9); k < b - 1e-9; k++) {
    const ta = Math.max(a, k) - k;
    const tb = Math.min(b, k + 1) - k;
    if (tb - ta < 1e-9) continue;
    const A = nodes[k % n];
    const B = nodes[(k + 1) % n];
    const curved = !!(A.hout || B.hin);
    const c1 = A.hout ?? A;
    const c2 = B.hin ?? B;
    const bez: Bez4 = [[A.x, A.y], [c1.x, c1.y], [c2.x, c2.y], [B.x, B.y]];
    const sb = curved ? subBez(bez, ta, tb) : ([lerp2(bez[0], bez[3], ta), lerp2(bez[0], bez[3], ta), lerp2(bez[0], bez[3], tb), lerp2(bez[0], bez[3], tb)] as Bez4);
    if (out.length === 0) out.push({ x: r2(sb[0][0]), y: r2(sb[0][1]), hin: null, hout: null });
    if (curved) out[out.length - 1].hout = { x: r2(sb[1][0]), y: r2(sb[1][1]) };
    out.push({ x: r2(sb[3][0]), y: r2(sb[3][1]), hin: curved ? { x: r2(sb[2][0]), y: r2(sb[2][1]) } : null, hout: null });
  }
  return out;
}

/**
 * Dzieli linie, krzywe i kształty w miejscach, w których przecinają się nawzajem (każdy z każdym wśród zaznaczonych).
 * Linia lub krzywa otwarta rozpada się na osobne krzywe między przecięciami; kształt i krzywa zamknięta, przecięte w co najmniej
 * dwóch miejscach, na otwarte łuki. Obiekty bez przecięć (oraz krzywe z otworami, tekst) zostają bez zmian.
 * Zwraca też liczbę znalezionych przecięć (`cuts`), żeby można było powiedzieć, że nic nie znaleziono.
 */
export function splitAtIntersections(objs: VectorObject[]): (ToolPlan & { cuts: number }) | null {
  const items = objs
    .map((o) => {
      const base = o.kind === 'path' && o.holes?.length ? null : objectNodes(o);
      if (!base || base.nodes.length < 2) return null;
      const edges: FlatEdge[] = [];
      flattenRing(base.nodes, edges, base.closed);
      return { o, ...base, edges, cuts: [] as number[] };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  if (items.length < 2) return null;
  for (let i = 0; i < items.length; i++) {
    for (let j = 0; j < items.length; j++) {
      if (i === j) continue;
      const A = items[i];
      const B = items[j];
      for (const ea of A.edges) {
        for (const eb of B.edges) {
          if (Math.max(ea.x0, ea.x1) < Math.min(eb.x0, eb.x1) - 1e-6 || Math.min(ea.x0, ea.x1) > Math.max(eb.x0, eb.x1) + 1e-6) continue;
          if (Math.max(ea.y0, ea.y1) < Math.min(eb.y0, eb.y1) - 1e-6 || Math.min(ea.y0, ea.y1) > Math.max(eb.y0, eb.y1) + 1e-6) continue;
          const c = segCross(ea, eb);
          if (!c) continue;
          const pt: V2 = [ea.x0 + (ea.x1 - ea.x0) * c[0], ea.y0 + (ea.y1 - ea.y0) * c[0]];
          let t = ea.t0 + (ea.t1 - ea.t0) * c[0];
          if (ea.seg.curved) t = refineT(ea.seg.bez, t, pt);
          A.cuts.push(ea.seg.idx + t);
        }
      }
    }
  }
  const remove: string[] = [];
  const add: VectorObject[] = [];
  const place: Record<string, string> = {};
  let total = 0;
  for (const it of items) {
    const nSeg = it.closed ? it.nodes.length : it.nodes.length - 1;
    // jednolita lista pozycji: bez duplikatów, bez końców krzywej otwartej, w pętli modulo liczba segmentów
    const cuts = it.cuts
      .map((c) => (it.closed ? ((c % nSeg) + nSeg) % nSeg : c))
      .sort((x, y) => x - y)
      .filter((c, k, arr) => (k === 0 || c - arr[k - 1] > 1e-4) && (it.closed || (c > 1e-4 && c < nSeg - 1e-4)));
    if (it.closed && cuts.length > 1 && cuts[0] + nSeg - cuts[cuts.length - 1] < 1e-4) cuts.pop();
    if (cuts.length === 0 || (it.closed && cuts.length < 2)) continue;
    total += cuts.length;
    const bounds = it.closed ? [...cuts, cuts[0] + nSeg] : [0, ...cuts, nSeg];
    const settings = pathSettingsOf(it.o)!;
    let made = 0;
    for (let k = 0; k + 1 < bounds.length; k++) {
      const nodes = extractPiece(it.nodes, bounds[k], bounds[k + 1]);
      if (nodes.length < 2) continue;
      const p = makePath(nodes, false, JSON.parse(JSON.stringify(settings)), undefined, made === 0 ? it.o.name : null);
      p.visible = it.o.visible;
      add.push(p);
      place[p.id] = it.o.id;
      made++;
    }
    if (made > 0) remove.push(it.o.id);
  }
  return { remove, add, place, cuts: total };
}
