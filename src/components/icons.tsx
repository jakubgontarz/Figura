/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  FileInput, FilePlus, FolderOpen, Save, SaveAll, Download, Printer, Settings, X, XCircle, Clipboard, ClipboardPaste, Copy, Scissors, Undo2, Redo2, History, Trash2, Eraser, PaintBucket, BoxSelect, Maximize, ZoomIn, ZoomOut, Magnet, Grid3x3, Ruler, Sparkles, Hash, FlipHorizontal, FlipVertical, RotateCw, RotateCcw, RefreshCw, Crop, Scaling, Expand, FolderPlus, Layers, ArrowUp, ArrowDown, Eye, EyeOff, Lock, Link2, Drama, Filter, SlidersHorizontal, Wand2, Split, PenTool, Contrast, SquareDashed, FileText, Clock, Files, Droplets, Blend, Pencil, Frame, ScanLine, LayerArrowDown, BoxesLinked, RulerDimensionLine, LogOut, Square, SquareRoundCorner, Circle, Triangle, Star, Hexagon, Replace, SquarePlus, SquareMinus, Combine, Move, RectangleHorizontal, Sun, Focus, ArrowBigRight, Heart, Diamond, Hand, Crosshair, MousePointer2, Pin,
} from 'lucide-react';

// ==== Ikony pozycji menu ====
type Icon = React.ComponentType<{ size?: number; className?: string }>;

/** Reguły: wzorzec etykiety pozycji menu → ikona (pierwsza pasująca). Pozycje bez reguły zostają bez ikony. */
const RULES: [RegExp, Icon][] = [
  [/^Nowy ze schowka/, ClipboardPaste],
  [/^Nowy/, FilePlus],
  [/^Otwórz/, FolderOpen],
  [/^Importuj/, FileInput],
  [/^Paint\.NET/, Layers],
  [/^Najnowsze/, Clock],
  [/^Zapisz wszystkie/, SaveAll],
  [/^Zapisz zaznaczenie/, BoxSelect],
  [/^Zapisz/, Save],
  [/^Eksportuj/, Download],
  [/^Drukuj/, Printer],
  [/^Zamknij wszystkie/, XCircle],
  [/^Zamknij/, X],
  [/^Ustawienia/, Settings],
  [/^Właściwości dokumentu/, FileText],
  [/^Cofnij/, Undo2],
  [/^Ponów/, Redo2],
  [/^Historia operacji/, History],
  [/^Początek historii/, History],
  [/^Wytnij/, Scissors],
  [/^Kopiuj spłaszczone/, Files],
  [/^Kopiuj/, Copy],
  [/^Wklej do nowej warstwy/, ClipboardPaste],
  [/^Wklej/, Clipboard],
  [/^Wyczyść/, Eraser],
  [/^Wypełnij/, PaintBucket],
  [/^Zaznacz wszystko/, SquareDashed],
  [/^Odznacz/, BoxSelect],
  [/^Odwróć zaznaczenie/, Contrast],
  [/^Rozszerz\/zmniejsz/, Expand],
  [/^Wczytaj zaznaczenie/, FolderOpen],
  [/^Powiększ/, ZoomIn],
  [/^Zmniejsz$/, ZoomOut],
  [/^Dopasuj do/, Maximize],
  [/^Rozmiar rzeczywisty/, ScanLine],
  [/^Linijka/, Ruler],
  [/^Siatka/, Grid3x3],
  [/^Prowadnice/, Hash],
  [/^Przyciąganie/, Magnet],
  [/^Pokazuj efekty/, Sparkles],
  [/^Jednostka/, RulerDimensionLine],
  [/^Wyjdź/, LogOut],
  [/^Odbij w poziomie/, FlipHorizontal],
  [/^Odbij w pionie/, FlipVertical],
  [/^Obróć w prawo/, RotateCw],
  [/^Obróć w lewo/, RotateCcw],
  [/^Obróć o 180/, RefreshCw],
  [/^Przytnij/, Crop],
  [/^Rozmiar płótna/, Frame],
  [/^Zmień rozmiar/, Scaling],
  [/^Dodaj warstwę rastrową/, FilePlus],
  [/^Dodaj warstwę wektorową/, PenTool],
  [/^Dodaj grupę/, FolderPlus],
  [/^Dodaj maskę/, Drama],
  [/^Dodaj filtr/, Filter],
  [/^Dodaj korekcję/, SlidersHorizontal],
  [/^Dodaj stylizacje/, Sparkles],
  [/^Usuń/, Trash2],
  [/^Duplikuj/, Copy],
  [/^Spłaszcz w dół/, LayerArrowDown],
  [/^Spłaszcz/, Layers],
  [/^(Pokaż|Ukryj) (warstwę|grupę|korekcję)/, Eye],
  [/^(Zablokuj|Odblokuj) (warstwę|grupę|korekcję)/, Lock],
  [/^Przesuń w górę/, ArrowUp],
  [/^Przesuń w dół/, ArrowDown],
  [/^Tryb mieszania/, Blend],
  [/^Krycie/, Droplets],
  [/^Stwórz maskę/, Drama],
  [/^Wypiecz maskę/, Split],
  [/^Wypiecz efekty/, Wand2],
  [/^Rasteryzuj/, BoxesLinked],
  [/^Edytuj (warstwę|maskę)/, Pencil],
  [/^Pokaż (warstwę|maskę)/, Eye],
  [/^(Wyłącz|Włącz) maskę/, EyeOff],
  [/^(Zablokuj|Odblokuj) maskę/, Link2],
  [/^Przekształć|^Rasteryzuj maskę/, BoxesLinked],
];

