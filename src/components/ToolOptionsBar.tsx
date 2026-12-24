/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SegSwitch } from './Switches.tsx';
import { CORRECTION_BRUSH_ICONS, DASH_ICONS, DEFORM_ICONS, END_MARKER_ICONS, FILL_ICONS, GRADIENT_ICONS, JOIN_ICONS, SELECTION_MODE_ICONS, SELECTION_SIZE_ICONS, SHAPE_ICONS, STAMP_SOURCE_ICONS, START_MARKER_ICONS, STROKE_ALIGN_ICONS } from './icons.tsx';
import { CompactSelectCtx, Select } from './Select.tsx';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  FlipHorizontal,
  FlipVertical,
  ArrowLeftRight,
  Brush,
  Opacity,
} from 'lucide-react';
import { defaultParams } from '../core/BrushTip.ts';
import { SYMMETRY_LABEL, SYMMETRY_MAX_AXES, SYMMETRY_MIN_AXES, SYMMETRY_MODES, symmetry, useSymmetry, type SymmetryMode } from '../core/Symmetry.ts';
import { gradientCss } from '../core/GradientPresets.ts';
import type { GradStop } from '../core/Styles.ts';
import { DEFAULT_FILL_GRADIENT_OPTS, type FillGradientOpts } from '../core/GradientPresets.ts';
import {
  BLEND_MODES,
  BrushSettings,
  ColorReplaceMode,
  PatchQuality,
  PatchSettings,
  ColorReplaceSettings,
  CorrectionBrushSettings,
  CorrectionBrushType,
  DeformActionType,
  DeformSettings,
  GradientSettings,
  ShapeGradient,
  LineAndCurveSettings,
  MarkerType,
  PipetteSettings,
  SKBlendMode,
  SKColor,
  SelectionSettings,
  ShapeFillMode,
  ShapeKind,
  StampSampleSource,
  StampSettings,
  StampSourceMode,
  StrokeAlignment,
  StrokeCornerJoin,
  StrokeDashStyle,
  PathFillMode,
  VectorFillMode,
  FillGradientType,
  VectorShapeSettings,
  SmartObjectSettings,
  TextToolSettings,
} from '../core/types.ts';
import { TextOptions } from './TextOptions.tsx';
import { AiSelectOptions } from './AiSelectOptions.tsx';
import type { GraphicEngine } from '../core/GraphicEngine.ts';
import { ScrubField } from './ScrubField.tsx';
import { DEFAULT_FILL_TEX_OPTS, FillTextureControls, type FillTexOpts } from './TexturePicker.tsx';
import { ToggleButton } from './Switches.tsx';
import { commonFields, commonValue, type CommonFill, type MultiField, type MultiPatch } from '../core/MultiVector.ts';
import type { VectorObject } from '../core/VectorObjects.ts';
import type { TextureFill } from '../core/Textures.ts';

const isArrowMarker = (m: MarkerType) => m !== 'none' && m !== 'cap-round' && m !== 'cap-square';

interface ToolOptionsBarProps {
  brushSettings: BrushSettings;
  onChangeSettings: (newSettings: Partial<BrushSettings>) => void;
  /** Otwiera okno „Ustawienia pędzla” */
  onOpenBrushSettings?: () => void;
  /** Nazwa wybranego presetu pędzla (ze znacznikiem *, gdy zmieniony) */
  brushPresetLabel?: string;
  correctionBrushSettings?: CorrectionBrushSettings;
  onChangeCorrectionBrushSettings?: (newSettings: Partial<CorrectionBrushSettings>) => void;
  deformSettings?: DeformSettings;
  onChangeDeformSettings?: (newSettings: Partial<DeformSettings>) => void;
  patchSettings?: PatchSettings;
  onChangePatchSettings?: (newSettings: Partial<PatchSettings>) => void;
  colorReplaceSettings?: ColorReplaceSettings;
  onChangeColorReplaceSettings?: (newSettings: Partial<ColorReplaceSettings>) => void;
  stampSettings?: StampSettings;
  onChangeStampSettings?: (newSettings: Partial<StampSettings>) => void;
  selectionSettings: SelectionSettings;
  onChangeSelectionSettings: (newSettings: Partial<SelectionSettings>) => void;
  /** Silnik aktywnego dokumentu (potrzebny narzędziu „Zaznaczenie AI”) */
  engine?: GraphicEngine;
  pipetteSettings: PipetteSettings;
  onChangePipetteSettings: (newSettings: Partial<PipetteSettings>) => void;
  gradientSettings?: GradientSettings;
  onChangeGradientSettings?: (newSettings: Partial<GradientSettings>) => void;
  /** Otwiera okno „Gradient” (presety i własne punkty) */
  onOpenGradientDialog?: () => void;
  /** Rodzaj, kąt i odwrócenie gradientu wypełnienia figur i zamkniętych krzywych (punkty bierze z wybranego gradientu) */
  fillGradientOpts?: FillGradientOpts;
  onChangeFillGradientOpts?: (patch: Partial<FillGradientOpts>) => void;
  /** Wypełnienie teksturą (figury, zamknięte krzywe, wiadro): wzór, skala, kąt, tło */
  fillTexOpts?: FillTexOpts;
  onChangeFillTexOpts?: (patch: Partial<FillTexOpts>) => void;
  /** Podpis wybranego gradientu (ze znacznikiem *, gdy zmieniony) */
  gradientLabel?: string;
  /** Kolor dodatkowy (do paska podglądu gradientu z dwóch kolorów) */
  secondaryColor?: SKColor;
  vectorShapeSettings: VectorShapeSettings;
  onChangeVectorShapeSettings: (newSettings: Partial<VectorShapeSettings>) => void;
  smartSettings?: SmartObjectSettings;
  guideAxis?: 'h' | 'v';
  onChangeGuideAxis?: (a: 'h' | 'v') => void;
  guideCount?: number;
  onClearGuides?: () => void;
  onChangeSmartSettings?: (n: Partial<SmartObjectSettings>) => void;
  /** „Obraz z dysku”: okno wyboru pliku i wstawienie obiektu */
  onInsertDiskImage?: () => void;
  /** ponowne wczytanie wszystkich obrazów z dysku z pliku */
  onRefreshDiskImages?: () => void;
  lineAndCurveSettings: LineAndCurveSettings;
  onChangeLineAndCurveSettings: (newSettings: Partial<LineAndCurveSettings>) => void;
  primaryColor?: SKColor;
  onChangePrimaryColorAlpha?: (alpha: number) => void;
  activeTool: string;
  /** Tryb perspektywy: odbicia są niedostępne */
  flipDisabled?: boolean;
  onFlipHorizontal?: () => void;
  onFlipVertical?: () => void;
  textSettings?: TextToolSettings;
  onChangeTextSettings?: (newSettings: Partial<TextToolSettings>) => void;
  onRequestTextFocus?: () => void;
  onCommitLiveVectorSession?: () => void;
  onCancelLiveVectorSession?: () => void;
  penInfo?: { active: boolean; closed: boolean; count: number };
  onTogglePenClosed?: () => void;
  /** Zaznaczono kilka obiektów wektorowych (narzędzie zaznaczania obiektów): ich wspólne ustawienia i zmiana ich wszystkich naraz */
  multiObjects?: VectorObject[] | null;
  onMultiPatch?: (p: MultiPatch) => void;
  /** Bieżące wypełnienie gradientem / teksturą z paska (używane przy przełączeniu wypełnienia zaznaczonych obiektów) */
  currentFillGradient?: ShapeGradient;
  currentFillTexture?: TextureFill;
}

import { LengthField, UnitLabel, useUnits } from './Units.tsx';

/** Wygląd pól wyboru (list rozsuwanych) na pasku opcji. */
const SELECT_CLS = 'h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer';

/** Tryb zaznaczania (zastąp / dodaj / odejmij / część wspólna / odwróć) wspólny dla narzędzi zaznaczania i manipulacji obiektami. */
const SelectionModeSelect: React.FC<{ mode: SelectionSettings['mode']; onChange: (mode: SelectionSettings['mode']) => void }> = ({ mode, onChange }) => (
  <div className="flex items-center gap-1.5">
    <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Tryb:</label>
    <Select icons={SELECTION_MODE_ICONS} value={mode} onChange={(e) => onChange(e.target.value as SelectionSettings['mode'])} className={SELECT_CLS}>
      <option value="replace">Zastąp zaznaczenie</option>
      <option value="add">Dodaj do zaznaczenia (Ctrl)</option>
      <option value="subtract">Odejmij od zaznaczenia (Alt)</option>
      <option value="intersect">Część wspólna (Ctrl+Alt)</option>
      <option value="invert">Odwróć zaznaczenie</option>
    </Select>
  </div>
);

/** Metoda porównywania kolorów w tolerancji różdżki i wiadra (lista rozwijana, przewijana kółkiem myszy). */
const WAND_METRICS: { value: NonNullable<SelectionSettings['wandMetric']>; label: string }[] = [
  { value: 'rgb', label: 'Kolor (RGB)' },
  { value: 'luma', label: 'Jasność' },
  { value: 'value', label: 'Wartość (najjaśniejszy kanał)' },
  { value: 'chroma', label: 'Jaskrawość (rozpiętość kanałów)' },
  { value: 'saturation', label: 'Nasycenie' },
  { value: 'hue', label: 'Odcień' },
  { value: 'red', label: 'Kanał czerwony' },
  { value: 'green', label: 'Kanał zielony' },
  { value: 'blue', label: 'Kanał niebieski' },
  { value: 'alpha', label: 'Przezroczystość' },
];
const WandMetricField: React.FC<{ value: SelectionSettings['wandMetric']; onChange: (v: NonNullable<SelectionSettings['wandMetric']>) => void }> = ({ value, onChange }) => (
  <div className="flex items-center gap-1.5" data-testid="wand-metric-field">
    <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Porównuj:</label>
    <Select
      value={value ?? 'rgb'}
      onChange={(e) => onChange(e.target.value as NonNullable<SelectionSettings['wandMetric']>)}
      className={SELECT_CLS}
      title="Wielkość, według której tolerancja ocenia podobieństwo pikseli do klikniętego"
    >
      {WAND_METRICS.map((m) => (
        <option key={m.value} value={m.value}>
          {m.label}
        </option>
      ))}
    </Select>
  </div>
);

