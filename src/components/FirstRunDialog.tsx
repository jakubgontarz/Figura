/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { DialogWindow } from './DialogWindow.tsx';
import { btnGhost, btnPrimary } from './formBits.tsx';
import { useFormDialogKeys } from '../core/dialogStack.ts';
import { fileAssoc, type FileAssocStatus } from '../platform/index.ts';

interface Props {
  /** Wywoływane po zamknięciu okna. `status` = stan po skojarzeniu, null gdy użytkownik wybrał „Nie teraz” (albo się nie udało). */
  onClose: (status: FileAssocStatus | null) => void;
}

/**
 * Ekran powitalny pierwszego uruchomienia (aplikacja Tauri w Windows): pyta, czy skojarzyć pliki `.ryc` z programem.
 * „Skojarz” zapisuje skojarzenie i dostawcę miniaturek w rejestrze użytkownika (`file_assoc_register`, bez uprawnień administratora).
 * Odpowiedź (też „Nie teraz”) jest zapamiętywana przez wywołującego, więc okno nie wraca; można to zmienić w Ustawieniach → Pliki.
 */
export const FirstRunDialog: React.FC<Props> = ({ onClose }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState(true);

  useEffect(() => {
    let alive = true;
    void fileAssoc.status().then((s) => alive && s && setThumbs(s.hasThumbsDll));
    return () => {
      alive = false;
    };
  }, []);

  const accept = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      onClose(await fileAssoc.register());
    } catch (e: any) {
      setError(`Nie udało się skojarzyć plików: ${e?.message ?? e}`);
      setBusy(false);
    }
  };
  const skip = () => {
    if (!busy) onClose(null);
  };
  useFormDialogKeys('first-run-dialog', skip, () => void accept());

  return (
    <DialogWindow title="Witaj w Figurze" width={480} modal testId="first-run-dialog" onClose={skip} autoFocus="[data-default]">
      <div className="px-5 pt-4 pb-3 text-[13px] text-[color:var(--h-dddddd,#dddddd)]">
        <div className="flex items-center gap-3 mb-3">
          <img src={`${import.meta.env.BASE_URL}figuraIcon64.png`} alt="" width={48} height={48} draggable={false} />
          <div>
            <div className="text-[16px] font-semibold">To pierwsze uruchomienie programu</div>
            <div className="text-[12px] text-[color:var(--h-999999,#999999)]">Zanim zaczniesz, jedno krótkie pytanie.</div>
          </div>
        </div>
        <div className="mb-2">
          Czy skojarzyć pliki z rozszerzeniem <b>.ryc</b> z Figurą?
        </div>
        <ul className="list-disc pl-5 mb-2 text-[12px] text-[color:var(--h-bbbbbb,#bbbbbb)] space-y-0.5" data-testid="first-run-benefits">
          <li>Dwukrotne kliknięcie pliku .ryc otworzy go w Figurze.</li>
          {thumbs && <li>W Eksploratorze pliki dostaną miniaturki z podglądem obrazu i logo programu w prawym dolnym rogu.</li>}
        </ul>
        <div className="text-[11px] text-[color:var(--h-888888,#888888)] leading-snug">
          Zmiana dotyczy tylko Twojego konta i nie wymaga uprawnień administratora. Możesz ją później cofnąć lub powtórzyć w Ustawieniach (Pliki).
        </div>
        <div className="mt-1.5 text-[11px] text-[color:var(--h-888888,#888888)] leading-snug" data-testid="first-run-installed-note">
          Figura została też dodana do listy zainstalowanych aplikacji Windows, skąd możesz ją odinstalować (usuwa plik programu, ustawienia i wpisy w rejestrze).
        </div>
        {error && (
          <div className="mt-2 text-[12px] text-[color:var(--c-err,#ffb4a9)]" data-testid="first-run-error">
            {error}
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" data-default disabled={busy} onClick={() => void accept()} className={btnPrimary} data-testid="first-run-accept">
          {busy ? 'Kojarzenie…' : 'Skojarz pliki'}
        </button>
        <button type="button" disabled={busy} onClick={skip} className={btnGhost} data-testid="first-run-skip">
          Nie teraz
        </button>
      </div>
    </DialogWindow>
  );
};
