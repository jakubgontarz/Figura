/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { DialogWindow } from './DialogWindow.tsx';
import { btnGhost, btnPrimary } from './formBits.tsx';
import { useFormDialogKeys } from '../core/dialogStack.ts';
import type { RecoveryEntry } from '../core/Recovery.ts';

interface Props {
  entries: RecoveryEntry[];
  busy: boolean;
  onRestore: () => void;
  onDiscard: () => void;
}

const fmtTime = (ms: number): string => {
  try {
    return new Date(ms).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'medium' });
  } catch {
    return '';
  }
};

/**
 * Pytanie przy starcie, gdy po poprzednim uruchomieniu zostały kopie zapasowe (program nie zamknął się poprawnie).
 * „Przywróć” otwiera wszystkie kopie w nowych zakładkach jako niezapisane; „Odrzuć” kasuje je.
 */
export const RecoveryDialog: React.FC<Props> = ({ entries, busy, onRestore, onDiscard }) => {
  useFormDialogKeys('recovery-dialog', () => {}, () => !busy && onRestore());
  return (
    <DialogWindow title="Przywracanie dokumentów" width={500} modal testId="recovery-dialog" onClose={() => {}} autoFocus="[data-default]">
      <div className="px-5 pt-4 pb-3 text-[13px] text-[color:var(--h-dddddd,#dddddd)]">
        <div className="mb-2">Figura nie zamknęła się poprawnie. Udało się zachować kopie {entries.length === 1 ? 'dokumentu' : 'dokumentów'}, których nie zapisano:</div>
        <ul className="mb-3 max-h-48 overflow-auto space-y-1 text-[12px]" data-testid="recovery-list">
          {entries.map((e) => (
            <li key={e.id} className="flex items-baseline gap-2 border-b border-[color:var(--h-2f2f2f,#2f2f2f)] pb-1">
              <span className="font-medium text-[color:var(--t-white,#fff)] truncate">{e.title}</span>
              <span className="ml-auto shrink-0 text-[color:var(--h-888888,#888888)]">
                {e.width}×{e.height} · kopia z {fmtTime(e.savedAt)}
              </span>
            </li>
          ))}
        </ul>
        <div className="text-[11px] text-[color:var(--h-888888,#888888)] leading-snug">Przywrócone dokumenty otworzą się w nowych zakładkach jako niezapisane. Oryginalne pliki na dysku nie zostaną zmienione, dopóki ich sam nie zapiszesz.</div>
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" data-default disabled={busy} onClick={onRestore} className={btnPrimary} data-testid="recovery-restore">
          {busy ? 'Przywracanie…' : 'Przywróć wszystkie'}
        </button>
        <button type="button" disabled={busy} onClick={onDiscard} className={btnGhost} data-testid="recovery-discard">
          Odrzuć
        </button>
      </div>
    </DialogWindow>
  );
};
