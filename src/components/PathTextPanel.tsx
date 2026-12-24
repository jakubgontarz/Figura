/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ScrubField } from './ScrubField.tsx';
import type { TextAlign } from '../core/types.ts';

export interface PathTextValues {
  text: string;
  align: TextAlign;
  offset: number;
  gap: number;
  fontSize: number;
  letterSpacing: number;
}

const ALIGNS: { id: TextAlign; label: string; hint: string }[] = [
  { id: 'left', label: 'Do początku', hint: 'Tekst zaczyna się na początku ścieżki (plus przesunięcie)' },
  { id: 'center', label: 'Środek', hint: 'Tekst wyśrodkowany na ścieżce' },
  { id: 'right', label: 'Do końca', hint: 'Tekst kończy się na końcu ścieżki' },
  { id: 'justify', label: 'Równomiernie', hint: 'Litery rozłożone równomiernie na całej ścieżce' },
];

const btn = (on: boolean): React.CSSProperties => ({
  height: 20,
  padding: '0 7px',
  borderRadius: 4,
  border: '1px solid #3e3e3e',
  background: on ? '#007acc' : '#282828',
  color: on ? '#fff' : '#ccc',
  fontSize: 11,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
});

/** Pływający panel edycji tekstu wzdłuż ścieżki (treść, wyrównanie, przesunięcie, odstęp od ścieżki, kierunek, zwolnienie). */
export const PathTextPanel: React.FC<{
  v: PathTextValues;
  onChange: (patch: Partial<PathTextValues>) => void;
  onReverse: () => void;
  onRelease: () => void;
}> = ({ v, onChange, onReverse, onRelease }) => (
  <div
    data-testid="path-text-panel"
    onPointerDown={(e) => e.stopPropagation()}
    onMouseDown={(e) => e.stopPropagation()}
    onDoubleClick={(e) => e.stopPropagation()}
    onContextMenu={(e) => e.stopPropagation()}
    style={{
      position: 'absolute',
      left: 8,
      top: 8,
      zIndex: 40,
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 6,
      maxWidth: 'calc(100% - 16px)',
      padding: 6,
      borderRadius: 6,
      border: '1px solid #454545',
      background: '#252526ee',
      color: '#ccc',
      fontSize: 11,
    }}
  >
    <span style={{ opacity: 0.8 }}>Tekst na ścieżce:</span>
    <input
      data-testid="path-text-input"
      value={v.text}
      onChange={(e) => onChange({ text: e.target.value })}
      onKeyDown={(e) => e.stopPropagation()}
      style={{ height: 20, width: 180, padding: '0 6px', borderRadius: 4, border: '1px solid #3e3e3e', background: '#1e1e1e', color: '#eee', fontSize: 12 }}
    />
    {ALIGNS.map((a) => (
      <button key={a.id} type="button" title={a.hint} data-testid={`path-text-align-${a.id}`} style={btn(v.align === a.id)} onClick={() => onChange({ align: a.id })}>
        {a.label}
      </button>
    ))}
    <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <span>Przesunięcie</span>
      <ScrubField value={v.offset} min={-5000} max={5000} step={1} width={110} suffix=" px" onChange={(x) => onChange({ offset: Math.round(x) })} title="Przesunięcie początku tekstu wzdłuż ścieżki" />
    </label>
    <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <span>Odstęp</span>
      <ScrubField value={v.gap} min={-500} max={500} step={1} width={110} suffix=" px" onChange={(x) => onChange({ gap: Math.round(x) })} title="Odstęp linii bazowej od ścieżki (dodatni: nad ścieżką)" />
    </label>
    <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <span>Rozmiar</span>
      <ScrubField value={v.fontSize} min={4} max={1000} step={1} width={100} suffix=" px" onChange={(x) => onChange({ fontSize: Math.round(x) })} title="Rozmiar pisma" />
    </label>
    <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <span>Litery</span>
      <ScrubField value={v.letterSpacing} min={-20} max={200} step={1} width={100} suffix=" px" onChange={(x) => onChange({ letterSpacing: Math.round(x) })} title="Odstęp między literami" />
    </label>
    <button type="button" title="Odwróć kierunek biegu tekstu po ścieżce" data-testid="path-text-reverse" style={btn(false)} onClick={onReverse}>
      Odwróć
    </button>
    <button type="button" title="Zamień z powrotem na zwykły tekst i osobną ścieżkę" data-testid="path-text-release" style={btn(false)} onClick={onRelease}>
      Zwolnij ze ścieżki
    </button>
  </div>
);
