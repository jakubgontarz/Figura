/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Warstwa tekstowa Photoshopa -> obiekt tekstowy Figury (edytowalny).
 *
 * Figura ma jeden kolor tekstu na obiekt, bez tekstu wypaczonego, pionowego i wzdłuż ścieżki, więc takie warstwy zwracają
 * `null` i wołający zostawia piksele zapisane w pliku PSD (wygląd identyczny, tylko bez edycji tekstu).
 */

import type { Layer as PsdLayer, TextStyle } from 'ag-psd';
import type { TextCharStyle, TextToolSettings, TextAlign } from './types.ts';
import { RichText, TextRun, getTextLayoutOptions, layoutText } from './TextEngine.ts';
import { VecText, newVectorId } from './VectorObjects.ts';
import { colorToHex } from './PsdColor.ts';
import { isFontAvailable } from './FontCatalog.ts';
import { PenNode, bezierPoint, penCurveBounds, penSegments } from './PenPath.ts';

/**
 * Nazwa PostScript fontu z pliku PSD (np. „Arial-BoldMT”, „SegoeUI-Semibold”, „MyriadPro-Regular”) -> rodzina zainstalowana
 * w tym komputerze oraz pogrubienie / pochylenie. Próbuje kilku zapisów rodziny (ze spacjami, bez, z nazwą odmiany) i bierze
 * pierwszy zainstalowany; gdy żadnego nie ma, zostaje zapis ze spacjami (nazwa zachowana w pliku, czcionka zastępcza).
 */
