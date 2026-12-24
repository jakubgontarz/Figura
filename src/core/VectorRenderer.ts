/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  LineAndCurveSettings,
  MarkerType,
  SKBlendMode,
  SKColor,
  SKPoint,
  ShapeFillMode,
  ShapeGradient,
  VectorFillMode,
  StrokeAlignment,
  StrokeCornerJoin,
  StrokeDashStyle,
  VectorShapeSettings,
  getCanvasCompositeOperation,
  skColorToRgbaString,
} from './types.ts';
import { TextureFill, textureTile, texturePattern } from './Textures.ts';

const textureTileReady = (f: TextureFill) => textureTile(f);
import { PenNode, pathRings, penAllPoints, penEndTangents, tracePenPath } from './PenPath.ts';

/**
 * Okno rastra: fragment dokumentu, który faktycznie pokrywa dany kontekst (canvas + transformacja).
 * Dzięki temu renderery rysują tylko to, co mieści się w kafelku, a nie całą figurę.
 * Dla zwykłego kontekstu (transformacja jednostkowa, canvas rozmiaru dokumentu) okno = cały dokument,
 * więc zatwierdzanie figur odbywa się bez przycinania.
 */
export interface RasterWindow {
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
}

export function getCtxWindow(ctx: CanvasRenderingContext2D): RasterWindow {
  const m = ctx.getTransform();
  const s = m.a > 0 ? m.a : 1;
  return {
    x: -m.e / s,
    y: -m.f / s,
    w: ctx.canvas.width / s,
    h: ctx.canvas.height / s,
    scale: s,
  };
}

/** Konteksty kafelków podglądu: renderery rysują w nich tylko fragment mieszczący się w oknie rastra. */
const windowedContexts = new WeakSet<CanvasRenderingContext2D>();
export function markWindowedContext(ctx: CanvasRenderingContext2D): void {
  windowedContexts.add(ctx);
}
/** Cofa oznaczenie (kontekst współdzielony między rysowaniem okienkowym i pełnym, np. bufor kompozycji obiektu). */
export function unmarkWindowedContext(ctx: CanvasRenderingContext2D): void {
  windowedContexts.delete(ctx);
}

export interface IsoCrop {
  /** Początek bufora w układzie dokumentu */
  ox: number;
  oy: number;
  /** Rozmiar bufora w pikselach rastra */
  pw: number;
  ph: number;
  /** Skala dokument -> raster (1 = rozdzielczość dokumentu) */
  s: number;
}

/** Przecina naturalny prostokąt figury (układ dokumentu) z oknem rastra, z wyrównaniem do siatki pikseli rastra. */
export function computeIsoCrop(
  ctx: CanvasRenderingContext2D,
  natX: number,
  natY: number,
  natW: number,
  natH: number
): IsoCrop | null {
  // Zwykły kontekst (np. zatwierdzanie figury na płótnie dokumentu): bez przycinania
  // (przycięcie zmieniałoby rasteryzację krawędzi ścieżek).
  if (!windowedContexts.has(ctx)) {
    return { ox: natX, oy: natY, pw: Math.max(1, natW), ph: Math.max(1, natH), s: 1 };
  }
  const win = getCtxWindow(ctx);
  const s = win.scale;
  const x0 = Math.max(natX, win.x);
  const y0 = Math.max(natY, win.y);
  const x1 = Math.min(natX + natW, win.x + win.w);
  const y1 = Math.min(natY + natH, win.y + win.h);
  if (x1 <= x0 || y1 <= y0) return null;
  const rx0 = Math.floor((x0 - win.x) * s + 1e-6);
  const ry0 = Math.floor((y0 - win.y) * s + 1e-6);
  const rx1 = Math.ceil((x1 - win.x) * s - 1e-6);
  const ry1 = Math.ceil((y1 - win.y) * s - 1e-6);
  const pw = rx1 - rx0;
  const ph = ry1 - ry0;
  if (pw <= 0 || ph <= 0) return null;
  return { ox: win.x + rx0 / s, oy: win.y + ry0 / s, pw, ph, s };
}

/**
 * Bez wygładzania obrys ma leżeć dokładnie na pikselach, niezależnie od tego, w którym miejscu piksela stoją węzły:
 * współrzędną przyciągamy do piksela najbliższego węzłowi. Siatka 0,5 = środki pikseli (nieparzysta grubość, krawędzie
 * obrysu wypadają na granicach pikseli), siatka 0 = granice pikseli (parzysta grubość albo wyrównanie do wewnątrz/zewnątrz).
 * `noSnap` ustawia widok wektorowy: obiekt jest już przyciągnięty w pikselach dokumentu i dopiero potem przeskalowany.
 */
export const snapCoord = (v: number, grid: 0 | 0.5): number => (grid === 0.5 ? Math.floor(v) + 0.5 : Math.round(v));
export const snapPoint = (q: SKPoint, grid: 0 | 0.5): SKPoint => ({ x: snapCoord(q.x, grid), y: snapCoord(q.y, grid) });
export function snapNodes(nodes: PenNode[], grid: 0 | 0.5): PenNode[] {
  return nodes.map((n) => {
    const dx = snapCoord(n.x, grid) - n.x;
    const dy = snapCoord(n.y, grid) - n.y;
    const mv = (h: SKPoint | null | undefined) => (h ? { x: h.x + dx, y: h.y + dy } : h);
    return { ...n, x: n.x + dx, y: n.y + dy, hin: mv(n.hin) as PenNode['hin'], hout: mv(n.hout) as PenNode['hout'] };
  });
}

/** Krawędzie ramki figury przyciągnięte do siatki pikseli (środki dla obrysu środkowego o nieparzystej grubości, inaczej granice). */
export function snapShapeBox(
  center: SKPoint,
  width: number,
  height: number,
  sw: number,
  alignment: string | undefined
): { center: SKPoint; width: number; height: number } {
  const grid: 0 | 0.5 = alignment === 'center' && sw % 2 === 1 ? 0.5 : 0;
  const left = snapCoord(center.x - width / 2, grid);
  const top = snapCoord(center.y - height / 2, grid);
  let right = snapCoord(center.x + width / 2, grid);
  let bottom = snapCoord(center.y + height / 2, grid);
  if (right - left < 1) right = left + 1;
  if (bottom - top < 1) bottom = top + 1;
  const w = right - left;
  const h = bottom - top;
  return { center: { x: left + w / 2, y: top + h / 2 }, width: w, height: h };
}

function getDashArray(style: StrokeDashStyle, strokeWidth: number): number[] {
  const sw = Math.max(1, strokeWidth);
  switch (style) {
    case 'dashed':
      return [sw * 3.5, sw * 2.5];
    case 'dotted':
      return [sw * 1.2, sw * 2];
    case 'dash-dot':
      return [sw * 4, sw * 2, sw * 1.2, sw * 2];
    case 'long-dash':
      return [sw * 7, sw * 3];
    case 'solid':
    default:
      return [];
  }
}

