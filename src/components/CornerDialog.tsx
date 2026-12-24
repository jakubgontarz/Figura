/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useFormDialogKeys } from '../core/dialogStack.ts';
import React, { useRef, useState } from 'react';
import { CornerDownRight } from 'lucide-react';
import { DialogWindow } from './DialogWindow.tsx';
import { LengthField, UnitLabel, UnitsContext } from './Units.tsx';
import type { LengthUnit } from '../core/Units.ts';

interface Props {
  /** `fillet`: zaokrąglenie (promień łuku), `chamfer`: ścięcie (długość ramion) */
  kind: 'fillet' | 'chamfer';
  dpi: number;
  defaultUnit: LengthUnit;
  /** komunikat o błędzie z poprzedniej próby (np. za duża wartość) */
  error: string | null;
  /** wartość w px */
  onApply: (valuePx: number) => void;
  onCancel: () => void;
}

/** Małe okno „Zaokrąglij / Zetnij węzeł”: promień lub długość ścięcia w jednostkach programu. */
export const CornerDialog: React.FC<Props> = ({ kind, dpi, defaultUnit, error, onApply, onCancel }) => {
  // jednostka jest ta z paska statusu (jak w pozostałych oknach), bez własnego przełącznika
  const unit: LengthUnit = defaultUnit;
  const [value, setValue] = useState(10);
  const canOk = value > 0;
  const latest = useRef({ value, canOk, onApply, onCancel });
  latest.current = { value, canOk, onApply, onCancel };
  const submit = () => {
    const c = latest.current;
    if (c.canOk) c.onApply(c.value);
  };
  useFormDialogKeys('corner-dialog', () => latest.current.onCancel(), submit, true);

  const fillet = kind === 'fillet';

  return (
    <UnitsContext.Provider value={{ unit, dpi }}>
      <DialogWindow
        width={340}
        modal
        testId="corner-dialog"
        autoFocus="input"
        onClose={onCancel}
        title={
          <>
            <CornerDownRight size={13} className="text-[color:var(--h-007acc,#007acc)]" />
            {fillet ? 'Zaokrąglij węzeł' : 'Zetnij węzeł'}
          </>
        }
      >
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[color:var(--h-cccccc,#cccccc)]">{fillet ? 'Promień' : 'Odległość ścięcia'}</span>
            <span className="flex items-center gap-1.5" data-testid="corner-value">
              <LengthField valuePx={value} minPx={0} maxPx={5000} trackMaxPx={200} width={140} integerPx={false} onCommitPx={setValue} onEnter={submit} />
              <UnitLabel />
            </span>
          </div>
          <div className="text-[11px] text-[color:var(--h-888888,#888888)] leading-snug">
            {fillet
              ? 'Węzeł zostanie zastąpiony łukiem o tym promieniu, stycznym do obu sąsiednich odcinków.'
              : 'Węzeł zostanie zastąpiony prostym odcinkiem; jego końce leżą w tej odległości od węzła wzdłuż obu sąsiednich odcinków.'}
          </div>
          {error && (
            <div data-testid="corner-error" className="text-[11px] text-[color:var(--c-err,#f0a0a0)] leading-snug">
              {error}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-[color:var(--h-333333,#333333)]">
            <button type="button" onClick={onCancel} className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer">
              Anuluj
            </button>
            <button
              type="button"
              data-testid="corner-ok"
              disabled={!canOk}
              onClick={submit}
              className="px-4 py-1.5 bg-[color:var(--h-007acc,#007acc)] hover:bg-[color:var(--h-006bb3,#006bb3)] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded text-xs font-medium cursor-pointer"
            >
              Zastosuj
            </button>
          </div>
        </div>
      </DialogWindow>
    </UnitsContext.Provider>
  );
};
