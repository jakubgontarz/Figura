/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Correction } from './Corrections.ts';

export interface SKPoint {
  x: number;
  y: number;
}

export interface SKRectI {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface SKColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
  a: number; // 0..255
}

export type SKBlendMode =
  | 'SrcOver'     // Normalny
  | 'Multiply'    // Mnożenie
  | 'Screen'      // Ekran
  | 'Overlay'     // Nakładka
  | 'Darken'      // Ciemniej
  | 'Lighten'     // Jaśniej
  | 'ColorDodge'  // Rozjaśnianie koloru
  | 'ColorBurn'   // Ściemnianie koloru
  | 'HardLight'   // Ostre światło
  | 'SoftLight'   // Łagodne światło
  | 'Difference'  // Różnica
  | 'Exclusion'   // Wykluczenie
  | 'Hue'         // Odcień (barwa źródła, nasycenie i jasność tła)
  | 'Saturation'  // Nasycenie
  | 'Color'       // Kolor (barwa i nasycenie źródła, jasność tła)
  | 'Luminosity'  // Luminancja (jasność źródła, kolor tła)
  | 'Clear'       // Czyszczenie / Gumka
  | 'PassThrough'; // Przepuszczanie (tylko grupy): warstwy grupy mieszają się z tym, co jest pod grupą

export interface BlendModeInfo {
  id: SKBlendMode;
  namePl: string;
  canvasCompositeOp: GlobalCompositeOperation;
  csharpEnum: string;
}

export const BLEND_MODES: BlendModeInfo[] = [
  { id: 'SrcOver', namePl: 'Normalny', canvasCompositeOp: 'source-over', csharpEnum: 'SKBlendMode.SrcOver' },
  { id: 'Multiply', namePl: 'Mnożenie', canvasCompositeOp: 'multiply', csharpEnum: 'SKBlendMode.Multiply' },
  { id: 'Screen', namePl: 'Ekran', canvasCompositeOp: 'screen', csharpEnum: 'SKBlendMode.Screen' },
  { id: 'Overlay', namePl: 'Nakładka', canvasCompositeOp: 'overlay', csharpEnum: 'SKBlendMode.Overlay' },
  { id: 'Darken', namePl: 'Ciemniej', canvasCompositeOp: 'darken', csharpEnum: 'SKBlendMode.Darken' },
  { id: 'Lighten', namePl: 'Jaśniej', canvasCompositeOp: 'lighten', csharpEnum: 'SKBlendMode.Lighten' },
  { id: 'ColorDodge', namePl: 'Rozjaśnianie koloru', canvasCompositeOp: 'color-dodge', csharpEnum: 'SKBlendMode.ColorDodge' },
  { id: 'ColorBurn', namePl: 'Ściemnianie koloru', canvasCompositeOp: 'color-burn', csharpEnum: 'SKBlendMode.ColorBurn' },
  { id: 'HardLight', namePl: 'Ostre światło', canvasCompositeOp: 'hard-light', csharpEnum: 'SKBlendMode.HardLight' },
  { id: 'SoftLight', namePl: 'Łagodne światło', canvasCompositeOp: 'soft-light', csharpEnum: 'SKBlendMode.SoftLight' },
  { id: 'Difference', namePl: 'Różnica', canvasCompositeOp: 'difference', csharpEnum: 'SKBlendMode.Difference' },
  { id: 'Exclusion', namePl: 'Wykluczenie', canvasCompositeOp: 'exclusion', csharpEnum: 'SKBlendMode.Exclusion' },
  { id: 'Hue', namePl: 'Odcień', canvasCompositeOp: 'hue', csharpEnum: 'SKBlendMode.Hue' },
  { id: 'Saturation', namePl: 'Nasycenie', canvasCompositeOp: 'saturation', csharpEnum: 'SKBlendMode.Saturation' },
  { id: 'Color', namePl: 'Kolor', canvasCompositeOp: 'color', csharpEnum: 'SKBlendMode.Color' },
  { id: 'Luminosity', namePl: 'Luminancja', canvasCompositeOp: 'luminosity', csharpEnum: 'SKBlendMode.Luminosity' },
];

