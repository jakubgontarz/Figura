/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SKPoint } from './types.ts';
import { PenNode, penSegments } from './PenPath.ts';

/**
 * Edycja geometrii krzywych wielowęzłowych w stylu poleceń CAD:
 *  - `filletNode`  - „Zaokrąglij” (FILLET): ostry węzeł zamieniany na łuk o danym promieniu,
 *  - `chamferNode` - „Zetnij” (CHAMFER): ostry węzeł zamieniany na prosty odcinek o danej długości ramion,
 *  - `offsetNodes` - „Odsuń” (OFFSET): krzywa równoległa w danej odległości.
 *
 * Funkcje są czyste (nie zmieniają wejścia) i nie znają interfejsu; zwracają nowe listy węzłów albo opis błędu.
 */

interface Bez {
  a: SKPoint;
  c1: SKPoint;
  c2: SKPoint;
  b: SKPoint;
}

const EPS = 1e-6;
const P = (x: number, y: number): SKPoint => ({ x, y });
const sub = (p: SKPoint, q: SKPoint) => P(p.x - q.x, p.y - q.y);
const add = (p: SKPoint, q: SKPoint) => P(p.x + q.x, p.y + q.y);
const mul = (p: SKPoint, k: number) => P(p.x * k, p.y * k);
const len = (p: SKPoint) => Math.hypot(p.x, p.y);
const dot = (p: SKPoint, q: SKPoint) => p.x * q.x + p.y * q.y;
const cross = (p: SKPoint, q: SKPoint) => p.x * q.y - p.y * q.x;
const lerp = (p: SKPoint, q: SKPoint, t: number) => P(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t);
const unit = (p: SKPoint): SKPoint | null => {
  const l = len(p);
  return l < EPS ? null : P(p.x / l, p.y / l);
};
const near = (p: SKPoint, q: SKPoint, tol = EPS) => Math.abs(p.x - q.x) <= tol && Math.abs(p.y - q.y) <= tol;
const cp = (p: SKPoint | null): SKPoint | null => (p ? P(p.x, p.y) : null);

const isStraight = (s: Bez) => near(s.c1, s.a) && near(s.c2, s.b);

function evalBez(s: Bez, t: number): SKPoint {
  const u = 1 - t;
  const x = u * u * u * s.a.x + 3 * u * u * t * s.c1.x + 3 * u * t * t * s.c2.x + t * t * t * s.b.x;
  const y = u * u * u * s.a.y + 3 * u * u * t * s.c1.y + 3 * u * t * t * s.c2.y + t * t * t * s.b.y;
  return P(x, y);
}

function derivBez(s: Bez, t: number): SKPoint {
  const u = 1 - t;
  const d0 = sub(s.c1, s.a);
  const d1 = sub(s.c2, s.c1);
  const d2 = sub(s.b, s.c2);
  return P(3 * (u * u * d0.x + 2 * u * t * d1.x + t * t * d2.x), 3 * (u * u * d0.y + 2 * u * t * d1.y + t * t * d2.y));
}

/** Kierunek stycznej w parametrze t (z zapasowymi kierunkami, gdy pochodna się zeruje na końcu). */
function tangentAt(s: Bez, t: number): SKPoint {
  const d = unit(derivBez(s, t));
  if (d) return d;
  const cands = t < 0.5 ? [sub(s.c1, s.a), sub(s.c2, s.a), sub(s.b, s.a)] : [sub(s.b, s.c2), sub(s.b, s.c1), sub(s.b, s.a)];
  for (const c of cands) {
    const u = unit(c);
    if (u) return u;
  }
  return P(1, 0);
}

/** Podział krzywej w parametrze t (de Casteljau). */
function splitBez(s: Bez, t: number): [Bez, Bez] {
  const ab = lerp(s.a, s.c1, t);
  const bc = lerp(s.c1, s.c2, t);
  const cd = lerp(s.c2, s.b, t);
  const abc = lerp(ab, bc, t);
  const bcd = lerp(bc, cd, t);
  const m = lerp(abc, bcd, t);
  return [
    { a: s.a, c1: ab, c2: abc, b: m },
    { a: m, c1: bcd, c2: cd, b: s.b },
  ];
}

