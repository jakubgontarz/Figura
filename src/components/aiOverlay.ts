/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { AiSelectController } from '../core/AiSelect/AiSelectSession.ts';

/** Trwające przeciąganie narzędzia „Zaznaczenie AI” (współrzędne dokumentu; ekranowe tylko do progu 4 px). */
export interface AiDrag {
  start: { x: number; y: number };
  startScreen: { x: number; y: number };
  cur: { x: number; y: number };
  path: { x: number; y: number }[];
  dragging: boolean;
  neg: boolean;
  ctrl: boolean;
  shift: boolean;
  input: 'click' | 'brush';
}

const POS = '#2ecc71';
const NEG = '#e74c3c';

/**
 * Rysuje na nakładce (układ dokumentu): podgląd obiektu pod kursorem, punkty/ramki/ślady sesji i bieżące przeciąganie.
 * Kontur samego zaznaczenia rysuje program jak dla każdego zaznaczenia (maszerujące mrówki).
 */
export function drawAiOverlay(ctx: CanvasRenderingContext2D, zoom: number, ai: AiSelectController | null, drag: AiDrag | null): void {
  if (!ai) return;
  ctx.save();
  const pm = ai.previewMask;
  if (pm && !drag?.dragging) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(pm.canvas, pm.grid.x, pm.grid.y, pm.grid.w, pm.grid.h);
  }
  const dot = (x: number, y: number, c: string) => {
    ctx.beginPath();
    ctx.arc(x, y, 5 / zoom, 0, Math.PI * 2);
    ctx.fillStyle = c;
    ctx.fill();
    ctx.lineWidth = 1.5 / zoom;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  };
  const trail = (pts: { x: number; y: number }[], c: string) => {
    if (pts.length < 2) return;
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = c;
    ctx.lineWidth = 8 / zoom;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.restore();
  };
  const box = (x0: number, y0: number, x1: number, y1: number) => {
    ctx.save();
    ctx.lineWidth = 1.5 / zoom;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    ctx.setLineDash([5 / zoom, 4 / zoom]);
    ctx.strokeStyle = '#00a2ff';
    ctx.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    ctx.restore();
  };
  for (const g of ai.groups) {
    if (g.kind === 'box' && g.box) box(g.box.x0, g.box.y0, g.box.x1, g.box.y1);
    else if (g.kind === 'stroke') {
      trail(g.points, g.points[0]?.label === 1 ? POS : NEG);
      for (const p of g.points) dot(p.x, p.y, p.label === 1 ? POS : NEG);
    } else for (const p of g.points) dot(p.x, p.y, p.label === 1 ? POS : NEG);
  }
  if (drag?.dragging) {
    if (drag.input === 'brush') trail(drag.path, drag.neg ? NEG : POS);
    else box(drag.start.x, drag.start.y, drag.cur.x, drag.cur.y);
  }
  ctx.restore();
}