/**
 * Operacja składania pociągnięcia pędzla na warstwę. Przy blokadzie przezroczystości zwykłe mieszanie rysuje tylko
 * tam, gdzie warstwa już ma piksele (`source-atop`); inne tryby mieszania są poprawiane po złożeniu (patrz BrushEngine).
 */
export function brushCompositeOperation(blendMode: SKBlendMode, lockAlpha?: boolean): GlobalCompositeOperation {
  return lockAlpha && blendMode === 'SrcOver' ? 'source-atop' : getCanvasCompositeOperation(blendMode);
}

export function getCanvasCompositeOperation(blendMode: SKBlendMode): GlobalCompositeOperation {
  switch (blendMode) {
    case 'Clear':
      return 'destination-out';
    case 'Multiply':
      return 'multiply';
    case 'Screen':
      return 'screen';
    case 'Overlay':
      return 'overlay';
    case 'Darken':
      return 'darken';
    case 'Lighten':
      return 'lighten';
    case 'ColorDodge':
      return 'color-dodge';
    case 'ColorBurn':
      return 'color-burn';
    case 'HardLight':
      return 'hard-light';
    case 'SoftLight':
      return 'soft-light';
    case 'Difference':
      return 'difference';
    case 'Exclusion':
      return 'exclusion';
    case 'Hue':
      return 'hue';
    case 'Saturation':
      return 'saturation';
    case 'Color':
      return 'color';
    case 'Luminosity':
      return 'luminosity';
    case 'SrcOver':
    default:
      return 'source-over';
  }
}

export function skColorToRgbaString(c: SKColor): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${(c.a / 255).toFixed(3)})`;
}

export function skColorToHex(c: SKColor): string {
  const r = c.r.toString(16).padStart(2, '0').toUpperCase();
  const g = c.g.toString(16).padStart(2, '0').toUpperCase();
  const b = c.b.toString(16).padStart(2, '0').toUpperCase();
  return `#${r}${g}${b}`;
}

export function hexToSkColor(hex: string, alpha: number = 255): SKColor {
  let clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    clean = clean.split('').map(ch => ch + ch).join('');
  }
  const num = parseInt(clean, 16);
  if (isNaN(num) || clean.length !== 6) {
    return { r: 0, g: 0, b: 0, a: alpha };
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
    a: Math.max(0, Math.min(255, Math.round(alpha)))
  };
}

/** Kształt końcówki pędzla: pięć kształtów geometrycznych i trzy proceduralne faktury (włosie, kreda, rozprysk). */
export type BrushShape = 'round' | 'square' | 'diamond' | 'triangle' | 'star' | 'bristle' | 'chalk' | 'splatter';
/** Kąt końcówki: stały (wybrany), podążający za kierunkiem ruchu albo losowy dla każdej odbitki. */
export type BrushAngleMode = 'fixed' | 'follow' | 'random';
/** Źródło dynamiki: skąd bierze się wartość 0..1 sterująca parametrem pędzla. */
export type DynSource = 'none' | 'pressure' | 'speed' | 'tilt' | 'fade' | 'random';
/** Przypisanie źródła do parametru: wynik to mnożnik od `min` do `max` (w % wartości bazowej; min może być większe od max). */
export interface DynMap {
  src: DynSource;
  min: number; // 0..100 %
  max: number; // 0..100 %
}

/** Wybór pieczątki: konkretny numer, kolejne po kolei (cyklicznie) albo losowa. */
export type StampMode = 'index' | 'sequence' | 'random';
/** Kolor pieczątki: oryginalny; kolor pędzla z kształtem z przezroczystości; kolor pędzla z kształtem z ciemnych miejsc (szarości). */
export type StampColor = 'original' | 'alpha' | 'dark';
/** Odwołanie pędzla do zestawu pieczątek z biblioteki (`core/StampLibrary.ts`; same bitmapy nie są częścią presetu). */
export interface StampRef {
  setId: string;
  mode: StampMode;
  index: number; // numer pieczątki (od 1) w trybie „numer”
  color: StampColor;
}