/** Intensywność pędzla korekcji i deformacji: to samo co krycie koloru głównego (kanał alfa). */
const IntensityField: React.FC<{ primaryColor?: { a: number } | null; onChange?: (a: number) => void }> = ({ primaryColor, onChange }) => (
  <div className="flex items-center gap-1.5 border-l border-[color:var(--h-444444,#444444)] pl-2.5">
    <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Intensywność:</label>
    <ScrubField
      value={Math.round((((primaryColor?.a ?? 255) / 255) * 100))}
      min={1}
      max={100}
      suffix="%"
      width={80}
      onChange={(v) => onChange?.(Math.round((v / 100) * 255))}
      title="Intensywność"
    />
  </div>
);

/** Przycisk wyboru gradientu (pasek podglądu + nazwa); otwiera okno „Gradient”. */
const GradientPickerButton: React.FC<{
  stops?: GradStop[];
  primary?: SKColor;
  secondary?: SKColor;
  label?: string;
  onClick?: () => void;
  testId?: string;
}> = ({ stops, primary, secondary, label, onClick, testId }) => (
  <button
    type="button"
    data-testid={testId}
    onClick={onClick}
    title="Gradient: presety, własne punkty koloru i krycia, import i eksport"
    className="h-5 pl-1 pr-2 flex items-center gap-1.5 rounded border text-[11px] whitespace-nowrap cursor-pointer flex-shrink-0 bg-[color:var(--h-282828,#282828)] border-[color:var(--h-3e3e3e,#3e3e3e)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)]"
  >
    <span
      className="w-12 h-3 rounded-sm border border-[color:var(--h-555555,#555555)]"
      style={{
        backgroundImage: `${stops ? gradientCss(stops) : `linear-gradient(to right, rgba(${primary?.r ?? 0},${primary?.g ?? 0},${primary?.b ?? 0},1), rgba(${secondary?.r ?? 255},${secondary?.g ?? 255},${secondary?.b ?? 255},1))`}, repeating-conic-gradient(#666 0% 25%, #333 0% 50%)`,
        backgroundSize: '100% 100%, 6px 6px',
      }}
    />
    <span className="max-w-[130px] truncate">{label || 'Gradient…'}</span>
  </button>
);

/** Opcje wypełnienia gradientem dla figur i zamkniętych krzywych: wybór gradientu, rodzaj, kąt i odwrócenie. */
const FillGradientControls: React.FC<{
  opts: FillGradientOpts;
  onChange: (patch: Partial<FillGradientOpts>) => void;
  stops?: GradStop[];
  primary?: SKColor;
  secondary?: SKColor;
  label?: string;
  onOpen?: () => void;
}> = ({ opts, onChange, stops, primary, secondary, label, onOpen }) => (
  <>
    <GradientPickerButton stops={stops} primary={primary} secondary={secondary} label={label} onClick={onOpen} testId="fill-gradient-picker-btn" />
    <span className="flex items-center flex-shrink-0">
    <Select
      icons={GRADIENT_ICONS}
      value={opts.type}
      onChange={(e) => onChange({ type: e.target.value as FillGradientType })}
      className={SELECT_CLS}
      title="Rodzaj gradientu wypełnienia"
    >
      <option value="linear">Liniowy</option>
      <option value="radial">Kolisty</option>
      <option value="reflected">Lustrzany</option>
      <option value="diamond">Diamentowy</option>
      <option value="conic">Stożkowy</option>
      <option value="spiral-left">Spirala lewa</option>
      <option value="spiral-right">Spirala prawa</option>
    </Select>
    </span>
    {opts.type !== 'radial' && (
      <ScrubField
        value={opts.angle}
        min={-180}
        max={180}
        suffix="°"
        width={72}
        onChange={(v) => onChange({ angle: Math.round(v) })}
        title="Kąt gradientu: 0° = od lewej do prawej, 90° = od góry do dołu"
      />
    )}
    <ToggleButton active={opts.reverse} onChange={(v) => onChange({ reverse: v })} title="Odwróć kolejność kolorów gradientu">
      <ArrowLeftRight size={12} />
    </ToggleButton>
  </>
);

const LBL = 'text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]';
const NUM_CLS = 'w-14 h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1 text-center text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] font-mono';

/**
 * Pasek opcji przy zaznaczeniu kilku obiektów wektorowych: pola dostępne dla każdego z zaznaczonych obiektów. Wartość jest
 * pokazana, gdy jest taka sama we wszystkich, inaczej pole jest puste; zmiana pola ustawia ją we wszystkich zaznaczonych.
 */
const MultiVectorOptions: React.FC<{
  objects: VectorObject[];
  onPatch: (p: MultiPatch) => void;
  fillGradient: ShapeGradient;
  fillTexture: TextureFill;
  fillGradientOpts: FillGradientOpts;
  onChangeFillGradientOpts?: (patch: Partial<FillGradientOpts>) => void;
  fillTexOpts: FillTexOpts;
  onChangeFillTexOpts?: (patch: Partial<FillTexOpts>) => void;
  gradientSettings?: GradientSettings;
  primaryColor?: SKColor;
  secondaryColor?: SKColor;
  gradientLabel?: string;
  onOpenGradientDialog?: () => void;
  fractionalUnits: boolean;
}> = ({ objects, onPatch, fillGradient, fillTexture, fillGradientOpts, onChangeFillGradientOpts, fillTexOpts, onChangeFillTexOpts, gradientSettings, primaryColor, secondaryColor, gradientLabel, onOpenGradientDialog, fractionalUnits }) => {
  const f = commonFields(objects);
  const v = <F extends MultiField>(k: F) => commonValue(objects, k);
  const sel = (k: MultiField) => String(v(k) ?? '');
  const fillMode = v('fillMode');
  const start = v('startMarker');
  const end = v('endMarker');
  const aa = v('antiAliasing');
  return (
    <>
      <span className="text-[11px] text-[color:var(--h-9a9a9a,#9a9a9a)] flex-shrink-0" title="Zmiana pola ustawia wartość we wszystkich zaznaczonych obiektach; puste pole = obiekty mają różne wartości">
        Zaznaczono: {objects.length}
      </span>
      {f.has('shapeKind') && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <label className={LBL}>Kształt:</label>
          <Select icons={SHAPE_ICONS} value={sel('shapeKind')} onChange={(e) => onPatch({ shapeKind: e.target.value as ShapeKind })} className={SELECT_CLS}>
            <option value="rect">Prostokąt</option>
            <option value="round-rect">Zaokrąglony prostokąt</option>
            <option value="ellipse">Elipsa / Koło</option>
            <option value="triangle">Trójkąt</option>
            <option value="star">Gwiazda</option>
            <option value="polygon">Wielokąt</option>
            <option value="arrow">Strzałka</option>
            <option value="heart">Serce</option>
            <option value="diamond">Romb</option>
          </Select>
        </div>
      )}
      {f.has('fillMode') && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <label className={LBL}>Wypełnienie:</label>
          <Select
            icons={FILL_ICONS}
            value={fillMode === 'secondary' ? 'stroke-and-fill' : sel('fillMode')}
            onChange={(e) => {
              const m = (e.target.value === 'stroke-and-fill' ? 'secondary' : e.target.value) as CommonFill;
              onPatch({ fillMode: m, fillGradient, fillTexture });
            }}
            className={SELECT_CLS}
          >
            <option value="none">brak (tylko obrys)</option>
            <option value="primary">kolor główny</option>
            <option value="stroke-and-fill">kolor dodatkowy</option>
            <option value="gradient">gradient</option>
            <option value="texture">tekstura</option>
          </Select>
        </div>
      )}
      {f.has('fillMode') && fillMode === 'texture' && <FillTextureControls opts={fillTexOpts} onChange={(p) => onChangeFillTexOpts?.(p)} />}
      {f.has('fillMode') && fillMode === 'gradient' && (
        <FillGradientControls
          opts={fillGradientOpts}
          onChange={(p) => onChangeFillGradientOpts?.(p)}
          stops={gradientSettings?.stops}
          primary={primaryColor}
          secondary={secondaryColor}
          label={gradientLabel}
          onOpen={onOpenGradientDialog}
        />
      )}
      {f.has('strokeWidth') && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <label className={LBL}>Grubość:</label>
          <LengthField
            valuePx={v('strokeWidth') ?? 1}
            mixed={v('strokeWidth') === undefined}
            minPx={0}
            maxPx={200}
            trackMaxPx={100}
            integerPx={!fractionalUnits}
            onCommitPx={(x) => onPatch({ strokeWidth: x })}
            className={NUM_CLS}
          />
          <UnitLabel />
        </div>
      )}
      {f.has('cornerJoin') && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <label className={LBL}>Narożnik:</label>
          <Select icons={JOIN_ICONS} value={sel('cornerJoin')} onChange={(e) => onPatch({ cornerJoin: e.target.value as StrokeCornerJoin })} className={SELECT_CLS}>
            <option value="miter">Ostry</option>
            <option value="round">Zaokrąglony</option>
            <option value="bevel">Ścięty</option>
          </Select>
        </div>
      )}
      {f.has('strokeAlignment') && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <label className={LBL}>Wyrównanie:</label>
          <Select icons={STROKE_ALIGN_ICONS} value={sel('strokeAlignment')} onChange={(e) => onPatch({ strokeAlignment: e.target.value as StrokeAlignment })} className={SELECT_CLS}>
            <option value="center">Do środka</option>
            <option value="inside">Do wewnątrz</option>
            <option value="outside">Do zewnątrz</option>
          </Select>
        </div>
      )}
      {f.has('dashStyle') && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <label className={LBL}>Kreskowanie:</label>
          <Select icons={DASH_ICONS} value={sel('dashStyle')} onChange={(e) => onPatch({ dashStyle: e.target.value as StrokeDashStyle })} className={SELECT_CLS}>
            <option value="solid">Ciągła</option>
            <option value="dashed">Kreskowana</option>
            <option value="dotted">Kropkowana</option>
            <option value="dash-dot">Kreska-kropka</option>
            <option value="long-dash">Długa kreska</option>
          </Select>
        </div>
      )}
      {f.has('startMarker') && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <label className={LBL}>Początek:</label>
          <Select icons={START_MARKER_ICONS} value={sel('startMarker')} onChange={(e) => onPatch({ startMarker: e.target.value as MarkerType })} className={SELECT_CLS}>
            <option value="none">Ostry</option>
            <option value="cap-round">Zaokrąglony</option>
            <option value="arrow">Strzałka</option>
            <option value="stealth-arrow">Grot ostry</option>
            <option value="circle">Koło</option>
            <option value="square">Kwadrat</option>
            <option value="diamond">Romb</option>
          </Select>
        </div>
      )}
      {f.has('endMarker') && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <label className={LBL}>Koniec:</label>
          <Select icons={END_MARKER_ICONS} value={sel('endMarker')} onChange={(e) => onPatch({ endMarker: e.target.value as MarkerType })} className={SELECT_CLS}>
            <option value="none">Ostry</option>
            <option value="cap-round">Zaokrąglony</option>
            <option value="arrow">Strzałka</option>
            <option value="stealth-arrow">Grot ostry</option>
            <option value="circle">Koło</option>
            <option value="square">Kwadrat</option>
            <option value="diamond">Romb</option>
          </Select>
        </div>
      )}
      {f.has('markerSize') && ((start !== undefined ? isArrowMarker(start) : true) || (end !== undefined ? isArrowMarker(end) : true)) && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <label className={LBL}>Grot:</label>
          <Select
            compactLabels={{ '0.7': '0.7x', '1': '1.0x', '1.5': '1.5x', '2.2': '2.2x' }}
            value={v('markerSize') === undefined ? '' : v('markerSize')!}
            onChange={(e) => onPatch({ markerSize: parseFloat(e.target.value) })}
            className={SELECT_CLS + ' font-mono'}
          >
            <option value={0.7}>Mały (0.7x)</option>
            <option value={1.0}>Średni (1.0x)</option>
            <option value={1.5}>Duży (1.5x)</option>
            <option value={2.2}>Bardzo duży (2.2x)</option>
          </Select>
        </div>
      )}
      {f.has('antiAliasing') && (
        <ToggleButton active={aa === true} onChange={(on) => onPatch({ antiAliasing: on })} title={aa === undefined ? 'Zaznaczone obiekty mają różne ustawienie wygładzania' : undefined}>
          Wygładzanie
        </ToggleButton>
      )}
      {f.has('blendMode') && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <label className={LBL}>Mieszanie:</label>
          <Select value={sel('blendMode')} onChange={(e) => onPatch({ blendMode: e.target.value as SKBlendMode })} className={SELECT_CLS}>
            {BLEND_MODES.map((mode) => (
              <option key={mode.id} value={mode.id}>
                {mode.namePl}
              </option>
            ))}
          </Select>
        </div>
      )}
    </>
  );
};

