/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SKPoint, TextCharStyle, getCanvasCompositeOperation } from './types.ts';
import type { PenNode } from './PenPath.ts';
import { bezierPoint, penCurveBounds, penSegments } from './PenPath.ts';
import { PlacedGlyph, measureGlyph, renderTextRaster } from './TextEngine.ts';
import { computeIsoCrop } from './VectorRenderer.ts';
import type { VecText } from './VectorObjects.ts';

/**
 * Tekst wzdłuż ścieżki. Ścieżka (węzły z uchwytami) leży w obiekcie tekstowym; litery są układane na niej w JEDNOSTKACH
 * DOKUMENTU (jak zwykły tekst: kopie przeskalowane do rysowania liczą układ w dokumencie i dopiero skalują), więc tryby
 * Piksele i Wektory dają ten sam obraz, a zoom nie zmienia położenia liter.
 */
export interface TextPathData {
  nodes: PenNode[];
  closed: boolean;
  /** przesunięcie początku tekstu wzdłuż ścieżki (px dokumentu; ujemne dozwolone) */
  offset: number;
  /** odległość linii bazowej od ścieżki (px; dodatnia = nad ścieżką względem kierunku biegu) */
  gap: number;
}

export function cloneTextPath(p: TextPathData): TextPathData {
  return {
    nodes: p.nodes.map((n) => ({ x: n.x, y: n.y, hin: n.hin ? { ...n.hin } : null, hout: n.hout ? { ...n.hout } : null })),
    closed: p.closed,
    offset: p.offset,
    gap: p.gap,
  };
}

interface Poly {
  pts: SKPoint[];
  cum: number[];
  len: number;
  closed: boolean;
}

/** Ścieżka jako łamana o gęstych odcinkach z długościami narastającymi (dla długości łuku). */
function flatten(nodes: PenNode[], closed: boolean): Poly {
  const pts: SKPoint[] = [];
  const isClosed = closed && nodes.length > 2;
  for (const seg of penSegments(nodes, closed)) {
    if (pts.length === 0) pts.push({ x: seg.a.x, y: seg.a.y });
    if (seg.straight) {
      pts.push({ x: seg.b.x, y: seg.b.y });
      continue;
    }
    const chord = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y) + Math.hypot(seg.c1.x - seg.a.x, seg.c1.y - seg.a.y) + Math.hypot(seg.c2.x - seg.b.x, seg.c2.y - seg.b.y);
    const n = Math.max(12, Math.min(400, Math.ceil(chord / 2)));
    for (let k = 1; k <= n; k++) {
      const q = bezierPoint(seg, k / n);
      pts.push({ x: q.x, y: q.y });
    }
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  return { pts, cum, len: cum[cum.length - 1] ?? 0, closed: isClosed };
}

/** Punkt i kierunek styczny w odległości s wzdłuż łamanej (null: poza otwartą ścieżką). */
function sampleAt(poly: Poly, s: number): { x: number; y: number; tx: number; ty: number } | null {
  const { pts, cum, len } = poly;
  if (pts.length < 2 || len <= 0) return null;
  if (poly.closed) s = ((s % len) + len) % len;
  else if (s < -1e-6 || s > len + 1e-6) return null;
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const l = cum[hi] - cum[lo] || 1;
  const t = Math.max(0, Math.min(1, (s - cum[lo]) / l));
  const dx = (b.x - a.x) / l;
  const dy = (b.y - a.y) / l;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, tx: dx, ty: dy };
}

type Source = Pick<VecText, 'runs' | 'settings' | 'path'>;

const placeMemo = new Map<string, PlacedGlyph[]>();