function drawMarker(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  tangentX: number,
  tangentY: number,
  markerType: MarkerType,
  markerSizeMult: number,
  strokeWidth: number,
  color: SKColor
): void {
  if (markerType === 'none') return;

  const len = Math.hypot(tangentX, tangentY);
  if (len < 0.0001) return;

  const ux = tangentX / len;
  const uy = tangentY / len;
  const vx = -uy;
  const vy = ux;

  const baseSize = Math.max(8, strokeWidth * 2.8) * Math.max(0.4, markerSizeMult);
  const colorStr = skColorToRgbaString(color);

  ctx.save();
  ctx.fillStyle = colorStr;
  ctx.strokeStyle = colorStr;
  ctx.lineWidth = Math.max(1, strokeWidth * 0.8);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.beginPath();

  switch (markerType) {
    case 'cap-round': {
      ctx.arc(tipX, tipY, strokeWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'cap-square': {
      const h = strokeWidth / 2;
      ctx.moveTo(tipX + vx * h, tipY + vy * h);
      ctx.lineTo(tipX + vx * h + ux * h, tipY + vy * h + uy * h);
      ctx.lineTo(tipX - vx * h + ux * h, tipY - vy * h + uy * h);
      ctx.lineTo(tipX - vx * h, tipY - vy * h);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'arrow': {
      const arrowLength = baseSize * 1.3;
      const arrowHalfWidth = baseSize * 0.65;
      const baseX = tipX - ux * arrowLength;
      const baseY = tipY - uy * arrowLength;

      ctx.moveTo(tipX, tipY);
      ctx.lineTo(baseX + vx * arrowHalfWidth, baseY + vy * arrowHalfWidth);
      ctx.lineTo(baseX - vx * arrowHalfWidth, baseY - vy * arrowHalfWidth);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'stealth-arrow': {
      const arrowLength = baseSize * 1.4;
      const arrowHalfWidth = baseSize * 0.7;
      const baseX = tipX - ux * arrowLength;
      const baseY = tipY - uy * arrowLength;
      const notchX = tipX - ux * (arrowLength * 0.7);
      const notchY = tipY - uy * (arrowLength * 0.7);

      ctx.moveTo(tipX, tipY);
      ctx.lineTo(baseX + vx * arrowHalfWidth, baseY + vy * arrowHalfWidth);
      ctx.lineTo(notchX, notchY);
      ctx.lineTo(baseX - vx * arrowHalfWidth, baseY - vy * arrowHalfWidth);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'circle': {
      const radius = baseSize * 0.45;
      const cx = tipX - ux * radius;
      const cy = tipY - uy * radius;
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'square': {
      const halfSide = baseSize * 0.4;
      const cx = tipX - ux * halfSide;
      const cy = tipY - uy * halfSide;
      const p1x = cx + (ux * halfSide + vx * halfSide);
      const p1y = cy + (uy * halfSide + vy * halfSide);
      const p2x = cx + (-ux * halfSide + vx * halfSide);
      const p2y = cy + (-uy * halfSide + vy * halfSide);
      const p3x = cx + (-ux * halfSide - vx * halfSide);
      const p3y = cy + (-uy * halfSide - vy * halfSide);
      const p4x = cx + (ux * halfSide - vx * halfSide);
      const p4y = cy + (uy * halfSide - vy * halfSide);

      ctx.moveTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.lineTo(p3x, p3y);
      ctx.lineTo(p4x, p4y);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'diamond': {
      const length = baseSize * 0.7;
      const halfWidth = baseSize * 0.45;
      const cx = tipX - ux * length;
      const cy = tipY - uy * length;

      ctx.moveTo(tipX, tipY);
      ctx.lineTo(cx + vx * halfWidth, cy + vy * halfWidth);
      ctx.lineTo(tipX - ux * (length * 2), tipY - uy * (length * 2));
      ctx.lineTo(cx - vx * halfWidth, cy - vy * halfWidth);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

function getMarkerShortenDistance(markerType: MarkerType, baseSize: number, strokeWidth: number): number {
  switch (markerType) {
    case 'arrow':
      return baseSize * 1.3 - strokeWidth * 0.35;
    case 'stealth-arrow':
      return baseSize * 0.98 - strokeWidth * 0.35;
    case 'circle':
      return baseSize * 0.45;
    case 'square':
      return baseSize * 0.4;
    case 'diamond':
      return baseSize * 0.7;
    default:
      return 0;
  }
}

/**
 * Kończy rysowanie obrysu w buforze pomocniczym: bez wygładzania progowanie alfa do 1 bitu, potem naniesienie bufora na docelowy kontekst
 * z trybem mieszania z ustawień. Wspólne dla linii i krzywej.
 */
function blitIsoStroke(
  ctx: CanvasRenderingContext2D,
  isoCtx: CanvasRenderingContext2D,
  isoCanvas: CanvasImageSource,
  crop: { ox: number; oy: number; pw: number; ph: number; s: number },
  settings: { antiAliasing: boolean; strokeColor: SKColor; blendMode: SKBlendMode },
  sw: number
): void {
  const { ox, oy, pw, ph, s } = crop;
  if (!settings.antiAliasing) {
    // bez wygładzania: progowanie alfa do 1 bitu
    const imgData = isoCtx.getImageData(0, 0, pw, ph);
    const data = imgData.data;
    const r = settings.strokeColor.r;
    const g = settings.strokeColor.g;
    const b = settings.strokeColor.b;
    const a = settings.strokeColor.a;

    const strokeCutoff = sw <= 1 ? 96 : sw <= 2 ? 110 : 128;
    // jedno słowo 32-bitowe na piksel
    const packed = packRgba(r, g, b, a);
    const d32 = new Uint32Array(data.buffer, data.byteOffset, data.length >> 2);
    for (let p = 0, i = 3; p < d32.length; p++, i += 4) {
      d32[p] = data[i] >= strokeCutoff ? packed : 0;
    }
    isoCtx.putImageData(imgData, 0, 0);
  }

  ctx.save();
  ctx.globalCompositeOperation = getCanvasCompositeOperation(settings.blendMode);
  ctx.imageSmoothingEnabled = settings.antiAliasing;
  ctx.drawImage(isoCanvas, 0, 0, pw, ph, ox, oy, pw / s, ph / s);
  ctx.restore();
}

/**
 * Rysuje linię prostą z opcjami stylu, kreskowania, wygładzania i markerów
 */
export function renderVectorLine(
  ctx: CanvasRenderingContext2D,
  p0: SKPoint,
  p1: SKPoint,
  settings: LineAndCurveSettings
): void {
  const sw = Math.max(1, Math.round(settings.strokeWidth));
  const isOdd = sw % 2 === 1;
  const hardEdges = !settings.antiAliasing;
  if (hardEdges && !settings.noSnap) {
    p0 = snapPoint(p0, isOdd ? 0.5 : 0);
    p1 = snapPoint(p1, isOdd ? 0.5 : 0);
  }
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dist = Math.hypot(dx, dy);

  if (dist < 0.5) return;

  const pixelOffset = 0; // obrys leży dokładnie na węzłach (bez wygładzania przyciąga je wcześniej `snapCoord`)

  const pad = Math.max(30, sw * (settings.markerSize || 1.0) * 4 + 30);
  const minX = Math.floor(Math.min(p0.x, p1.x) - pad);
  const minY = Math.floor(Math.min(p0.y, p1.y) - pad);
  const maxX = Math.ceil(Math.max(p0.x, p1.x) + pad);
  const maxY = Math.ceil(Math.max(p0.y, p1.y) + pad);
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);

  const crop = computeIsoCrop(ctx, minX, minY, w, h);
  if (!crop) return;
  const { ox, oy, pw, ph, s } = crop;

  // Bufor z puli (rośnie tylko w górę); bez wygładzania odczytujemy piksele, więc bufor programowy bez synchronizacji z GPU
  const isoScratch = settings.antiAliasing ? getScratch(3, pw, ph, false) : getScratch(4, pw, ph, true);
  const isoCanvas = isoScratch.canvas;
  const isoCtx = isoScratch.ctx;
  isoCtx.scale(s, s);

  isoCtx.save();
  isoCtx.imageSmoothingEnabled = settings.antiAliasing;
  isoCtx.translate(-ox + pixelOffset, -oy + pixelOffset);

  const strokeColor = skColorToRgbaString(
    settings.antiAliasing ? settings.strokeColor : { r: 255, g: 255, b: 255, a: 255 }
  );
  isoCtx.strokeStyle = strokeColor;
  isoCtx.lineWidth = sw;
  isoCtx.lineCap = 'butt'; // zakończenia rysują markery (ostre / zaokrąglone / ścięte / groty)
  isoCtx.lineJoin = 'round';
  isoCtx.setLineDash(getDashArray(settings.dashStyle, sw));

  const baseSize = Math.max(8, sw * 2.8) * Math.max(0.4, settings.markerSize || 1.0);

  let startShorten = 0;
  if (settings.startMarker !== 'none') {
    startShorten = getMarkerShortenDistance(settings.startMarker, baseSize, sw);
  }

  let endShorten = 0;
  if (settings.endMarker !== 'none') {
    endShorten = getMarkerShortenDistance(settings.endMarker, baseSize, sw);
  }

  // Prevent overlap or line reversal
  if (startShorten + endShorten >= dist) {
    const scale = dist / (startShorten + endShorten + 2);
    startShorten *= scale;
    endShorten *= scale;
  }

  const ux = dx / dist;
  const uy = dy / dist;

  const p0Draw = {
    x: p0.x + ux * startShorten,
    y: p0.y + uy * startShorten,
  };
  const p1Draw = {
    x: p1.x - ux * endShorten,
    y: p1.y - uy * endShorten,
  };

  isoCtx.beginPath();
  isoCtx.moveTo(p0Draw.x, p0Draw.y);
  isoCtx.lineTo(p1Draw.x, p1Draw.y);
  isoCtx.stroke();

  // Markery początku i końca
  const markerColor = settings.antiAliasing ? settings.strokeColor : { r: 255, g: 255, b: 255, a: 255 };
  if (settings.startMarker !== 'none') {
    drawMarker(
      isoCtx,
      p0.x,
      p0.y,
      -dx,
      -dy,
      settings.startMarker,
      settings.markerSize,
      sw,
      markerColor
    );
  }

  if (settings.endMarker !== 'none') {
    drawMarker(
      isoCtx,
      p1.x,
      p1.y,
      dx,
      dy,
      settings.endMarker,
      settings.markerSize,
      sw,
      markerColor
    );
  }

  isoCtx.restore();

  blitIsoStroke(ctx, isoCtx, isoCanvas, crop, settings, sw);
}

/**
 * Rysuje krzywą wielowęzłową (węzły z opcjonalnymi uchwytami, patrz PenPath) z opcjami i markerami.
 * Ten sam kod rysuje podgląd i zatwierdzanie, więc piksele są identyczne.
 */
export function renderVectorPath(
  ctx: CanvasRenderingContext2D,
  nodes: PenNode[],
  closed: boolean,
  settings: LineAndCurveSettings,
  holes?: PenNode[][]
): void {
  if (nodes.length < 2) return;
  const isClosed = closed && nodes.length > 2;
  const sw = Math.max(0, Math.round(settings.strokeWidth));
  if (!isClosed && sw < 1) return; // krzywa otwarta bez grubości nie ma czego rysować
  const isOdd = sw % 2 === 1;
  const hardEdges = !settings.antiAliasing;
  if (hardEdges && !settings.noSnap) {
    const grid: 0 | 0.5 = isClosed ? ((settings.strokeAlignment ?? 'center') === 'center' && isOdd ? 0.5 : 0) : isOdd ? 0.5 : 0;
    nodes = snapNodes(nodes, grid);
    if (holes) holes = holes.map((h) => snapNodes(h, grid));
  }
  const pixelOffset = 0; // obrys leży dokładnie na węzłach (bez wygładzania przyciąga je wcześniej `snapCoord`)

  const pts = penAllPoints(nodes);
  const pad = Math.max(30, sw * (settings.markerSize || 1.0) * 4 + 30);
  let loX = Infinity;
  let loY = Infinity;
  let hiX = -Infinity;
  let hiY = -Infinity;
  for (const q of pts) {
    if (q.x < loX) loX = q.x;
    if (q.y < loY) loY = q.y;
    if (q.x > hiX) hiX = q.x;
    if (q.y > hiY) hiY = q.y;
  }
  const minX = Math.floor(loX - pad);
  const minY = Math.floor(loY - pad);
  const maxX = Math.ceil(hiX + pad);
  const maxY = Math.ceil(hiY + pad);
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);

  const crop = computeIsoCrop(ctx, minX, minY, w, h);
  if (!crop) return;
  const { ox, oy, pw, ph, s } = crop;

  if (isClosed) {
    // Zamknięta krzywa: obrys (środek / wewnątrz / zewnątrz) i wypełnienie, tym samym rysownikiem co figury
    const path = new Path2D();
    for (const ring of pathRings(nodes, holes)) tracePenPath(path, ring, true);
    const off = 0;
    renderStrokeFillPath(
      ctx,
      crop,
      path,
      (c) => c.translate(-ox + off, -oy + off),
      { x: ox - 4, y: oy - 4, w: pw / s + 8, h: ph / s + 8 },
      {
        fillMode: settings.fillMode === 'primary' ? 'primary' : settings.fillMode === 'secondary' ? 'stroke-and-fill' : settings.fillMode === 'gradient' ? 'gradient' : settings.fillMode === 'texture' ? 'texture' : 'none',
        fillGradient: settings.fillGradient,
        fillTexture: settings.fillTexture,
        gradBounds: { x: loX, y: loY, w: hiX - loX, h: hiY - loY },
        strokeWidth: sw,
        strokeColor: settings.strokeColor,
        fillColor: settings.fillColor ?? settings.strokeColor,
        strokeAlignment: settings.strokeAlignment ?? 'center',
        strokeCornerJoin: settings.cornerJoin ?? 'round',
        antiAliasing: settings.antiAliasing,
        blendMode: settings.blendMode,
        dashStyle: settings.dashStyle,
      }
    );
    return;
  }

  // Bufor z puli (rośnie tylko w górę); bez wygładzania odczytujemy piksele, więc bufor programowy bez synchronizacji z GPU
  const isoScratch = settings.antiAliasing ? getScratch(3, pw, ph, false) : getScratch(4, pw, ph, true);
  const isoCanvas = isoScratch.canvas;
  const isoCtx = isoScratch.ctx;
  isoCtx.scale(s, s);

  isoCtx.save();
  isoCtx.imageSmoothingEnabled = settings.antiAliasing;
  isoCtx.translate(-ox + pixelOffset, -oy + pixelOffset);

  const strokeColor = skColorToRgbaString(
    settings.antiAliasing ? settings.strokeColor : { r: 255, g: 255, b: 255, a: 255 }
  );
  isoCtx.strokeStyle = strokeColor;
  isoCtx.lineWidth = sw;
  isoCtx.lineCap = 'butt';
  isoCtx.lineJoin = settings.cornerJoin ?? 'round';
  isoCtx.miterLimit = 10;
  isoCtx.setLineDash(getDashArray(settings.dashStyle, sw));

  // Markery tylko na końcach krzywej otwartej
  const tangents = isClosed ? null : penEndTangents(nodes);
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const baseSize = Math.max(8, sw * 2.8) * Math.max(0.4, settings.markerSize || 1.0);

  let startDraw: SKPoint | undefined;
  let endDraw: SKPoint | undefined;
  if (tangents) {
    if (settings.startMarker !== 'none') {
      const shorten = getMarkerShortenDistance(settings.startMarker, baseSize, sw);
      const len = Math.hypot(tangents.start.x, tangents.start.y);
      if (shorten > 0 && len > 0.001) {
        startDraw = { x: first.x - (tangents.start.x / len) * shorten, y: first.y - (tangents.start.y / len) * shorten };
      }
    }
    if (settings.endMarker !== 'none') {
      const shorten = getMarkerShortenDistance(settings.endMarker, baseSize, sw);
      const len = Math.hypot(tangents.end.x, tangents.end.y);
      if (shorten > 0 && len > 0.001) {
        endDraw = { x: last.x - (tangents.end.x / len) * shorten, y: last.y - (tangents.end.y / len) * shorten };
      }
    }
  }

  isoCtx.beginPath();
  tracePenPath(isoCtx, nodes, isClosed, startDraw, endDraw);
  isoCtx.stroke();

  const markerColor = settings.antiAliasing ? settings.strokeColor : { r: 255, g: 255, b: 255, a: 255 };
  if (tangents) {
    if (settings.startMarker !== 'none') {
      drawMarker(isoCtx, first.x, first.y, tangents.start.x, tangents.start.y, settings.startMarker, settings.markerSize, sw, markerColor);
    }
    if (settings.endMarker !== 'none') {
      drawMarker(isoCtx, last.x, last.y, tangents.end.x, tangents.end.y, settings.endMarker, settings.markerSize, sw, markerColor);
    }
  }

  isoCtx.restore();

  blitIsoStroke(ctx, isoCtx, isoCanvas, crop, settings, sw);
}

/**
 * Buduje ścieżkę Path2D dla danego kształtu wyśrodkowaną w (0, 0) o zadanym wymiarze w x h
 */
function createShapePath(
  shapeKind: VectorShapeSettings['shapeKind'],
  width: number,
  height: number,
  settings: VectorShapeSettings
): Path2D {
  const path = new Path2D();
  const halfW = Math.max(1, width / 2);
  const halfH = Math.max(1, height / 2);

  switch (shapeKind) {
    case 'rect': {
      path.rect(-halfW, -halfH, width, height);
      break;
    }
    case 'round-rect': {
      const maxR = Math.min(halfW, halfH);
      const r = Math.max(0, Math.min(maxR, Math.round(settings.cornerRadius ?? 16)));
      if (typeof path.roundRect === 'function') {
        path.roundRect(-halfW, -halfH, width, height, r);
      } else {
        path.rect(-halfW, -halfH, width, height);
      }
      break;
    }
    case 'ellipse': {
      path.ellipse(0, 0, halfW, halfH, 0, 0, Math.PI * 2);
      break;
    }
    case 'triangle': {
      path.moveTo(0, -halfH);
      path.lineTo(halfW, halfH);
      path.lineTo(-halfW, halfH);
      path.closePath();
      break;
    }
    case 'star': {
      const numPoints = Math.max(3, settings.starPoints || 5);
      const innerRatio = Math.max(0.1, Math.min(0.9, settings.starInnerRatio || 0.45));
      const outerRadius = Math.min(halfW, halfH);
      const innerRadius = outerRadius * innerRatio;
      const scaleX = halfW / Math.max(1, outerRadius);
      const scaleY = halfH / Math.max(1, outerRadius);

      const step = Math.PI / numPoints;
      let startAngle = -Math.PI / 2;

      for (let i = 0; i < numPoints * 2; i++) {
        const r = i % 2 === 0 ? outerRadius : innerRadius;
        const angle = startAngle + i * step;
        const x = Math.cos(angle) * r * scaleX;
        const y = Math.sin(angle) * r * scaleY;
        if (i === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      }
      path.closePath();
      break;
    }
    case 'polygon': {
      const sides = Math.max(3, settings.polygonSides || 6);
      const outerRadius = Math.min(halfW, halfH);
      const scaleX = halfW / Math.max(1, outerRadius);
      const scaleY = halfH / Math.max(1, outerRadius);
      const step = (Math.PI * 2) / sides;
      const startAngle = -Math.PI / 2;

      for (let i = 0; i < sides; i++) {
        const angle = startAngle + i * step;
        const x = Math.cos(angle) * outerRadius * scaleX;
        const y = Math.sin(angle) * outerRadius * scaleY;
        if (i === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      }
      path.closePath();
      break;
    }
    case 'arrow': {
      const headWidth = Math.max(0.1, Math.min(0.9, settings.arrowHeadWidth || 0.45));
      const shaftThickness = Math.max(0.05, Math.min(0.9, settings.arrowShaftThickness || 0.35));

      // Precyzyjne wyrównanie geometrii strzałki do siatki pikseli (pixel grid alignment)
      const headLen = Math.max(1, Math.min(width - 1, Math.round(width * headWidth)));
      const shaftLen = width - headLen;

      // Dopasowanie parzystości grubości trzonu do parzystości wysokości
      let shaftH = Math.max(1, Math.min(height - 2, Math.round(height * shaftThickness)));
      if (height % 2 === 1 && shaftH % 2 === 0) {
        shaftH = Math.max(1, shaftH - 1);
      } else if (height % 2 === 0 && shaftH % 2 === 1) {
        shaftH = Math.max(2, shaftH - 1);
      }

      const halfShaftH = shaftH / 2;
      const left = -halfW;
      const right = halfW;
      const headBaseX = left + shaftLen;

      path.moveTo(left, -halfShaftH);
      path.lineTo(headBaseX, -halfShaftH);
      path.lineTo(headBaseX, -halfH);
      path.lineTo(right, 0);
      path.lineTo(headBaseX, halfH);
      path.lineTo(headBaseX, halfShaftH);
      path.lineTo(left, halfShaftH);
      path.closePath();
      break;
    }
    case 'heart': {
      path.moveTo(0, halfH * 0.7);
      path.bezierCurveTo(-halfW * 0.9, -halfH * 0.2, -halfW, -halfH * 0.9, 0, -halfH * 0.35);
      path.bezierCurveTo(halfW, -halfH * 0.9, halfW * 0.9, -halfH * 0.2, 0, halfH * 0.7);
      path.closePath();
      break;
    }
    case 'diamond': {
      path.moveTo(0, -halfH);
      path.lineTo(halfW, 0);
      path.lineTo(0, halfH);
      path.lineTo(-halfW, 0);
      path.closePath();
      break;
    }
  }

  return path;
}

/**
 * Charakterystyczne punkty kształtu we współrzędnych lokalnych (środek w (0, 0), bez obrotu i odbić): wierzchołki
 * wielokąta, gwiazdy, strzałki, trójkąta i rombu, skrajne punkty elipsy i serca. Używane do przyciągania kursora.
 * null = brak własnych punktów (prostokąt itp. - wtedy obowiązuje siatka 3 x 3 ramki).
 */
export function shapeSnapPoints(
  shapeKind: VectorShapeSettings['shapeKind'],
  width: number,
  height: number,
  settings: VectorShapeSettings
): SKPoint[] | null {
  const halfW = Math.max(1, width / 2);
  const halfH = Math.max(1, height / 2);
  const pts: SKPoint[] = [{ x: 0, y: 0 }];
  switch (shapeKind) {
    case 'triangle':
      pts.push({ x: 0, y: -halfH }, { x: halfW, y: halfH }, { x: -halfW, y: halfH }, { x: 0, y: halfH });
      return pts;
    case 'diamond':
      pts.push({ x: 0, y: -halfH }, { x: halfW, y: 0 }, { x: 0, y: halfH }, { x: -halfW, y: 0 });
      return pts;
    case 'star': {
      const n = Math.max(3, settings.starPoints || 5);
      const inner = Math.max(0.1, Math.min(0.9, settings.starInnerRatio || 0.45));
      const R = Math.min(halfW, halfH);
      const sx = halfW / Math.max(1, R);
      const sy = halfH / Math.max(1, R);
      for (let i = 0; i < n * 2; i++) {
        const r = (i % 2 === 0 ? R : R * inner);
        const a = -Math.PI / 2 + (i * Math.PI) / n;
        pts.push({ x: Math.cos(a) * r * sx, y: Math.sin(a) * r * sy });
      }
      return pts;
    }
    case 'polygon': {
      const n = Math.max(3, settings.polygonSides || 6);
      const R = Math.min(halfW, halfH);
      const sx = halfW / Math.max(1, R);
      const sy = halfH / Math.max(1, R);
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
        pts.push({ x: Math.cos(a) * R * sx, y: Math.sin(a) * R * sy });
      }
      return pts;
    }
    case 'arrow': {
      const headWidth = Math.max(0.1, Math.min(0.9, settings.arrowHeadWidth || 0.45));
      const shaftThickness = Math.max(0.05, Math.min(0.9, settings.arrowShaftThickness || 0.35));
      const headLen = Math.max(1, Math.min(width - 1, Math.round(width * headWidth)));
      let shaftH = Math.max(1, Math.min(height - 2, Math.round(height * shaftThickness)));
      if (height % 2 === 1 && shaftH % 2 === 0) shaftH = Math.max(1, shaftH - 1);
      else if (height % 2 === 0 && shaftH % 2 === 1) shaftH = Math.max(2, shaftH - 1);
      const hs = shaftH / 2;
      const left = -halfW;
      const hb = left + (width - headLen);
      pts.push(
        { x: left, y: -hs }, { x: hb, y: -hs }, { x: hb, y: -halfH }, { x: halfW, y: 0 },
        { x: hb, y: halfH }, { x: hb, y: hs }, { x: left, y: hs }
      );
      return pts;
    }
    case 'ellipse':
      pts.push({ x: 0, y: -halfH }, { x: halfW, y: 0 }, { x: 0, y: halfH }, { x: -halfW, y: 0 });
      return pts;
    case 'round-rect': {
      const r = Math.max(0, Math.min(Math.min(halfW, halfH), Math.round(settings.cornerRadius ?? 16)));
      pts.push(
        { x: 0, y: -halfH }, { x: halfW, y: 0 }, { x: 0, y: halfH }, { x: -halfW, y: 0 },
        { x: -halfW + r, y: -halfH }, { x: halfW - r, y: -halfH }, { x: halfW, y: -halfH + r }, { x: halfW, y: halfH - r },
        { x: halfW - r, y: halfH }, { x: -halfW + r, y: halfH }, { x: -halfW, y: halfH - r }, { x: -halfW, y: -halfH + r }
      );
      return pts;
    }
    case 'heart': {
      const bez = (p0: SKPoint, c1: SKPoint, c2: SKPoint, p1: SKPoint, t: number): SKPoint => {
        const u = 1 - t;
        return {
          x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p1.x,
          y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p1.y,
        };
      };
      const tip = { x: 0, y: halfH * 0.7 };
      const notch = { x: 0, y: -halfH * 0.35 };
      const segL = [tip, { x: -halfW * 0.9, y: -halfH * 0.2 }, { x: -halfW, y: -halfH * 0.9 }, notch] as const;
      let left = notch;
      let top = notch;
      for (let i = 0; i <= 40; i++) {
        const q = bez(segL[0], segL[1], segL[2], segL[3], i / 40);
        if (q.x < left.x) left = q;
        if (q.y < top.y) top = q;
      }
      pts.push(tip, notch, left, { x: -left.x, y: left.y }, top, { x: -top.x, y: top.y });
      return pts;
    }
    default:
      return null;
  }
}

/**
 * Bufory robocze dla ścieżki "obrys + wypełnienie" (wygładzanie włączone). Zamiast tworzyć dwa nowe canvasy na każde
 * wywołanie (co przy podglądzie kafelkowym oznacza kilka alokacji na zadanie i odczyty z GPU), używamy puli.
 * Canvas rośnie tylko w górę; przed użyciem czyszczony jest wyłącznie obszar pw x ph, bo tylko on jest później czytany.
 * `willReadFrequently` wymusza bufor programowy, na którym getImageData nie synchronizuje z GPU.
 */
const scratchPool: Array<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | undefined> = [];

function getScratch(
  index: number,
  w: number,
  h: number,
  readback = true
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  let e = scratchPool[index];
  if (!e) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: readback })!;
    e = { canvas, ctx };
    scratchPool[index] = e;
  }
  const c = e.canvas;
  const tooBig = c.width * c.height > 4 * 1024 * 1024 && c.width * c.height > 4 * w * h;
  if (c.width < w || c.height < h || tooBig) {
    // przy zmianie rozmiaru canvas i tak jest czyszczony (a stan kontekstu resetowany)
    c.width = tooBig ? w : Math.max(c.width, w);
    c.height = tooBig ? h : Math.max(c.height, h);
  }
  e.ctx.setTransform(1, 0, 0, 1, 0, 0);
  e.ctx.globalCompositeOperation = 'source-over';
  e.ctx.clearRect(0, 0, w, h);
  return e;
}

const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

function packRgba(r: number, g: number, b: number, a: number): number {
  return IS_LITTLE_ENDIAN
    ? ((a << 24) | (b << 16) | (g << 8) | r) >>> 0
    : ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
}

/**
 * Rysuje figurę wektorową w zadanym środku, kącie i parametrach
 * z perfekcyjnym wyrównaniem obrysu, obsługą przezroczystości alfa,
 * brakiem nachodzenia, idealnym dopasowaniem do siatki pikseli (pixel grid)
 * i bez żadnych szczelin.
 */
/** Parametry wspólnego rysowania obrysu i wypełnienia ścieżki (figury, zamknięta krzywa). */
export interface StrokeFillSpec {
  fillMode: VectorFillMode;
  /** Gradient i obwiednia kształtu (w układzie ścieżki) dla `fillMode: 'gradient'` */
  fillGradient?: ShapeGradient;
  /** Tekstura dla `fillMode: 'texture'` (kotwica wzoru: lewy górny róg `gradBounds`) */
  fillTexture?: TextureFill;
  gradBounds?: { x: number; y: number; w: number; h: number };
  strokeWidth: number;
  strokeColor: SKColor;
  fillColor: SKColor;
  strokeAlignment: StrokeAlignment;
  strokeCornerJoin: StrokeCornerJoin;
  antiAliasing: boolean;
  blendMode: SKBlendMode;
  dashStyle?: StrokeDashStyle;
  lineCap?: CanvasLineCap;
}

/** Gradient natywny canvasa dla wypełnienia figury: geometria wynika z obwiedni kształtu (liniowy i lustrzany pokrywają ją całą, kołowy sięga brzegu dłuższego boku). */
function buildFillGradient(c: CanvasRenderingContext2D, g: ShapeGradient, b: { x: number; y: number; w: number; h: number }): CanvasGradient | CanvasPattern {
  if (g.type === 'diamond' || g.type === 'spiral-left' || g.type === 'spiral-right') return buildPixelFillGradient(c, g, b);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const th = (g.angle * Math.PI) / 180;
  const dx = Math.cos(th);
  const dy = Math.sin(th);
  const col = (s: { color: string; alpha: number }) =>
    `rgba(${parseInt(s.color.slice(1, 3), 16) || 0},${parseInt(s.color.slice(3, 5), 16) || 0},${parseInt(s.color.slice(5, 7), 16) || 0},${Math.max(0, Math.min(1, s.alpha / 100))})`;
  let stops = [...g.stops].sort((a, z) => a.pos - z.pos).map((s) => ({ p: Math.max(0, Math.min(1, s.pos / 100)), c: col(s) }));
  if (g.reverse) stops = stops.map((s) => ({ p: 1 - s.p, c: s.c })).reverse();
  let grad: CanvasGradient;
  if (g.type === 'radial') {
    grad = c.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, Math.max(b.w, b.h) / 2));
  } else if (g.type === 'conic') {
    grad = c.createConicGradient(th, cx, cy);
  } else {
    const L = Math.max(1, Math.abs(b.w * dx) + Math.abs(b.h * dy));
    grad = c.createLinearGradient(cx - (dx * L) / 2, cy - (dy * L) / 2, cx + (dx * L) / 2, cy + (dy * L) / 2);
    if (g.type === 'reflected') {
      // środek = pierwszy punkt, brzegi = ostatni (jak „lustrzany” w narzędziu gradientu)
      stops = [...stops.map((s) => ({ p: 0.5 - s.p / 2, c: s.c })), ...stops.map((s) => ({ p: 0.5 + s.p / 2, c: s.c }))].sort((a, z) => a.p - z.p);
    }
  }
  for (const s of stops) grad.addColorStop(s.p, s.c);
  return grad;
}

/** Tablica 1024 kolorów (RGBA, bez premultiplikacji) z punktów gradientu; `reverse` odwraca kolejność. */
function fillGradientLut(g: ShapeGradient): Uint8ClampedArray {
  const st = [...g.stops].sort((a, z) => a.pos - z.pos).map((s) => ({
    p: Math.max(0, Math.min(1, s.pos / 100)),
    r: parseInt(s.color.slice(1, 3), 16) || 0,
    g: parseInt(s.color.slice(3, 5), 16) || 0,
    b: parseInt(s.color.slice(5, 7), 16) || 0,
    a: Math.max(0, Math.min(1, s.alpha / 100)) * 255,
  }));
  const lut = new Uint8ClampedArray(1024 * 4);
  let seg = 0;
  for (let k = 0; k < 1024; k++) {
    const t = g.reverse ? 1 - k / 1023 : k / 1023;
    if (g.reverse) seg = 0;
    while (seg < st.length - 2 && t > st[seg + 1].p) seg++;
    const lo = st[Math.min(seg, st.length - 1)], hi = st[Math.min(seg + 1, st.length - 1)];
    const f = t <= lo.p ? 0 : t >= hi.p || hi.p === lo.p ? 1 : (t - lo.p) / (hi.p - lo.p);
    lut[k * 4] = lo.r + (hi.r - lo.r) * f;
    lut[k * 4 + 1] = lo.g + (hi.g - lo.g) * f;
    lut[k * 4 + 2] = lo.b + (hi.b - lo.b) * f;
    lut[k * 4 + 3] = lo.a + (hi.a - lo.a) * f;
  }
  return lut;
}

/**
 * Gradienty bez odpowiednika w canvasie (diamentowy, spirale) jako wzorek wyliczany piksel po pikselu w obwiedni kształtu
 * (z marginesem, by wygładzony brzeg nie sięgał poza wzorek). Wzory jak w narzędziu Gradient.
 */
function buildPixelFillGradient(c: CanvasRenderingContext2D, g: ShapeGradient, b: { x: number; y: number; w: number; h: number }): CanvasPattern {
  const M = 2;
  const r = Math.min(2, 768 / Math.max(b.w + 2 * M, b.h + 2 * M, 1));
  const pw = Math.max(1, Math.ceil((b.w + 2 * M) * r));
  const ph = Math.max(1, Math.ceil((b.h + 2 * M) * r));
  const cv = document.createElement('canvas');
  cv.width = pw;
  cv.height = ph;
  const cctx = cv.getContext('2d')!;
  const img = cctx.createImageData(pw, ph);
  const d = img.data;
  const lut = fillGradientLut(g);
  const th = (g.angle * Math.PI) / 180;
  const ux = Math.cos(th), uy = Math.sin(th), vx = -uy, vy = ux;
  const hw = b.w / 2, hh = b.h / 2;
  const twoPi = Math.PI * 2;
  // promień: diamentowy dochodzi do najdalszego narożnika, spirala robi mniej więcej jeden obrót na dłuższym boku
  let R = 1;
  if (g.type === 'diamond') {
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) R = Math.max(R, Math.abs(sx * hw * ux + sy * hh * uy) + Math.abs(sx * hw * vx + sy * hh * vy));
  } else {
    R = Math.max(1, Math.max(hw, hh));
  }
  const dir = g.type === 'spiral-right' ? 1 : -1;
  for (let j = 0; j < ph; j++) {
    const py = (j + 0.5) / r - M - hh;
    for (let i = 0; i < pw; i++) {
      const px = (i + 0.5) / r - M - hw;
      let t: number;
      if (g.type === 'diamond') {
        t = (Math.abs(px * ux + py * uy) + Math.abs(px * vx + py * vy)) / R;
      } else {
        let ang = Math.atan2(px * vx + py * vy, px * ux + py * uy);
        if (ang < 0) ang += twoPi;
        t = Math.hypot(px, py) / R + (dir * ang) / twoPi;
        t -= Math.floor(t);
      }
      const k = Math.min(1023, Math.max(0, Math.floor(t * 1023))) * 4;
      const o = (j * pw + i) * 4;
      d[o] = lut[k];
      d[o + 1] = lut[k + 1];
      d[o + 2] = lut[k + 2];
      d[o + 3] = lut[k + 3];
    }
  }
  cctx.putImageData(img, 0, 0);
  const pat = c.createPattern(cv, 'no-repeat')!;
  pat.setTransform(new DOMMatrix([1 / r, 0, 0, 1 / r, b.x - M, b.y - M]));
  return pat;
}

/**
 * Rysuje ścieżkę z obrysem (wyrównanym do środka / wewnątrz / na zewnątrz) i wypełnieniem, z dokładnym podziałem
 * pokrycia brzegu (bez szczelin i podwójnej przezroczystości) albo w trybie 1-bitowym bez wygładzania.
 * `xf` ustawia przekształcenie ścieżki w buforze (po skali rastra), `clip` to prostokąt (w układzie ścieżki) obejmujący bufor.
 */
function renderStrokeFillPath(
  ctx: CanvasRenderingContext2D,
  crop: IsoCrop,
  path: Path2D,
  xf: (c: CanvasRenderingContext2D) => void,
  clip: { x: number; y: number; w: number; h: number },
  settings: StrokeFillSpec
): void {
  const { ox, oy, pw, ph, s } = crop;
  const sw = Math.max(0, settings.strokeWidth);
  const dash = settings.dashStyle && settings.dashStyle !== 'solid' ? getDashArray(settings.dashStyle, sw) : [];
  const xfd = (c: CanvasRenderingContext2D) => {
    xf(c);
    c.setLineDash(dash); // także pusta tablica: zeruje kreskowanie pozostałe w współdzielonym buforze
  };
  const strokeColor = settings.strokeColor;
  const fillColor = settings.fillMode === 'primary' ? settings.strokeColor : settings.fillColor;
  const useTex = settings.fillMode === 'texture' && !!settings.fillTexture && !!settings.gradBounds && !!textureTileReady(settings.fillTexture);
  const useGrad = useTex || (settings.fillMode === 'gradient' && !!settings.fillGradient && !!settings.gradBounds);
  /** Styl wypełnienia: wzór tekstury albo gradient względem obwiedni kształtu */
  const fillPaint = (c: CanvasRenderingContext2D): CanvasGradient | CanvasPattern | string =>
    (useTex && texturePattern(c, settings.fillTexture!, settings.gradBounds!.x, settings.gradBounds!.y)) || buildFillGradient(c, settings.fillGradient!, settings.gradBounds!);
  /** Kolory gradientu dla każdego piksela bufora (RGBA bez premultiplikacji); używane, gdy obrys dzieli pokrycie z wypełnieniem */
  const gradBuf = (): Uint8ClampedArray => {
    const gCtx = getScratch(2, pw, ph).ctx;
    gCtx.scale(s, s);
    xf(gCtx);
    gCtx.fillStyle = fillPaint(gCtx);
    gCtx.fillRect(clip.x, clip.y, clip.w, clip.h);
    return gCtx.getImageData(0, 0, pw, ph).data;
  };

  const joinMap: Record<StrokeCornerJoin, CanvasLineJoin> = {
    miter: 'miter',
    round: 'round',
    bevel: 'bevel',
  };
  const lineJoin = joinMap[settings.strokeCornerJoin] || 'miter';
  const lineCap: CanvasLineCap = settings.lineCap ?? (lineJoin === 'round' ? 'round' : 'butt');

  const isoScratch = getScratch(3, pw, ph, false);
  const isoCanvas = isoScratch.canvas;
  const isoCtx = isoScratch.ctx;
  isoCtx.scale(s, s);

  if (settings.antiAliasing) {
    // ---- Wygładzanie włączone (płynne krawędzie, brak podwójnej przezroczystości, brak szczelin) ----

    if (settings.fillMode === 'none') {
      // 1. Tylko obrys
      if (sw > 0) {
        isoCtx.save();
        isoCtx.imageSmoothingEnabled = true;
        xfd(isoCtx);

        isoCtx.strokeStyle = skColorToRgbaString(strokeColor);
        isoCtx.lineJoin = lineJoin;
        isoCtx.miterLimit = 10;
        isoCtx.lineCap = lineCap;

        if (settings.strokeAlignment === 'inside') {
          isoCtx.save();
          isoCtx.clip(path);
          isoCtx.lineWidth = sw * 2;
          isoCtx.stroke(path);
          isoCtx.restore();
        } else if (settings.strokeAlignment === 'outside') {
          const inverseClip = new Path2D();
          inverseClip.rect(clip.x, clip.y, clip.w, clip.h);
          inverseClip.addPath(path);

          isoCtx.save();
          isoCtx.clip(inverseClip, 'evenodd');
          isoCtx.lineWidth = sw * 2;
          isoCtx.stroke(path);
          isoCtx.restore();
        } else {
          // center
          isoCtx.lineWidth = sw;
          isoCtx.stroke(path);
        }
        isoCtx.restore();
      }
    } else if (sw <= 0) {
      // 2. Tylko wypełnienie (grubość obrysu 0)
      const activeFillColor = settings.fillMode === 'primary' ? strokeColor : fillColor;
      isoCtx.save();
      isoCtx.imageSmoothingEnabled = true;
      xfd(isoCtx);
      isoCtx.fillStyle = useGrad ? fillPaint(isoCtx) : skColorToRgbaString(activeFillColor);
      isoCtx.lineJoin = lineJoin;
      isoCtx.miterLimit = 10;
      isoCtx.lineCap = lineCap;
      isoCtx.fill(path);
      isoCtx.restore();
    } else {
      // 3. Obrys i wypełnienie (kolor główny 'primary' lub dodatkowy 'stroke-and-fill')
      // Precyzyjna dekompozycja subpikselowego pokrycia (coverage partitioning):
      // Gwarantuje idealną, ciągłą granicę bez żadnych szczelin (covF + covS === covTotal)
      // i bez nakładania się przezroczystości (brak niepożądanego podwójnego zaciemnienia przy alpha < 255).
      const activeFillColor = settings.fillMode === 'primary' ? strokeColor : fillColor;

      const tCtx = getScratch(0, pw, ph).ctx;
      tCtx.scale(s, s);
      tCtx.imageSmoothingEnabled = true;
      xfd(tCtx);
      tCtx.fillStyle = '#ffffff';
      tCtx.strokeStyle = '#ffffff';
      tCtx.lineJoin = lineJoin;
      tCtx.lineCap = lineCap;
      tCtx.miterLimit = 10;

      const sCtx = getScratch(1, pw, ph).ctx;
      sCtx.scale(s, s);
      sCtx.imageSmoothingEnabled = true;
      xfd(sCtx);
      sCtx.fillStyle = '#ffffff';
      sCtx.strokeStyle = '#ffffff';
      sCtx.lineJoin = lineJoin;
      sCtx.lineCap = lineCap;
      sCtx.miterLimit = 10;

      if (settings.strokeAlignment === 'inside') {
        tCtx.fill(path);

        sCtx.save();
        sCtx.clip(path);
        sCtx.lineWidth = sw * 2;
        sCtx.stroke(path);
        sCtx.restore();
      } else if (settings.strokeAlignment === 'outside') {
        tCtx.lineWidth = sw * 2;
        tCtx.fill(path);
        tCtx.stroke(path);

        sCtx.fill(path);
      } else {
        // center
        tCtx.lineWidth = sw;
        tCtx.fill(path);
        tCtx.stroke(path);

        sCtx.lineWidth = sw;
        sCtx.stroke(path);
      }

      // Wynik zapisujemy w miejscu w buforze "t" (każdy piksel zależy tylko od własnych wartości t i s),
      // więc nie jest potrzebny osobny ImageData.
      const tImg = tCtx.getImageData(0, 0, pw, ph);
      const tData = tImg.data;
      const sData = sCtx.getImageData(0, 0, pw, ph).data;

      const aNormS = strokeColor.a / 255;
      const aNormF = activeFillColor.a / 255;
      const rS = strokeColor.r;
      const gS = strokeColor.g;
      const bS = strokeColor.b;
      const rF = activeFillColor.r;
      const gF = activeFillColor.g;
      const bF = activeFillColor.b;
      const isOutside = settings.strokeAlignment === 'outside';

      const gBuf = useGrad ? gradBuf() : null;
      if (gBuf) {
        // Wypełnienie gradientowe: kolor wypełnienia z bufora gradientu, podział pokrycia taki sam jak dla koloru jednolitego
        const out = new Uint32Array(tData.buffer, tData.byteOffset, tData.length >> 2);
        for (let p = 0, i = 0; p < out.length; p++, i += 4) {
          const tVal = tData[i + 3];
          if (tVal === 0) {
            out[p] = 0;
            continue;
          }
          const covT = tVal / 255;
          const sc = sData[i + 3] / 255;
          const covF = isOutside ? Math.min(covT, sc) : Math.max(0, covT - Math.min(covT, sc));
          const covS = Math.max(0, covT - covF);
          const aF = covF * (gBuf[i + 3] / 255);
          const aS = covS * aNormS;
          const aTotal = aF + aS;
          if (aTotal > 0.0001) {
            tData[i] = Math.round((aF * gBuf[i] + aS * rS) / aTotal);
            tData[i + 1] = Math.round((aF * gBuf[i + 1] + aS * gS) / aTotal);
            tData[i + 2] = Math.round((aF * gBuf[i + 2] + aS * bS) / aTotal);
            tData[i + 3] = Math.round(aTotal * 255);
          } else {
            out[p] = 0;
          }
        }
        isoCtx.putImageData(tImg, 0, 0);
      } else {
      // Piksele w pełni pokryte wyłącznie wypełnieniem albo wyłącznie obrysem (większość powierzchni) dają dokładnie
      // kolor wypełnienia / obrysu z alfą round(a * 255), więc zapisujemy je jednym słowem 32-bitowym.
      // Piksele brzegowe są liczone pełnym wzorem mieszania.
      const packF = aNormF > 0.0001 ? packRgba(rF, gF, bF, Math.round(aNormF * 255)) : 0;
      const packS = aNormS > 0.0001 ? packRgba(rS, gS, bS, Math.round(aNormS * 255)) : 0;
      const t32 = new Uint32Array(tData.buffer, tData.byteOffset, tData.length >> 2);
      const count = t32.length;

      for (let p = 0, i = 0; p < count; p++, i += 4) {
        const tVal = tData[i + 3];
        if (tVal === 0) {
          t32[p] = 0;
          continue;
        }
        const other = sData[i + 3];
        if (tVal === 255) {
          // dla "outside" kanał s niesie pokrycie wypełnienia, w pozostałych przypadkach pokrycie obrysu
          if (isOutside) {
            if (other === 255) {
              t32[p] = packF;
              continue;
            }
            if (other === 0) {
              t32[p] = packS;
              continue;
            }
          } else {
            if (other === 0) {
              t32[p] = packF;
              continue;
            }
            if (other === 255) {
              t32[p] = packS;
              continue;
            }
          }
        }

        const covT = tVal / 255;
        let covS = 0;
        let covF = 0;

        if (isOutside) {
          covF = Math.min(covT, other / 255);
          covS = Math.max(0, covT - covF);
        } else {
          covS = Math.min(covT, other / 255);
          covF = Math.max(0, covT - covS);
        }

        const aF = covF * aNormF;
        const aS = covS * aNormS;
        const aTotal = aF + aS;

        if (aTotal > 0.0001) {
          tData[i] = Math.round((aF * rF + aS * rS) / aTotal);
          tData[i + 1] = Math.round((aF * gF + aS * gS) / aTotal);
          tData[i + 2] = Math.round((aF * bF + aS * bS) / aTotal);
          tData[i + 3] = Math.round(aTotal * 255);
        } else {
          t32[p] = 0;
        }
      }

      isoCtx.putImageData(tImg, 0, 0);
      }
    }
  } else {
    // ---- Wygładzanie wyłączone: krawędzie 1-bitowe, narożniki miter/round/bevel, bez szczelin ----
    // Renderujemy wypełnienie i obrys na odrębnych buforach z pełną geometrią narożników (lineJoin: miter/round/bevel)
    // i dokładnym wycięciem obszaru obrysu (destination-out z tym samym lineJoin), a następnie dokonujemy
    // 1-bitowej binaryzacji bez nakładania się przezroczystości i bez żadnych szczelin.
    const fCtx = getScratch(5, pw, ph, true).ctx;
    fCtx.scale(s, s);
    fCtx.imageSmoothingEnabled = true;
    xfd(fCtx);
    fCtx.fillStyle = '#ffffff';
    fCtx.lineJoin = lineJoin;
    fCtx.miterLimit = 10;
    fCtx.lineCap = lineCap;

    fCtx.fill(path);

    if (sw > 0) {
      if (settings.strokeAlignment === 'inside') {
        fCtx.save();
        fCtx.globalCompositeOperation = 'destination-out';
        fCtx.lineWidth = sw * 2;
        fCtx.lineJoin = lineJoin;
        fCtx.miterLimit = 10;
        fCtx.lineCap = lineCap;
        fCtx.stroke(path);
        fCtx.restore();
      } else if (settings.strokeAlignment === 'center') {
        fCtx.save();
        fCtx.globalCompositeOperation = 'destination-out';
        fCtx.lineWidth = sw;
        fCtx.lineJoin = lineJoin;
        fCtx.miterLimit = 10;
        fCtx.lineCap = lineCap;
        fCtx.stroke(path);
        fCtx.restore();
      }
    }

    const sCtx = getScratch(6, pw, ph, true).ctx;
    sCtx.scale(s, s);
    sCtx.imageSmoothingEnabled = true;
    xfd(sCtx);
    sCtx.strokeStyle = '#ffffff';
    sCtx.lineJoin = lineJoin;
    sCtx.miterLimit = 10;
    sCtx.lineCap = lineCap;

    if (sw > 0) {
      if (settings.strokeAlignment === 'inside') {
        sCtx.save();
        sCtx.clip(path);
        sCtx.lineWidth = sw * 2;
        sCtx.stroke(path);
        sCtx.restore();
      } else if (settings.strokeAlignment === 'outside') {
        const inverseClip = new Path2D();
        inverseClip.rect(clip.x, clip.y, clip.w, clip.h);
        inverseClip.addPath(path);

        sCtx.save();
        sCtx.clip(inverseClip, 'evenodd');
        sCtx.lineWidth = sw * 2;
        sCtx.stroke(path);
        sCtx.restore();
      } else {
        // center
        sCtx.lineWidth = sw;
        sCtx.stroke(path);
      }
    }

    // Wynik zapisujemy w miejscu w buforze maski wypełnienia: każdy piksel zależy tylko od własnych pokryć f i s
    const fImg = fCtx.getImageData(0, 0, pw, ph);
    const fMaskData = fImg.data;
    const sMaskData = sCtx.getImageData(0, 0, pw, ph).data;
    const out32 = new Uint32Array(fMaskData.buffer, fMaskData.byteOffset, fMaskData.length >> 2);

    const strokePacked = packRgba(strokeColor.r, strokeColor.g, strokeColor.b, strokeColor.a);
    const fillPacked = packRgba(fillColor.r, fillColor.g, fillColor.b, fillColor.a);

    const hasFill = settings.fillMode !== 'none';
    const hasStroke = sw > 0;
    const strokeCutoff = sw <= 1 ? 55 : sw <= 2 ? 80 : 128;
    const fillCutoff = 128;
    const fillIsPrimary = settings.fillMode === 'primary';
    const gBuf = useGrad && hasFill ? gradBuf() : null;
    const fillAt = (i: number) => (gBuf ? packRgba(gBuf[i - 3], gBuf[i - 2], gBuf[i - 1], gBuf[i]) : fillPacked);

    for (let p = 0, i = 3; p < out32.length; p++, i += 4) {
      const fCov = fMaskData[i];
      const sCov = sMaskData[i];
      let res = 0;

      if (!hasFill) {
        // Tylko obrys
        if (sCov >= strokeCutoff) res = strokePacked;
      } else if (!hasStroke) {
        // Tylko wypełnienie
        if (fCov >= fillCutoff) res = fillAt(i);
      } else if (fillIsPrimary) {
        // Zarówno obrys jak i wypełnienie, kolor główny
        if (fCov + sCov >= 128 || sCov >= strokeCutoff) res = strokePacked;
      } else if (fCov + sCov >= 128 || sCov >= strokeCutoff) {
        // stroke-and-fill: obrys w kolorze obrysu, wypełnienie w kolorze wypełnienia
        res = sCov >= fCov ? strokePacked : fillAt(i);
      }
      out32[p] = res;
    }

    isoCtx.putImageData(fImg, 0, 0);
  }

  ctx.save();
  ctx.globalCompositeOperation = getCanvasCompositeOperation(settings.blendMode);
  ctx.imageSmoothingEnabled = settings.antiAliasing;
  ctx.drawImage(isoCanvas, 0, 0, pw, ph, ox, oy, pw / s, ph / s);
  ctx.restore();
}

export function renderVectorShape(
  ctx: CanvasRenderingContext2D,
  center: SKPoint,
  width: number,
  height: number,
  angle: number,
  settings: VectorShapeSettings,
  flipX: boolean = false,
  flipY: boolean = false
): void {
  if (width <= 0 || height <= 0) return;

  const sw = Math.max(0, settings.strokeWidth);
  const hardEdges = !settings.antiAliasing;
  const isAxisAligned = Math.abs(angle) < 0.001;
  if (hardEdges && !settings.noSnap && isAxisAligned) {
    const box = snapShapeBox(center, width, height, sw, settings.strokeAlignment);
    center = box.center;
    width = box.width;
    height = box.height;
  }
  const pad = Math.max(30, sw * 3 + 30);
  const diag = Math.ceil(Math.hypot(width, height) + pad * 2);

  // Precyzyjne wyrównanie do siatki pikseli:
  // originX i originY MUSZĄ być liczbami całkowitymi, aby ctx.drawImage
  // nie powodowało rozmycia subpikselowego (subpixel blur/resampling).
  const originX = Math.floor(center.x - diag / 2);
  const originY = Math.floor(center.y - diag / 2);

  // Okno rastra: rysujemy tylko fragment figury, który mieści się w kafelku / dokumencie
  const crop = computeIsoCrop(ctx, originX, originY, diag, diag);
  if (!crop) return;
  const centerXOnIso = center.x - crop.ox;
  const centerYOnIso = center.y - crop.oy;

  const centerPixelOffset = 0;

  const path = createShapePath(settings.shapeKind, width, height, settings);
  const big = diag * 2;
  renderStrokeFillPath(
    ctx,
    crop,
    path,
    (c) => {
      c.translate(centerXOnIso + centerPixelOffset, centerYOnIso + centerPixelOffset);
      c.rotate(angle);
      c.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    },
    { x: -big, y: -big, w: big * 2, h: big * 2 },
    { ...settings, gradBounds: { x: -width / 2, y: -height / 2, w: width, h: height } }
  );
}
