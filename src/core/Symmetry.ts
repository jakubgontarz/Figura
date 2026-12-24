/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';

/**
 * Rysowanie z symetrią (pędzel i gumka): każda odbitka pędzla jest powielana względem środka dokumentu.
 *
 * Stan jest świadomie tylko w pamięci (nie trafia do `Settings`), żeby po ponownym uruchomieniu programu pędzel
 * nie rysował nagle w kilku miejscach. Przekształcenia liczy `buildSymmetry`; `BrushEngine.emitDab` kładzie
 * odbitki, a `CanvasViewport` rysuje osie na nakładce.
 */

export type SymmetryMode = 'off' | 'vertical' | 'horizontal' | 'both' | 'radial' | 'kaleidoscope';

export const SYMMETRY_LABEL: Record<SymmetryMode, string> = {
  off: 'Wyłączona',
  vertical: 'Pionowa oś (lustro lewo–prawo)',
  horizontal: 'Pozioma oś (lustro góra–dół)',
  both: 'Obie osie (4 ćwiartki)',
  radial: 'Promieniowa (mandala)',
  kaleidoscope: 'Kalejdoskop (obrót + lustro)',
};

export const SYMMETRY_MODES: SymmetryMode[] = ['off', 'vertical', 'horizontal', 'both', 'radial', 'kaleidoscope'];
export const SYMMETRY_MIN_AXES = 2;
export const SYMMETRY_MAX_AXES = 24;

export interface SymmetryState {
  mode: SymmetryMode;
  /** liczba powtórzeń dla trybów promieniowego i kalejdoskopu */
  axes: number;
}

/**
 * Jedno przekształcenie punktu p → c + R(φ)·S·(p − c): najpierw odbicie (sx, sy ∈ {1, −1}), potem obrót o φ wokół środka c.
 * Obrót i odbicie są zapisane osobno, bo kąt końcówki pędzla trzeba odbić i obrócić tak samo jak punkt.
 */
export interface SymmetryXf {
  sx: number;
  sy: number;
  /** cos φ, sin φ */
  cos: number;
  sin: number;
  phi: number;
}

type Listener = () => void;

class SymmetryStore {
  private cur: SymmetryState = { mode: 'off', axes: 6 };
  private listeners = new Set<Listener>();

  /** Funkcja strzałkowa: `useSyncExternalStore` wywołuje ją bez `this`. */
  get = (): SymmetryState => this.cur;

  set(patch: Partial<SymmetryState>): void {
    const mode = patch.mode ?? this.cur.mode;
    const axes = Math.max(SYMMETRY_MIN_AXES, Math.min(SYMMETRY_MAX_AXES, Math.round(patch.axes ?? this.cur.axes)));
    if (mode === this.cur.mode && axes === this.cur.axes) return;
    this.cur = { mode, axes };
    for (const l of this.listeners) l();
  }

  subscribe = (cb: Listener): (() => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
}

export const symmetry = new SymmetryStore();

/** Hook dla interfejsu: odświeża komponent przy każdej zmianie symetrii. */
export function useSymmetry(): SymmetryState {
  return useSyncExternalStore(symmetry.subscribe, symmetry.get, symmetry.get);
}

function xf(sx: number, sy: number, phi: number): SymmetryXf {
  return { sx, sy, phi, cos: Math.cos(phi), sin: Math.sin(phi) };
}

/** Przekształcenia dla danego trybu, bez tożsamości (oryginalna odbitka jest rysowana zawsze). Puste = symetria wyłączona. */
export function buildSymmetry(s: SymmetryState): SymmetryXf[] {
  switch (s.mode) {
    case 'vertical':
      return [xf(-1, 1, 0)];
    case 'horizontal':
      return [xf(1, -1, 0)];
    case 'both':
      return [xf(-1, 1, 0), xf(1, -1, 0), xf(-1, -1, 0)];
    case 'radial': {
      const out: SymmetryXf[] = [];
      for (let k = 1; k < s.axes; k++) out.push(xf(1, 1, (k * 2 * Math.PI) / s.axes));
      return out;
    }
    case 'kaleidoscope': {
      const out: SymmetryXf[] = [];
      for (let k = 0; k < s.axes; k++) {
        const phi = (k * 2 * Math.PI) / s.axes;
        if (k > 0) out.push(xf(1, 1, phi));
        out.push(xf(1, -1, phi));
      }
      return out;
    }
    default:
      return [];
  }
}

/** Obraz punktu (x, y) względem środka (cx, cy). */
export function applyXf(t: SymmetryXf, x: number, y: number, cx: number, cy: number): [number, number] {
  const dx = (x - cx) * t.sx;
  const dy = (y - cy) * t.sy;
  return [cx + dx * t.cos - dy * t.sin, cy + dx * t.sin + dy * t.cos];
}

/** Kąt (rad) kierunku po przekształceniu: najpierw odbicie, potem obrót. */
export function applyXfAngle(t: SymmetryXf, angle: number): number {
  return Math.atan2(t.sy * Math.sin(angle), t.sx * Math.cos(angle)) + t.phi;
}
