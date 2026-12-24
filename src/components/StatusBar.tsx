/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ScrubField } from './ScrubField.tsx';
import { ZoomIn, ZoomOut, Maximize, FlipHorizontal2, RotateCw, Magnet, Hash, Ruler, Grid3x3, Sparkles } from 'lucide-react';
import { settings, useSettings } from '../core/Settings.ts';
import { LENGTH_UNITS, LengthUnit, UNIT_LABEL, fmtUnit } from '../core/Units.ts';

interface StatusBarProps {
  /** Podpowiedź narzędzia w formie „Nazwa (klawisz): opis”; część przed pierwszym „: ” jest wyróżniona. */
  statusText: string;
  docWidth: number;
  docHeight: number;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onActualSize: () => void;
  onFitWindow: () => void;
  /** Obrót widoku (stopnie) i odbicie poziome widoku */
  viewAngle?: number;
  viewFlip?: boolean;
  onViewAngle?: (a: number) => void;
  onViewFlip?: () => void;
  onViewReset?: () => void;
  /** Dokument obiektu inteligentnego: wymiary zawsze w pikselach, przełącznik jednostek nieaktywny. */
  unitsLocked?: boolean;
  unit?: LengthUnit;
  onUnitChange?: (u: LengthUnit) => void;
  dpi?: number;
  snapEnabled?: boolean;
  onToggleSnap?: () => void;
  guidesVisible?: boolean;
  onToggleGuides?: () => void;
  rulersVisible?: boolean;
  onToggleRulers?: () => void;
  gridVisible?: boolean;
  onToggleGrid?: () => void;
  effectsVisible?: boolean;
  onToggleEffects?: () => void;
}

/** Wygląd jak przyciski w pasku opcji narzędzi i panelach: ramka, a włączony przełącznik w kolorze akcentu. */
const BTN_BASE = 'h-5 w-6 flex items-center justify-center rounded border cursor-pointer flex-shrink-0 transition-colors';
const BTN_OFF =
  'bg-[color:var(--h-282828,#282828)] border-[color:var(--h-3e3e3e,#3e3e3e)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)]';
const BTN_ON = 'bg-[color:var(--h-094771,#094771)] border-[color:var(--h-007acc,#007acc)] text-white';

/** Bez przejmowania fokusu, żeby np. edytor tekstu na płótnie zachował kursor. */
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