/** Symetria rysowania (pędzel i gumka): tryb oraz liczba powtórzeń dla trybów obrotowych. Stan w `core/Symmetry.ts`. */
const SymmetryControls: React.FC = () => {
  const sym = useSymmetry();
  return (
    <>
      <div className="flex items-center gap-1.5 flex-shrink-0" title="Rysuj jednocześnie w odbiciach względem środka dokumentu">
        <label className="text-[11px] whitespace-nowrap">Symetria:</label>
        <Select
          compactLabels={{ off: 'Brak', vertical: '↔', horizontal: '↕', both: '✚', radial: '✻', kaleidoscope: '❖' }}
          value={sym.mode}
          onChange={(e) => symmetry.set({ mode: e.target.value as SymmetryMode })}
          className={SELECT_CLS}
        >
          {SYMMETRY_MODES.map((m) => (
            <option key={m} value={m}>
              {SYMMETRY_LABEL[m]}
            </option>
          ))}
        </Select>
      </div>
      {(sym.mode === 'radial' || sym.mode === 'kaleidoscope') && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <label className="text-[11px] whitespace-nowrap">Osi:</label>
          <ScrubField value={sym.axes} min={SYMMETRY_MIN_AXES} max={SYMMETRY_MAX_AXES} width={56} onChange={(v) => symmetry.set({ axes: v })} />
        </div>
      )}
    </>
  );
};

