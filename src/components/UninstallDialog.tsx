/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { DialogWindow } from './DialogWindow.tsx';
import { btnGhost, btnPrimary } from './formBits.tsx';
import { useFormDialogKeys } from '../core/dialogStack.ts';
import { appInstall } from '../platform/index.ts';

interface Props {
  /** Anulowanie / zamknięcie okna. */
  onCancel: () => void;
}

/**
 * Odinstalowanie programu (Ustawienia Windows → Zainstalowane aplikacje → Odinstaluj, albo Ustawienia → Pliki).
 * `app_uninstall` usuwa skojarzenie `.ryc` i miniaturki, wpis z listy zainstalowanych aplikacji, opcjonalnie ustawienia i dane
 * programu, a na końcu plik exe, po czym zamyka program. Pliki `.ryc` użytkownika nie są ruszane.
 */
export const UninstallDialog: React.FC<Props> = ({ onCancel }) => {
  const [removeData, setRemoveData] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await appInstall.uninstall(removeData); // po powodzeniu program się zamyka
    } catch (e: any) {
      setError(`Nie udało się odinstalować: ${e?.message ?? e}`);
      setBusy(false);
    }
  };
  const cancel = () => {
    if (!busy) onCancel();
  };
  useFormDialogKeys('uninstall-dialog', cancel, () => void run());

  return (
    <DialogWindow title="Odinstaluj Figurę" width={480} modal testId="uninstall-dialog" onClose={cancel} autoFocus="[data-default]">
      <div className="px-5 pt-4 pb-3 text-[13px] text-[color:var(--h-dddddd,#dddddd)]">
        <div className="mb-2">Czy na pewno chcesz odinstalować Figurę z tego komputera?</div>
        <ul className="list-disc pl-5 mb-3 text-[12px] text-[color:var(--h-bbbbbb,#bbbbbb)] space-y-0.5">
          <li>Zostanie usunięte skojarzenie plików .ryc i miniaturki w Eksploratorze.</li>
          <li>Figura zniknie z listy zainstalowanych aplikacji.</li>
          <li>Po zamknięciu programu zostanie skasowany plik programu (figura.exe).</li>
        </ul>
        <label className="flex items-start gap-2 text-[12px] cursor-pointer select-none">
          <input type="checkbox" className="mt-0.5" checked={removeData} disabled={busy} onChange={(e) => setRemoveData(e.target.checked)} data-testid="uninstall-remove-data" />
          <span>
            Usuń też ustawienia i dane programu
            <span className="block text-[11px] text-[color:var(--h-888888,#888888)]">Ustawienia, skróty, lista ostatnich plików i dane okna. Bez tego zostaną na wypadek ponownej instalacji.</span>
          </span>
        </label>
        <div className="mt-3 text-[11px] text-[color:var(--h-888888,#888888)] leading-snug">Twoje pliki .ryc i wyeksportowane obrazy nie zostaną ruszone.</div>
        {error && (
          <div className="mt-2 text-[12px] text-[color:var(--c-err,#ffb4a9)]" data-testid="uninstall-error">
            {error}
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" data-default disabled={busy} onClick={() => void run()} className={btnPrimary} data-testid="uninstall-confirm">
          {busy ? 'Odinstalowywanie…' : 'Odinstaluj'}
        </button>
        <button type="button" disabled={busy} onClick={cancel} className={btnGhost} data-testid="uninstall-cancel">
          Anuluj
        </button>
      </div>
    </DialogWindow>
  );
};
