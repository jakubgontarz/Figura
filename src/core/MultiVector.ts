/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Ustawienia wspólne dla kilku zaznaczonych obiektów wektorowych (pasek opcji narzędzia zaznaczania obiektów).
 *
 * Każdy rodzaj obiektu (linia, krzywa, figura, tekst, obiekt inteligentny) ma własne ustawienia o różnych nazwach pól.
 * Tu są one sprowadzone do wspólnego zbioru pól „logicznych”: pole pojawia się na pasku, gdy obsługuje je KAŻDY zaznaczony
 * obiekt; wartość jest pokazana, gdy jest taka sama we wszystkich, a inaczej pole jest puste.
 */

import type { LineAndCurveSettings, MarkerType, ShapeGradient, ShapeKind, SKBlendMode, SKColor, StrokeAlignment, StrokeCornerJoin, StrokeDashStyle, VectorShapeSettings } from './types.ts';
import type { TextureFill } from './Textures.ts';
import type { VectorObject } from './VectorObjects.ts';

/** Sposób wypełnienia we wspólnej nazwie (kształt: „stroke-and-fill” = kolor dodatkowy, krzywa: „secondary”). */
export type CommonFill = 'none' | 'primary' | 'secondary' | 'gradient' | 'texture';

export interface MultiFields {
  strokeWidth: number;
  cornerJoin: StrokeCornerJoin;
  strokeAlignment: StrokeAlignment;
  fillMode: CommonFill;
  dashStyle: StrokeDashStyle;
  startMarker: MarkerType;
  endMarker: MarkerType;
  markerSize: number;
  antiAliasing: boolean;
  blendMode: SKBlendMode;
  shapeKind: ShapeKind;
}
export type MultiField = keyof MultiFields;

/** Zmiana z paska opcji: pola logiczne i (przy wyborze gradientu / tekstury) bieżące wypełnienie z paska. */
export type MultiPatch = Partial<MultiFields> & {
  fillGradient?: ShapeGradient;
  fillTexture?: TextureFill;
  strokeColor?: SKColor;
  fillColor?: SKColor;
};

type Kind = VectorObject['kind'];

const SUPPORT: Record<MultiField, Kind[]> = {
  strokeWidth: ['line', 'path', 'shape'],
  cornerJoin: ['path', 'shape'],
  strokeAlignment: ['path', 'shape'],
  fillMode: ['path', 'shape'],
  dashStyle: ['line', 'path'],
  startMarker: ['line', 'path'],
  endMarker: ['line', 'path'],
  markerSize: ['line', 'path'],
  antiAliasing: ['line', 'path', 'shape', 'text'],
  blendMode: ['line', 'path', 'shape', 'text', 'smart'],
  shapeKind: ['shape'],
};

export const supportsField = (kind: Kind, f: MultiField): boolean => SUPPORT[f].includes(kind);

/** Pola dostępne dla całego zaznaczenia (każdy obiekt je obsługuje). */
export function commonFields(objs: VectorObject[]): Set<MultiField> {
  const out = new Set<MultiField>();
  if (objs.length === 0) return out;
  for (const f of Object.keys(SUPPORT) as MultiField[]) if (objs.every((o) => supportsField(o.kind, f))) out.add(f);
  return out;
}

function readField(o: VectorObject, f: MultiField): MultiFields[MultiField] | undefined {
  switch (o.kind) {
    case 'line':
    case 'path': {
      const s = o.settings;
      switch (f) {
        case 'strokeWidth': return s.strokeWidth;
        case 'cornerJoin': return s.cornerJoin;
        case 'strokeAlignment': return s.strokeAlignment;
        case 'fillMode': return s.fillMode as CommonFill;
        case 'dashStyle': return s.dashStyle;
        case 'startMarker': return s.startMarker;
        case 'endMarker': return s.endMarker;
        case 'markerSize': return s.markerSize;
        case 'antiAliasing': return s.antiAliasing;
        case 'blendMode': return s.blendMode;
      }
      return undefined;
    }
    case 'shape': {
      const s = o.settings;
      switch (f) {
        case 'strokeWidth': return s.strokeWidth;
        case 'cornerJoin': return s.strokeCornerJoin;
        case 'strokeAlignment': return s.strokeAlignment;
        case 'fillMode': return (s.fillMode === 'stroke-and-fill' ? 'secondary' : s.fillMode) as CommonFill;
        case 'antiAliasing': return s.antiAliasing;
        case 'blendMode': return s.blendMode;
        case 'shapeKind': return s.shapeKind;
      }
      return undefined;
    }
    case 'text':
      if (f === 'antiAliasing') return o.settings.antiAliasing;
      if (f === 'blendMode') return o.settings.blendMode;
      return undefined;
    case 'smart':
      return f === 'blendMode' ? o.settings.blendMode : undefined;
  }
}

/** Wartość pola wspólna dla wszystkich obiektów albo `undefined`, gdy się różnią (pole puste). */
export function commonValue<F extends MultiField>(objs: VectorObject[], f: F): MultiFields[F] | undefined {
  let v: MultiFields[F] | undefined;
  for (let i = 0; i < objs.length; i++) {
    const x = readField(objs[i], f) as MultiFields[F] | undefined;
    if (x === undefined) return undefined;
    if (i === 0) v = x;
    else if (x !== v) return undefined;
  }
  return v;
}

/** Kolory wzoru (kolor główny na dodatkowym tle) zmieniane razem z kolorem głównym i dodatkowym. */
const css = (c: SKColor) => `rgba(${c.r},${c.g},${c.b},${+(c.a / 255).toFixed(3)})`;

