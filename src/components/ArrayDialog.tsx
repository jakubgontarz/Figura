/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { CopyPlus } from 'lucide-react';
import { DialogWindow } from './DialogWindow.tsx';
import { ScrubField } from './ScrubField.tsx';
import { LengthField, UnitLabel } from './Units.tsx';
import { FormRow, Seg, btnGhost, btnPrimary } from './formBits.tsx';
import { useFormDialogKeys } from '../core/dialogStack.ts';
import { MAX_COPIES, type CircleParams, type GridParams } from '../core/VectorTools.ts';
import { persist } from '../core/Persist.ts';

type Mode = 'grid' | 'circle';

interface Props {
  /** Które ustawienia pokazać na początku */
  initialMode: Mode;
  /** Liczba zaznaczonych obiektów (do podpisu) */
  objectCount: number;
  onApply: (mode: Mode, grid: GridParams, circle: CircleParams) => void;
  onClose: () => void;
}

const KEY = 'array-dialog';
const DEF_GRID: GridParams = { cols: 3, rows: 3, dx: 10, dy: 10, mode: 'gap' };
const DEF_CIRCLE: CircleParams = { count: 8, arc: 360, radius: 100, direction: 90, rotate: true };

function load(): { grid: GridParams; circle: CircleParams } {
  try {
    const v = JSON.parse(persist.get(KEY) ?? 'null') as { grid?: Partial<GridParams>; circle?: Partial<CircleParams> } | null;
    return { grid: { ...DEF_GRID, ...(v?.grid ?? {}) }, circle: { ...DEF_CIRCLE, ...(v?.circle ?? {}) } };
  } catch {
    return { grid: DEF_GRID, circle: DEF_CIRCLE };
  }
}

/**
 * Okno „Powiel” (odległości w jednostce z paska stanu, zapamiętywane w pikselach): kopie zaznaczonych obiektów w siatce (kolumny × wiersze, odstęp w poziomie i w pionie) albo na okręgu
 * (liczba kopii, łuk, odległość środka okręgu, kierunek, obracanie kopii). Ostatnie ustawienia są pamiętane.
 */
export const ArrayDialog: React.FC<Props> = ({ initialMode, objectCount, onApply, onClose }) => {
  const init = React.useMemo(load, []);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [grid, setGrid] = useState<GridParams>(init.grid);
  const [circle, setCircle] = useState<CircleParams>(init.circle);
  const total = mode === 'grid' ? grid.cols * grid.rows : circle.count;
  const tooMany = total > MAX_COPIES;
  const apply = () => {
    if (tooMany || total < 2) return;
    persist.set(KEY, JSON.stringify({ grid, circle }));
    onApply(mode, grid, circle);
  };
  useFormDialogKeys('array-dialog', onClose, apply, true);

  return (
    <DialogWindow
      width={340}
      testId="array-dialog"
      modal
      onClose={onClose}
      title={
        <>
          <CopyPlus size={13} className="text-[color:var(--h-007acc,#007acc)]" />
          Powiel {objectCount > 1 ? `(${objectCount} obiekty)` : 'obiekt'}
        </>
      }
    >
      <div className="p-3 flex flex-col gap-2.5 text-xs text-[color:var(--h-cccccc,#cccccc)]">
        <Seg<Mode>
          value={mode}
          onChange={setMode}
          testId="array-mode"
          options={[
            { id: 'grid', label: 'Siatka' },
            { id: 'circle', label: 'Okrąg' },
          ]}
        />
        {mode === 'grid' ? (
          <>
            <FormRow label="Kolumny">
              <ScrubField value={grid.cols} min={1} max={100} onChange={(v) => setGrid({ ...grid, cols: Math.round(v) })} width={90} testId="array-cols" title="Liczba kopii w poziomie (z oryginałem)" />
            </FormRow>
            <FormRow label="Wiersze">
              <ScrubField value={grid.rows} min={1} max={100} onChange={(v) => setGrid({ ...grid, rows: Math.round(v) })} width={90} testId="array-rows" title="Liczba kopii w pionie (z oryginałem)" />
            </FormRow>
            <FormRow label="Odległość">
              <Seg<GridParams['mode']>
                value={grid.mode}
                onChange={(m) => setGrid({ ...grid, mode: m })}
                options={[
                  { id: 'gap', label: 'Odstęp', title: 'Przerwa między krawędziami sąsiednich kopii' },
                  { id: 'step', label: 'Krok', title: 'Przesunięcie od jednej kopii do następnej (od krawędzi do krawędzi tego samego rodzaju)' },
                ]}
              />
            </FormRow>
            <FormRow label="W poziomie" hint="Ujemna wartość powiela w lewo">
              <span className="flex items-center gap-1.5" data-testid="array-dx">
                <LengthField valuePx={grid.dx} minPx={-5000} maxPx={5000} integerPx={false} width={90} onCommitPx={(v) => setGrid({ ...grid, dx: v })} />
                <UnitLabel />
              </span>
            </FormRow>
            <FormRow label="W pionie" hint="Ujemna wartość powiela w górę">
              <span className="flex items-center gap-1.5" data-testid="array-dy">
                <LengthField valuePx={grid.dy} minPx={-5000} maxPx={5000} integerPx={false} width={90} onCommitPx={(v) => setGrid({ ...grid, dy: v })} />
                <UnitLabel />
              </span>
            </FormRow>
          </>
        ) : (
          <>
            <FormRow label="Liczba obiektów" hint="Razem z oryginałem">
              <ScrubField value={circle.count} min={2} max={360} onChange={(v) => setCircle({ ...circle, count: Math.round(v) })} width={90} testId="array-count" />
            </FormRow>
            <FormRow label="Łuk">
              <ScrubField value={circle.arc} min={-360} max={360} suffix="°" onChange={(v) => setCircle({ ...circle, arc: Math.round(v) })} width={90} testId="array-arc" title="360° = pełny okrąg; mniejsza wartość = łuk (ostatnia kopia kończy łuk)" />
            </FormRow>
            <FormRow label="Promień" hint="Odległość środka okręgu od środka zaznaczenia; 0 = obrót w miejscu">
              <span className="flex items-center gap-1.5" data-testid="array-radius">
                <LengthField valuePx={circle.radius} minPx={0} maxPx={5000} integerPx={false} width={90} onCommitPx={(v) => setCircle({ ...circle, radius: v })} />
                <UnitLabel />
              </span>
            </FormRow>
            <FormRow label="Kierunek środka" hint="Gdzie leży środek okręgu względem zaznaczenia: 0° w prawo, 90° w dół, 180° w lewo, 270° w górę">
              <ScrubField value={circle.direction} min={0} max={360} suffix="°" onChange={(v) => setCircle({ ...circle, direction: Math.round(v) })} width={90} testId="array-direction" />
            </FormRow>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input type="checkbox" checked={circle.rotate} onChange={(e) => setCircle({ ...circle, rotate: e.target.checked })} />
              Obracaj kopie razem z okręgiem
            </label>
          </>
        )}
        <div className="text-[11px] text-[color:var(--h-888888,#888888)]">
          {tooMany ? `Za dużo kopii (maksimum ${MAX_COPIES}).` : `Powstanie ${Math.max(0, total - 1) * objectCount} nowych obiektów.`}
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btnGhost} onClick={onClose}>
            Anuluj
          </button>
          <button type="button" className={btnPrimary} disabled={tooMany || total < 2} onClick={apply} data-testid="array-ok">
            Powiel
          </button>
        </div>
      </div>
    </DialogWindow>
  );
};