export function psdFontToFamily(psName: string): { family: string; bold: boolean; italic: boolean } {
  const dash = psName.indexOf('-');
  const famRaw = dash >= 0 ? psName.slice(0, dash) : psName;
  const styleRaw = dash >= 0 ? psName.slice(dash + 1) : '';
  const stripped = famRaw.replace(/(PSMT|MT|PS)$/, '');
  const spaced = stripped.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2').trim();
  let bold = /bold|black|heavy/i.test(styleRaw) || /bold$/i.test(famRaw);
  let italic = /italic|oblique/i.test(styleRaw) || /italic|oblique/i.test(famRaw);
  const extra = styleRaw
    .replace(/bold|italic|oblique|regular|roman|normal|book/gi, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
  const cands: string[] = [];
  if (extra) {
    cands.push(`${spaced} ${extra}`, `${stripped} ${extra}`);
    if (/black|heavy/i.test(styleRaw)) bold = false; // „Arial Black” to osobna rodzina
  }
  cands.push(spaced, stripped, famRaw, psName);
  for (const c of cands) {
    if (c && isFontAvailable(c)) {
      const usedExtra = !!extra && c.endsWith(extra);
      return { family: c, bold: usedExtra && /black|heavy/i.test(styleRaw) ? false : bold, italic };
    }
  }
  return { family: spaced || psName, bold, italic };
}

const ALIGN: Record<string, TextAlign> = { left: 'left', right: 'right', center: 'center', 'justify-left': 'justify', 'justify-right': 'justify', 'justify-center': 'justify', 'justify-all': 'justify' };

export function psdTextToVector(L: PsdLayer, _docW: number, _docH: number, notes: Set<string>): VecText | null {
  const t = L.text;
  if (!t || !t.text) return null;
  const name = L.name || 'Tekst';
  const raster = (why: string) => {
    notes.add(`Tekst „${name}”: ${why} – zostawiono piksele (bez edycji tekstu)`);
    return null;
  };
  if (t.warp && t.warp.style && t.warp.style !== 'none') return raster('tekst wypaczony');
  const pathCtl = t.textPath?.data?.type === 2 ? t.textPath.bezierCurve?.controlPoints : undefined;
  const onPath = !!pathCtl && pathCtl.length >= 8;
  if (!onPath && (t.textPath?.data?.type === 2 || (t.textOnPath?.type && t.textOnPath.type !== 'TxLr'))) return raster('tekst wzdłuż ścieżki (brak danych ścieżki)');
  if (t.orientation === 'vertical') return raster('tekst pionowy');

  const base: TextStyle = t.style ?? {};
  const tr = t.transform ?? [1, 0, 0, 1, 0, 0];
  const sx = Math.hypot(tr[0], tr[1]) || 1;
  const sy = Math.hypot(tr[2], tr[3]) || 1;
  const angle = Math.atan2(tr[1], tr[0]);

  // znaki: akapit = \r, wymuszony łamacz wiersza = \u0003
  const raw = t.text;
  const text = raw.replace(/\r\n|\r/g, '\n').replace(/\u0003/g, '\n');
  const runsSrc: { len: number; st: TextStyle }[] = [];
  let used = 0;
  for (const r of t.styleRuns ?? []) {
    if (r.length <= 0) continue;
    runsSrc.push({ len: r.length, st: { ...base, ...r.style } });
    used += r.length;
  }
  if (used < raw.length) runsSrc.push({ len: raw.length - used, st: base });

  const runs: TextRun[] = [];
  const colors = new Set<string>();
  let pos = 0;
  let firstColor = colorToHex(base.fillColor ?? { r: 0, g: 0, b: 0 });
  let sizeSum = 0;
  let sizeN = 0;
  for (const { len, st } of runsSrc) {
    let seg = raw.slice(pos, pos + len);
    pos += len;
    if (!seg) continue;
    seg = seg.replace(/\r\n|\r/g, '\n').replace(/\u0003/g, '\n');
    if ((st.fontCaps ?? 0) > 0) seg = seg.toUpperCase();
    const f = psdFontToFamily(st.font?.name ?? base.font?.name ?? 'Arial');
    const size = Math.max(1, (st.fontSize ?? base.fontSize ?? 12) * sy);
    const style: TextCharStyle = {
      fontFamily: f.family,
      fontSize: Math.round(size * 100) / 100,
      bold: f.bold || !!st.fauxBold,
      italic: f.italic || !!st.fauxItalic,
      underline: !!st.underline,
      script: st.fontBaseline === 1 ? 'super' : st.fontBaseline === 2 ? 'sub' : 'normal',
    };
    if (seg.trim()) {
      const c = colorToHex(st.fillColor ?? base.fillColor ?? { r: 0, g: 0, b: 0 });
      if (!colors.size) firstColor = c;
      colors.add(c);
    }
    sizeSum += size * seg.length;
    sizeN += seg.length;
    runs.push({ text: seg, style });
  }
  if (!runs.length) return null;
  if (colors.size > 1) return raster('wiele kolorów w jednym tekście');
  if (base.strokeFlag && (base.outlineWidth ?? 0) > 0) return raster('tekst z konturem');

  // zlewamy sąsiednie fragmenty o tym samym stylu
  const merged: TextRun[] = [];
  for (const r of runs) {
    const p = merged[merged.length - 1];
    if (p && JSON.stringify(p.style) === JSON.stringify(r.style)) p.text += r.text;
    else merged.push({ text: r.text, style: { ...r.style } });
  }

  const avgSize = sizeN ? sizeSum / sizeN : runs[0].style.fontSize;
  const fb = { ...merged[0].style };
  const para = t.paragraphStyle ?? {};
  const align: TextAlign = ALIGN[para.justification ?? 'left'] ?? 'left';
  const rgb = hexToRgb(firstColor);

  const settings: TextToolSettings = {
    ...fb,
    align,
    lineSpacing: 100,
    letterSpacing: Math.round(((base.tracking ?? 0) / 1000) * avgSize * 100) / 100,
    padding: 0,
    antiAliasing: t.antiAlias !== 'none',
    fillMode: 'primary',
    strokeWidth: 0,
    strokeColor: { r: rgb.r, g: rgb.g, b: rgb.b, a: 255 },
    fillColor: { r: 255, g: 255, b: 255, a: 255 },
    blendMode: 'SrcOver',
  };

  const rt = new RichText();
  rt.runs = merged.map((r) => ({ text: r.text, style: { ...r.style } }));

  // interlinia: odstęp wierszy z pliku (automatyczny = 120% rozmiaru) względem naturalnej wysokości wiersza w Figurze
  const probe = layoutText(rt, 1e6, getTextLayoutOptions(settings, fb));
  const natural = Math.max(1, probe.lines[0]?.height ?? avgSize * 1.2);
  const autoLead = base.autoLeading !== false && !base.leading;
  const leadPx = autoLead ? avgSize * (para.autoLeading ?? 1.2) : (base.leading ?? avgSize * 1.2) * sy;
  if (probe.lines.length > 1) settings.lineSpacing = Math.max(50, Math.min(300, Math.round((leadPx / natural) * 100)));

  if (onPath) {
    // tekst wzdłuż ścieżki: segmenty Beziera (8 liczb: początek, 2 uchwyty, koniec) w układzie ramki -> dokument
    const fm = t.textPath?.data?.frameMatrix ?? [1, 0, 0, 1, 0, 0];
    const apply = (px: number, py: number) => {
      const fx = fm[0] * px + fm[2] * py + fm[4];
      const fy = fm[1] * px + fm[3] * py + fm[5];
      return { x: tr[0] * fx + tr[2] * fy + tr[4], y: tr[1] * fx + tr[3] * fy + tr[5] };
    };
    const nodes: PenNode[] = [];
    for (let k = 0; k + 7 < pathCtl!.length; k += 8) {
      const a = apply(pathCtl![k], pathCtl![k + 1]);
      const c1 = apply(pathCtl![k + 2], pathCtl![k + 3]);
      const c2 = apply(pathCtl![k + 4], pathCtl![k + 5]);
      const b = apply(pathCtl![k + 6], pathCtl![k + 7]);
      if (!nodes.length) nodes.push({ x: a.x, y: a.y, hin: null, hout: null });
      const last = nodes[nodes.length - 1];
      if (Math.hypot(last.x - a.x, last.y - a.y) > 0.01) nodes.push({ x: a.x, y: a.y, hin: null, hout: null });
      const from = nodes[nodes.length - 1];
      from.hout = Math.hypot(c1.x - from.x, c1.y - from.y) < 0.01 ? null : c1;
      nodes.push({ x: b.x, y: b.y, hin: Math.hypot(c2.x - b.x, c2.y - b.y) < 0.01 ? null : c2, hout: null });
    }
    if (nodes.length < 2) return raster('tekst wzdłuż ścieżki (pusta ścieżka)');
    let len = 0;
    for (const sg of penSegments(nodes, false)) {
      const n = 24;
      let prev = sg.a;
      for (let q = 1; q <= n; q++) {
        const pt = bezierPoint(sg, q / n);
        len += Math.hypot(pt.x - prev.x, pt.y - prev.y);
        prev = pt;
      }
    }
    const tr0 = t.textPath?.data?.textRange?.[0] ?? 0;
    const shift = (base.baselineShift ?? 0) * sy;
    const bb = penCurveBounds(nodes, false) ?? { x0: nodes[0].x, y0: nodes[0].y, x1: nodes[0].x + 1, y1: nodes[0].y + 1 };
    const oneLine = merged.map((r) => ({ text: r.text.replace(/\n/g, ' '), style: { ...r.style } }));
    const ptsettings: TextToolSettings = { ...settings, align: align === 'justify' ? 'left' : align, lineSpacing: 100 };
    return {
      id: newVectorId(), name: null, visible: true, kind: 'text',
      center: { x: (bb.x0 + bb.x1) / 2, y: (bb.y0 + bb.y1) / 2 },
      width: Math.max(1, bb.x1 - bb.x0), height: Math.max(1, bb.y1 - bb.y0), angle: 0, autoHeight: true,
      runs: oneLine, settings: ptsettings, fallback: fb,
      path: { nodes, closed: false, offset: Math.round(tr0 * len * 100) / 100, gap: Math.round(shift * 100) / 100 },
    };
  }

  const tx = tr[4];
  const ty = tr[5];
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const toDoc = (lx: number, ly: number) => ({ x: tx + lx * cos - ly * sin, y: ty + lx * sin + ly * cos });

  let width: number;
  let height: number;
  let autoHeight: boolean;
  let left: number; // lewa krawędź ramki względem początku (układ obrócony)
  let top: number;
  if (t.shapeType === 'box' && t.boxBounds && t.boxBounds.length >= 4) {
    const [bl, bt, br, bb] = t.boxBounds;
    width = Math.max(1, (br - bl) * sx);
    height = Math.max(1, (bb - bt) * sy);
    left = bl * sx;
    top = bt * sy;
    autoHeight = false;
  } else {
    let maxW = 0;
    for (const ln of probe.lines) maxW = Math.max(maxW, ln.contentWidth);
    width = Math.ceil(maxW * 1.12 + 8);
    const lay = layoutText(rt, width, getTextLayoutOptions(settings, fb));
    height = Math.max(1, lay.height);
    // punkt tekstu: początek jest na linii bazowej pierwszego wiersza, a poziomo zależy od wyrównania
    left = align === 'center' ? -width / 2 : align === 'right' ? -width : 0;
    top = -(lay.lines[0]?.baseline ?? avgSize);
    autoHeight = true;
  }
  const c = toDoc(left + width / 2, top + height / 2);
  return {
    id: newVectorId(),
    name: null,
    visible: true,
    kind: 'text',
    center: { x: c.x, y: c.y },
    width,
    height,
    angle,
    autoHeight,
    runs: merged,
    settings,
    fallback: fb,
  };
}

function hexToRgb(h: string): { r: number; g: number; b: number } {
  const n = parseInt(h.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