/** Fragment krzywej między parametrami t0 < t1. */
function subBez(s: Bez, t0: number, t1: number): Bez {
  if (t0 <= 0 && t1 >= 1) return s;
  const right = t0 > 0 ? splitBez(s, t0)[1] : s;
  if (t1 >= 1) return right;
  return splitBez(right, (t1 - t0) / (1 - t0))[0];
}

const reverseBez = (s: Bez): Bez => ({ a: s.b, c1: s.c2, c2: s.c1, b: s.a });

const STEPS = 64;
function bezLength(s: Bez): number {
  if (isStraight(s)) return len(sub(s.b, s.a));
  let l = 0;
  let prev = s.a;
  for (let i = 1; i <= STEPS; i++) {
    const p = evalBez(s, i / STEPS);
    l += len(sub(p, prev));
    prev = p;
  }
  return l;
}

/** Parametr t punktu odległego o `d` (długość łuku) od początku krzywej. */
function tAtDistance(s: Bez, d: number): number {
  if (isStraight(s)) {
    const l = len(sub(s.b, s.a));
    return l < EPS ? 0 : d / l;
  }
  let acc = 0;
  let prev = s.a;
  for (let i = 1; i <= STEPS * 4; i++) {
    const t = i / (STEPS * 4);
    const p = evalBez(s, t);
    const seg = len(sub(p, prev));
    if (acc + seg >= d) return (i - 1 + (seg < EPS ? 0 : (d - acc) / seg)) / (STEPS * 4);
    acc += seg;
    prev = p;
  }
  return 1;
}

// ---------- Zaokrąglenie i ścięcie węzła ----------

export type CornerKind = 'fillet' | 'chamfer';

export type CornerResult =
  | { ok: true; nodes: PenNode[]; selected: number }
  | { ok: false; reason: 'ends' | 'notSharp' | 'straight' | 'tooLarge' | 'invalid'; max?: number };

/** Czy węzeł można zaokrąglić lub ściąć: ostry (bez uchwytów) i z odcinkiem po obu stronach. */
export function canRoundNode(nodes: PenNode[], i: number, closed: boolean): boolean {
  const n = nodes.length;
  if (i < 0 || i >= n || n < 3) return false;
  if (!closed && (i === 0 || i === n - 1)) return false;
  return !nodes[i].hin && !nodes[i].hout;
}

/**
 * Zaokrągla (`fillet`: łuk o promieniu `value`) albo ścina (`chamfer`: ramiona o długości `value`) ostry węzeł.
 * Węzeł jest usuwany, a w jego miejsce wchodzą dwa nowe, leżące na sąsiednich odcinkach (także krzywych), w odległości
 * (mierzonej wzdłuż odcinka) wynikającej z promienia i kąta między ramionami.
 */