/** Układa litery tekstu na ścieżce (w układzie współrzędnych obiektu, bez przeskalowania `docSrc`). */
export function placePathGlyphs(o: Source): PlacedGlyph[] {
  const path = o.path;
  if (!path || path.nodes.length < 2) return [];
  const key = `${JSON.stringify(o.runs)}|${o.settings.align}|${o.settings.letterSpacing}|${JSON.stringify(path)}`;
  const hit = placeMemo.get(key);
  if (hit) return hit;

  const chars: { ch: string; style: TextCharStyle; adv: number; i: number }[] = [];
  let ci = 0;
  for (const r of o.runs) {
    for (const ch of r.text) {
      if (ch !== '\n' && ch !== '\r') chars.push({ ch, style: r.style, adv: measureGlyph(ch, r.style) + o.settings.letterSpacing, i: ci });
      ci += ch.length;
    }
  }
  const out: PlacedGlyph[] = [];
  const poly = flatten(path.nodes, path.closed);
  if (chars.length && poly.len > 0) {
    const total = chars.reduce((s, c) => s + c.adv, 0);
    const L = poly.len;
    let start = path.offset;
    let extra = 0;
    switch (o.settings.align) {
      case 'center':
        start += (L - total) / 2;
        break;
      case 'right':
        start += L - total;
        break;
      case 'justify':
        // równomiernie na całej ścieżce: odstępy rozdzielone między litery (otwarta: między n-1 przerw, zamknięta: n)
        extra = Math.max(0, L - total) / Math.max(1, poly.closed ? chars.length : chars.length - 1);
        break;
    }
    let s = start;
    for (const c of chars) {
      const mid = s + (c.adv - o.settings.letterSpacing) / 2;
      const q = sampleAt(poly, mid);
      if (q) {
        // normalna "nad" ścieżką względem kierunku biegu (ekran: oś Y w dół)
        out.push({
          ch: c.ch,
          style: c.style,
          x: q.x + q.ty * path.gap,
          y: q.y - q.tx * path.gap,
          a: Math.atan2(q.ty, q.tx),
          adv: c.adv - o.settings.letterSpacing,
          i: c.i,
        });
      }
      s += c.adv + extra;
    }
  }
  if (placeMemo.size > 40) placeMemo.clear();
  placeMemo.set(key, out);
  return out;
}

export function clearPathTextCache(): void {
  placeMemo.clear();
}

/** Litery obiektu w jego układzie współrzędnych: kopie przeskalowane liczą układ w dokumencie i skalują wynik. */
export function pathTextGlyphs(o: VecText): PlacedGlyph[] {
  if (!o.docSrc) return placePathGlyphs(o);
  const d = o.docSrc.obj;
  const S = o.docSrc.S;
  const dx = o.center.x - d.center.x * S;
  const dy = o.center.y - d.center.y * S;
  return placePathGlyphs(d).map((g) => ({ ...g, x: g.x * S + dx, y: g.y * S + dy, adv: g.adv * S, style: { ...g.style, fontSize: g.style.fontSize * S } }));
}

/** Prostokąt (piksele) zajmowany przez litery oraz zapas na obrys. */
export function pathTextExtent(o: VecText, pad = 0): { x0: number; y0: number; x1: number; y1: number } | null {
  const gl = pathTextGlyphs(o);
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const sw = Math.max(0, o.settings.strokeWidth) * 2;
  for (const g of gl) {
    const r = g.style.fontSize * 1.1 + sw + pad;
    x0 = Math.min(x0, g.x - r);
    y0 = Math.min(y0, g.y - r);
    x1 = Math.max(x1, g.x + r);
    y1 = Math.max(y1, g.y + r);
  }
  if (gl.length === 0) {
    const b = o.path ? penCurveBounds(o.path.nodes, o.path.closed) : null;
    return b ? { x0: b.x0 - 4, y0: b.y0 - 4, x1: b.x1 + 4, y1: b.y1 + 4 } : null;
  }
  return { x0, y0, x1, y1 };
}