/** Zaawansowane parametry pędzla (końcówka, rozrzut, ziarno, dynamika). Brak parametrów = zwykły okrągły pędzel. */
export interface BrushParams {
  /** Rodzaj końcówki: parametryczna (kształt) albo pieczątki z bitmap (`stamp`) */
  kind: 'param' | 'stamp';
  stamp: StampRef | null;
  shape: BrushShape;
  roundness: number;     // Zwężenie: 5..100 % (100 = koło, mniej = coraz węższa elipsa)
  angle: number;         // Kąt końcówki: -180..180°
  angleMode: BrushAngleMode;
  angleJitter: number;   // Zmienność kąta: 0..100 % (± 180°)
  flow: number;          // Przepływ (krycie pojedynczej odbitki): 1..100 %
  sizeJitter: number;    // Zmienność rozmiaru: 0..100 %
  scatter: number;       // Rozrzut odbitek: 0..300 % rozmiaru
  count: number;         // Odbitek na jeden krok: 1..8
  grain: number;         // Ziarno papieru: 0..100 %
  grainScale: number;    // Skala ziarna: 25..400 %
  smoothing: number;     // Stabilizacja pociągnięcia: 0..100
  sensitivity: number;   // Czułość nacisku: -100..100 (dodatnia: lekki dotyk daje więcej)
  fadeLength: number;    // Długość zanikania (źródło „zanikanie”): 20..5000 px
  /** Odchylenie koloru odbitki: osobne źródło i zakres „od–do” dla każdego składnika; wartości ze znakiem (odchylenie od koloru pędzla) */
  dynHue: DynMap;        // odcień: -180..180°
  dynSat: DynMap;        // nasycenie: -100..100 %
  dynLight: DynMap;      // jasność: -100..100 % (100 = pół skali jasności)
  dynSize: DynMap;
  dynFlow: DynMap;
  dynHardness: DynMap;
  dynRoundness: DynMap;
}

export interface BrushSettings {
  size: number;          // Rozmiar w px: 1..2000
  hardness: number;      // Twardość: 0..100%
  antiAliasing: boolean; // Wygładzanie (wł/wył)
  spacing: number;       // Odstęp w %: 1..500%
  blendMode: SKBlendMode;// Tryb mieszania pędzla
  /** Blokada przezroczystości: pędzel zmienia tylko kolor istniejących pikseli, nie dodaje krycia (tylko pędzel, nie gumka) */
  lockAlpha?: boolean;
  color: SKColor;        // Kolor pędzla (RGB + A)
  /** Zaawansowana końcówka i dynamika (patrz `core/BrushTip.ts`); brak = zwykły okrągły pędzel */
  params?: BrushParams;
}

import type { GradStop } from './Styles.ts';
import type { TextureFill } from './Textures.ts';

export type SelectionCombineMode = 'replace' | 'add' | 'subtract' | 'intersect' | 'invert';
export type SelectionConstraint = 'normal' | 'fixed-ratio' | 'fixed-size';
export type WandSamplingMode = 'contiguous' | 'global';
/**
 * Metoda porównywania kolorów w różdżce i wiadrze (tolerancja dotyczy wybranej wielkości):
 * rgb = odległość w RGB (z alfą), luma = jasność, value = wartość (HSV V), chroma = jaskrawość (max−min kanałów),
 * saturation = nasycenie (HSV S), hue = odcień (kołowy), red/green/blue = pojedynczy kanał, alpha = przezroczystość.
 */
export type WandMetric = 'rgb' | 'luma' | 'value' | 'chroma' | 'saturation' | 'hue' | 'red' | 'green' | 'blue' | 'alpha';
export type WandSampleSource = 'image' | 'layer'; // 'image' = Wszystkie widoczne warstwy (Obraz) | 'layer' = Tylko aktywna warstwa (Warstwa)
export type InterpolationMode = 'nearest-neighbor' | 'bilinear' | 'bicubic';