export function roundNode(nodes: PenNode[], index: number, closed: boolean, kind: CornerKind, value: number): CornerResult {
  const n = nodes.length;
  if (!(value > 0) || !isFinite(value)) return { ok: false, reason: 'invalid' };
  if (n < 3 || (!closed && (index === 0 || index === n - 1)) || index < 0 || index >= n) return { ok: false, reason: 'ends' };
  const cur = nodes[index];
  if (cur.hin || cur.hout) return { ok: false, reason: 'notSharp' };
  const ip = (index - 1 + n) % n;
  const inx = (index + 1) % n;
  const prev = nodes[ip];
  const next = nodes[inx];
  const here = P(cur.x, cur.y);
  const inSeg: Bez = { a: P(prev.x, prev.y), c1: prev.hout ? P(prev.hout.x, prev.hout.y) : P(prev.x, prev.y), c2: here, b: here };
  const outSeg: Bez = { a: here, c1: here, c2: next.hin ? P(next.hin.x, next.hin.y) : P(next.x, next.y), b: P(next.x, next.y) };
  const inStraight = isStraight(inSeg);
  const outStraight = isStraight(outSeg);

  // kierunki ramion przy węźle: od węzła wzdłuż odcinka poprzedzającego (wstecz) i następnego
  const rev = reverseBez(inSeg);
  const dirBack = tangentAt(rev, 0);
  const dirOut = tangentAt(outSeg, 0);
  const cosT = Math.max(-1, Math.min(1, dot(dirBack, dirOut)));
  const theta = Math.acos(cosT); // kąt wewnętrzny między ramionami
  if (theta > Math.PI - 0.02) return { ok: false, reason: 'straight' };
  if (theta < 0.02) return { ok: false, reason: 'invalid' };

  const lenIn = bezLength(inSeg);
  const lenOut = bezLength(outSeg);
  const d = kind === 'chamfer' ? value : value / Math.tan(theta / 2);
  const dMax = Math.min(lenIn, lenOut) - 1e-6;
  if (d > dMax) {
    const max = kind === 'chamfer' ? dMax : dMax * Math.tan(theta / 2);
    return { ok: false, reason: 'tooLarge', max: Math.max(0, max) };
  }

  const tOut = tAtDistance(outSeg, d);
  const outRest = outStraight ? { a: lerp(outSeg.a, outSeg.b, tOut), c1: P(0, 0), c2: P(0, 0), b: outSeg.b } : splitBez(outSeg, tOut)[1];
  const tRev = tAtDistance(rev, d);
  const revRest = inStraight ? { a: lerp(rev.a, rev.b, tRev), c1: P(0, 0), c2: P(0, 0), b: rev.b } : splitBez(rev, tRev)[1];
  const P1 = revRest.a; // na odcinku poprzedzającym
  const P2 = outRest.a; // na odcinku następnym
  const u1 = inStraight ? (unit(sub(here, P(prev.x, prev.y))) ?? dirBack) : tangentAt(inSeg, 1 - tRev); // kierunek jazdy w P1 (do węzła)
  const u2 = tangentAt(outSeg, tOut); // kierunek jazdy w P2 (od węzła)

  let h1: SKPoint | null = null;
  let h2: SKPoint | null = null;
  if (kind === 'fillet') {
    const phi = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2)))); // kąt zwrotu stycznej wzdłuż łuku
    if (phi > 1e-4) {
      const chord = len(sub(P2, P1));
      const R = chord / (2 * Math.sin(phi / 2));
      const k = (4 / 3) * Math.tan(phi / 4) * R;
      h1 = add(P1, mul(u1, k));
      h2 = sub(P2, mul(u2, k));
    }
  }

  const out = nodes.map((nd) => ({ x: nd.x, y: nd.y, hin: cp(nd.hin), hout: cp(nd.hout) }));
  // sąsiedzi: przycięte uchwyty
  if (!inStraight) out[ip].hout = P(revRest.c2.x, revRest.c2.y); // odwrócony fragment: jego c2 to uchwyt przy węźle poprzednim
  if (!outStraight) out[inx].hin = P(outRest.c2.x, outRest.c2.y);
  const N1: PenNode = { x: P1.x, y: P1.y, hin: inStraight ? null : P(revRest.c1.x, revRest.c1.y), hout: h1 };
  const N2: PenNode = { x: P2.x, y: P2.y, hin: h2, hout: outStraight ? null : P(outRest.c1.x, outRest.c1.y) };
  out.splice(index, 1, N1, N2);
  return { ok: true, nodes: out, selected: index };
}

export const filletNode = (nodes: PenNode[], index: number, closed: boolean, radius: number) => roundNode(nodes, index, closed, 'fillet', radius);
export const chamferNode = (nodes: PenNode[], index: number, closed: boolean, distance: number) => roundNode(nodes, index, closed, 'chamfer', distance);

// ---------- Odsunięcie krzywej ----------

export type OffsetSide = 'left' | 'right';

interface Piece extends Bez {
  straight: boolean;
}