/** Zwraca kopię obiektu ze zmianą (null, gdy nic się nie zmienia). Obiekt wejściowy powinien być już kopią. */
export function patchObject(o: VectorObject, p: MultiPatch): VectorObject | null {
  if (o.kind === 'smart') {
    if (p.blendMode === undefined) return null;
    o.settings = { ...o.settings, blendMode: p.blendMode };
    return o;
  }
  if (o.kind === 'text') {
    const s = { ...o.settings };
    let ch = false;
    if (p.antiAliasing !== undefined) { s.antiAliasing = p.antiAliasing; ch = true; }
    if (p.blendMode !== undefined) { s.blendMode = p.blendMode; ch = true; }
    if (p.strokeColor) { s.strokeColor = { ...p.strokeColor }; ch = true; }
    if (p.fillColor) { s.fillColor = { ...p.fillColor }; ch = true; }
    if (!ch) return null;
    o.settings = s;
    return o;
  }
  let ch = false;
  if (o.kind === 'shape') {
    const s: VectorShapeSettings = { ...o.settings };
    if (p.strokeWidth !== undefined) { s.strokeWidth = p.strokeWidth; ch = true; }
    if (p.cornerJoin !== undefined) { s.strokeCornerJoin = p.cornerJoin; ch = true; }
    if (p.strokeAlignment !== undefined) { s.strokeAlignment = p.strokeAlignment; ch = true; }
    if (p.antiAliasing !== undefined) { s.antiAliasing = p.antiAliasing; ch = true; }
    if (p.blendMode !== undefined) { s.blendMode = p.blendMode; ch = true; }
    if (p.shapeKind !== undefined) { s.shapeKind = p.shapeKind; ch = true; }
    if (p.fillMode !== undefined) {
      s.fillMode = p.fillMode === 'secondary' ? 'stroke-and-fill' : p.fillMode;
      if (p.fillMode === 'gradient' && p.fillGradient) s.fillGradient = { ...p.fillGradient, stops: p.fillGradient.stops.map((x) => ({ ...x })) };
      if (p.fillMode === 'texture' && p.fillTexture) s.fillTexture = { ...p.fillTexture };
      ch = true;
    }
    if (p.strokeColor) { s.strokeColor = { ...p.strokeColor }; ch = true; }
    if (p.fillColor) { s.fillColor = { ...p.fillColor }; ch = true; }
    if (p.fillGradient && p.fillMode === undefined && s.fillMode === 'gradient') { s.fillGradient = { ...p.fillGradient, stops: p.fillGradient.stops.map((x) => ({ ...x })) }; ch = true; }
    if (p.fillTexture && p.fillMode === undefined && s.fillMode === 'texture') { s.fillTexture = { ...p.fillTexture }; ch = true; }
    if (p.strokeColor || p.fillColor) recolorTexture(s, p);
    if (!ch) return null;
    o.settings = s;
    return o;
  }
  // linia i krzywa
  const s: LineAndCurveSettings = { ...o.settings };
  if (p.strokeWidth !== undefined) { s.strokeWidth = p.strokeWidth; ch = true; }
  if (p.cornerJoin !== undefined) { s.cornerJoin = p.cornerJoin; ch = true; }
  if (p.strokeAlignment !== undefined) { s.strokeAlignment = p.strokeAlignment; ch = true; }
  if (p.dashStyle !== undefined) { s.dashStyle = p.dashStyle; ch = true; }
  if (p.startMarker !== undefined) { s.startMarker = p.startMarker; ch = true; }
  if (p.endMarker !== undefined) { s.endMarker = p.endMarker; ch = true; }
  if (p.markerSize !== undefined) { s.markerSize = p.markerSize; ch = true; }
  if (p.antiAliasing !== undefined) { s.antiAliasing = p.antiAliasing; ch = true; }
  if (p.blendMode !== undefined) { s.blendMode = p.blendMode; ch = true; }
  if (p.fillMode !== undefined) {
    s.fillMode = p.fillMode;
    if (p.fillMode === 'gradient' && p.fillGradient) s.fillGradient = { ...p.fillGradient, stops: p.fillGradient.stops.map((x) => ({ ...x })) };
    if (p.fillMode === 'texture' && p.fillTexture) s.fillTexture = { ...p.fillTexture };
    ch = true;
  }
  if (p.strokeColor) { s.strokeColor = { ...p.strokeColor }; ch = true; }
  if (p.fillColor) { s.fillColor = { ...p.fillColor }; ch = true; }
  if (p.fillGradient && p.fillMode === undefined && s.fillMode === 'gradient') { s.fillGradient = { ...p.fillGradient, stops: p.fillGradient.stops.map((x) => ({ ...x })) }; ch = true; }
  if (p.fillTexture && p.fillMode === undefined && s.fillMode === 'texture') { s.fillTexture = { ...p.fillTexture }; ch = true; }
  if (p.strokeColor || p.fillColor) recolorTexture(s, p);
  if (!ch) return null;
  o.settings = s;
  return o;
}

/** Zmiana koloru głównego / dodatkowego przemalowuje wzór wbudowany (kolor wzoru = główny, tło = dodatkowy), jak przy pojedynczym obiekcie. */
function recolorTexture(s: { fillMode: string; fillTexture?: TextureFill }, p: MultiPatch): void {
  if (s.fillMode !== 'texture' || !s.fillTexture) return;
  const t = { ...s.fillTexture };
  if (p.strokeColor) t.fg = css(p.strokeColor);
  if (p.fillColor && t.bg) t.bg = css(p.fillColor);
  s.fillTexture = t;
}
