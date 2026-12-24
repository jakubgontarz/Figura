/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ShapeKind } from './types.ts';

/** Parametry kształtów (te same pola co w ustawieniach narzędzia Kształty). */
export interface ShapeRingParams {
  cornerRadius?: number;
  starPoints?: number;
  starInnerRatio?: number;
  polygonSides?: number;
  arrowHeadWidth?: number;
  arrowShaftThickness?: number;
}

/**
 * Obrys kształtu jako zamknięty wielokąt (łamana) o środku w (0, 0) i rozmiarze width × height. Geometria jest taka sama jak
 * w narzędziu Kształty (`createShapePath` w VectorRenderer.ts); łuki i krzywe są spłaszczone do odcinków. Służy do zaznaczania
 * kształtem. Zwraca pary [x, y] bez powtórzenia pierwszego punktu na końcu.
 */
export function shapeRing(kind: ShapeKind, width: number, height: number, p: ShapeRingParams = {}): [number, number][] {
  const halfW = Math.max(1, width / 2);
  const halfH = Math.max(1, height / 2);
  const out: [number, number][] = [];
  switch (kind) {
    case 'rect':
      return [[-halfW, -halfH], [halfW, -halfH], [halfW, halfH], [-halfW, halfH]];
    case 'round-rect': {
      const r = Math.max(0, Math.min(Math.min(halfW, halfH), Math.round(p.cornerRadius ?? 16)));
      if (r < 0.5) return [[-halfW, -halfH], [halfW, -halfH], [halfW, halfH], [-halfW, halfH]];
      const n = Math.max(6, Math.min(48, Math.ceil(r / 1.5)));
      const corner = (cx: number, cy: number, a0: number): void => {
        for (let i = 0; i <= n; i++) {
          const a = a0 + (i / n) * (Math.PI / 2);
          out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
        }
      };
      corner(halfW - r, -halfH + r, -Math.PI / 2); // prawy górny
      corner(halfW - r, halfH - r, 0); // prawy dolny
      corner(-halfW + r, halfH - r, Math.PI / 2); // lewy dolny
      corner(-halfW + r, -halfH + r, Math.PI); // lewy górny
      return out;
    }
    case 'ellipse': {
      const segs = Math.max(32, Math.min(256, Math.ceil(Math.max(halfW, halfH) * 1.5)));
      for (let i = 0; i < segs; i++) {
        const a = (i * 2 * Math.PI) / segs;
        out.push([halfW * Math.cos(a), halfH * Math.sin(a)]);
      }
      return out;
    }
    case 'triangle':
      return [[0, -halfH], [halfW, halfH], [-halfW, halfH]];
    case 'diamond':
      return [[0, -halfH], [halfW, 0], [0, halfH], [-halfW, 0]];
    case 'star': {
      const n = Math.max(3, Math.round(p.starPoints || 5));
      const inner = Math.max(0.1, Math.min(0.9, p.starInnerRatio || 0.45));
      const R = Math.min(halfW, halfH);
      const sx = halfW / Math.max(1, R);
      const sy = halfH / Math.max(1, R);
      for (let i = 0; i < n * 2; i++) {
        const r = i % 2 === 0 ? R : R * inner;
        const a = -Math.PI / 2 + (i * Math.PI) / n;
        out.push([Math.cos(a) * r * sx, Math.sin(a) * r * sy]);
      }
      return out;
    }
    case 'polygon': {
      const n = Math.max(3, Math.round(p.polygonSides || 6));
      const R = Math.min(halfW, halfH);
      const sx = halfW / Math.max(1, R);
      const sy = halfH / Math.max(1, R);
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
        out.push([Math.cos(a) * R * sx, Math.sin(a) * R * sy]);
      }
      return out;
    }
    case 'arrow': {
      const headWidth = Math.max(0.1, Math.min(0.9, p.arrowHeadWidth || 0.45));
      const shaftThickness = Math.max(0.05, Math.min(0.9, p.arrowShaftThickness || 0.35));
      const headLen = Math.max(1, Math.min(width - 1, Math.round(width * headWidth)));
      let shaftH = Math.max(1, Math.min(height - 2, Math.round(height * shaftThickness)));
      if (height % 2 === 1 && shaftH % 2 === 0) shaftH = Math.max(1, shaftH - 1);
      else if (height % 2 === 0 && shaftH % 2 === 1) shaftH = Math.max(2, shaftH - 1);
      const hs = shaftH / 2;
      const left = -halfW;
      const hb = left + (width - headLen);
      return [[left, -hs], [hb, -hs], [hb, -halfH], [halfW, 0], [hb, halfH], [hb, hs], [left, hs]];
    }
    case 'heart': {
      const bez = (p0: [number, number], c1: [number, number], c2: [number, number], p1: [number, number], t: number): [number, number] => {
        const u = 1 - t;
        return [
          u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p1[0],
          u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p1[1],
        ];
      };
      const steps = Math.max(24, Math.min(96, Math.ceil(Math.max(halfW, halfH) / 2)));
      const tip: [number, number] = [0, halfH * 0.7];
      const notch: [number, number] = [0, -halfH * 0.35];
      // lewy płat: tip → notch, prawy płat: notch → tip (lustrzanie)
      const left: [number, number][] = [];
      for (let i = 0; i <= steps; i++) left.push(bez(tip, [-halfW * 0.9, -halfH * 0.2], [-halfW, -halfH * 0.9], notch, i / steps));
      const right = left
        .slice()
        .reverse()
        .map(([x, y]): [number, number] => [-x, y]);
      return [...left, ...right.slice(1, -1)];
    }
  }
  return [];
}