export interface PipetteSettings {
  sampleSource: 'image' | 'layer'; // 'image' = Cały obraz | 'layer' = Bieżąca warstwa
  sampleDiameter: number;          // Średnica obszaru zbierania w px (1 = pojedynczy punkt, 3, 5, 11, etc.)
  showLoupe: boolean;              // Okrągły obszar przybliżenia (lupa)
}

export type LassoMode = 'freehand' | 'polygon' | 'magnetic';

export interface SelectionSettings {
  lassoMode: LassoMode;            // Lasso: 'freehand' (jednym pociągnięciem) | 'polygon' (punkt po punkcie: klik = prosta, przeciągnięcie = odręcznie) | 'magnetic' (ścieżka przylega do krawędzi obrazu)
  magWidth: number;                // Lasso magnetyczne: szerokość przyciągania kursora do krawędzi (px)
  magContrast: number;             // Lasso magnetyczne: kontrast 1..100 (czułość na słabe krawędzie)
  magFreq: number;                 // Lasso magnetyczne: częstotliwość punktów 0..100 (więcej = gęstsze automatyczne punkty)
  mode: SelectionCombineMode;      // Tryb: Zastąp, Dodaj, Odejmij, Część wspólna, Odwróć
  constraint: SelectionConstraint; // Rozmiar: Dowolny, Stały stosunek, Stały rozmiar
  ratioW: number;                  // np. 16
  ratioH: number;                  // np. 9
  fixedW: number;                  // np. 400 px
  fixedH: number;                  // np. 300 px
  feather: number;                 // Piórkowanie: 0..100 px
  tolerance: number;               // Czułość / Tolerancja dla Różdżki: 0..100%
  wandMode: WandSamplingMode;      // 'contiguous' (Wskazany obszar) | 'global' (Na całym obrazie)
  wandMetric?: WandMetric;         // Metoda porównywania kolorów (domyślnie 'rgb')
  selShapeKind?: ShapeKind;        // Zaznaczenie kształtem: rodzaj kształtu (domyślnie prostokąt)
  sampleSource: WandSampleSource;  // 'image' (Obraz) | 'layer' (Warstwa)
  interpolation: InterpolationMode;// Próbkowanie: Najbliższe sąsiedztwo, Dwuliniowe, Dwusześcienne
}

export type GradientType =
  | 'linear'         // Liniowy
  | 'reflected'      // Liniowy lustrzany
  | 'diamond'        // Diamentowy
  | 'radial'         // Kolisty
  | 'conic'          // Stożkowy
  | 'spiral-left'    // Spirala lewa
  | 'spiral-right';  // Spirala prawa

export type GradientRepeatMode = 'none' | 'repeat';

export interface GradientSettings {
  type: GradientType;
  repeat: GradientRepeatMode;
  reverse: boolean;
  blendMode?: SKBlendMode;
  /** Własny gradient (punkty koloru i krycia, ten sam model co „Nakładka gradientu”); brak = kolor główny → dodatkowy */
  stops?: GradStop[];
}

export type StrokeDashStyle = 'solid' | 'dashed' | 'dotted' | 'dash-dot' | 'long-dash';

/** 'none' = ostry (płaski) koniec; 'cap-round' = zaokrąglony; 'cap-square' = ścięty (wysunięty płasko o pół grubości). */
export type MarkerType = 'none' | 'cap-round' | 'cap-square' | 'arrow' | 'stealth-arrow' | 'circle' | 'square' | 'diamond';

export type ShapeKind =
  | 'rect'
  | 'round-rect'
  | 'ellipse'
  | 'triangle'
  | 'star'
  | 'polygon'
  | 'arrow'
  | 'heart'
  | 'diamond';

export type ShapeFillMode = 'none' | 'primary' | 'stroke-and-fill';

export type StrokeCornerJoin = 'miter' | 'round' | 'bevel';

export type StrokeAlignment = 'center' | 'inside' | 'outside';