export const StatusBar: React.FC<StatusBarProps> = ({
  statusText,
  docWidth,
  docHeight,
  zoom,
  onZoomIn,
  onZoomOut,
  onActualSize,
  onFitWindow,
  viewAngle = 0,
  viewFlip = false,
  onViewAngle,
  onViewFlip,
  onViewReset,
  unitsLocked = false,
  unit = 'px',
  onUnitChange,
  dpi = 96,
  snapEnabled = false,
  onToggleSnap,
  guidesVisible = true,
  onToggleGuides,
  rulersVisible = false,
  onToggleRulers,
  gridVisible = false,
  onToggleGrid,
  effectsVisible = true,
  onToggleEffects,
}) => {
  const cfg = useSettings();
  const seg = (active: boolean, locked: boolean) =>
    `h-full px-2 text-[10.5px] transition-colors border -ml-px first:ml-0 first:rounded-l last:rounded-r ${
      active
        ? 'relative z-10 border-[color:var(--h-007acc,#007acc)] bg-[color:var(--h-094771,#094771)] text-white font-semibold'
        : 'border-[color:var(--h-3e3e3e,#3e3e3e)] bg-[color:var(--h-282828,#282828)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)]'
    } ${locked ? 'opacity-60 cursor-default' : 'cursor-pointer'}`;

  const toggle = (testId: string, on: boolean, title: string, onClick: (() => void) | undefined, icon: React.ReactNode) => (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-testid={testId}
      title={title}
      onMouseDown={keepFocus}
      onClick={() => onClick?.()}
      className={`${BTN_BASE} ${on ? BTN_ON : BTN_OFF}`}
    >
      {icon}
    </button>
  );

  const action = (title: string, onClick: () => void, icon: React.ReactNode, testId?: string) => (
    <button type="button" data-testid={testId} title={title} onMouseDown={keepFocus} onClick={onClick} className={`${BTN_BASE} ${BTN_OFF}`}>
      {icon}
    </button>
  );

  // Podpowiedź: nazwa narzędzia (z klawiszem) wyróżniona, dalej opis
  const sep = statusText.indexOf(': ');
  const hintTitle = sep > 0 ? statusText.slice(0, sep) : '';
  const hintBody = sep > 0 ? statusText.slice(sep + 2) : statusText;

  return (
    <div className="h-7 bg-[color:var(--h-1e1e1e,#1e1e1e)] text-[color:var(--h-cccccc,#cccccc)] border-t border-[color:var(--h-111111,#111111)] select-none flex items-center gap-3 px-3 text-[11px] font-normal z-20 shadow-md">
      {/* Lewa sekcja: wymiary obrazu */}
      <span className="opacity-90 whitespace-nowrap">
        {`${fmtUnit(docWidth, unit, dpi)} × ${fmtUnit(docHeight, unit, dpi)} ${UNIT_LABEL[unit]}`}
      </span>

      {/* Zoom */}
      <div className="flex items-center gap-1 whitespace-nowrap" title="Powiększenie">
        {action('Pomniejsz (Ctrl+−)', onZoomOut, <ZoomOut size={12} />, 'status-zoom-out')}
        <button
          type="button"
          data-testid="status-zoom-actual"
          title="Rozmiar rzeczywisty 100% (Ctrl+0)"
          onMouseDown={keepFocus}
          onClick={onActualSize}
          className={`h-5 min-w-[46px] px-1.5 rounded border text-[11px] tabular-nums cursor-pointer transition-colors ${BTN_OFF}`}
        >
          {Math.round(zoom * 100)}%
        </button>
        {action('Powiększ (Ctrl++)', onZoomIn, <ZoomIn size={12} />, 'status-zoom-in')}
        {action('Dopasuj do okna (Ctrl+9)', onFitWindow, <Maximize size={12} />, 'status-zoom-fit')}
      </div>

      {/* Obrót i odbicie widoku (nie zmienia dokumentu) */}
      <div className="flex items-center gap-1 whitespace-nowrap" title="Obrót widoku">
        <RotateCw size={12} className="opacity-70" />
        <ScrubField
          testId="status-view-angle"
          value={Math.round(viewAngle * 100) / 100}
          min={-180}
          max={180}
          step={1}
          suffix="°"
          width={56}
          title="Obrót widoku w stopniach (przeciągnij, wpisz wartość albo użyj Shift+Spacja+przeciąganie myszą)"
          onChange={(v) => onViewAngle?.(v)}
        />
        {toggle('status-view-flip', viewFlip, 'Odbij widok poziomo (lustro; dokument się nie zmienia)', onViewFlip, <FlipHorizontal2 size={12} />)}
        {(viewAngle !== 0 || viewFlip) && action('Zeruj obrót i odbicie widoku', () => onViewReset?.(), <span className="text-[10px] leading-none">0°</span>, 'status-view-reset')}
      </div>

      {/* Podpowiedź narzędzia */}
      <div
        id="status-bar-hint"
        data-testid="status-hint"
        className="flex-1 min-w-0 truncate text-[color:var(--h-9a9a9a,#9a9a9a)]"
        title={statusText || undefined}
      >
        {hintTitle && <span className="font-semibold text-[color:var(--h-cccccc,#cccccc)]">{hintTitle}: </span>}
        {hintBody}
      </div>

      {/* Rozmiar zaznaczenia lub edytowanego obiektu (wypełnia płótno) */}
      <span id="status-bar-size" data-testid="status-size" style={{ display: 'none' }} className="shrink-0 whitespace-nowrap font-mono text-[11px] text-[color:var(--h-cccccc,#cccccc)]" />

      {/* Przełącznik jednostki wymiarów */}
      <div className="flex items-center whitespace-nowrap">
        <div className="flex h-5" title="Jednostka wymiarów">
          {LENGTH_UNITS.map((u) => (
            <button
              key={u}
              type="button"
              data-testid={`status-unit-${u}`}
              disabled={unitsLocked}
              onMouseDown={keepFocus}
              onClick={() => onUnitChange?.(u)}
              className={seg(unit === u, unitsLocked)}
            >
              {UNIT_LABEL[u]}
            </button>
          ))}
        </div>
      </div>

      {/* Tryb renderu: warstwy wektorowe w pikselach płótna albo ostro, w pikselach ekranu */}
      <div className="flex h-5 whitespace-nowrap" title="Tryb renderu: Piksele - obiekty wektorowe w pikselach płótna; Wektory - ostro, w pikselach ekranu (płynność zależy od liczby obiektów)">
        {(['pixels', 'vectors'] as const).map((m) => (
          <button
            key={m}
            type="button"
            data-testid={`status-render-${m}`}
            onMouseDown={keepFocus}
            onClick={() => settings.set({ vectorRender: m })}
            className={seg(cfg.vectorRender === m, false)}
          >
            {m === 'pixels' ? 'Piksele' : 'Wektory'}
          </button>
        ))}
      </div>

      {/* Przełączniki widoku */}
      <div className="flex items-center gap-1 whitespace-nowrap">
        {toggle('status-effects', effectsVisible, 'Pokazuj efekty: korekcje, filtry i stylizacje na płótnie (eksport zawsze je uwzględnia)', onToggleEffects, <Sparkles size={12} />)}
        {toggle('status-snap', snapEnabled, 'Przyciąganie', onToggleSnap, <Magnet size={12} />)}
        {toggle('status-rulers', rulersVisible, 'Linijka', onToggleRulers, <Ruler size={12} />)}
        {toggle('status-grid', gridVisible, 'Siatka pikseli (przy dużym powiększeniu)', onToggleGrid, <Grid3x3 size={12} />)}
        {toggle('status-guides', guidesVisible, 'Prowadnice', onToggleGuides, <Hash size={12} />)}
      </div>

      {/* Współrzędne kursora */}
      <span id="status-bar-cursor-pos" className="w-[200px] shrink-0 overflow-hidden whitespace-nowrap text-right font-mono text-[11px] opacity-90">
        Pozycja: 0, 0
      </span>
    </div>
  );
};
