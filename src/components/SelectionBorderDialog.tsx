/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useFormDialogKeys } from '../core/dialogStack.ts';
import React, { useRef, useState } from 'react';
import { SquareDashed } from 'lucide-react';
import { DialogWindow } from './DialogWindow.tsx';
import { LengthField, UnitLabel, UnitsContext } from './Units.tsx';
import type { LengthUnit } from '../core/Units.ts';

interface Props {
  dpi: number;
  defaultUnit: LengthUnit;
  maxPx: number;
  onApply: (r: { width: number; feather: number }) => void;
  onCancel: () => void;
}

/** Okno „Zaznacz > Obramowanie”: zamienia zaznaczenie w pas o podanej szerokości wzdłuż jego krawędzi. */
export const SelectionBorderDialog: React.FC<Props> = ({ dpi, defaultUnit, maxPx, onApply, onCancel }) => {
  const unit: LengthUnit = defaultUnit;
  const [radius, setRadius] = useState(4);
  const [feather, setFeather] = useState(0);
  const canOk = radius > 0;
  const latest = useRef({ radius, feather, canOk, onApply, onCancel });
  latest.current = { radius, feather, canOk, onApply, onCancel };
  const submit = () => {
    const c = latest.current;
    if (c.canOk) c.onApply({ width: c.radius, feather: c.feather });
  };
  useFormDialogKeys('selection-border-dialog', () => latest.current.onCancel(), submit, true);

  return (
    <UnitsContext.Provider value={{ unit, dpi }}>
      <DialogWindow
        width={380}
        modal
        testId="selection-border-dialog"
        autoFocus="input"
        onClose={onCancel}
        title={
          <>
            <SquareDashed size={13} className="text-[color:var(--h-007acc,#007acc)]" />
            Obramowanie zaznaczenia
          </>
        }
      >
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[color:var(--h-cccccc,#cccccc)]">Szerokość obramowania</span>
            <span className="flex items-center gap-1.5" data-testid="selb-width">
              <LengthField valuePx={radius} minPx={0} maxPx={Math.min(maxPx, 500)} trackMaxPx={Math.min(maxPx, 100)} width={200} integerPx={false} onCommitPx={setRadius} onEnter={submit} />
              <UnitLabel />
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[color:var(--h-cccccc,#cccccc)]">Wtopienie krawędzi</span>
            <span className="flex items-center gap-1.5" data-testid="selb-feather">
              <LengthField valuePx={feather} minPx={0} maxPx={Math.min(maxPx, 500)} trackMaxPx={100} width={200} integerPx={false} onCommitPx={setFeather} onEnter={submit} />
              <UnitLabel />
            </span>
          </div>
          <div className="text-[11px] text-[color:var(--h-858585,#858585)]">Zaznacza pas wzdłuż krawędzi, po połowie szerokości z każdej strony.</div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[color:var(--h-333333,#333333)]">
            <button type="button" onClick={onCancel} className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer">
              Anuluj
            </button>
            <button
              type="button"
              data-testid="selb-ok"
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
