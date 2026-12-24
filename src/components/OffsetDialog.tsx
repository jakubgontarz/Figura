/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useFormDialogKeys } from '../core/dialogStack.ts';
import React, { useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { DialogWindow } from './DialogWindow.tsx';
import { LengthField, UnitLabel, UnitsContext } from './Units.tsx';
import type { LengthUnit } from '../core/Units.ts';
import type { OffsetChoice } from '../core/VectorTools.ts';

export interface OffsetResult {
  /** odległość w px */
  distance: number;
  side: OffsetChoice;
}

interface Props {
  dpi: number;
  defaultUnit: LengthUnit;
  /** wszystkie zaznaczone obiekty są zamknięte (zewnątrz / wewnątrz) */
  allClosed: boolean;
  /** wszystkie zaznaczone obiekty są otwarte (lewa / prawa strona) */
  allOpen: boolean;
  onApply: (r: OffsetResult) => void;
  onCancel: () => void;
}

/** Okno „Odsuń”: odległość krzywej równoległej (w jednostkach programu) i strona, po której powstaje. */
export const OffsetDialog: React.FC<Props> = ({ dpi, defaultUnit, allClosed, allOpen, onApply, onCancel }) => {
  // jednostka jest ta z paska statusu (jak w pozostałych oknach), bez własnego przełącznika
  const unit: LengthUnit = defaultUnit;
  const [distance, setDistance] = useState(10);
  const [side, setSide] = useState<OffsetChoice>('a');
  const canOk = distance > 0;
  const latest = useRef({ distance, side, canOk, onApply, onCancel });
  latest.current = { distance, side, canOk, onApply, onCancel };
  const submit = () => {
    const c = latest.current;
    if (c.canOk) c.onApply({ distance: c.distance, side: c.side });
  };
  useFormDialogKeys('offset-dialog', () => latest.current.onCancel(), submit, true);

  const labelA = allClosed ? 'Na zewnątrz' : allOpen ? 'Lewa strona' : 'Zewnątrz / lewa';
  const labelB = allClosed ? 'Do wewnątrz' : allOpen ? 'Prawa strona' : 'Wewnątrz / prawa';
  const hint = allClosed
    ? 'Kształty i krzywe zamknięte: odsunięcie na zewnątrz powiększa, do wewnątrz zmniejsza.'
    : allOpen
      ? 'Strona jest liczona patrząc od pierwszego do ostatniego węzła krzywej (linia: od punktu początkowego do końcowego).'
      : 'Zamknięte: zewnątrz lub wewnątrz. Otwarte: lewa lub prawa strona względem kierunku krzywej.';

  const seg = (on: boolean) =>
    `px-3 py-1 text-[11px] cursor-pointer ${on ? 'bg-[color:var(--h-007acc,#007acc)] text-white' : 'bg-[color:var(--h-2d2d2d,#2d2d2d)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-3a3a3a,#3a3a3a)]'}`;

  return (
    <UnitsContext.Provider value={{ unit, dpi }}>
      <DialogWindow
        width={400}
        modal
        testId="offset-dialog"
        autoFocus="input"
        onClose={onCancel}
        title={
          <>
            <Copy size={13} className="text-[color:var(--h-007acc,#007acc)]" />
            Odsuń
          </>
        }
      >
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[color:var(--h-cccccc,#cccccc)]">Odległość</span>
            <span className="flex items-center gap-1.5" data-testid="offset-distance">
              <LengthField valuePx={distance} minPx={0} maxPx={5000} trackMaxPx={200} width={170} integerPx={false} onCommitPx={setDistance} onEnter={submit} />
              <UnitLabel />
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[color:var(--h-cccccc,#cccccc)]">Strona</span>
            <div className="flex rounded overflow-hidden border border-[color:var(--h-444444,#444444)]">
              <button type="button" data-testid="offset-side-a" className={seg(side === 'a')} onClick={() => setSide('a')}>{labelA}</button>
              <button type="button" data-testid="offset-side-b" className={seg(side === 'b')} onClick={() => setSide('b')}>{labelB}</button>
              <button type="button" data-testid="offset-side-both" className={seg(side === 'both')} onClick={() => setSide('both')}>Obie</button>
            </div>
          </div>
          <div className="text-[11px] text-[color:var(--h-888888,#888888)] leading-snug">{hint} Oryginał zostaje; kopia jest samym obrysem (bez wypełnienia).</div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[color:var(--h-333333,#333333)]">
            <button type="button" onClick={onCancel} className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer">
              Anuluj
            </button>
            <button
              type="button"
              data-testid="offset-ok"
              disabled={!canOk}
              onClick={submit}
              className="px-4 py-1.5 bg-[color:var(--h-007acc,#007acc)] hover:bg-[color:var(--h-006bb3,#006bb3)] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded text-xs font-medium cursor-pointer"
            >
              Odsuń
            </button>
          </div>
        </div>
      </DialogWindow>
    </UnitsContext.Provider>
  );
};
