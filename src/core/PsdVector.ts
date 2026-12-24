/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Warstwa kształtu Photoshopa (maska wektorowa + wypełnienie + obrys) -> obiekty wektorowe Figury (edytowalne).
 * Prostokąt, prostokąt z zaokrąglonymi rogami i elipsa stają się figurami (`VecShape`), reszta krzywymi (`VecPath`)
 * z otworami (operacja „odejmij” / „wyklucz”). Zwraca null, gdy kształtu nie da się wiernie odwzorować
 * (wtedy wołający zostawia piksele z pliku).
 */

import type { Layer as PsdLayer, BezierPath, VectorContent, UnitsValue } from 'ag-psd';
import type { LineAndCurveSettings, ShapeGradient, SKColor, VectorShapeSettings, ShapeKind } from './types.ts';
import type { PenNode } from './PenPath.ts';
import { VecPath, VecShape, newVectorId } from './VectorObjects.ts';
import { colorToRgb } from './PsdColor.ts';
import type { GradStop } from './Styles.ts';

export interface VecCtx {
  notes: Set<string>;
  /** mnożnik punktów -> piksele dokumentu (dpi / 72) */
  ptScale: number;
  grad: (g: any, what: string) => GradStop[] | null;
}

type Paint = { kind: 'color'; color: SKColor } | { kind: 'gradient'; gradient: ShapeGradient; first: SKColor };

function px(u: UnitsValue | undefined, ptScale: number, def: number): number {
  if (!u || !Number.isFinite(u.value)) return def;
  return u.units === 'Pixels' || u.units === 'None' ? u.value : u.value * ptScale;
}

function hexToSk(h: string, a = 255): SKColor {
  const n = parseInt(h.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a };
}

function paintOf(c: VectorContent | undefined, ctx: VecCtx, what: string): Paint | null {
  if (!c) return null;
  if (c.type === 'color') {
    const rgb = colorToRgb(c.color);
    return { kind: 'color', color: { r: rgb.r, g: rgb.g, b: rgb.b, a: 255 } };
  }
  if (c.type === 'solid') {
    const stops = ctx.grad(c, what);
    if (!stops || stops.length < 2) return null;
    const style = (c as { style?: string }).style ?? 'linear';
    const type = style === 'radial' ? 'radial' : style === 'reflected' ? 'reflected' : style === 'diamond' ? 'diamond' : style === 'angle' ? 'conic' : 'linear';
    // Photoshop liczy kąt przeciwnie do ruchu wskazówek zegara, Figura zgodnie (0° = od lewej do prawej, 90° = od góry do dołu)
    const ang = (((-((c as { angle?: number }).angle ?? 0)) % 360) + 360) % 360;
    return {
      kind: 'gradient',
      gradient: { type, angle: ang, reverse: !!(c as { reverse?: boolean }).reverse, stops },
      first: hexToSk(stops[0].color),
    };
  }
  ctx.notes.add(`${what}: wypełnienie ${c.type === 'pattern' ? 'wzorem' : 'szumowe'} zamienione na raster`);
  return null;
}

function toNodes(p: BezierPath): PenNode[] {
  return p.knots.map((k) => {
    const [x0, y0, x1, y1, x2, y2] = k.points;
    const same = (ax: number, ay: number) => Math.abs(ax - x1) < 0.01 && Math.abs(ay - y1) < 0.01;
    return { x: x1, y: y1, hin: same(x0, y0) ? null : { x: x0, y: y0 }, hout: same(x2, y2) ? null : { x: x2, y: y2 } };
  });
}

/** Czy łamana (zamknięta) przecina samą siebie - wtedy reguła parzysto-nieparzysta daje inny obraz niż wypełnienie Figury. */
function selfIntersects(nodes: PenNode[]): boolean {
  const n = nodes.length;
  const ccw = (a: PenNode, b: PenNode, c: PenNode) => (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
  for (let i = 0; i < n; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = nodes[j];
      const d = nodes[(j + 1) % n];
      if (ccw(a, c, d) * ccw(b, c, d) < 0 && ccw(a, b, c) * ccw(a, b, d) < 0) return true;
    }
  }
  return false;
}

function bboxOf(nodes: PenNode[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of nodes) {
    x0 = Math.min(x0, n.x);
    y0 = Math.min(y0, n.y);
    x1 = Math.max(x1, n.x);
    y1 = Math.max(y1, n.y);
  }
  return { x0, y0, x1, y1 };
}