/** Kursor tekstu na ścieżce: punkt na linii bazowej przed znakiem o danym indeksie, kąt i wysokość (px). */
export function pathCaret(o: VecText, index: number): { x: number; y: number; a: number; fs: number } | null {
  const gl = pathTextGlyphs(o);
  if (!gl.length) return null;
  let g = gl.find((q) => (q.i ?? 0) >= index);
  let after = false;
  if (!g) {
    g = gl[gl.length - 1];
    after = true;
  }
  const d = (after ? 1 : -1) * (g.adv / 2);
  return { x: g.x + Math.cos(g.a) * d, y: g.y + Math.sin(g.a) * d, a: g.a, fs: g.style.fontSize };
}

/** Czworokąty zaznaczenia (współrzędne rogów) dla znaków [a, b). */
export function pathSelectionQuads(o: VecText, a: number, b: number): SKPoint[][] {
  const out: SKPoint[][] = [];
  for (const g of pathTextGlyphs(o)) {
    const i = g.i ?? 0;
    if (i < a || i >= b) continue;
    const tx = Math.cos(g.a);
    const ty = Math.sin(g.a);
    const ux = ty; // "w górę" od linii bazowej
    const uy = -tx;
    const hw = g.adv / 2;
    const up = g.style.fontSize * 0.85;
    const dn = g.style.fontSize * 0.25;
    const c = (s: number, v: number) => ({ x: g.x + tx * s + ux * v, y: g.y + ty * s + uy * v });
    out.push([c(-hw, up), c(hw, up), c(hw, -dn), c(-hw, -dn)]);
  }
  return out;
}

/** Indeks znaku najbliższy punktowi (klik w tekst na ścieżce). */
export function pathIndexAt(o: VecText, p: SKPoint): number {
  let best = 0;
  let bd = Infinity;
  for (const g of pathTextGlyphs(o)) {
    const cx = g.x + Math.sin(g.a) * g.style.fontSize * 0.3;
    const cy = g.y - Math.cos(g.a) * g.style.fontSize * 0.3;
    const d = Math.hypot(p.x - cx, p.y - cy);
    if (d < bd) {
      bd = d;
      const t = (p.x - cx) * Math.cos(g.a) + (p.y - cy) * Math.sin(g.a);
      best = (g.i ?? 0) + (t > 0 ? g.ch.length : 0);
    }
  }
  return best;
}

/** Rysuje tekst wzdłuż ścieżki na kontekście (okno kafelka lub cały dokument) z podziałem pokrycia obrysu i wypełnienia jak zwykły tekst. */
export function renderPathText(ctx: CanvasRenderingContext2D, o: VecText): void {
  const glyphs = pathTextGlyphs(o);
  if (glyphs.length === 0) return;
  const ext = pathTextExtent(o, 8);
  if (!ext) return;
  const ox0 = Math.floor(ext.x0);
  const oy0 = Math.floor(ext.y0);
  const crop = computeIsoCrop(ctx, ox0, oy0, Math.ceil(ext.x1) - ox0, Math.ceil(ext.y1) - oy0);
  if (!crop) return;
  const { ox, oy, pw, ph, s: rs } = crop;
  const lay = {
    lines: [],
    height: 0,
    length: 0,
    letterSpacing: 0,
    glyphs: glyphs.map((g) => ({ ...g, x: (g.x - ox) * rs, y: (g.y - oy) * rs, adv: g.adv * rs, style: { ...g.style, fontSize: g.style.fontSize * rs } })),
  };
  const buf = document.createElement('canvas');
  buf.width = pw;
  buf.height = ph;
  const bctx = buf.getContext('2d', { willReadFrequently: true })!;
  renderTextRaster(bctx, lay, { ...o.settings, strokeWidth: o.settings.strokeWidth * rs }, 0, pw, ph);
  ctx.save();
  ctx.globalCompositeOperation = getCanvasCompositeOperation(o.settings.blendMode);
  ctx.imageSmoothingEnabled = o.settings.antiAliasing;
  ctx.drawImage(buf, 0, 0, pw, ph, ox, oy, pw / rs, ph / rs);
  ctx.restore();
}
