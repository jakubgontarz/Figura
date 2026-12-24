/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import type { GraphicEngine } from '../core/GraphicEngine.ts';
import type { SelectionSettings } from '../core/types.ts';
import { SegSwitch, ToggleButton } from './Switches.tsx';
import { ScrubField } from './ScrubField.tsx';
import { useAiStatus } from '../core/AiSelect/AiSelectSession.ts';
import { modelManager, useAiModels } from '../core/AiSelect/ModelManager.ts';
import { aiOptions, useAiOptions } from '../core/AiSelect/options.ts';

const SELECT_CLS = 'h-5 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer';
const BTN = 'h-5 px-2 rounded border text-[11px] whitespace-nowrap cursor-pointer flex-shrink-0 bg-[color:var(--h-282828,#282828)] border-[color:var(--h-3e3e3e,#3e3e3e)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)] disabled:opacity-50 disabled:cursor-default';
const LABEL = 'text-[11px] whitespace-nowrap text-[color:var(--h-aaaaaa,#aaaaaa)]';

/** Wybór folderu modelu w przeglądarce (prototyp bez Tauri): pliki trafiają do IndexedDB. */
export function usePickModelFolder(): { pick: () => void; input: React.ReactNode; busy: boolean } {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const input = (
    <input
      ref={ref}
      type="file"
      className="hidden"
      data-testid="ai-pick-input"
      // @ts-expect-error webkitdirectory nie jest w typach React
      webkitdirectory=""
      multiple
      onChange={async (e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = '';
        if (!files.length) return;
        setBusy(true);
        try {
          await modelManager.browser.addFiles(files.map((f) => ({ path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name, file: f })));
          await modelManager.refresh();
        } finally {
          setBusy(false);
        }
      }}
    />
  );
  return { pick: () => ref.current?.click(), input, busy };
}

/** Przycisk „Otwórz folder modeli” (Tauri) albo „Wybierz folder modelu…” (przeglądarka). */
export const ModelFolderButton: React.FC<{ className?: string }> = ({ className = BTN }) => {
  const { pick, input, busy } = usePickModelFolder();
  const tauri = modelManager.tauri.available();
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={busy}
        data-testid="ai-open-folder"
        title={tauri ? 'Otwiera folder, do którego wrzucasz modele (każdy w osobnym podfolderze z plikiem model.json)' : 'Wskaż folder z modelem (zapamiętany w przeglądarce)'}
        onClick={() => {
          if (tauri) void modelManager.tauri.openFolder().catch(() => undefined);
          else pick();
        }}
      >
        {tauri ? 'Otwórz folder modeli' : 'Wybierz folder modelu…'}
      </button>
      {input}
    </>
  );
};