/** Rozpoznaje prostokąt / elipsę / prostokąt zaokrąglony wyrównany do osi. */
function detectShape(nodes: PenNode[], originType: number | undefined, radius: number): { kind: ShapeKind; cr: number } | null {
  const b = bboxOf(nodes);
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  if (w < 0.5 || h < 0.5) return null;
  const tol = Math.max(0.6, Math.min(w, h) * 0.004);
  const near = (a: number, c: number) => Math.abs(a - c) <= tol;
  const mx = (b.x0 + b.x1) / 2;
  const my = (b.y0 + b.y1) / 2;
  const curved = nodes.some((n) => n.hin || n.hout);
  if (nodes.length === 4 && !curved) {
    const onCorner = nodes.every((n) => (near(n.x, b.x0) || near(n.x, b.x1)) && (near(n.y, b.y0) || near(n.y, b.y1)));
    if (onCorner) return { kind: 'rect', cr: 0 };
    return null;
  }
  if (nodes.length === 4 && curved) {
    const onMid = nodes.every((n) => (near(n.x, mx) && (near(n.y, b.y0) || near(n.y, b.y1))) || (near(n.y, my) && (near(n.x, b.x0) || near(n.x, b.x1))));
    if (onMid) return { kind: 'ellipse', cr: 0 };
    return null;
  }
  if (nodes.length === 8 && originType === 2) {
    const edges = nodes.every((n) => near(n.x, b.x0) || near(n.x, b.x1) || near(n.y, b.y0) || near(n.y, b.y1));
    if (edges) return { kind: 'round-rect', cr: Math.max(0, Math.min(radius, Math.min(w, h) / 2)) };
  }
  return null;
}

function baseLine(ctx: VecCtx, fillColor: SKColor, st: PsdLayer['vectorStroke'], strokeOn: boolean): { width: number; join: 'miter' | 'round' | 'bevel'; cap: 'butt' | 'round' | 'square'; align: 'center' | 'inside' | 'outside'; dash: LineAndCurveSettings['dashStyle'] } {
  void fillColor;
  const width = strokeOn ? Math.max(0, px(st?.lineWidth, ctx.ptScale, 1)) : 0;
  const join = st?.lineJoinType === 'round' ? 'round' : st?.lineJoinType === 'bevel' ? 'bevel' : 'miter';
  const cap = st?.lineCapType === 'round' ? 'round' : st?.lineCapType === 'square' ? 'square' : 'butt';
  const align = st?.lineAlignment === 'inside' ? 'inside' : st?.lineAlignment === 'outside' ? 'outside' : 'center';
  let dash: LineAndCurveSettings['dashStyle'] = 'solid';
  const ds = st?.lineDashSet;
  if (strokeOn && ds && ds.length) {
    const d0 = ds[0].value;
    const g0 = ds[1]?.value ?? d0;
    dash = d0 <= 0.5 * (g0 || 1) ? 'dotted' : d0 >= 3 * (g0 || 1) ? 'long-dash' : 'dashed';
  }
  return { width, join, cap, align, dash };
}