export const ToolOptionsBar: React.FC<ToolOptionsBarProps> = ({
  brushSettings,
  onChangeSettings,
  onOpenBrushSettings,
  brushPresetLabel,
  correctionBrushSettings = {
    brushType: 'dodge-burn',
    size: 20,
    hardness: 90,
    antiAliasing: true,
    spacing: 15,
    invertAction: false,
  },
  onChangeCorrectionBrushSettings,
  colorReplaceSettings = {
    size: 20,
    hardness: 90,
    antiAliasing: true,
    spacing: 15,
    tolerance: 30,
    mode: 'single',
  },
  onChangeColorReplaceSettings,
  stampSettings = {
    size: 30,
    hardness: 85,
    antiAliasing: true,
    spacing: 15,
    blendMode: 'SrcOver',
    sampleSource: 'image',
    sourceMode: 'relative',
  },
  onChangeStampSettings,
  patchSettings = { size: 30, hardness: 50, grow: 3, quality: 'normal' },
  onChangePatchSettings,
  deformSettings = {
    actionType: 'expand-shrink',
    size: 60,
    hardness: 50,
    antiAliasing: true,
    spacing: 15,
    invertAction: false,
  },
  onChangeDeformSettings,
  selectionSettings,
  onChangeSelectionSettings,
  engine,
  pipetteSettings,
  onChangePipetteSettings,
  gradientSettings,
  onChangeGradientSettings,
  onOpenGradientDialog,
  fillGradientOpts = DEFAULT_FILL_GRADIENT_OPTS,
  onChangeFillGradientOpts,
  fillTexOpts = DEFAULT_FILL_TEX_OPTS,
  onChangeFillTexOpts,
  gradientLabel,
  secondaryColor,
  vectorShapeSettings,
  onChangeVectorShapeSettings,
  smartSettings = { width: 400, height: 300, blendMode: 'SrcOver' },
  guideAxis = 'v',
  onChangeGuideAxis,
  guideCount = 0,
  onClearGuides,
  onChangeSmartSettings,
  onInsertDiskImage,
  onRefreshDiskImages,
  lineAndCurveSettings,
  onChangeLineAndCurveSettings,
  primaryColor,
  onChangePrimaryColorAlpha,
  activeTool,
  flipDisabled,
  onFlipHorizontal,
  onFlipVertical,
  textSettings,
  onChangeTextSettings,
  onRequestTextFocus,
  onCommitLiveVectorSession,
  onCancelLiveVectorSession,
  penInfo,
  onTogglePenClosed,
  multiObjects,
  onMultiPatch,
  currentFillGradient,
  currentFillTexture,
}) => {
  const uctx = useUnits();
  const fractionalUnits = uctx.unit !== 'px';
  const isSelectionTool =
    activeTool === 'select-rect' ||
    activeTool === 'select-lasso' ||
    activeTool === 'magic-wand';

  const isLineOrCurve = activeTool === 'line' || activeTool === 'bezier';
  const isShapeTool = activeTool === 'shapes';

  // Gdy pasek się nie mieści, listy z ikonami (kreskowanie, końcówki linii, narożniki itd.) pokazują same ikony
  const barRef = useRef<HTMLDivElement>(null);
  const fullWidth = useRef(0);
  const [compact, setCompact] = useState(false);
  const measure = () => {
    const el = barRef.current;
    if (!el) return;
    if (!compact) {
      fullWidth.current = el.scrollWidth;
      if (el.scrollWidth > el.clientWidth + 1) setCompact(true);
    } else if (el.clientWidth >= fullWidth.current) {
      setCompact(false);
    }
  };
  const measureRef = useRef(measure);
  measureRef.current = measure;
  // zmiana narzędzia lub układu paska unieważnia zapamiętaną pełną szerokość
  const layoutKey = [activeTool, multiObjects?.length ?? 0, multiObjects?.map((o) => o.kind).join(',') ?? '', lineAndCurveSettings?.fillMode, vectorShapeSettings?.fillMode, lineAndCurveSettings?.startMarker, lineAndCurveSettings?.endMarker].join('|');
  useLayoutEffect(() => {
    setCompact(false);
  }, [layoutKey]);
  useLayoutEffect(() => measureRef.current());
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => measureRef.current());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <CompactSelectCtx.Provider value={compact}>
    <div ref={barRef} className="h-8 bg-[color:var(--h-2b2b2b,#2b2b2b)] select-none flex items-center px-3 text-xs text-[color:var(--h-dddddd,#dddddd)] border-b border-[color:var(--h-1c1c1c,#1c1c1c)] gap-3.5 overflow-x-auto scrollbar-none flex-nowrap">
      <span className="font-semibold text-[color:var(--h-aaaaaa,#aaaaaa)] flex-shrink-0">Opcje:</span>

      {/* Opcje linii i krzywej beziera */}
      {isLineOrCurve ? (
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          {/* Grubość linii */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Grubość:</label>
            <LengthField
              valuePx={lineAndCurveSettings.strokeWidth}
              minPx={activeTool === 'bezier' ? 0 : 1}
              maxPx={200}
              trackMaxPx={100}
              integerPx={!fractionalUnits}
              onCommitPx={(v) => onChangeLineAndCurveSettings({ strokeWidth: v })}
              className="w-14 h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1 text-center text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] font-mono"
            />
            <UnitLabel />
          </div>

          {activeTool === 'bezier' && (
            <>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Narożnik:</label>
                <Select
 icons={JOIN_ICONS}
                  value={lineAndCurveSettings.cornerJoin}
                  onChange={(e) => onChangeLineAndCurveSettings({ cornerJoin: e.target.value as StrokeCornerJoin })}
                  className={SELECT_CLS}
                >
                  <option value="miter">Ostry</option>
                  <option value="round">Zaokrąglony</option>
                  <option value="bevel">Ścięty</option>
                </Select>
              </div>
              <button
                type="button"
                disabled={!penInfo?.active || (penInfo?.count ?? 0) < 3}
                onClick={onTogglePenClosed}
                title={penInfo?.closed ? 'Otwórz krzywą (usuwa odcinek zamykający). Otwarcie w wybranym węźle: kliknij węzeł.' : 'Zamknij krzywą (łączy ostatni węzeł z pierwszym; można ją wypełnić)'}
                className={`h-5 px-2 rounded border text-[11px] whitespace-nowrap flex-shrink-0 ${
                  penInfo?.active && (penInfo?.count ?? 0) >= 3
                    ? 'bg-[color:var(--h-1e1e1e,#1e1e1e)] border-[color:var(--h-444444,#444444)] text-[color:var(--t-white,#fff)] hover:bg-[color:var(--h-333333,#333333)] cursor-pointer'
                    : 'bg-[color:var(--h-1e1e1e,#1e1e1e)] border-[color:var(--h-333333,#333333)] text-[color:var(--h-666666,#666666)] cursor-default'
                } ${penInfo?.closed ? '!bg-[color:var(--h-094771,#094771)] !border-[color:var(--h-007acc,#007acc)] !text-white' : ''}`}
              >
                {penInfo?.closed ? 'Otwórz krzywą' : 'Zamknij krzywą'}
              </button>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]" title="Dotyczy zamkniętej krzywej">Wypełnienie:</label>
                <Select
 icons={FILL_ICONS}
                  value={lineAndCurveSettings.fillMode}
                  onChange={(e) => onChangeLineAndCurveSettings({ fillMode: e.target.value as PathFillMode })}
                  className={SELECT_CLS}
                >
                  <option value="none">Brak</option>
                  <option value="primary">Główny</option>
                  <option value="secondary">Dodatkowy</option>
                  <option value="gradient">Gradient</option>
                  <option value="texture">Tekstura</option>
                </Select>
              </div>
              {lineAndCurveSettings.fillMode === 'texture' && <FillTextureControls opts={fillTexOpts} onChange={(p) => onChangeFillTexOpts?.(p)} />}
              {lineAndCurveSettings.fillMode === 'gradient' && (
                <FillGradientControls
                  opts={fillGradientOpts}
                  onChange={(p) => onChangeFillGradientOpts?.(p)}
                  stops={gradientSettings?.stops}
                  primary={primaryColor}
                  secondary={secondaryColor}
                  label={gradientLabel}
                  onOpen={onOpenGradientDialog}
                />
              )}
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]" title="Dotyczy zamkniętej krzywej">Wyrównanie:</label>
                <Select
 icons={STROKE_ALIGN_ICONS}
                  value={lineAndCurveSettings.strokeAlignment}
                  onChange={(e) => onChangeLineAndCurveSettings({ strokeAlignment: e.target.value as StrokeAlignment })}
                  className={SELECT_CLS}
                >
                  <option value="center">Do środka</option>
                  <option value="inside">Do wewnątrz</option>
                  <option value="outside">Do zewnątrz</option>
                </Select>
              </div>
            </>
          )}

          {/* Kreskowanie */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Kreskowanie:</label>
            <Select
 icons={DASH_ICONS}
              value={lineAndCurveSettings.dashStyle}
              onChange={(e) =>
                onChangeLineAndCurveSettings({ dashStyle: e.target.value as StrokeDashStyle })
              }
              className={SELECT_CLS}
            >
              <option value="solid">Ciągła</option>
              <option value="dashed">Kreskowana</option>
              <option value="dotted">Kropkowana</option>
              <option value="dash-dot">Kreska-kropka</option>
              <option value="long-dash">Długa kreska</option>
            </Select>
          </div>

          {/* Znacznik początku */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Początek:</label>
            <Select
 icons={START_MARKER_ICONS}
              value={lineAndCurveSettings.startMarker}
              onChange={(e) =>
                onChangeLineAndCurveSettings({ startMarker: e.target.value as MarkerType })
              }
              className={SELECT_CLS}
            >
              <option value="none">Ostry</option>
              <option value="cap-round">Zaokrąglony</option>
              <option value="arrow">Strzałka</option>
              <option value="stealth-arrow">Grot ostry</option>
              <option value="circle">Koło</option>
              <option value="square">Kwadrat</option>
              <option value="diamond">Romb</option>
            </Select>
          </div>

          {/* Znacznik końca */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Koniec:</label>
            <Select
 icons={END_MARKER_ICONS}
              value={lineAndCurveSettings.endMarker}
              onChange={(e) =>
                onChangeLineAndCurveSettings({ endMarker: e.target.value as MarkerType })
              }
              className={SELECT_CLS}
            >
              <option value="none">Ostry</option>
              <option value="cap-round">Zaokrąglony</option>
              <option value="arrow">Strzałka</option>
              <option value="stealth-arrow">Grot ostry</option>
              <option value="circle">Koło</option>
              <option value="square">Kwadrat</option>
              <option value="diamond">Romb</option>
            </Select>
          </div>

          {/* Rozmiar znacznika */}
          {(isArrowMarker(lineAndCurveSettings.startMarker) || isArrowMarker(lineAndCurveSettings.endMarker)) && (
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Grot:</label>
              <Select
                compactLabels={{ '0.7': '0.7x', '1': '1.0x', '1.5': '1.5x', '2.2': '2.2x' }}
                value={lineAndCurveSettings.markerSize}
                onChange={(e) =>
                  onChangeLineAndCurveSettings({ markerSize: parseFloat(e.target.value) })
                }
                className="h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer font-mono"
              >
                <option value={0.7}>Mały (0.7x)</option>
                <option value={1.0}>Średni (1.0x)</option>
                <option value={1.5}>Duży (1.5x)</option>
                <option value={2.2}>Bardzo duży (2.2x)</option>
              </Select>
            </div>
          )}

          {/* Wygładzanie */}
          <ToggleButton active={lineAndCurveSettings.antiAliasing} onChange={(v) => onChangeLineAndCurveSettings({ antiAliasing: v })}>
            Wygładzanie
          </ToggleButton>

          {/* Tryb mieszania */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Mieszanie:</label>
            <Select
              value={lineAndCurveSettings.blendMode}
              onChange={(e) => onChangeLineAndCurveSettings({ blendMode: e.target.value as SKBlendMode })}
              className={SELECT_CLS}
            >
              {BLEND_MODES.map((mode) => (
                <option key={mode.id} value={mode.id}>
                  {mode.namePl}
                </option>
              ))}
            </Select>
          </div>
        </div>
      ) : activeTool === 'guides' ? (
        /* Prowadnice: kierunek nowej prowadnicy */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[color:var(--h-aaaaaa,#aaaaaa)]">Kierunek:</span>
            <div className="flex items-center gap-1.5">
              {([['v', 'Pionowa'], ['h', 'Pozioma']] as const).map(([a, label]) => (
                <ToggleButton key={a} radio testId={`guide-axis-${a}`} active={guideAxis === a} onChange={() => onChangeGuideAxis?.(a)}>
                  {label}
                </ToggleButton>
              ))}
            </div>
          </div>
          <button
            type="button"
            disabled={guideCount === 0}
            onClick={() => onClearGuides?.()}
            className="h-5 px-2 text-[11px] bg-[color:var(--h-2a2a2a,#2a2a2a)] border border-[color:var(--h-444444,#444444)] rounded text-[color:var(--h-cccccc,#cccccc)] hover:text-[color:var(--t-white,#fff)] cursor-pointer disabled:opacity-40 disabled:cursor-default"
          >
            Usuń wszystkie ({guideCount})
          </button>
          <span className="text-[11px] text-[color:var(--h-9a9a9a,#9a9a9a)]">Kliknij, aby wstawić. Przeciągnij prowadnicę, aby ją przesunąć; wyciągnięcie poza obraz lub Delete usuwa. Współrzędne: panel Właściwości.</span>
        </div>
      ) : activeTool === 'smart-object' ? (
        /* Obiekt inteligentny: rozmiar płótna obiektu (zawsze w pikselach) i tryb mieszania */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          <div className="flex items-center gap-1.5 bg-[color:var(--h-1e1e1e,#1e1e1e)] px-1.5 py-0.5 rounded border border-[color:var(--h-3e3e3e,#3e3e3e)]">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]" title="Rozmiar płótna obiektu inteligentnego">Płótno obiektu:</label>
            <LengthField
              forcePx
              valuePx={smartSettings.width}
              minPx={1}
              maxPx={16000}
              integerPx
              onCommitPx={(v) => onChangeSmartSettings?.({ width: v })}
              className="w-16 h-5 bg-[color:var(--h-252525,#252525)] border border-[color:var(--h-555555,#555555)] rounded px-1 text-center text-xs text-[color:var(--t-white,#fff)] font-mono focus:outline-none focus:border-[color:var(--h-007acc,#007acc)]"
            />
            <span className="text-[11px] text-[color:var(--h-aaaaaa,#aaaaaa)]">px</span>
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)] ml-1">×</label>
            <LengthField
              forcePx
              valuePx={smartSettings.height}
              minPx={1}
              maxPx={16000}
              integerPx
              onCommitPx={(v) => onChangeSmartSettings?.({ height: v })}
              className="w-16 h-5 bg-[color:var(--h-252525,#252525)] border border-[color:var(--h-555555,#555555)] rounded px-1 text-center text-xs text-[color:var(--t-white,#fff)] font-mono focus:outline-none focus:border-[color:var(--h-007acc,#007acc)]"
            />
            <span className="text-[11px] text-[color:var(--h-aaaaaa,#aaaaaa)]">px</span>
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Tryb mieszania:</label>
            <Select
              value={smartSettings.blendMode}
              onChange={(e) => onChangeSmartSettings?.({ blendMode: e.target.value as SKBlendMode })}
              className={SELECT_CLS}
            >
              {BLEND_MODES.map((mode) => (
                <option key={mode.id} value={mode.id}>
                  {mode.namePl}
                </option>
              ))}
            </Select>
          </div>
          <button
            type="button"
            onClick={() => onInsertDiskImage?.()}
            title="Wstawia obraz z pliku na dysku. Dokument zapamiętuje tylko położenie pliku, współrzędne, rozmiar, kąt i tryb mieszania, bez bitmapy."
            className="h-5 px-2 text-[11px] bg-[color:var(--h-2a2a2a,#2a2a2a)] border border-[color:var(--h-444444,#444444)] rounded text-[color:var(--h-cccccc,#cccccc)] hover:text-[color:var(--t-white,#fff)] cursor-pointer whitespace-nowrap flex-shrink-0"
          >
            Obraz z dysku…
          </button>
          <button
            type="button"
            onClick={() => onRefreshDiskImages?.()}
            title="Wczytuje ponownie z dysku wszystkie obrazy z dysku w tym dokumencie (po zmianie plików w czasie pracy)."
            className="h-5 px-2 text-[11px] bg-[color:var(--h-2a2a2a,#2a2a2a)] border border-[color:var(--h-444444,#444444)] rounded text-[color:var(--h-cccccc,#cccccc)] hover:text-[color:var(--t-white,#fff)] cursor-pointer whitespace-nowrap flex-shrink-0"
          >
            Odśwież
          </button>
          <span className="text-[11px] text-[color:var(--h-9a9a9a,#9a9a9a)]">Kliknij lub przeciągnij (Shift – zachowaj proporcje płótna), aby wstawić. Dwuklik na obiekcie otwiera jego dokument w zakładce.</span>
        </div>
      ) : isShapeTool ? (
        /* Opcje figur geometrycznych */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          {/* Wybór kształtu */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Kształt:</label>
            <Select
 icons={SHAPE_ICONS}
              value={vectorShapeSettings.shapeKind}
              onChange={(e) =>
                onChangeVectorShapeSettings({ shapeKind: e.target.value as ShapeKind })
              }
              className="h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer font-medium"
            >
              <option value="rect">Prostokąt</option>
              <option value="round-rect">Zaokrąglony prostokąt</option>
              <option value="ellipse">Elipsa / Koło</option>
              <option value="triangle">Trójkąt</option>
              <option value="star">Gwiazda</option>
              <option value="polygon">Wielokąt</option>
              <option value="arrow">Strzałka</option>
              <option value="heart">Serce</option>
              <option value="diamond">Romb</option>
            </Select>
          </div>

          {/* Sposób wypełnienia */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Wypełnienie:</label>
            <Select
 icons={FILL_ICONS}
              value={vectorShapeSettings.fillMode}
              onChange={(e) =>
                onChangeVectorShapeSettings({ fillMode: e.target.value as VectorFillMode })
              }
              className="h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer font-medium"
            >
              <option value="none">tylko obrys</option>
              <option value="primary">kolor główny</option>
              <option value="stroke-and-fill">kolor dodatkowy</option>
              <option value="gradient">gradient</option>
              <option value="texture">tekstura</option>
            </Select>
          </div>
          {vectorShapeSettings.fillMode === 'texture' && <FillTextureControls opts={fillTexOpts} onChange={(p) => onChangeFillTexOpts?.(p)} />}
          {vectorShapeSettings.fillMode === 'gradient' && (
              <FillGradientControls
                opts={fillGradientOpts}
                onChange={(p) => onChangeFillGradientOpts?.(p)}
                stops={gradientSettings?.stops}
                primary={primaryColor}
                secondary={secondaryColor}
                label={gradientLabel}
                onOpen={onOpenGradientDialog}
              />
            )}

          {/* Grubość obrysu */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Obrys:</label>
            <LengthField
              valuePx={vectorShapeSettings.strokeWidth}
              minPx={0}
              maxPx={200}
              trackMaxPx={100}
              integerPx={!fractionalUnits}
              onCommitPx={(v) => onChangeVectorShapeSettings({ strokeWidth: v })}
              className="w-14 h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1 text-center text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] font-mono"
            />
            <UnitLabel />
          </div>

          {/* Narożnik */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Narożnik:</label>
            <Select
 icons={JOIN_ICONS}
              value={vectorShapeSettings.strokeCornerJoin}
              onChange={(e) =>
                onChangeVectorShapeSettings({ strokeCornerJoin: e.target.value as StrokeCornerJoin })
              }
              className={SELECT_CLS}
            >
              <option value="miter">Prosty / Ostry</option>
              <option value="round">Zaokrąglony</option>
              <option value="bevel">Ścięty</option>
            </Select>
          </div>

          {/* Wyrównanie obrysu */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Wyrównanie:</label>
            <Select
 icons={STROKE_ALIGN_ICONS}
              value={vectorShapeSettings.strokeAlignment}
              onChange={(e) =>
                onChangeVectorShapeSettings({ strokeAlignment: e.target.value as StrokeAlignment })
              }
              className={SELECT_CLS}
            >
              <option value="center">Do środka</option>
              <option value="inside">Do wewnątrz</option>
              <option value="outside">Do zewnątrz</option>
            </Select>
          </div>

          {/* Wymiary specyficzne dla kształtu (promień, ramiona, boki, grot, trzon) są w panelu Właściwości */}

          {/* Wygładzanie */}
          <ToggleButton active={vectorShapeSettings.antiAliasing} onChange={(v) => onChangeVectorShapeSettings({ antiAliasing: v })}>
            Wygładzanie
          </ToggleButton>

          {/* Tryb mieszania */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Mieszanie:</label>
            <Select
              value={vectorShapeSettings.blendMode}
              onChange={(e) => onChangeVectorShapeSettings({ blendMode: e.target.value as SKBlendMode })}
              className={SELECT_CLS}
            >
              {BLEND_MODES.map((mode) => (
                <option key={mode.id} value={mode.id}>
                  {mode.namePl}
                </option>
              ))}
            </Select>
          </div>
        </div>
      ) : activeTool === 'text' && textSettings && onChangeTextSettings ? (
        /* Opcje narzędzia tekstu */
        <TextOptions
          settings={textSettings}
          onChange={onChangeTextSettings}
          onRequestFocus={onRequestTextFocus}
          onCommit={onCommitLiveVectorSession}
          onCancel={onCancelLiveVectorSession}
        />
      ) : activeTool === 'pipette' ? (
        /* Pasek opcji pipety */
        <div className="flex items-center gap-3.5 flex-1 flex-shrink-0">
          {/* Próbkowanie: Warstwa / Obraz */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Próbkowanie:</label>
            <SegSwitch size="sm" value={pipetteSettings.sampleSource} options={[{ value: 'image', label: 'Obraz' }, { value: 'layer', label: 'Warstwa' }]} onChange={(v) =>
                onChangePipetteSettings({ sampleSource: v as 'image' | 'layer' })
              } />
          </div>

          {/* Średnica obszaru zbierania */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Średnica obszaru:</label>
            <Select
              value={
                [1, 3, 5, 11, 31, 51].includes(pipetteSettings.sampleDiameter)
                  ? pipetteSettings.sampleDiameter
                  : 'custom'
              }
              onChange={(e) => {
                if (e.target.value !== 'custom') {
                  onChangePipetteSettings({ sampleDiameter: parseInt(e.target.value) });
                }
              }}
              className={SELECT_CLS}
            >
              <option value={1}>1 px</option>
              <option value={3}>3 px</option>
              <option value={5}>5 px</option>
              <option value={11}>11 px</option>
              <option value={31}>31 px</option>
              <option value={51}>51 px</option>
              <option value="custom">Własna...</option>
            </Select>

            <div className="flex items-center gap-1">
              <ScrubField
                value={pipetteSettings.sampleDiameter}
                min={1}
                max={101}
                width={92}
                onChange={(v) => onChangePipetteSettings({ sampleDiameter: v })}
              />
              <span className="text-[10px] text-[color:var(--h-888888,#888888)]">px</span>
            </div>
          </div>

          <ToggleButton active={pipetteSettings.showLoupe} onChange={(v) => onChangePipetteSettings({ showLoupe: v })}>
            Pokaż lupę
          </ToggleButton>
        </div>
      ) : activeTool === 'transform-selection' || activeTool === 'transform-content' ? (
        /* Pasek opcji przekształcania */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          {activeTool === 'transform-content' && (
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Próbkowanie:</label>
              <Select
                value={selectionSettings.interpolation || 'bilinear'}
                onChange={(e) =>
                  onChangeSelectionSettings({
                    interpolation: e.target.value as 'nearest-neighbor' | 'bilinear' | 'bicubic',
                  })
                }
                className="h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer font-medium"
              >
                <option value="nearest-neighbor">Najbliższe sąsiedztwo</option>
                <option value="bilinear">Dwuliniowe</option>
                <option value="bicubic">Dwusześcienne</option>
              </Select>
            </div>
          )}

          <div className="flex items-center gap-1 border-l border-[color:var(--h-444444,#444444)] pl-2">
            <button
              type="button"
              onClick={onFlipHorizontal}
              disabled={flipDisabled}
              title={flipDisabled ? 'Niedostępne w trybie perspektywy' : "Odbij poziomo (Lustro w poziomie)"}
              className={`flex items-center gap-1 px-2 h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] rounded border border-[color:var(--h-444444,#444444)] text-[11px] ${flipDisabled ? 'opacity-40 cursor-not-allowed text-[color:var(--h-888888,#888888)]' : 'hover:bg-[color:var(--h-333333,#333333)] text-[color:var(--h-dddddd,#dddddd)] hover:text-[color:var(--t-white,#fff)] cursor-pointer'}`}
            >
              <FlipHorizontal size={13} />
              <span>Odbij w poziomie</span>
            </button>
            <button
              type="button"
              onClick={onFlipVertical}
              disabled={flipDisabled}
              title={flipDisabled ? 'Niedostępne w trybie perspektywy' : "Odbij pionowo (Lustro w pionie)"}
              className={`flex items-center gap-1 px-2 h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] rounded border border-[color:var(--h-444444,#444444)] text-[11px] ${flipDisabled ? 'opacity-40 cursor-not-allowed text-[color:var(--h-888888,#888888)]' : 'hover:bg-[color:var(--h-333333,#333333)] text-[color:var(--h-dddddd,#dddddd)] hover:text-[color:var(--t-white,#fff)] cursor-pointer'}`}
            >
              <FlipVertical size={13} />
              <span>Odbij w pionie</span>
            </button>
          </div>
        </div>
      ) : activeTool === 'ai-select' && engine ? (
        /* Pasek opcji narzędzia „Zaznaczenie AI” */
        <AiSelectOptions
          engine={engine}
          selectionSettings={selectionSettings}
          onChangeSelectionSettings={onChangeSelectionSettings}
          modeSelect={<SelectionModeSelect mode={selectionSettings.mode} onChange={(mode) => onChangeSelectionSettings({ mode })} />}
        />
      ) : isSelectionTool ? (
        /* Pasek opcji zaznaczania */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          <SelectionModeSelect mode={selectionSettings.mode} onChange={(mode) => onChangeSelectionSettings({ mode })} />

          {activeTool === 'select-lasso' && (
            <div className="flex items-center gap-1.5">
              <label
                className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]"
                title="Odręczne: jedno pociągnięcie. Punkt po punkcie: klik = odcinek prosty, przeciągnięcie = linia odręczna od ostatniego punktu. Magnetyczne: ścieżka sama przylega do krawędzi obrazu (po kolorach pikseli), klik zakłada punkt. Enter lub klik w pierwszy punkt zatwierdza, Backspace cofa punkt, Esc anuluje."
              >
                Lasso:
              </label>
              <SegSwitch size="sm" value={selectionSettings.lassoMode ?? 'freehand'} options={[{ value: 'freehand', label: 'Odręczne' }, { value: 'polygon', label: 'Punkt po punkcie' }, { value: 'magnetic', label: 'Magnetyczne' }]} onChange={(v) => onChangeSelectionSettings({ lassoMode: v as SelectionSettings['lassoMode'] })} />
              {selectionSettings.lassoMode === 'magnetic' && (
                <>
                  <SegSwitch size="sm" value={selectionSettings.sampleSource || 'image'} options={[{ value: 'image', label: 'Obraz' }, { value: 'layer', label: 'Warstwa' }]} onChange={(v) => onChangeSelectionSettings({ sampleSource: v as SelectionSettings['sampleSource'] })} />
                  <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]" title="Promień, w którym kursor przyciąga się do najsilniejszej krawędzi">Szerokość:</label>
                  <ScrubField value={selectionSettings.magWidth ?? 10} min={1} max={40} step={1} width={64} suffix=" px" title="Szerokość przyciągania do krawędzi" onChange={(v) => onChangeSelectionSettings({ magWidth: Math.round(v) })} />
                  <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]" title="Im więcej, tym słabsze krawędzie są uznawane za krawędzie">Kontrast:</label>
                  <ScrubField value={selectionSettings.magContrast ?? 30} min={1} max={100} step={1} width={64} suffix="%" title="Kontrast krawędzi" onChange={(v) => onChangeSelectionSettings({ magContrast: Math.round(v) })} />
                  <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]" title="Im więcej, tym gęściej lasso samo zakłada punkty zaczepienia">Częstotliwość:</label>
                  <ScrubField value={selectionSettings.magFreq ?? 50} min={0} max={100} step={1} width={64} suffix="%" title="Częstotliwość punktów" onChange={(v) => onChangeSelectionSettings({ magFreq: Math.round(v) })} />
                </>
              )}
            </div>
          )}

          {/* Zaznaczenie kształtem: wybór kształtu (ta sama lista co w narzędziu Kształty) i opcje ograniczenia rozmiaru */}
          {activeTool === 'select-rect' && (
            <>
              <div className="flex items-center gap-1.5 flex-shrink-0" data-testid="sel-shape-field">
                <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Kształt:</label>
                <Select
                  icons={SHAPE_ICONS}
                  value={selectionSettings.selShapeKind ?? 'rect'}
                  onChange={(e) => onChangeSelectionSettings({ selShapeKind: e.target.value as ShapeKind })}
                  className="h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer font-medium"
                >
                  <option value="rect">Prostokąt</option>
                  <option value="round-rect">Zaokrąglony prostokąt</option>
                  <option value="ellipse">Elipsa / Koło</option>
                  <option value="triangle">Trójkąt</option>
                  <option value="star">Gwiazda</option>
                  <option value="polygon">Wielokąt</option>
                  <option value="arrow">Strzałka</option>
                  <option value="heart">Serce</option>
                  <option value="diamond">Romb</option>
                </Select>
              </div>
              {selectionSettings.selShapeKind === 'round-rect' && (
                <div className="flex items-center gap-1.5">
                  <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Promień:</label>
                  <ScrubField value={vectorShapeSettings.cornerRadius ?? 16} min={0} max={500} trackMax={100} width={92} suffix=" px" onChange={(v) => onChangeVectorShapeSettings({ cornerRadius: Math.round(v) })} />
                </div>
              )}
              {selectionSettings.selShapeKind === 'star' && (
                <>
                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Ramiona:</label>
                    <ScrubField value={vectorShapeSettings.starPoints ?? 5} min={3} max={32} width={80} onChange={(v) => onChangeVectorShapeSettings({ starPoints: Math.round(v) })} />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Głębokość:</label>
                    <ScrubField value={Math.round((vectorShapeSettings.starInnerRatio ?? 0.45) * 100)} min={10} max={90} width={80} suffix="%" onChange={(v) => onChangeVectorShapeSettings({ starInnerRatio: Math.round(v) / 100 })} />
                  </div>
                </>
              )}
              {selectionSettings.selShapeKind === 'polygon' && (
                <div className="flex items-center gap-1.5">
                  <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Boki:</label>
                  <ScrubField value={vectorShapeSettings.polygonSides ?? 6} min={3} max={32} width={80} onChange={(v) => onChangeVectorShapeSettings({ polygonSides: Math.round(v) })} />
                </div>
              )}
              {selectionSettings.selShapeKind === 'arrow' && (
                <>
                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Grot:</label>
                    <ScrubField value={Math.round((vectorShapeSettings.arrowHeadWidth ?? 0.45) * 100)} min={10} max={90} width={80} suffix="%" onChange={(v) => onChangeVectorShapeSettings({ arrowHeadWidth: Math.round(v) / 100 })} />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Trzon:</label>
                    <ScrubField value={Math.round((vectorShapeSettings.arrowShaftThickness ?? 0.35) * 100)} min={5} max={90} width={80} suffix="%" onChange={(v) => onChangeVectorShapeSettings({ arrowShaftThickness: Math.round(v) / 100 })} />
                  </div>
                </>
              )}

              <div className="flex items-center gap-1.5">
                <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Rozmiar:</label>
                <Select
 icons={SELECTION_SIZE_ICONS}
                  value={selectionSettings.constraint || 'normal'}
                  onChange={(e) =>
                    onChangeSelectionSettings({
                      constraint: e.target.value as SelectionSettings['constraint'],
                    })
                  }
                  className="h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer font-medium"
                >
                  <option value="normal">Dowolny rozmiar</option>
                  <option value="fixed-ratio">Ustalone proporcje</option>
                  <option value="fixed-size">Ustalone wymiary</option>
                </Select>
              </div>

              {selectionSettings.constraint === 'fixed-ratio' && (
                <div className="flex items-center gap-1.5 bg-[color:var(--h-1e1e1e,#1e1e1e)] px-1.5 py-0.5 rounded border border-[color:var(--h-3e3e3e,#3e3e3e)]">
                  <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Proporcja:</label>
                  <ScrubField
                    value={selectionSettings.ratioW}
                    min={0.1}
                    max={100}
                    step={0.1}
                    openEnded
                    speed={0.05}
                    width={72}
                    title="Szerokość proporcji"
                    onChange={(v) => onChangeSelectionSettings({ ratioW: v })}
                  />
                  <span className="text-xs text-[color:var(--h-888888,#888888)] font-bold">:</span>
                  <ScrubField
                    value={selectionSettings.ratioH}
                    min={0.1}
                    max={100}
                    step={0.1}
                    openEnded
                    speed={0.05}
                    width={72}
                    title="Wysokość proporcji"
                    onChange={(v) => onChangeSelectionSettings({ ratioH: v })}
                  />
                </div>
              )}

              {selectionSettings.constraint === 'fixed-size' && (
                <div className="flex items-center gap-1.5 bg-[color:var(--h-1e1e1e,#1e1e1e)] px-1.5 py-0.5 rounded border border-[color:var(--h-3e3e3e,#3e3e3e)]">
                  <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Szer.:</label>
                  <ScrubField
                    value={selectionSettings.fixedW}
                    min={1}
                    max={10000}
                    curve={2.5}
                    width={92}
                    onChange={(v) => onChangeSelectionSettings({ fixedW: v })}
                  />
                  <span className="text-[10px] text-[color:var(--h-888888,#888888)]">px</span>

                  <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)] ml-1">Wys.:</label>
                  <ScrubField
                    value={selectionSettings.fixedH}
                    min={1}
                    max={10000}
                    curve={2.5}
                    width={92}
                    onChange={(v) => onChangeSelectionSettings({ fixedH: v })}
                  />
                  <span className="text-[10px] text-[color:var(--h-888888,#888888)]">px</span>
                </div>
              )}
            </>
          )}

          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Wtapianie:</label>
            <ScrubField
              value={selectionSettings.feather}
              min={0}
              max={100}
              width={64}
              onChange={(v) => onChangeSelectionSettings({ feather: v })}
            />
            <span className="text-[10px] text-[color:var(--h-888888,#888888)]">px</span>
          </div>

          {activeTool === 'magic-wand' && (
            <>
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Tolerancja:</label>
                <ScrubField
                  value={selectionSettings.tolerance}
                  min={0}
                  max={100}
                  width={92}
                  onChange={(v) => onChangeSelectionSettings({ tolerance: v })}
                />

              </div>

              <WandMetricField value={selectionSettings.wandMetric} onChange={(v) => onChangeSelectionSettings({ wandMetric: v })} />

              <div className="flex items-center gap-1.5">
                <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Zakres:</label>
                <SegSwitch size="sm" value={selectionSettings.wandMode} options={[{ value: 'contiguous', label: 'Obszar ciągły' }, { value: 'global', label: 'Cały obraz' }]} onChange={(v) =>
                    onChangeSelectionSettings({
                      wandMode: v as SelectionSettings['wandMode'],
                    })
                  } />
              </div>

              {/* Próbkowanie dla Magicznej różdżki (Obraz / Warstwa) */}
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Próbkowanie:</label>
                <SegSwitch size="sm" value={selectionSettings.sampleSource || 'image'} options={[{ value: 'image', label: 'Obraz' }, { value: 'layer', label: 'Warstwa' }]} onChange={(v) =>
                    onChangeSelectionSettings({
                      sampleSource: v as 'image' | 'layer',
                    })
                  } />
              </div>
            </>
          )}
        </div>
      ) : activeTool === 'gradient' ? (
        /* Pasek opcji gradientu */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          {/* Wybór gradientu: presety i własne punkty (okno „Gradient”) */}
          <GradientPickerButton stops={gradientSettings?.stops} primary={primaryColor} secondary={secondaryColor} label={gradientLabel} onClick={onOpenGradientDialog} testId="gradient-picker-btn" />
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Kształt:</label>
            <Select
 icons={GRADIENT_ICONS}
              value={gradientSettings?.type || 'linear'}
              onChange={(e) =>
                onChangeGradientSettings?.({ type: e.target.value as GradientSettings['type'] })
              }
              className={SELECT_CLS}
            >
              <option value="linear">Liniowy</option>
              <option value="radial">Kolisty</option>
              <option value="reflected">Lustrzany</option>
              <option value="diamond">Diamentowy</option>
              <option value="conic">Stożkowy</option>
              <option value="spiral-left">Spirala lewa</option>
              <option value="spiral-right">Spirala prawa</option>
            </Select>
          </div>

          {/* Powtarzanie */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Powtarzanie:</label>
            <SegSwitch size="sm" value={gradientSettings?.repeat || 'none'} options={[{ value: 'none', label: 'Nie powtarzaj' }, { value: 'repeat', label: 'Powtarzaj' }]} onChange={(v) =>
                onChangeGradientSettings?.({ repeat: v as any })
              } />
          </div>

          {/* Mieszanie */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Mieszanie:</label>
            <Select
              value={gradientSettings?.blendMode || 'SrcOver'}
              onChange={(e) =>
                onChangeGradientSettings?.({ blendMode: e.target.value as SKBlendMode })
              }
              className={SELECT_CLS}
            >
              {BLEND_MODES.map((mode) => (
                <option key={mode.id} value={mode.id}>
                  {mode.namePl}
                </option>
              ))}
            </Select>
          </div>

          <ToggleButton
            active={!!gradientSettings?.reverse}
            onChange={(v) => onChangeGradientSettings?.({ reverse: v })}
            title="Odwróć kierunek kolorów gradientu"
          >
            <ArrowLeftRight size={12} />
            <span>Odwróć</span>
          </ToggleButton>
        </div>
      ) : activeTool === 'bucket' ? (
        /* Pasek opcji wiadra z farbą */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          {/* Czym wypełniać */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Wypełnienie:</label>
            <SegSwitch size="sm" value={fillTexOpts.bucket ? 'texture' : 'color'} options={[{ value: 'color', label: 'Kolor' }, { value: 'texture', label: 'Tekstura' }]} onChange={(v) => onChangeFillTexOpts?.({ bucket: v === 'texture' })} />
          </div>
          {fillTexOpts.bucket && <FillTextureControls opts={fillTexOpts} onChange={(p) => onChangeFillTexOpts?.(p)} />}

          {/* Tolerancja */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Tolerancja:</label>
            <ScrubField
              value={selectionSettings.tolerance}
              min={0}
              max={100}
              width={92}
              onChange={(v) => onChangeSelectionSettings({ tolerance: v })}
            />

          </div>

          <WandMetricField value={selectionSettings.wandMetric} onChange={(v) => onChangeSelectionSettings({ wandMetric: v })} />

          {/* Zakres / Ciągłość */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Zakres:</label>
            <SegSwitch size="sm" value={selectionSettings.wandMode || 'contiguous'} options={[{ value: 'contiguous', label: 'Obszar ciągły' }, { value: 'global', label: 'Cały obraz' }]} onChange={(v) =>
                onChangeSelectionSettings({
                  wandMode: v as SelectionSettings['wandMode'],
                })
              } />
          </div>

          {/* Próbkowanie */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Próbkowanie:</label>
            <SegSwitch size="sm" value={selectionSettings.sampleSource || 'image'} options={[{ value: 'image', label: 'Obraz' }, { value: 'layer', label: 'Warstwa' }]} onChange={(v) =>
                onChangeSelectionSettings({
                  sampleSource: v as SelectionSettings['sampleSource'],
                })
              } />
          </div>

          {/* Wygładzanie */}
          <ToggleButton active={brushSettings.antiAliasing} onChange={(v) => onChangeSettings({ antiAliasing: v })}>
            Wygładzanie
          </ToggleButton>

          {/* Tryb mieszania */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Mieszanie:</label>
            <Select
              value={brushSettings.blendMode}
              onChange={(e) => onChangeSettings({ blendMode: e.target.value as SKBlendMode })}
              className={SELECT_CLS}
            >
              {BLEND_MODES.map((mode) => (
                <option key={mode.id} value={mode.id}>
                  {mode.namePl}
                </option>
              ))}
            </Select>
          </div>
        </div>
      ) : activeTool === 'correction-brush' ? (
        /* Pasek opcji pędzla korekcyjnego */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          {/* Rodzaj korekcji */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Działanie:</label>
            <Select
 icons={CORRECTION_BRUSH_ICONS}
              value={correctionBrushSettings.brushType}
              onChange={(e) =>
                onChangeCorrectionBrushSettings?.({
                  brushType: e.target.value as CorrectionBrushType,
                })
              }
              className="h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer font-medium"
            >
              <option value="dodge-burn">Rozjaśnij / Ściemnij</option>
              <option value="blur-sharpen">Rozmyj / Wyostrz</option>
              <option value="saturate-desaturate">Saturuj / Desaturuj</option>
            </Select>
          </div>

          {/* Rozmiar */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Rozmiar:</label>
            <ScrubField
              value={correctionBrushSettings.size}
              min={1}
              max={2000}
              curve={2.6}
              width={92}
              onChange={(v) => onChangeCorrectionBrushSettings?.({ size: v })}
            />

          </div>

          {/* Twardość */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Twardość:</label>
            <ScrubField value={correctionBrushSettings.hardness} min={0} max={100} suffix="%" width={80} onChange={(v) => onChangeCorrectionBrushSettings?.({ hardness: v })} />
          </div>

          {/* Wygładzanie */}
          <ToggleButton active={correctionBrushSettings.antiAliasing} onChange={(v) => onChangeCorrectionBrushSettings?.({ antiAliasing: v })}>
            Wygładzanie
          </ToggleButton>

          {/* Odstęp */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Odstęp:</label>
            <ScrubField
              value={correctionBrushSettings.spacing}
              min={1}
              max={500}
              curve={2.2}
              width={92}
              onChange={(v) => onChangeCorrectionBrushSettings?.({ spacing: v })}
            />
            <span className="text-[10px] text-[color:var(--h-888888,#888888)]">%</span>

          </div>

          {/* Odwróć działanie */}
          <ToggleButton divider active={correctionBrushSettings.invertAction} onChange={(v) => onChangeCorrectionBrushSettings?.({ invertAction: v })}>
            Odwróć działanie
          </ToggleButton>

          {/* Intensywność (zależna od kanału Alfa) */}
          <IntensityField primaryColor={primaryColor} onChange={onChangePrimaryColorAlpha} />
        </div>
      ) : activeTool === 'color-replace' ? (
        /* Pasek opcji pędzla zmiany koloru */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          {/* Tryb: Pojedynczy / Kolor dodatkowy */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Tryb:</label>
            <SegSwitch size="sm" value={colorReplaceSettings.mode} options={[{ value: 'single', label: 'Pojedynczy (próbkowany)' }, { value: 'secondary', label: 'Kolor dodatkowy' }]} onChange={(v) =>
                onChangeColorReplaceSettings?.({
                  mode: v as ColorReplaceMode,
                })
              } />
          </div>

          {/* Tolerancja */}
          <div className="flex items-center gap-1.5 border-l border-[color:var(--h-444444,#444444)] pl-2.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Tolerancja:</label>
            <ScrubField
              value={colorReplaceSettings.tolerance}
              min={0}
              max={100}
              width={92}
              onChange={(v) => onChangeColorReplaceSettings?.({ tolerance: v })}
            />
            <span className="text-[10px] text-[color:var(--h-888888,#888888)] font-mono w-6">{colorReplaceSettings.tolerance}%</span>

          </div>

          {/* Rozmiar */}
          <div className="flex items-center gap-1.5 border-l border-[color:var(--h-444444,#444444)] pl-2.5">
            <label className="text-[11px] whitespace-nowrap">Rozmiar:</label>
            <ScrubField
              value={colorReplaceSettings.size}
              min={1}
              max={2000}
              curve={2.6}
              width={92}
              onChange={(v) => onChangeColorReplaceSettings?.({ size: v })}
            />

          </div>

          {/* Twardość */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Twardość:</label>
            <ScrubField value={colorReplaceSettings.hardness} min={0} max={100} suffix="%" width={80} onChange={(v) => onChangeColorReplaceSettings?.({ hardness: v })} />
          </div>

          {/* Wygładzanie */}
          <ToggleButton active={colorReplaceSettings.antiAliasing} onChange={(v) => onChangeColorReplaceSettings?.({ antiAliasing: v })}>
            Wygładzanie
          </ToggleButton>

          {/* Odstęp */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Odstęp:</label>
            <ScrubField
              value={colorReplaceSettings.spacing}
              min={1}
              max={500}
              curve={2.2}
              width={92}
              onChange={(v) => onChangeColorReplaceSettings?.({ spacing: v })}
            />
            <span className="text-[10px] text-[color:var(--h-888888,#888888)]">%</span>

          </div>
        </div>
      ) : activeTool === 'stamp' ? (
        /* Pasek opcji pieczątki */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          {/* Rozmiar */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Rozmiar:</label>
            <ScrubField
              value={stampSettings.size}
              min={1}
              max={2000}
              curve={2.6}
              width={92}
              onChange={(v) => onChangeStampSettings?.({ size: v })}
            />

          </div>

          {/* Twardość */}
          <div className="flex items-center gap-1.5 border-l border-[color:var(--h-444444,#444444)] pl-2.5">
            <label className="text-[11px] whitespace-nowrap">Twardość:</label>
            <ScrubField value={stampSettings.hardness} min={0} max={100} suffix="%" width={80} onChange={(v) => onChangeStampSettings?.({ hardness: v })} />
          </div>

          {/* Wygładzanie */}
          <ToggleButton divider active={stampSettings.antiAliasing} onChange={(v) => onChangeStampSettings?.({ antiAliasing: v })}>
            Wygładzanie
          </ToggleButton>

          {/* Odstęp */}
          <div className="flex items-center gap-1.5 border-l border-[color:var(--h-444444,#444444)] pl-2.5">
            <label className="text-[11px] whitespace-nowrap">Odstęp:</label>
            <ScrubField
              value={stampSettings.spacing}
              min={1}
              max={500}
              curve={2.2}
              width={92}
              onChange={(v) => onChangeStampSettings?.({ spacing: v })}
            />
            <span className="text-[10px] text-[color:var(--h-888888,#888888)]">%</span>

          </div>

          {/* Tryb mieszania */}
          <div className="flex items-center gap-1.5 border-l border-[color:var(--h-444444,#444444)] pl-2.5">
            <label className="text-[11px] whitespace-nowrap">Mieszanie:</label>
            <Select
              value={stampSettings.blendMode}
              onChange={(e) => onChangeStampSettings?.({ blendMode: e.target.value as SKBlendMode })}
              className={SELECT_CLS}
            >
              {BLEND_MODES.map((mode) => (
                <option key={mode.id} value={mode.id}>
                  {mode.namePl}
                </option>
              ))}
            </Select>
          </div>

          {/* Próbkowanie (obraz / warstwa) */}
          <div className="flex items-center gap-1.5 border-l border-[color:var(--h-444444,#444444)] pl-2.5">
            <label className="text-[11px] whitespace-nowrap">Próbkowanie:</label>
            <SegSwitch size="sm" value={stampSettings.sampleSource} options={[{ value: 'image', label: 'Obraz' }, { value: 'layer', label: 'Warstwa' }]} onChange={(v) => onChangeStampSettings?.({ sampleSource: v as StampSampleSource })} />
          </div>

          {/* Punkt bazowy (nieruchomy / wybrany / względny) */}
          <div className="flex items-center gap-1.5 border-l border-[color:var(--h-444444,#444444)] pl-2.5">
            <label className="text-[11px] whitespace-nowrap">Punkt bazowy:</label>
            <Select
 icons={STAMP_SOURCE_ICONS}
              value={stampSettings.sourceMode}
              onChange={(e) => onChangeStampSettings?.({ sourceMode: e.target.value as StampSourceMode })}
              className={SELECT_CLS}
            >
              <option value="relative">Względny</option>
              <option value="selected">Wybrany</option>
              <option value="fixed">Nieruchomy</option>
            </Select>
          </div>

          {/* Krycie (z kanału alfa koloru) */}
          <div className="flex items-center gap-1.5 border-l border-[color:var(--h-444444,#444444)] pl-2.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Krycie:</label>
            <ScrubField
              value={Math.round(((primaryColor?.a ?? 255) / 255) * 100)}
              min={1}
              max={100}
              suffix="%"
              width={80}
              onChange={(v) => onChangePrimaryColorAlpha?.(Math.round((v / 100) * 255))}
              title="Krycie pieczątki (kanał alfa)"
            />
          </div>
        </div>
      ) : activeTool === 'deform' ? (
        /* Pasek opcji deformacji */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          {/* Rodzaj działania */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]">Działanie:</label>
            <Select
 icons={DEFORM_ICONS}
              value={deformSettings.actionType}
              onChange={(e) =>
                onChangeDeformSettings?.({
                  actionType: e.target.value as DeformActionType,
                })
              }
              className="h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer font-medium"
            >
              <option value="expand-shrink">Zwiększ / Zmniejsz</option>
              <option value="smudge">Przesuń</option>
              <option value="twirl">Obróć</option>
            </Select>
          </div>

          {/* Rozmiar */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Rozmiar:</label>
            <ScrubField
              value={deformSettings.size}
              min={1}
              max={2000}
              curve={2.6}
              width={92}
              onChange={(v) => onChangeDeformSettings?.({ size: v })}
            />

          </div>

          {/* Twardość */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Twardość:</label>
            <ScrubField value={deformSettings.hardness} min={0} max={100} suffix="%" width={80} onChange={(v) => onChangeDeformSettings?.({ hardness: v })} />
          </div>

          {/* Wygładzanie */}
          <ToggleButton active={deformSettings.antiAliasing} onChange={(v) => onChangeDeformSettings?.({ antiAliasing: v })}>
            Wygładzanie
          </ToggleButton>

          {/* Odstęp */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Odstęp:</label>
            <ScrubField
              value={deformSettings.spacing}
              min={1}
              max={500}
              curve={2.2}
              width={92}
              onChange={(v) => onChangeDeformSettings?.({ spacing: v })}
            />
            <span className="text-[10px] text-[color:var(--h-888888,#888888)]">%</span>

          </div>

          {/* Odwróć działanie */}
          <ToggleButton divider active={deformSettings.invertAction} onChange={(v) => onChangeDeformSettings?.({ invertAction: v })}>
            Odwróć działanie
          </ToggleButton>

          {/* Intensywność (zależna od kanału Alfa) */}
          <IntensityField primaryColor={primaryColor} onChange={onChangePrimaryColorAlpha} />
        </div>
      ) : activeTool === 'patch' ? (
        /* Pasek opcji Łatki (inpainting) */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Rozmiar:</label>
            <ScrubField
              value={patchSettings.size}
              min={1}
              max={2000}
              curve={2.6}
              width={92}
              onChange={(v) => onChangePatchSettings?.({ size: v })}
              title="Średnica pędzla, którym zamalowujesz usuwany obiekt"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Twardość:</label>
            <ScrubField
              value={patchSettings.hardness}
              min={0}
              max={100}
              suffix="%"
              width={80}
              onChange={(v) => onChangePatchSettings?.({ hardness: v })}
              title="Im mniej, tym szerszy i miększy brzeg wypełnienia (płynne przejście w oryginał)"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Poszerz maskę:</label>
            <ScrubField
              value={patchSettings.grow}
              min={0}
              max={50}
              suffix=" px"
              width={80}
              onChange={(v) => onChangePatchSettings?.({ grow: v })}
              title="O ile pikseli poszerzyć zamalowany obszar, żeby objąć obwódki i półcienie usuwanego obiektu"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Jakość:</label>
            <SegSwitch
              size="sm"
              value={patchSettings.quality}
              options={[{ value: 'fast', label: 'Szybko' }, { value: 'normal', label: 'Standard' }, { value: 'high', label: 'Dokładnie' }]}
              onChange={(v) => onChangePatchSettings?.({ quality: v as PatchQuality })}
            />
          </div>
          <span className="text-[10px] text-[color:var(--h-888888,#888888)] whitespace-nowrap">Zamaluj obiekt – wypełnienie nastąpi po puszczeniu przycisku</span>
        </div>
      ) : activeTool === 'pan' || activeTool === 'zoom' ? (
        /* W narzędziu rączka i lupa nic nie ma być w opcjach */
        <div className="flex-1"></div>
      ) : activeTool === 'vector-select' ? (
        /* Manipulacja: tryb zaznaczania obiektów jak w zaznaczaniu prostokątnym */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          <SelectionModeSelect mode={selectionSettings.mode} onChange={(mode) => onChangeSelectionSettings({ mode })} />
          {multiObjects && multiObjects.length >= 2 && onMultiPatch && currentFillGradient && currentFillTexture && (
            <MultiVectorOptions
              objects={multiObjects}
              onPatch={onMultiPatch}
              fillGradient={currentFillGradient}
              fillTexture={currentFillTexture}
              fillGradientOpts={fillGradientOpts}
              onChangeFillGradientOpts={onChangeFillGradientOpts}
              fillTexOpts={fillTexOpts}
              onChangeFillTexOpts={onChangeFillTexOpts}
              gradientSettings={gradientSettings}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
              gradientLabel={gradientLabel}
              onOpenGradientDialog={onOpenGradientDialog}
              fractionalUnits={fractionalUnits}
            />
          )}
        </div>
      ) : (
        /* Pasek opcji pędzla i gumki */
        <div className="flex items-center gap-3 flex-1 flex-shrink-0">
          {/* Okno pełnych ustawień pędzla (presety, końcówka, dynamika) */}
          <button
            type="button"
            data-testid="brush-settings-btn"
            onClick={onOpenBrushSettings}
            title="Ustawienia pędzla: presety, kształt, kąt, dynamika nacisku pisaka… (F5)"
            className="h-5 px-2 flex items-center gap-1.5 rounded border text-[11px] whitespace-nowrap cursor-pointer flex-shrink-0 bg-[color:var(--h-282828,#282828)] border-[color:var(--h-3e3e3e,#3e3e3e)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)]"
          >
            <Brush size={12} />
            <span className="max-w-[130px] truncate">{brushPresetLabel || 'Pędzel…'}</span>
          </button>

          {/* Rozmiar pędzla */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Rozmiar:</label>
            <ScrubField
              value={brushSettings.size}
              min={1}
              max={2000}
              curve={2.6}
              width={92}
              onChange={(v) => onChangeSettings({ size: v })}
            />

          </div>

          {/* Twardość */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Twardość:</label>
            <ScrubField value={brushSettings.hardness} min={0} max={100} suffix="%" width={80} onChange={(v) => onChangeSettings({ hardness: v })} />
          </div>

          {/* Wygładzanie */}
          <ToggleButton active={brushSettings.antiAliasing} onChange={(v) => onChangeSettings({ antiAliasing: v })}>
            Wygładzanie
          </ToggleButton>

          {/* Odstęp */}
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] whitespace-nowrap">Odstęp:</label>
            <ScrubField
              value={brushSettings.spacing}
              min={1}
              max={500}
              curve={2.2}
              width={92}
              onChange={(v) => onChangeSettings({ spacing: v })}
            />
            <span className="text-[10px] text-[color:var(--h-888888,#888888)]">%</span>

          </div>

          {/* Szybkie przypisanie nacisku pisaka (pełne ustawienia dynamiki w oknie pędzla) */}
          {(['dynSize', 'dynFlow'] as const).map((k) => {
            const pr = brushSettings.params ?? defaultParams();
            return (
              <ToggleButton
                key={k}
                divider={k === 'dynSize'}
                active={pr[k].src === 'pressure'}
                title={k === 'dynSize' ? 'Nacisk pisaka zmienia rozmiar (zakres w ustawieniach pędzla)' : 'Nacisk pisaka zmienia przepływ, czyli przezroczystość śladu (zakres w ustawieniach pędzla)'}
                onChange={(v) => onChangeSettings({ params: { ...pr, [k]: { ...pr[k], src: v ? 'pressure' : 'none' } } })}
              >
                {k === 'dynSize' ? 'Nacisk: rozmiar' : 'Nacisk: przepływ'}
              </ToggleButton>
            );
          })}

          {/* Blokada przezroczystości: pędzel koloruje tylko istniejące piksele */}
          {activeTool === 'brush' && (
            <ToggleButton
              testId="brush-lock-alpha"
              active={!!brushSettings.lockAlpha}
              onChange={(v) => onChangeSettings({ lockAlpha: v })}
              title="Blokada przezroczystości: pędzel zmienia tylko kolor istniejących pikseli i nie dodaje krycia w przezroczystych miejscach"
            >
              <Opacity size={12} />
              Blokada przezr.
            </ToggleButton>
          )}

          {/* Tryb mieszania */}
          {activeTool !== 'eraser' && (
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] whitespace-nowrap">Tryb:</label>
              <Select
                value={brushSettings.blendMode}
                onChange={(e) => onChangeSettings({ blendMode: e.target.value as SKBlendMode })}
                className={SELECT_CLS}
              >
                {BLEND_MODES.map((mode) => (
                  <option key={mode.id} value={mode.id}>
                    {mode.namePl}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {/* Symetria rysowania: tylko pędzel i gumka (osie pokazuje nakładka na płótnie) */}
          {(activeTool === 'brush' || activeTool === 'eraser') && <SymmetryControls />}
        </div>
      )}


    </div>
    </CompactSelectCtx.Provider>
  );
};
