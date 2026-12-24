/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { DialogWindow } from './DialogWindow.tsx';
import { btnGhost, btnPrimary } from './formBits.tsx';
import { dialogOwnsKey } from '../core/dialogStack.ts';

export type UnsavedAnswer = 'save' | 'discard' | 'cancel';

interface UnsavedProps {
  /** Nazwy niezapisanych dokumentów (jedna = klasyczne pytanie o ten plik) */
  names: string[];
  /** Co użytkownik próbuje zrobić: do opisu i etykiet */
  action: 'close' | 'exit';
  onAnswer: (a: UnsavedAnswer) => void;
}

/** Standardowe pytanie „Zapisać zmiany?” (Zapisz / Nie zapisuj / Anuluj). */
export const UnsavedDialog: React.FC<UnsavedProps> = ({ names, action, onAnswer }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!dialogOwnsKey(e, 'unsaved-dialog')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onAnswer('cancel');
      } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        onAnswer('save');
      } else if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        onAnswer('discard');
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  const many = names.length > 1;
  return (
    <DialogWindow title="Figura" width={440} modal testId="unsaved-dialog" onClose={() => onAnswer('cancel')} autoFocus="[data-default]">
      <div className="px-5 pt-3 pb-4 text-[13px] text-[color:var(--h-dddddd,#dddddd)]" data-testid="unsaved-text">
        {many ? (
          <>
            <div className="mb-1.5">Niezapisane zmiany w {names.length} dokumentach:</div>
            <ul className="list-disc pl-5 text-[12px] text-[color:var(--h-bbbbbb,#bbbbbb)] max-h-[140px] overflow-y-auto">
              {names.map((n, i) => (
                <li key={i} className="break-all">{n}</li>
              ))}
            </ul>
            <div className="mt-2">{action === 'exit' ? 'Czy zapisać zmiany przed zamknięciem programu?' : 'Czy zapisać zmiany przed zamknięciem?'}</div>
          </>
        ) : (
          <div>
            Czy zapisać zmiany w dokumencie <b className="break-all">„{names[0]}”</b> przed zamknięciem?
            <div className="text-[12px] text-[color:var(--h-999999,#999999)] mt-1.5">Jeśli nie zapiszesz, ostatnie zmiany zostaną utracone.</div>
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" data-default onClick={() => onAnswer('save')} className={btnPrimary} data-testid="unsaved-save">
          {many ? 'Zapisz wszystkie' : 'Zapisz'}
        </button>
        <button type="button" onClick={() => onAnswer('discard')} className={btnGhost} data-testid="unsaved-discard">
          Nie zapisuj
        </button>
        <button type="button" onClick={() => onAnswer('cancel')} className={btnGhost} data-testid="unsaved-cancel">
          Anuluj
        </button>
      </div>
    </DialogWindow>
  );
};

export type MissingAnswer = 'search' | 'remove' | 'cancel';

/** Plik z listy ostatnich nie istnieje na dysku: usuń wpis z listy, wyszukaj plik albo nic nie rób. */
export const MissingFileDialog: React.FC<{ name: string; path?: string; onAnswer: (a: MissingAnswer) => void }> = ({ name, path, onAnswer }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!dialogOwnsKey(e, 'missing-file-dialog')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onAnswer('cancel');
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  return (
    <DialogWindow title="Figura" width={460} modal testId="missing-file-dialog" onClose={() => onAnswer('cancel')} autoFocus="[data-default]">
      <div className="px-5 pt-3 pb-4 text-[13px] text-[color:var(--h-dddddd,#dddddd)]">
        Nie znaleziono pliku <b className="break-all">„{name}”</b>.
        {path && <div className="text-[12px] text-[color:var(--h-999999,#999999)] mt-1.5 break-all" data-testid="missing-file-path">{path}</div>}
        <div className="mt-2">Plik został przeniesiony, zmieniono jego nazwę albo został usunięty. Co zrobić?</div>
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" data-default onClick={() => onAnswer('search')} className={btnPrimary} data-testid="missing-search">
          Wyszukaj na dysku…
        </button>
        <button type="button" onClick={() => onAnswer('remove')} className={btnGhost} data-testid="missing-remove">
          Usuń z listy
        </button>
        <button type="button" onClick={() => onAnswer('cancel')} className={btnGhost} data-testid="missing-cancel">
          Anuluj
        </button>
      </div>
    </DialogWindow>
  );
};

interface PasteFitProps {
  imageW: number;
  imageH: number;
  canvasW: number;
  canvasH: number;
  /** Czy części obrazu poza płótnem zostałyby odcięte (warstwa rastrowa) */
  crops: boolean;
  onChoose: (choice: 'asis' | 'expand' | 'cancel') => void;
}

/** Pytanie przy wklejaniu obrazu większego od płótna: wkleić bez zmian czy rozszerzyć płótno. Obraz nigdy nie jest zmniejszany. */
export const PasteFitDialog: React.FC<PasteFitProps> = ({ imageW, imageH, canvasW, canvasH, crops, onChoose }) => {
  const newW = Math.max(imageW, canvasW);
  const newH = Math.max(imageH, canvasH);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!dialogOwnsKey(e, 'paste-fit-dialog')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onChoose('cancel');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onChoose('expand');
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onChoose]);
  const btn = 'px-3 py-1.5 rounded text-xs cursor-pointer';
  return (
    <DialogWindow title="Wklejany obraz jest większy od płótna" width={420} modal testId="paste-fit-dialog" onClose={() => onChoose('cancel')}>
      <div className="px-4 pt-3 pb-2 text-[12px] leading-relaxed text-[color:var(--h-cccccc,#cccccc)]">
        <p>
          Obraz ma <b className="text-[color:var(--t-white,#fff)]">{imageW} × {imageH} px</b>, a płótno{' '}
          <b className="text-[color:var(--t-white,#fff)]">{canvasW} × {canvasH} px</b>. Obraz nie zostanie zmniejszony.
        </p>
        <ul className="mt-2 flex flex-col gap-1.5 text-[11.5px] text-[color:var(--h-aaaaaa,#aaaaaa)]">
          <li>
            <b className="text-[color:var(--h-dddddd,#dddddd)]">Rozszerz płótno</b>: płótno zostanie powiększone do {newW} × {newH} px (dotychczasowa zawartość wyśrodkowana), a obraz zmieści się w całości.
          </li>
          <li>
            <b className="text-[color:var(--h-dddddd,#dddddd)]">Wklej bez zmian</b>: obraz zachowa swój rozmiar i zostanie wyśrodkowany
            {crops ? '; do zatwierdzenia wystaje poza płótno, a po zatwierdzeniu części poza płótnem zostaną odcięte.' : '; części poza płótnem pozostaną poza nim.'}
          </li>
        </ul>
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" data-testid="paste-fit-cancel" onClick={() => onChoose('cancel')} className={`${btn} bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] text-[color:var(--h-cccccc,#cccccc)]`}>
          Anuluj
        </button>
        <button type="button" data-testid="paste-fit-asis" onClick={() => onChoose('asis')} className={`${btn} bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] text-[color:var(--h-cccccc,#cccccc)]`}>
          Wklej bez zmian
        </button>
        <button type="button" data-testid="paste-fit-expand" onClick={() => onChoose('expand')} className={`${btn} px-4 bg-[color:var(--h-007acc,#007acc)] hover:bg-[color:var(--h-006bb3,#006bb3)] text-white`}>
          Rozszerz płótno
        </button>
      </div>
    </DialogWindow>
  );
};