/** Zakończenia linii (końce otwartej linii / krzywej). */
export type StrokeLineCap = 'butt' | 'round' | 'square';

/** Rodzaj gradientu wypełnienia figur i zamkniętych krzywych (rysowany natywnie względem obwiedni kształtu). */
export type FillGradientType = GradientType;
/** Gradient wypełnienia: punkty (kolor + krycie), rodzaj, kąt (0° = od lewej do prawej, 90° = od góry do dołu) i odwrócenie. */
export interface ShapeGradient {
  type: FillGradientType;
  angle: number;
  reverse: boolean;
  stops: GradStop[];
}
/** Wypełnienie figury: jak dla tekstu plus gradient. */
export type VectorFillMode = ShapeFillMode | 'gradient' | 'texture';

/** Wypełnienie zamkniętej krzywej: brak, kolor główny, kolor dodatkowy albo gradient. */
export type PathFillMode = 'none' | 'primary' | 'secondary' | 'gradient' | 'texture';

export interface VectorShapeSettings {
  /** Tylko wewnętrznie (widok wektorowy): obiekt jest już przyciągnięty do pikseli dokumentu – bez przyciągania w rendererze */
  noSnap?: boolean;
  shapeKind: ShapeKind;
  fillMode: VectorFillMode;
  /** Gradient dla `fillMode: 'gradient'` (punkty uzupełnia aplikacja z wybranego gradientu) */
  fillGradient?: ShapeGradient;
  /** Tekstura dla `fillMode: 'texture'` (wzór, skala, kąt, kolory) */
  fillTexture?: TextureFill;
  strokeWidth: number;          // 0..200 px
  strokeColor: SKColor;
  fillColor: SKColor;
  strokeCornerJoin: StrokeCornerJoin;
  strokeAlignment: StrokeAlignment;
  antiAliasing: boolean;
  hardness?: number;            // Opcjonalne (usunięte z UI)
  blendMode: SKBlendMode;
  cornerRadius: number;         // px
  starPoints: number;           // np. 5
  starInnerRatio: number;       // np. 0.45 (45%)
  polygonSides: number;         // np. 6
  arrowHeadWidth: number;       // 0.2..1.0
  arrowShaftThickness: number;  // 0.1..0.8
}

export type TextAlign = 'left' | 'center' | 'right' | 'justify';
export type TextScript = 'normal' | 'sub' | 'super';

/** Formatowanie pojedynczego znaku / fragmentu tekstu. */
export interface TextCharStyle {
  fontFamily: string;
  fontSize: number;   // px dokumentu
  bold: boolean;
  italic: boolean;
  underline: boolean;
  script: TextScript; // indeks dolny / górny
}

export interface TextToolSettings extends TextCharStyle {
  align: TextAlign;
  lineSpacing: number;    // odstęp pionowy (interlinia) w %: 50..300
  letterSpacing: number;  // odstęp poziomy między znakami w px: -10..50
  padding?: number;       // margines (zawsze 0)
  antiAliasing: boolean;
  fillMode: ShapeFillMode; // 'none' (tylko obrys liter) | 'primary' (kolor główny) | 'stroke-and-fill' (kolor dodatkowy)
  strokeWidth: number;     // grubość obramowania liter w px (0 = brak obrysu)
  strokeColor: SKColor;    // kolor główny (np. wypełnienie lub obrys zależnie od fillMode)
  fillColor: SKColor;      // kolor dodatkowy (np. obrys lub wypełnienie zależnie od fillMode)
  blendMode: SKBlendMode;
  /** tylko podczas edycji tekstu wzdłuż ścieżki: przesunięcie początku tekstu i odstęp od ścieżki (px); brak = zwykły tekst */
  pathOffset?: number;
  pathGap?: number;
}