/** Wektor normalny (jednostkowy) po stronie `s` (+1: lewa strona względem kierunku biegu, −1: prawa; oś Y rośnie w dół). */
const normalOf = (t: SKPoint, s: number) => P(s * t.y, -s * t.x);

/** Odsunięcie jednego odcinka (z podziałem krzywej na krótsze fragmenty o w przybliżeniu stałej krzywiźnie). */
function offsetSegment(s: Bez, dist: number, sgn: number): Piece[] {
  if (isStraight(s)) {
    const t = tangentAt(s, 0);
    const n = mul(normalOf(t, sgn), dist);
    return [{ a: add(s.a, n), c1: add(s.a, n), c2: add(s.b, n), b: add(s.b, n), straight: true }];
  }
  // liczba fragmentów wg łącznego skrętu wieloboku kontrolnego
  const legs = [sub(s.c1, s.a), sub(s.c2, s.c1), sub(s.b, s.c2)].map(unit).filter((v): v is SKPoint => !!v);
  let turn = 0;
  for (let i = 1; i < legs.length; i++) turn += Math.abs(Math.atan2(cross(legs[i - 1], legs[i]), dot(legs[i - 1], legs[i])));
  const k = Math.max(1, Math.min(16, Math.ceil(turn / (Math.PI / 6))));
  const pieces: Piece[] = [];
  for (let i = 0; i < k; i++) {
    const q = subBez(s, i / k, (i + 1) / k);
    const tA = tangentAt(q, 0);
    const tB = tangentAt(q, 1);
    const A2 = add(q.a, mul(normalOf(tA, sgn), dist));
    const B2 = add(q.b, mul(normalOf(tB, sgn), dist));
    const chord = len(sub(q.b, q.a));
    const rho = chord > EPS ? len(sub(B2, A2)) / chord : 1;
    const la = len(sub(q.c1, q.a)) * rho;
    const lb = len(sub(q.b, q.c2)) * rho;
    pieces.push({ a: A2, c1: add(A2, mul(tA, la)), c2: sub(B2, mul(tB, lb)), b: B2, straight: false });
  }
  return pieces;
}

const MITER_LIMIT = 6;

/**
 * Krzywa równoległa w odległości `dist` (> 0) po wskazanej stronie: `left` / `right` to strona względem kierunku biegu
 * krzywej (od pierwszego do ostatniego węzła; na ekranie, gdzie oś Y rośnie w dół). Dla krzywej zamkniętej lewa strona to
 * zewnątrz, gdy obieg jest zgodny z ruchem wskazówek zegara (patrz `outsideSide`).
 *
 * Proste odcinki są odsuwane dokładnie, a narożniki łączone ostrym przecięciem (zewnętrzne, do granicy ostrości) lub
 * przycięciem do punktu przecięcia (wewnętrzne). Odcinki krzywe są przybliżane łączonymi krzywymi Beziera.
 */