export type DropImagesAnswer = 'active' | 'layer' | 'doc' | 'cancel';

interface DropImagesProps {
  /** Nazwy upuszczonych obrazów */
  names: string[];
  /** Nazwa aktywnej warstwy (opis pierwszej opcji) */
  activeLayerName: string;
  onAnswer: (a: DropImagesAnswer) => void;
}

/** Obraz(y) upuszczone na dokument: dodać do aktywnej warstwy, jako nową warstwę czy otworzyć jako osobny dokument. */
export const DropImagesDialog: React.FC<DropImagesProps> = ({ names, activeLayerName, onAnswer }) => {
  const many = names.length > 1;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!dialogOwnsKey(e, 'drop-images-dialog')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onAnswer('cancel');
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  const opt =
    'w-full text-left px-3 py-2 rounded border border-[color:var(--h-3e3e3e,#3e3e3e)] bg-[color:var(--h-282828,#282828)] hover:bg-[color:var(--h-383838,#383838)] hover:border-[color:var(--h-007acc,#007acc)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-default disabled:hover:bg-[color:var(--h-282828,#282828)] disabled:hover:border-[color:var(--h-3e3e3e,#3e3e3e)]';
  const title = 'text-[13px] text-[color:var(--h-dddddd,#dddddd)]';
  const hint = 'text-[11px] text-[color:var(--h-888888,#888888)] leading-snug mt-0.5';
  return (
    <DialogWindow title={many ? `Upuszczone obrazy (${names.length})` : 'Upuszczony obraz'} width={460} modal testId="drop-images-dialog" onClose={() => onAnswer('cancel')} autoFocus="[data-default]">
      <div className="px-4 pt-3 pb-3 text-[13px] text-[color:var(--h-dddddd,#dddddd)]">
        <div className="mb-2" data-testid="drop-images-names">
          {many ? (
            <>
              <div className="mb-1">Co zrobić z {names.length} upuszczonymi obrazami?</div>
              <ul className="list-disc pl-5 text-[12px] text-[color:var(--h-bbbbbb,#bbbbbb)] max-h-[96px] overflow-y-auto">
                {names.map((n, i) => (
                  <li key={i} className="break-all">{n}</li>
                ))}
              </ul>
            </>
          ) : (
            <>
              Co zrobić z obrazem <b className="break-all">„{names[0]}”</b>?
            </>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <button type="button" className={opt} disabled={many} onClick={() => onAnswer('active')} data-testid="drop-images-active">
            <div className={title}>Dodaj do aktywnej warstwy</div>
            <div className={hint}>
              {many ? 'Dostępne tylko dla jednego obrazu.' : `Obraz pojawi się wyśrodkowany na warstwie „${activeLayerName}” do przesunięcia i przekształcenia (na warstwie wektorowej jako obiekt inteligentny).`}
            </div>
          </button>
          <button type="button" data-default className={opt} onClick={() => onAnswer('layer')} data-testid="drop-images-layer">
            <div className={title}>{many ? 'Dodaj jako nowe warstwy' : 'Dodaj jako nową warstwę'}</div>
            <div className={hint}>Każdy obraz trafi na osobną warstwę nad pozostałymi, wyśrodkowany w dokumencie (części poza płótnem są odcinane).</div>
          </button>
          <button type="button" className={opt} onClick={() => onAnswer('doc')} data-testid="drop-images-doc">
            <div className={title}>{many ? 'Otwórz jako nowe dokumenty' : 'Otwórz jako nowy dokument'}</div>
            <div className={hint}>Każdy obraz otworzy się w osobnej zakładce w swoim rozmiarze.</div>
          </button>
        </div>
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" onClick={() => onAnswer('cancel')} className={btnGhost} data-testid="drop-images-cancel">
          Anuluj
        </button>
      </div>
    </DialogWindow>
  );
};