export interface LineAndCurveSettings {
  /** Tylko wewnętrznie (widok wektorowy): obiekt jest już przyciągnięty do pikseli dokumentu – bez przyciągania w rendererze */
  noSnap?: boolean;
  strokeWidth: number;
  strokeColor: SKColor;
  dashStyle: StrokeDashStyle;
  startMarker: MarkerType;
  endMarker: MarkerType;
  markerSize: number;           // 0.5 .. 3.0
  antiAliasing: boolean;
  hardness?: number;            // Opcjonalne (usunięte z UI)
  blendMode: SKBlendMode;
  /** Zakończenia otwartej linii / krzywej */
  lineCap: StrokeLineCap;
  /** Narożniki obrysu krzywej (ostry / zaokrąglony / ścięty) */
  cornerJoin: StrokeCornerJoin;
  /** Wypełnienie zamkniętej krzywej (kolor dodatkowy = fillColor) */
  fillMode: PathFillMode;
  fillColor: SKColor;
  /** Gradient dla `fillMode: 'gradient'` */
  fillGradient?: ShapeGradient;
  /** Tekstura dla `fillMode: 'texture'` */
  fillTexture?: TextureFill;
  /** Wyrównanie obrysu zamkniętej krzywej względem jej brzegu */
  strokeAlignment: StrokeAlignment;
}

export type CorrectionBrushType =
  | 'dodge-burn'          // Rozjaśnij / Ściemnij
  | 'blur-sharpen'        // Rozmyj / Wyostrz
  | 'saturate-desaturate';// Saturuj / Desaturuj

export type CorrectionSubAction =
  | 'dodge'
  | 'burn'
  | 'blur'
  | 'sharpen'
  | 'saturate'
  | 'desaturate';

export interface CorrectionBrushSettings {
  brushType: CorrectionBrushType; // 'dodge-burn' | 'blur-sharpen' | 'saturate-desaturate'
  size: number;                   // 1..2000 px
  hardness: number;               // 0..100%
  antiAliasing: boolean;          // Wygładzanie
  spacing: number;                // 1..500%
  invertAction: boolean;          // Odwróć działanie (zamienia LPM z PPM)
}

export type DeformActionType =
  | 'expand-shrink'   // Zwiększ / Zmniejsz
  | 'smudge'          // Przesuń (Smudge / Warp)
  | 'twirl';          // Obróć (Twirl)

export type DeformSubAction =
  | 'expand'
  | 'shrink'
  | 'smudge'
  | 'smudge-rev'
  | 'twirl-cw'
  | 'twirl-ccw';

export interface DeformSettings {
  actionType: DeformActionType; // 'expand-shrink' | 'smudge' | 'twirl'
  size: number;                 // 1..2000 px
  hardness: number;             // 0..100%
  antiAliasing: boolean;        // Wygładzanie
  spacing: number;              // 1..500%
  invertAction: boolean;        // Odwróć działanie
}

export type ColorReplaceMode = 'single' | 'secondary';

export interface ColorReplaceSettings {
  size: number;          // 1..2000 px
  hardness: number;      // 0..100%
  antiAliasing: boolean; // Wygładzanie
  spacing: number;       // 1..500%
  tolerance: number;     // 0..100%
  mode: ColorReplaceMode;// 'single' = Pojedynczy (próbkowany przy kliknięciu) | 'secondary' = Kolor dodatkowy
}

/** Łatka (inpainting): klasyczne wypełnianie zamalowanego miejsca treścią z otoczenia, bez AI. */
export type PatchQuality = 'fast' | 'normal' | 'high';

export interface PatchSettings {
  size: number;        // 1..2000 px (średnica pędzla maski)
  hardness: number;    // 0..100%: 100 = ostry brzeg wypełnienia, mniej = miękkie przejście wypełnienia w oryginał
  grow: number;        // 0..50 px: o ile poszerzyć zamalowany obszar (obejmuje obwódki i półcienie usuwanego obiektu)
  quality: PatchQuality; // 'fast' | 'normal' | 'high' (liczba iteracji)
}

export type StampSampleSource = 'image' | 'layer';
export type StampSourceMode = 'fixed' | 'selected' | 'relative'; // 'nieruchomy' | 'wybrany' | 'względny'