export function offsetNodes(nodes: PenNode[], closed: boolean, dist: number, side: OffsetSide): PenNode[] | null {
  if (nodes.length < 2 || !(dist > 0)) return null;
  const sgn = side === 'left' ? 1 : -1;
  const segs = penSegments(nodes, closed).filter((s) => len(sub(s.b, s.a)) > EPS || !s.straight);
  if (segs.length === 0) return null;
  const orig: Bez[] = segs.map((s) => ({ a: s.a, c1: s.c1, c2: s.c2, b: s.b }));
  const pieces = orig.map((s) => offsetSegment(s, dist, sgn));
  const m = orig.length;
  const handle = (h: SKPoint, straight: boolean) => (straight ? null : P(h.x, h.y));

  // węzły wewnątrz odcinka (między fragmentami jednej krzywej): zawsze gładkie
  const internal = (i: number): PenNode[] => {
    const ps = pieces[i];
    const out: PenNode[] = [];
    for (let q = 0; q < ps.length - 1; q++) out.push({ x: ps[q].b.x, y: ps[q].b.y, hin: P(ps[q].c2.x, ps[q].c2.y), hout: P(ps[q + 1].c1.x, ps[q + 1].c1.y) });
    return out;
  };

  /** Węzły na styku odcinków i → j. */
  const corner = (i: number, j: number): PenNode[] => {
    const last = pieces[i][pieces[i].length - 1];
    const first = pieces[j][0];
    const E = last.b;
    const S = first.a;
    const tE = tangentAt(orig[i], 1);
    const tS = tangentAt(orig[j], 0);
    const gap = len(sub(S, E));
    if (gap <= 1e-4 * Math.max(1, dist)) {
      return [{ x: E.x, y: E.y, hin: handle(last.c2, last.straight), hout: handle(first.c1, first.straight) }];
    }
    const bevel = (): PenNode[] => [
      { x: E.x, y: E.y, hin: handle(last.c2, last.straight), hout: null },
      { x: S.x, y: S.y, hin: null, hout: handle(first.c1, first.straight) },
    ];
    const den = cross(tE, tS);
    if (Math.abs(den) < 1e-6) return bevel();
    const u = cross(sub(S, E), tS) / den; // położenie przecięcia na prostej styczniej E (od E w kierunku tE)
    const v = cross(sub(S, E), tE) / den; // ... i na prostej styczniej S (od S w kierunku tS)
    const M = add(E, mul(tE, u));
    const outer = dot(sub(S, E), tE) > 0;
    if (outer) {
      if (u < -EPS || v > EPS || u > MITER_LIMIT * dist) return bevel();
      const res: PenNode[] = [];
      if (!last.straight) res.push({ x: E.x, y: E.y, hin: P(last.c2.x, last.c2.y), hout: null });
      res.push({ x: M.x, y: M.y, hin: null, hout: null });
      if (!first.straight) res.push({ x: S.x, y: S.y, hin: null, hout: P(first.c1.x, first.c1.y) });
      return res;
    }
    // narożnik wewnętrzny: przycięcie do przecięcia, gdy oba odcinki są proste i punkt leży na obu
    if (last.straight && first.straight) {
      const lastLen = len(sub(last.b, last.a));
      const firstLen = len(sub(first.b, first.a));
      if (u <= EPS && -u <= lastLen + EPS && v >= -EPS && v <= firstLen + EPS) return [{ x: M.x, y: M.y, hin: null, hout: null }];
    }
    return bevel();
  };

  const out: PenNode[] = [];
  if (closed && m >= 2) {
    out.push(...corner(m - 1, 0));
    for (let i = 0; i < m; i++) {
      out.push(...internal(i));
      if (i < m - 1) out.push(...corner(i, i + 1));
    }
  } else {
    const f = pieces[0][0];
    out.push({ x: f.a.x, y: f.a.y, hin: null, hout: handle(f.c1, f.straight) });
    for (let i = 0; i < m; i++) {
      out.push(...internal(i));
      if (i < m - 1) out.push(...corner(i, i + 1));
    }
    const l = pieces[m - 1][pieces[m - 1].length - 1];
    out.push({ x: l.b.x, y: l.b.y, hin: handle(l.c2, l.straight), hout: null });
  }
  return out.length >= 2 ? out : null;
}

/** Pole ze znakiem (wzór sznurowadłowy po próbkowaniu): > 0 oznacza obieg zgodny z ruchem wskazówek zegara na ekranie (oś Y w dół). */
export function signedArea(nodes: PenNode[]): number {
  const pts: SKPoint[] = [];
  for (const s of penSegments(nodes, true)) {
    const b: Bez = { a: s.a, c1: s.c1, c2: s.c2, b: s.b };
    const k = isStraight(b) ? 1 : 16;
    for (let i = 0; i < k; i++) pts.push(evalBez(b, i / k));
  }
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/** Dla krzywej zamkniętej: strona (względem kierunku biegu), po której leży zewnętrze. */
export function outsideSide(nodes: PenNode[]): OffsetSide {
  return signedArea(nodes) > 0 ? 'left' : 'right';
}