/** Treść paska opcji narzędzia „Zaznaczenie AI” (tryb łączenia wstawia ToolOptionsBar, żeby nie dublować komponentu). */
export const AiSelectOptions: React.FC<{
  engine: GraphicEngine;
  selectionSettings: SelectionSettings;
  onChangeSelectionSettings: (p: Partial<SelectionSettings>) => void;
  modeSelect: React.ReactNode;
}> = ({ engine, selectionSettings, onChangeSelectionSettings, modeSelect }) => {
  const ctrl = engine.ai;
  const st = useAiStatus(ctrl);
  const opts = useAiOptions();

  useEffect(() => {
    ctrl.previewEnabled = opts.preview;
    if (!opts.preview) ctrl.clearHover();
  }, [ctrl, opts.preview]);

  const dot = st.phase === 'ready' ? '#6fcf7f' : st.phase === 'error' || st.phase === 'no-model' ? '#ff6b6b' : '#e6c15a';

  return (
    <div className="flex items-center gap-3 flex-1 flex-shrink-0" data-testid="ai-options">
      {modeSelect}
      <div className="flex items-center gap-1.5">
        <label className={LABEL} title="Klik + ramka: klik zaznacza obiekt, przeciągnięcie rysuje ramkę. Pędzel: przeciągnięcie to pociągnięcie po obiekcie (do 12 punktów).">Wejście:</label>
        <SegSwitch size="sm" testId="ai-input" value={opts.input} options={[{ value: 'click', label: 'Klik + ramka' }, { value: 'brush', label: 'Pędzel' }]} onChange={(v) => aiOptions.set({ input: v as 'click' | 'brush' })} />
      </div>
      <ToggleButton active={opts.preview} onChange={(v) => aiOptions.set({ preview: v })} title="Podgląd obiektu pod kursorem przed kliknięciem" testId="ai-preview">Podgląd</ToggleButton>
      <div className="flex items-center gap-1.5">
        <label className={LABEL}>Wtapianie:</label>
        <ScrubField value={selectionSettings.feather} min={0} max={100} width={64} onChange={(v) => onChangeSelectionSettings({ feather: v })} />
        <span className="text-[10px] text-[color:var(--h-888888,#888888)]">px</span>
      </div>
      <div className="flex items-center gap-1.5">
        <label className={LABEL}>Źródło:</label>
        <SegSwitch size="sm" testId="ai-source" value={selectionSettings.sampleSource || 'image'} options={[{ value: 'image', label: 'Obraz' }, { value: 'layer', label: 'Warstwa' }]} onChange={(v) => onChangeSelectionSettings({ sampleSource: v as 'image' | 'layer' })} />
      </div>
      <div className="flex items-center gap-1.5 min-w-0" data-testid="ai-status" title={st.error ?? undefined}>
        <span className="inline-block w-2 h-2 rounded-full flex-shrink-0" style={{ background: dot }} />
        <span className="text-[11px] text-[color:var(--h-cccccc,#cccccc)] whitespace-nowrap">
          {st.text}
          {st.phase === 'loading' && st.frac !== undefined ? ` ${Math.round(st.frac * 100)}%` : ''}
        </span>
        {st.error && <span className="text-[11px] text-[color:var(--h-ff6b6b,#ff6b6b)] truncate max-w-[320px]" data-testid="ai-error">{st.error}</span>}
      </div>
    </div>
  );
};

/** Ekran powitalny narzędzia, gdy nie ma żadnego modelu: instrukcja „jak dodać model” z przyciskiem otwierającym folder. */
export const AiSelectWelcome: React.FC = () => {
  const models = useAiModels();
  const [dir, setDir] = useState('');
  useEffect(() => {
    void (modelManager.tauri.available() ? modelManager.tauri.describe() : Promise.resolve('')).then(setDir).catch(() => undefined);
  }, []);
  if (!models.loaded || models.entries.length > 0) return null;
  const tauri = modelManager.tauri.available();
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20" data-testid="ai-welcome">
      <div className="pointer-events-auto max-w-[460px] rounded-lg border border-[color:var(--h-444444,#444444)] bg-[color:var(--h-252526,#252526)]/95 px-5 py-4 text-[12px] text-[color:var(--h-dddddd,#dddddd)] shadow-xl">
        <div className="text-[14px] font-semibold mb-1">Zaznaczenie AI wymaga modelu</div>
        <p className="mb-2">Narzędzie działa lokalnie na Twoim komputerze, ale plików modelu nie ma w programie (żeby był mały). Dodaj model raz:</p>
        <ol className="list-decimal pl-5 space-y-1 mb-2">
          <li>Pobierz pliki modelu, np. SAM 2 Tiny (<code>encoder.onnx</code>, <code>decoder.onnx</code>) — szczegóły w <code>docs/MODELE_AI.md</code> albo przyciskiem „Pobierz model” w Ustawieniach.</li>
          <li>Umieść je w osobnym podfolderze{tauri ? <> w folderze modeli: <code className="break-all" data-testid="ai-welcome-dir">{dir}</code></> : ' wskazanego folderu'}, np. <code>sam2-tiny\</code>, razem z plikiem <code>model.json</code> (wzory w <code>docs/przyklady/</code>).</li>
          <li>Kliknij „Odśwież listę” — bez restartu programu.</li>
        </ol>
        {models.errors.length > 0 && (
          <div className="mb-2 text-[color:var(--h-ff6b6b,#ff6b6b)]" data-testid="ai-welcome-errors">
            {models.errors.map((e) => (<div key={e.id}>{e.id}: {e.error}</div>))}
          </div>
        )}
        <div className="flex gap-2">
          <ModelFolderButton />
          <button type="button" className={BTN} onClick={() => void modelManager.refresh()}>Odśwież listę</button>
        </div>
      </div>
    </div>
  );
};