export interface StampSettings {
  size: number;                    // 1..2000 px
  hardness: number;                // 0..100%
  antiAliasing: boolean;           // Wygładzanie
  spacing: number;                 // 1..500%
  blendMode: SKBlendMode;          // Tryb mieszania
  sampleSource: StampSampleSource; // 'image' | 'layer'
  sourceMode: StampSourceMode;     // 'fixed' | 'selected' | 'relative'
}

export type ToolType =
  | 'brush'
  | 'eraser'
  | 'correction-brush'
  | 'color-replace'
  | 'stamp'
  | 'deform'
  | 'patch'
  | 'pipette'
  | 'select-rect'
  | 'select-lasso'
  | 'magic-wand'
  | 'ai-select'
  | 'transform-selection'
  | 'transform-content'
  | 'bucket'
  | 'gradient'
  | 'shapes'
  | 'line'
  | 'bezier'
  | 'text'
  | 'vector-select'
  | 'pen'
  | 'smart-object'
  | 'guides'
  | 'pan'
  | 'zoom';

/** Prowadnica obrazu: pionowa ('v', pozycja x) albo pozioma ('h', pozycja y), w pikselach dokumentu. */
export interface Guide {
  id: string;
  axis: 'h' | 'v';
  pos: number;
}

/** Ustawienia narzędzia Obiekt inteligentny: rozmiar ramki (px) i tryb mieszania. */
export interface SmartObjectSettings {
  width: number;
  height: number;
  blendMode: SKBlendMode;
}

export interface FiguraProjectFile {
  format: 'FIGURA_PROJECT';
  version: '1.0';
  /**
   * Mały podgląd dokumentu (PNG jako data URL, dłuższy bok ≤ 256 px). Zapisywany ZARAZ po `version`, czyli na początku pliku:
   * z niego korzysta biblioteka miniaturek Eksploratora (src-tauri/figura-thumbs), która czyta tylko początek pliku.
   * Program przy otwieraniu pliku go ignoruje.
   */
  preview?: string;
  title: string;
  width: number;
  height: number;
  tileSize: number;
  dpi?: number;
  /** Prowadnice obrazu (niezależne od warstw) */
  guides?: { id: string; axis: 'h' | 'v'; pos: number }[];
  activeLayerIndex: number;
  /** Tekstury użytkownika użyte w dokumencie (wypełnienia obiektów i nakładki tekstury) */
  textures?: { id: string; name: string; w: number; h: number; png: string }[];
  /** Kanały alfa (zapisane zaznaczenia): PNG z pokryciem w kanale alfa */
  channels?: { id: string; name: string; dataUrl: string }[];
  layers: {
    id: string;
    name: string;
    visible: boolean;
    opacity: number;
    blendMode: SKBlendMode;
    dataUrl: string;
    maskDataUrl?: string;
    /** Maska wektorowa warstwy wektorowej: bez bitmapy, piksele powstają z `maskBaseDataUrl` i `maskObjects` przy otwarciu */
    maskDerived?: boolean;
    maskEnabled?: boolean;
    maskLinked?: boolean;
    locked?: boolean;
    /** Grupa warstw: nagłówek (bez pikseli; `dataUrl` puste) i przynależność warstw do grupy */
    isGroup?: boolean;
    /** Korekcja samodzielna w stosie (jedna korekcja w `corrections`, bez pikseli) */
    isAdjustment?: boolean;
    /** Warstwa wektorowa: lista obiektów (`dataUrl` puste - bitmapa jest renderowana przy otwarciu; starsze pliki mają tam PNG) */
    isVector?: boolean;
    vectorObjects?: unknown;
    /** Obiekty maski warstwy wektorowej i podkład maski (PNG), na którym są rysowane */
    maskObjects?: unknown;
    maskBaseDataUrl?: string;
    /** Maska warstwy wektorowej jest rastrowa */
    maskRaster?: boolean;
    groupId?: string | null;
    expanded?: boolean;
    /** Korekcje nieniszczące warstwy (kolejność = kolejność stosowania) */
    corrections?: Correction[];
    correctionsExpanded?: boolean;
    styles?: unknown;
  }[];
}