export function shapeToVectors(L: PsdLayer, ctx: VecCtx): (VecShape | VecPath)[] | null {
  const name = L.name || 'Kształt';
  const vm = L.vectorMask;
  if (!vm || !vm.paths?.length || vm.disable || vm.invert) return null;
  if (!L.vectorFill && !(L.vectorStroke && L.vectorStroke.strokeEnabled)) return null;
  const rings = vm.paths.filter((p) => p.knots && p.knots.length >= 2);
  if (!rings.length) return null;
  if (rings.some((p) => p.operation === 'intersect')) {
    ctx.notes.add(`Kształt „${name}”: operacja „przecięcie” ścieżek – zostawiono piksele`);
    return null;
  }

  for (const p of rings) {
    const nd = toNodes(p);
    if (!p.open && p.fillRule === 'even-odd' && !nd.some((q) => q.hin || q.hout) && selfIntersects(nd)) {
      ctx.notes.add(`Kształt „${name}”: samoprzecinająca się ścieżka z regułą parzysto-nieparzystą – zostawiono piksele`);
      return null;
    }
  }
  const st = L.vectorStroke;
  const strokeOn = !!st && st.strokeEnabled !== false && !!st.content;
  const fillOn = !st || st.fillEnabled !== false;
  const fill = fillOn ? paintOf(L.vectorFill, ctx, `Kształt „${name}”`) : null;
  if (fillOn && L.vectorFill && !fill) return null; // wzór / szum: raster
  const stroke = strokeOn ? paintOf(st!.content, ctx, `Obrys kształtu „${name}”`) : null;
  if (strokeOn && !stroke) return null;
  if (!fill && !stroke) return null;
  const sColor: SKColor | null = stroke ? (stroke.kind === 'color' ? stroke.color : stroke.first) : null;
  if (stroke?.kind === 'gradient') ctx.notes.add(`Obrys kształtu „${name}”: gradient zamieniony na jeden kolor`);
  const ln = baseLine(ctx, { r: 0, g: 0, b: 0, a: 255 }, st, !!stroke);

  // pierwsze ścieżki „dodaj” są obiektami, „odejmij” / „wyklucz” - otworami najbliższego wcześniejszego obiektu
  type Item = { nodes: PenNode[]; open: boolean; holes: PenNode[][] };
  const items: Item[] = [];
  for (let i = 0; i < rings.length; i++) {
    const p = rings[i];
    const nodes = toNodes(p);
    const op = p.operation ?? 'combine';
    if ((op === 'subtract' || op === 'exclude') && items.length && !p.open) {
      const b = bboxOf(nodes);
      const cx = (b.x0 + b.x1) / 2;
      const cy = (b.y0 + b.y1) / 2;
      let host = items[items.length - 1];
      for (let k = items.length - 1; k >= 0; k--) {
        const hb = bboxOf(items[k].nodes);
        if (cx >= hb.x0 && cx <= hb.x1 && cy >= hb.y0 && cy <= hb.y1) {
          host = items[k];
          break;
        }
      }
      host.holes.push(nodes);
    } else items.push({ nodes, open: !!p.open, holes: [] });
  }

  const org = (L.vectorOrigination?.keyDescriptorList ?? [])[0];
  const radius = px(org?.keyOriginRRectRadii?.topLeft, ctx.ptScale, 0);
  const out: (VecShape | VecPath)[] = [];

  for (const it of items) {
    const closed = !it.open;
    const hasFill = !!fill && closed;
    const shape = closed && !it.holes.length && items.length === 1 ? detectShape(it.nodes, org?.keyOriginType, radius) : null;

    if (shape) {
      const b = bboxOf(it.nodes);
      const settings: VectorShapeSettings = {
        shapeKind: shape.kind,
        fillMode: !hasFill ? 'none' : fill!.kind === 'gradient' ? 'gradient' : sColor && ln.width > 0 ? 'stroke-and-fill' : 'primary',
        fillGradient: hasFill && fill!.kind === 'gradient' ? fill!.gradient : undefined,
        strokeWidth: ln.width,
        strokeColor: ln.width > 0 && sColor ? sColor : fill?.kind === 'color' ? fill.color : fill?.kind === 'gradient' ? fill.first : { r: 0, g: 0, b: 0, a: 255 },
        fillColor: fill?.kind === 'color' ? fill.color : { r: 255, g: 255, b: 255, a: 255 },
        strokeCornerJoin: ln.join,
        strokeAlignment: ln.align,
        antiAliasing: true,
        blendMode: 'SrcOver',
        cornerRadius: Math.round(shape.cr * 10) / 10,
        starPoints: 5,
        starInnerRatio: 0.45,
        polygonSides: 6,
        arrowHeadWidth: 0.6,
        arrowShaftThickness: 0.4,
      };
      out.push({
        id: newVectorId(), name: null, visible: true, kind: 'shape',
        center: { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, width: b.x1 - b.x0, height: b.y1 - b.y0, angle: 0, flipX: false, flipY: false, settings,
      });
      continue;
    }

    const fillMode: LineAndCurveSettings['fillMode'] = !hasFill ? 'none' : fill!.kind === 'gradient' ? 'gradient' : sColor && ln.width > 0 ? 'secondary' : 'primary';
    const settings: LineAndCurveSettings = {
      strokeWidth: ln.width,
      strokeColor: ln.width > 0 && sColor ? sColor : fill?.kind === 'color' ? fill.color : fill?.kind === 'gradient' ? fill.first : sColor ?? { r: 0, g: 0, b: 0, a: 255 },
      dashStyle: ln.dash,
      startMarker: 'none',
      endMarker: 'none',
      markerSize: 1,
      antiAliasing: true,
      blendMode: 'SrcOver',
      lineCap: ln.cap,
      cornerJoin: ln.join,
      fillMode,
      fillColor: fill?.kind === 'color' ? fill.color : { r: 255, g: 255, b: 255, a: 255 },
      fillGradient: hasFill && fill!.kind === 'gradient' ? fill!.gradient : undefined,
      strokeAlignment: ln.align,
    };
    if (!closed && ln.width <= 0) continue; // otwarta ścieżka bez obrysu jest niewidoczna
    out.push({
      id: newVectorId(), name: null, visible: true, kind: 'path', nodes: it.nodes, closed, settings,
      holes: closed && it.holes.length ? it.holes : undefined,
    });
  }
  return out.length ? out : null;
}