export function iconForLabel(label: string): Icon | undefined {
  for (const [re, ic] of RULES) if (re.test(label)) return ic;
  return undefined;
}

/** Ikona pozycji (14 px) w stałej kolumnie, żeby nazwy w całej liście zaczynały się w tym samym miejscu. */
export const MenuIcon: React.FC<{ label: string; reserve: boolean; checked?: boolean }> = ({ label, reserve, checked }) => {
  const I = iconForLabel(label);
  if (!reserve && checked === undefined) return null;
  // pozycja przełącznika: włączona ma ikonę na tle w kolorze akcentu, a bez ikony — znacznik ✓
  const mark = checked !== undefined && !I ? (checked ? '✓' : '') : null;
  return (
    <span
      data-checked={checked === undefined ? undefined : String(checked)}
      className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-sm ${checked ? 'bg-[color:var(--h-094771,#094771)] ring-1 ring-[color:var(--h-007acc,#007acc)] text-white' : ''}`}
    >
      {I ? <I size={14} /> : mark}
    </span>
  );
};

// ==== Ikony pozycji list rozsuwanych ====
/** Ikony pozycji list rozsuwanych (kształty, narożniki, kreskowanie, końce linii, wypełnienie itd.), wg wartości opcji. */
type Icons = Record<string, React.ReactNode>;

const S = 13;
const wide = (children: React.ReactNode, extra: React.SVGProps<SVGSVGElement> = {}) => (
  <svg width="18" height="12" viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" {...extra}>
    {children}
  </svg>
);
const sq = (children: React.ReactNode) => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    {children}
  </svg>
);

export const SHAPE_ICONS: Icons = {
  rect: <Square size={S} />,
  'round-rect': <SquareRoundCorner size={S} />,
  ellipse: <Circle size={S} />,
  triangle: <Triangle size={S} />,
  star: <Star size={S} />,
  polygon: <Hexagon size={S} />,
  arrow: <ArrowBigRight size={S} />,
  heart: <Heart size={S} />,
  diamond: <Diamond size={S} />,
};

/** Wypełnienie: tylko obrys / kolor główny / kolor dodatkowy (także „Brak”, „Główny”, „Dodatkowy” krzywej) */
export const FILL_ICONS: Icons = {
  none: sq(<rect x="2" y="2" width="10" height="10" rx="1" />),
  primary: sq(<rect x="2" y="2" width="10" height="10" rx="1" fill="currentColor" />),
  secondary: sq(<rect x="2" y="2" width="10" height="10" rx="1" fill="currentColor" fillOpacity="0.45" />),
  'stroke-and-fill': sq(<rect x="2" y="2" width="10" height="10" rx="1" fill="currentColor" fillOpacity="0.45" />),
  texture: sq(
    <>
      <rect x="2" y="2" width="10" height="10" rx="1" />
      <path d="M2 8 8 2M2 12 12 2M6 12 12 6" strokeWidth="1" />
    </>
  ),
  gradient: sq(
    <>
      <defs>
        <linearGradient id="fill-ico-grad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.1" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="10" height="10" rx="1" fill="url(#fill-ico-grad)" />
    </>
  ),
};

export const JOIN_ICONS: Icons = {
  miter: wide(<polyline points="3,10 9,2 15,10" strokeWidth="3.2" strokeLinejoin="miter" strokeLinecap="butt" />),
  round: wide(<polyline points="3,10 9,2 15,10" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="butt" />),
  bevel: wide(<polyline points="3,10 9,2 15,10" strokeWidth="3.2" strokeLinejoin="bevel" strokeLinecap="butt" />),
};

/** Obrys względem krawędzi kształtu */
export const STROKE_ALIGN_ICONS: Icons = {
  center: sq(<rect x="2.5" y="2.5" width="9" height="9" strokeWidth="3" />),
  inside: sq(<><rect x="1" y="1" width="12" height="12" strokeWidth="0.8" strokeOpacity="0.55" /><rect x="3.5" y="3.5" width="7" height="7" strokeWidth="2.6" /></>),
  outside: sq(<><rect x="3.5" y="3.5" width="7" height="7" strokeWidth="0.8" strokeOpacity="0.55" /><rect x="1.5" y="1.5" width="11" height="11" strokeWidth="2.6" /></>),
};

const dashLine = (dash?: string, cap: 'butt' | 'round' = 'butt') =>
  wide(<line x1="1" y1="6" x2="17" y2="6" strokeWidth="2" strokeDasharray={dash} strokeLinecap={cap} />);
export const DASH_ICONS: Icons = {
  solid: dashLine(),
  dashed: dashLine('4 2.5'),
  dotted: dashLine('0.1 3.2', 'round'),
  'dash-dot': dashLine('5 2.2 0.1 2.2', 'round'),
  'long-dash': dashLine('8 3'),
};

/** Końce linii; ikona rysowana dla końca z prawej, a dla „Początek” odbijana w poziomie */
const endIcons = (flip: boolean): Icons => {
  const f = (n: React.ReactNode) => (flip ? <span style={{ display: 'inline-flex', transform: 'scaleX(-1)' }}>{n}</span> : n);
  return {
    none: f(wide(<line x1="1" y1="6" x2="17" y2="6" strokeWidth="2" strokeLinecap="butt" />)),
    'cap-round': f(wide(<line x1="1" y1="6" x2="16" y2="6" strokeWidth="3.4" strokeLinecap="round" />)),
    arrow: f(wide(<><line x1="1" y1="6" x2="16" y2="6" strokeWidth="1.8" /><polyline points="11,1.5 16.5,6 11,10.5" strokeWidth="1.8" /></>)),
    'stealth-arrow': f(wide(<><line x1="1" y1="6" x2="11" y2="6" strokeWidth="1.8" /><polygon points="9,1.5 17,6 9,10.5 11.5,6" fill="currentColor" strokeWidth="0.8" /></>)),
    circle: f(wide(<><line x1="1" y1="6" x2="11" y2="6" strokeWidth="1.8" /><circle cx="13" cy="6" r="3.4" fill="currentColor" strokeWidth="0.6" /></>)),
    diamond: f(wide(<><line x1="1" y1="6" x2="10" y2="6" strokeWidth="1.8" /><polygon points="9.5,6 13,2 16.5,6 13,10" fill="currentColor" strokeWidth="0.6" /></>)),
    square: f(wide(<><line x1="1" y1="6" x2="11" y2="6" strokeWidth="1.8" /><rect x="10" y="2.5" width="6.5" height="7" fill="currentColor" strokeWidth="0.6" /></>)),
  };
};
export const START_MARKER_ICONS = endIcons(true);
export const END_MARKER_ICONS = endIcons(false);

export const SELECTION_MODE_ICONS: Icons = {
  replace: <Replace size={S} />,
  add: <SquarePlus size={S} />,
  subtract: <SquareMinus size={S} />,
  intersect: <Combine size={S} />,
  invert: <Contrast size={S} />,
};

export const SELECTION_SIZE_ICONS: Icons = {
  normal: <Move size={S} />,
  'fixed-ratio': <RectangleHorizontal size={S} />,
  'fixed-size': <Ruler size={S} />,
};

export const CORRECTION_BRUSH_ICONS: Icons = {
  'dodge-burn': <Sun size={S} />,
  'blur-sharpen': <Focus size={S} />,
  'saturate-desaturate': <Droplets size={S} />,
};

const swatch = (bg: string, extra: React.CSSProperties = {}) => (
  <span style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 2, border: '1px solid var(--h-555555,#555555)', background: bg, ...extra }} />
);
const G = 'var(--t-white,#fff)';
/** Kształty gradientu jako miniatury z CSS */
export const GRADIENT_ICONS: Icons = {
  linear: swatch(`linear-gradient(90deg, #000, ${G})`),
  radial: swatch(`radial-gradient(circle, ${G}, #000)`),
  reflected: swatch(`linear-gradient(90deg, #000, ${G}, #000)`),
  diamond: swatch(`radial-gradient(circle, ${G}, #000)`, { clipPath: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)', border: 'none' }),
  conic: swatch(`conic-gradient(#000, ${G}, #000)`, { borderRadius: '50%' }),
  'spiral-left': swatch(`repeating-conic-gradient(from 0deg, #000, ${G} 25%, #000 50%)`, { borderRadius: '50%' }),
  'spiral-right': swatch(`repeating-conic-gradient(from 90deg, ${G}, #000 25%, ${G} 50%)`, { borderRadius: '50%' }),
};

export const DEFORM_ICONS: Icons = {
  'expand-shrink': <Expand size={S} />,
  smudge: <Hand size={S} />,
  twirl: <RotateCw size={S} />,
};
export const STAMP_SOURCE_ICONS: Icons = {
  relative: <Crosshair size={S} />,
  selected: <MousePointer2 size={S} />,
  fixed: <Pin size={S} />,
};
