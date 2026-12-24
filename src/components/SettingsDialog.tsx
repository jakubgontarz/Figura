/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Select } from './Select.tsx';
import { ColorSwatchButton } from './ColorPicker.tsx';
import { ScrubField } from './ScrubField.tsx';
import { dialogOwnsKey } from '../core/dialogStack.ts';
import { ACCENT_PRESETS, THEME_IDS, THEME_LABEL, mapHex } from '../core/Theme.ts';
import React, { useEffect, useRef, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { SegSwitch } from './Switches.tsx';
import { DialogWindow } from './DialogWindow.tsx';
import { DEFAULT_SETTINGS, RENDER_MODE_LABEL, settings, useSettings, type RenderMode, type Settings } from '../core/Settings.ts';
import { DEFAULT_COMMAND_KEYS, FIXED_SHORTCUTS, TOOL_KEY_DEFS, comboAllowed, comboFromEvent, commandKey, formatCombo, toolKey, type MenuCommand } from '../core/ToolKeys.ts';
import { LENGTH_UNITS, UNIT_LABEL } from '../core/Units.ts';
import { gpuRendererName } from '../core/GpuFx.ts';
import { GraphicEngine } from '../core/GraphicEngine.ts';
import { persist } from '../core/Persist.ts';
import { btnGhost } from './formBits.tsx';
import { modelManager, useAiModels } from '../core/AiSelect/ModelManager.ts';
import { downloadPreset, SAM2_TINY_PRESET } from '../core/AiSelect/modelDownload.ts';
import { usePickModelFolder } from './AiSelectOptions.tsx';
import { AiSelectDiagnostics } from './AiSelectDiagnostics.tsx';
import { appInstall, fileAssoc, openFiles, saveFile, type AppInstallStatus, type FileAssocStatus } from '../platform/index.ts';

type Cat = 'perf' | 'history' | 'look' | 'newdoc' | 'view' | 'ai' | 'keys' | 'files';

const CATS: { id: Cat; label: string }[] = [
  { id: 'perf', label: 'Wydajność' },
  { id: 'history', label: 'Historia i pamięć' },
  { id: 'look', label: 'Wygląd' },
  { id: 'newdoc', label: 'Nowy dokument' },
  { id: 'view', label: 'Widok i narzędzia' },
  { id: 'ai', label: 'Zaznaczenie AI' },
  { id: 'keys', label: 'Skróty klawiszowe' },
  { id: 'files', label: 'Pliki' },
];

/** Ustawienia → Zaznaczenie AI: folder z modelami, lista znalezionych modeli, opcjonalne pobieranie modelu. */
const AiSettingsPage: React.FC = () => {
  const c = useSettings();
  const models = useAiModels();
  const [dir, setDir] = useState('');
  const [dl, setDl] = useState<{ text: string; frac: number } | null>(null);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [diag, setDiag] = useState(false);
  const tauri = modelManager.tauri.available();
  const { pick, input } = usePickModelFolder();
  useEffect(() => {
    void modelManager.refresh();
  }, [c.aiModelsDir]);
  useEffect(() => {
    if (tauri) void modelManager.tauri.describe().then(setDir).catch(() => setDir(''));
  }, [tauri, c.aiModelsDir]);
  const chooseDir = async () => {
    try {
      const t = (window as any).__TAURI__;
      const r = await t.dialog.open({ directory: true, multiple: false, title: 'Folder z modelami AI' });
      if (typeof r === 'string' && r) settings.set({ aiModelsDir: r });
    } catch (e: any) {
      setMsg({ text: `Nie udało się wybrać folderu: ${e?.message ?? e}`, err: true });
    }
  };
  const download = async () => {
    if (!window.confirm(`Pobrać model ${SAM2_TINY_PRESET.title} (ok. ${SAM2_TINY_PRESET.approxMb} MB) z adresu:\n${c.aiDownloadBase}\n\nTo jedyna czynność narzędzia AI korzystająca z Internetu; przy zwykłej pracy program niczego nie pobiera.`)) return;
    setMsg(null);
    setDl({ text: 'Start…', frac: 0 });
    const err = await downloadPreset(SAM2_TINY_PRESET, (text, frac) => setDl({ text, frac }));
    setDl(null);
    setMsg(err ? { text: err, err: true } : { text: 'Model pobrany i dodany do listy.' });
  };
  return (
    <>
      {tauri ? (
        <Row stack label="Folder z modelami" hint="Każdy model w osobnym podfolderze z plikiem model.json. Puste = folder domyślny w danych aplikacji." testId="set-aiModelsDir">
          <input className={`${inputCls} flex-1 min-w-0`} value={c.aiModelsDir} placeholder={dir} onChange={(e) => settings.set({ aiModelsDir: e.target.value })} data-testid="set-aiModelsDir-input" />
          <button type="button" className={btnGhost} onClick={() => void chooseDir()}>Wybierz…</button>
          <button type="button" className={btnGhost} onClick={() => void modelManager.tauri.openFolder().catch(() => undefined)}>Otwórz</button>
          <button type="button" className={btnGhost} disabled={!c.aiModelsDir} onClick={() => settings.set({ aiModelsDir: '' })}>Domyślny</button>
        </Row>
      ) : (
        <Row label="Folder z modelem" hint="W przeglądarce pliki wskazanego folderu są zapamiętywane w tej przeglądarce (IndexedDB)." testId="set-aiBrowserDir">
          <button type="button" className={btnGhost} onClick={pick}>Wybierz folder modelu…</button>
          {input}
        </Row>
      )}
      <Row label="Model" hint={models.entries.length === 0 ? 'Nie znaleziono żadnego modelu w folderze.' : 'Model używany przez narzędzie Zaznaczenie AI.'} testId="set-aiModels">
        {models.entries.length > 0 && (
          <Select
            value={models.selectedId ?? ''}
            onChange={(e) => modelManager.select(e.target.value)}
            className={`${inputCls} cursor-pointer max-w-[220px]`}
            data-testid="set-ai-model-select"
          >
            {models.entries.map((m) => (
              <option key={m.id} value={m.id}>{m.config.title} ({m.config.family}, {Math.round(m.files.reduce((a, f) => a + f.size, 0) / 1048576)} MB)</option>
            ))}
          </Select>
        )}
        <button type="button" className={btnGhost} disabled={models.loading} onClick={() => void modelManager.refresh()} data-testid="set-ai-refresh">Odśwież listę</button>
        <button type="button" className={btnGhost} disabled={models.entries.length === 0} onClick={() => setDiag(true)} data-testid="set-ai-diag">Test modelu</button>
      </Row>
      {models.errors.length > 0 && (
        <div className="py-1.5 text-[11px] text-[color:var(--h-ff6b6b,#ff6b6b)]" data-testid="set-ai-errors">
          {models.errors.map((e) => (
            <div key={e.id}>{e.id}: {e.error}</div>
          ))}
        </div>
      )}
      <Row label="Pobierz model z Internetu" hint="Opcjonalnie. Pobiera SAM 2 Tiny (encoder.with_runtime_opt.ort i decoder.onnx, ok. 150 MB) pod adres poniżej i zapisuje w folderze modeli z gotowym model.json." testId="set-aiDownload">
        <button type="button" className={btnGhost} disabled={!!dl} onClick={() => void download()} data-testid="set-ai-download">{dl ? `${dl.text} ${Math.round(dl.frac * 100)}%` : 'Pobierz model'}</button>
      </Row>
      <Row stack label="Adres pobierania" hint="Adres folderu z plikami encoder.with_runtime_opt.ort i decoder.onnx (https)." testId="set-aiDownloadBase">
        <input className={`${inputCls} flex-1 min-w-0`} value={c.aiDownloadBase} onChange={(e) => settings.set({ aiDownloadBase: e.target.value })} />
      </Row>
      {msg && <div className={`pt-2 text-[11px] ${msg.err ? 'text-[color:var(--h-ff6b6b,#ff6b6b)]' : 'text-[color:var(--h-6fcf7f,#6fcf7f)]'}`}>{msg.text}</div>}
      {diag && <AiSelectDiagnostics onClose={() => setDiag(false)} />}
    </>
  );
};

/** Ustawienia → Pliki: skojarzenie plików .ryc i miniaturek w Eksploratorze (tylko Tauri w Windows). */
const FileAssocPage: React.FC<{ onUninstall?: () => void }> = ({ onUninstall }) => {
  const [st, setSt] = useState<FileAssocStatus | null>(null);
  const [ins, setIns] = useState<AppInstallStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  React.useEffect(() => {
    let alive = true;
    void fileAssoc.status().then((s) => alive && setSt(s));
    void appInstall.status().then((s) => alive && setIns(s));
    return () => {
      alive = false;
    };
  }, []);
  const runInstall = async (what: 'register' | 'unregister') => {
    setBusy(true);
    setMsg(null);
    try {
      setIns(await appInstall[what]());
      setMsg({ text: what === 'register' ? 'Figura jest na liście zainstalowanych aplikacji.' : 'Figura została usunięta z listy zainstalowanych aplikacji (program i pliki zostają).' });
    } catch (e: any) {
      setMsg({ text: `Nie udało się: ${e?.message ?? e}`, err: true });
    } finally {
      setBusy(false);
    }
  };
  const run = async (what: 'register' | 'unregister') => {
    setBusy(true);
    setMsg(null);
    try {
      const s = await fileAssoc[what]();
      setSt(s);
      setMsg({ text: what === 'register' ? 'Gotowe. Miniaturki w Eksploratorze mogą pojawić się dopiero po odświeżeniu folderu (F5).' : 'Skojarzenie i miniaturki zostały usunięte.' });
    } catch (e: any) {
      setMsg({ text: `Nie udało się: ${e?.message ?? e}`, err: true });
    } finally {
      setBusy(false);
    }
  };
  if (!st) return <div className="text-[color:var(--h-888888,#888888)] py-2">Brak informacji o skojarzeniu plików (komendy Rust nie są dostępne; patrz TAURI.md).</div>;
  const assocText = !st.associated ? 'Nie skojarzono' : st.stale ? 'Skojarzono z inną kopią programu' : 'Skojarzono z tą kopią programu';
  const thumbText = !st.hasThumbsDll ? 'Ten plik exe nie zawiera biblioteki miniaturek' : st.thumbnails ? 'Włączone' : 'Wyłączone';
  return (
    <>
      <Row label="Pliki .ryc otwierają się w Figurze" hint="Dwukrotne kliknięcie pliku w Eksploratorze otwiera go w programie. Wpis dotyczy tylko Twojego konta (bez uprawnień administratora)." testId="assoc-status">
        <span className={st.associated && !st.stale ? 'text-[color:var(--h-d4d4d4,#d4d4d4)]' : 'text-[color:var(--h-888888,#888888)]'} data-testid="assoc-status-text">{assocText}</span>
      </Row>
      <Row label="Miniaturki w Eksploratorze" hint="Podgląd obrazu z logo programu w prawym dolnym rogu. Starsze pliki dostają podgląd po ponownym zapisaniu w Figurze." testId="assoc-thumbs">
        <span className={st.thumbnails ? 'text-[color:var(--h-d4d4d4,#d4d4d4)]' : 'text-[color:var(--h-888888,#888888)]'} data-testid="assoc-thumbs-text">{thumbText}</span>
      </Row>
      <div className="flex items-center gap-2 pt-3">
        <button type="button" data-testid="assoc-register" disabled={busy} onClick={() => void run('register')} className="px-3 py-1.5 bg-[color:var(--h-007acc,#007acc)] hover:bg-[color:var(--h-006bb3,#006bb3)] rounded text-xs text-white cursor-pointer disabled:opacity-50">
          {st.associated ? (st.stale ? 'Skojarz z tą kopią' : 'Odśwież skojarzenie') : 'Skojarz pliki .ryc'}
        </button>
        <button type="button" data-testid="assoc-unregister" disabled={busy || (!st.associated && !st.thumbnails)} onClick={() => void run('unregister')} className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer disabled:opacity-40">
          Usuń skojarzenie
        </button>
      </div>
      {ins && (
        <>
          {/* Separator 1: pod przyciskami skojarzenia, przed sekcją listy aplikacji */}
          <hr className="my-3 border-[color:var(--h-2d2d2d,#2d2d2d)]" />
          <Row label="Lista zainstalowanych aplikacji" hint="Figura widnieje w Ustawienia Windows → Aplikacje → Zainstalowane aplikacje i można ją stamtąd odinstalować. Wpis dotyczy tylko Twojego konta." testId="install-status">
            <span className={ins.registered && !ins.stale ? 'text-[color:var(--h-d4d4d4,#d4d4d4)]' : 'text-[color:var(--h-888888,#888888)]'} data-testid="install-status-text">
              {!ins.registered ? 'Nie ma na liście' : ins.stale ? 'Wpis jest nieaktualny' : 'Jest na liście'}
            </span>
          </Row>
          <div className="flex items-center gap-2 pt-3">
            <button type="button" data-testid="install-register" disabled={busy} onClick={() => void runInstall('register')} className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer disabled:opacity-40">
              {!ins.registered ? 'Dodaj do listy' : ins.stale ? 'Popraw wpis' : 'Odśwież wpis'}
            </button>
            <button type="button" data-testid="install-unregister" disabled={busy || !ins.registered} onClick={() => void runInstall('unregister')} className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer disabled:opacity-40">
              Usuń z listy
            </button>
            {onUninstall && (
              <button type="button" data-testid="install-uninstall" disabled={busy} onClick={onUninstall} className="ml-auto px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--c-err,#ffb4a9)] cursor-pointer disabled:opacity-40">
                Odinstaluj Figurę…
              </button>
            )}
          </div>
          {/* Separator 2: pod przyciskami wpisu (bez separatora nad nimi) */}
          <hr className="my-3 border-[color:var(--h-2d2d2d,#2d2d2d)]" />
        </>
      )}
      {msg && <div className={`mt-2 text-[11px] ${msg.err ? 'text-[color:var(--c-err,#ffb4a9)]' : 'text-[color:var(--h-888888,#888888)]'}`} data-testid="assoc-msg">{msg.text}</div>}
    </>
  );
};

const RENDER_HINT: Record<RenderMode, string> = {
  performance: 'Podczas przeciągania podgląd w mocno obniżonej rozdzielczości, rzadsze odświeżanie miniatur, spokojniejsze ostrzenie po zmianie widoku.',
  balanced: 'Niższa rozdzielczość podglądu tylko wtedy, gdy pełna klatka byłaby wolna; umiarkowane odświeżanie miniatur.',
  quality: 'Podgląd zawsze w pełnej rozdzielczości (bez rozmycia podczas przeciągania), szybkie ostrzenie i częste odświeżanie miniatur — kosztem płynności na dużych obrazach.',
};

const inputCls = 'h-6 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded px-1.5 text-xs text-[color:var(--t-white,#fff)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)]';

const Row: React.FC<{ label: string; hint?: string; children: React.ReactNode; testId?: string; stack?: boolean }> = ({ label, hint, children, testId, stack }) => (
  <div className={`flex gap-4 py-2 border-b border-[color:var(--h-2a2a2a,#2a2a2a)] ${stack ? 'flex-col gap-1.5' : 'items-start justify-between'}`} data-testid={testId}>
    <div className="min-w-0">
      <div className="text-[color:var(--h-d4d4d4,#d4d4d4)]">{label}</div>
      {hint && <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] mt-0.5 leading-snug">{hint}</div>}
    </div>
    {/* stack: pola i przyciski pod opisem, na całą szerokość (długie ścieżki nie ściskają opisu) */}
    <div className={stack ? 'flex items-center gap-1.5 min-w-0' : 'shrink-0 flex items-center gap-1.5'}>{children}</div>
  </div>
);

const Toggle: React.FC<{ k: keyof Settings; label: string; hint?: string }> = ({ k, label, hint }) => {
  const c = useSettings();
  const on = c[k] as boolean;
  return (
    <Row label={label} hint={hint} testId={`set-${k}`}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        data-testid={`set-${k}-switch`}
        onClick={() => settings.set({ [k]: !on } as Partial<Settings>)}
        className={`w-9 h-5 rounded-full relative cursor-pointer transition-colors ${on ? 'bg-[color:var(--h-007acc,#007acc)]' : 'bg-[color:var(--h-444444,#444444)]'}`}
      >
        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
    </Row>
  );
};

const ThemeRows: React.FC = () => {
  const c = useSettings();
  const isPreset = ACCENT_PRESETS.some((p) => p.hex === c.accent);
  return (
    <>
      <Row label="Motyw interfejsu" testId="set-theme">
        <div className="flex gap-1.5">
          {THEME_IDS.map((t) => {
            const bg = mapHex('#1e1e1e', t, c.accent);
            const pn = mapHex('#2a2a2a', t, c.accent);
            const tx = mapHex('#cccccc', t, c.accent);
            const on = c.theme === t;
            return (
              <button
                key={t}
                type="button"
                data-testid={`set-theme-${t}`}
                aria-pressed={on}
                onClick={() => settings.set({ theme: t })}
                className={`w-[70px] rounded border-2 overflow-hidden text-[10.5px] cursor-pointer ${on ? 'border-[color:var(--accent)]' : 'border-[color:var(--h-444444,#444444)]'}`}
                style={{ background: bg, color: tx }}
              >
                <div className="h-5 flex items-end px-1 pb-0.5 gap-0.5" style={{ background: pn }}>
                  <span className="w-3 h-1.5 rounded-sm" style={{ background: c.accent }} />
                  <span className="w-5 h-1 rounded-sm" style={{ background: tx, opacity: 0.5 }} />
                </div>
                <div className="py-0.5 text-center">{THEME_LABEL[t]}</div>
              </button>
            );
          })}
        </div>
      </Row>
      <Row label="Kolor akcentu" testId="set-accent">
        <div className="flex flex-wrap gap-1.5 justify-end max-w-[350px] items-center">
          {ACCENT_PRESETS.map((p) => (
            <button
              key={p.hex}
              type="button"
              title={p.name}
              aria-label={p.name}
              aria-pressed={c.accent === p.hex}
              data-testid={`set-accent-${p.hex.slice(1)}`}
              onClick={() => settings.set({ accent: p.hex })}
              className={`w-5 h-5 rounded-full cursor-pointer border-2 ${c.accent === p.hex ? 'border-[color:var(--t-white,#fff)]' : 'border-transparent'}`}
              style={{ background: p.hex, boxShadow: c.accent === p.hex ? '0 0 0 1px ' + p.hex : undefined }}
            />
          ))}
          <span
            title="Własny kolor"
            data-testid="set-accent-custom"
            className={`relative w-5 h-5 rounded-full border-2 ${!isPreset ? 'border-[color:var(--t-white,#fff)]' : 'border-[color:var(--h-444444,#444444)]'}`}
            style={{ background: isPreset ? 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' : c.accent }}
          >
            {/* ten sam wybierak koloru co w panelu „Kolor” (zamiast systemowego okna) */}
            <ColorSwatchButton value={c.accent} onChange={(hex) => settings.set({ accent: hex.toLowerCase() })} className="absolute inset-0 w-full h-full rounded-full opacity-0 cursor-pointer p-0" />
          </span>
        </div>
      </Row>
    </>
  );
};

const Choice: React.FC<{ k: keyof Settings; label: string; hint?: string; options: { value: string | number; label: string }[] }> = ({ k, label, hint, options }) => {
  const c = useSettings();
  const cur = c[k] as string | number;
  return (
    <Row label={label} hint={hint} testId={`set-${k}`}>
      {options.length === 2 ? (
        <SegSwitch
          testId={`set-${k}-select`}
          value={String(cur)}
          options={options.map((o) => ({ value: String(o.value), label: o.label }))}
          onChange={(raw) => settings.set({ [k]: typeof DEFAULT_SETTINGS[k] === 'number' ? Number(raw) : raw } as Partial<Settings>)}
        />
      ) : (
      <Select
        data-testid={`set-${k}-select`}
        value={String(cur)}
        onChange={(e) => {
          const raw = e.target.value;
          settings.set({ [k]: typeof DEFAULT_SETTINGS[k] === 'number' ? Number(raw) : raw } as Partial<Settings>);
        }}
        className={`${inputCls} cursor-pointer`}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </Select>
      )}
    </Row>
  );
};

/** Pole liczbowe jak w reszcie programu: suwak (przeciąganie po polu, kółko, klik = wpisanie wartości), ograniczone do zakresu. */
const NumberRow: React.FC<{ k: keyof Settings; label: string; hint?: string; min: number; max: number; unit?: string; step?: number; log?: boolean }> = ({ k, label, hint, min, max, unit, step = 1, log }) => {
  const c = useSettings();
  const cur = c[k] as number;
  return (
    <Row label={label} hint={hint} testId={`set-${k}`}>
      <ScrubField
        testId={`set-${k}-input`}
        value={cur}
        min={min}
        max={max}
        step={step}
        logScale={log && min > 0}
        suffix={unit ? ` ${unit}` : ''}
        width={170}
        tall
        onChange={(v) => settings.set({ [k]: v } as Partial<Settings>)}
      />
    </Row>
  );
};

/** Pole skrótu: klik, potem kombinacja (np. Ctrl+Shift+K). Backspace / Del usuwa skrót, Esc anuluje. */
const KeyRow: React.FC<{
  id: string;
  name: string;
  combo: string;
  defCombo: string;
  capturing: boolean;
  disabled?: boolean;
  onStart: () => void;
  onStop: () => void;
  onAssign: (combo: string) => void;
  onClear: () => void;
}> = ({ id, name, combo, defCombo, capturing, disabled, onStart, onStop, onAssign, onClear }) => {
  const changed = combo !== defCombo;
  return (
    <div className="flex items-center justify-between gap-2 py-1 border-b border-[color:var(--h-2a2a2a,#2a2a2a)]" data-testid={`keyrow-${id}`}>
      <span className={`truncate pr-2 ${disabled ? 'text-[color:var(--h-888888,#888888)]' : 'text-[color:var(--h-d4d4d4,#d4d4d4)]'}`} title={name}>
        {name}
      </span>
      <span className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          data-testid={`key-${id}`}
          data-capturing={capturing ? '1' : undefined}
          onClick={() => (capturing ? onStop() : onStart())}
          onBlur={onStop}
          onKeyDown={(e) => {
            if (!capturing) return;
            if (e.key === 'Tab') return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Escape') {
              onStop();
              return;
            }
            if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
              onClear();
              return;
            }
            const c = comboFromEvent(e.nativeEvent);
            if (c) onAssign(c);
          }}
          className={`h-6 min-w-[104px] px-2 rounded border text-xs cursor-pointer text-center ${
            capturing
              ? 'border-[color:var(--h-007acc,#007acc)] bg-[color:var(--h-094771,#094771)] text-white'
              : changed
                ? 'border-[#c9a227] text-[#ffd866] bg-[color:var(--h-1e1e1e,#1e1e1e)]'
                : 'border-[color:var(--h-444444,#444444)] text-[color:var(--t-white,#fff)] bg-[color:var(--h-1e1e1e,#1e1e1e)]'
          }`}
        >
          {capturing ? 'naciśnij skrót…' : combo ? formatCombo(combo) : 'brak'}
        </button>
        <button
          type="button"
          title="Usuń skrót"
          aria-label={`Usuń skrót: ${name}`}
          data-testid={`key-clear-${id}`}
          disabled={!combo}
          onClick={onClear}
          className="w-5 h-6 text-[color:var(--h-aaaaaa,#aaaaaa)] hover:text-[color:var(--t-white,#fff)] disabled:opacity-25 disabled:cursor-default cursor-pointer"
        >
          ×
        </button>
      </span>
    </div>
  );
};

/**
 * Tabela skrótów: narzędzia i wszystkie polecenia z menu. Skrót to dowolna kombinacja z Ctrl, Alt i Shift
 * (albo sam klawisz). Konflikty z innymi skrótami i skrótami wbudowanymi są zgłaszane i nie zapisywane.
 */
const KeysTable: React.FC<{ commands: MenuCommand[] }> = ({ commands }) => {
  useSettings();
  const [capturing, setCapturing] = useState<string | null>(null);
  const [msg, setMsg] = useState<string>('');
  const [q, setQ] = useState('');
  const editable = commands.filter((cmd) => !cmd.builtin);

  const conflict = (combo: string, selfId: string): string | null => {
    const fixed = FIXED_SHORTCUTS.find((f) => f.combo === combo);
    if (fixed) return `jest wbudowany (nie można go zmienić): ${fixed.name}`;
    const tool = TOOL_KEY_DEFS.find((d) => d.id !== selfId && toolKey(d.id) === combo);
    if (tool) return `jest już przypisany: ${tool.name}`;
    const cmd = editable.find((cmd) => cmd.id !== selfId && commandKey(cmd.id) === combo);
    if (cmd) return `jest już przypisany: ${cmd.group} › ${cmd.name}`;
    return null;
  };
  const write = (id: string, combo: string, defCombo: string) => {
    const next = { ...settings.get().toolKeys };
    if (combo === defCombo) delete next[id];
    else next[id] = combo;
    settings.set({ toolKeys: next });
  };
  const assign = (id: string, defCombo: string, combo: string) => {
    if (!comboAllowed(combo)) {
      setMsg(`${formatCombo(combo)}: ten klawisz wymaga Ctrl lub Alt`);
      return;
    }
    const why = conflict(combo, id);
    if (why) {
      setMsg(`${formatCombo(combo)} ${why}`);
      return;
    }
    write(id, combo, defCombo);
    setMsg('');
    setCapturing(null);
  };

  const needle = q.trim().toLowerCase();
  const match = (name: string, group: string) => !needle || name.toLowerCase().includes(needle) || group.toLowerCase().includes(needle);
  const tools = TOOL_KEY_DEFS.filter((d) => match(d.name, 'narzędzia'));
  const groups: string[] = [];
  for (const cmd of editable) if (!groups.includes(cmd.group)) groups.push(cmd.group);

  const row = (id: string, name: string, defCombo: string, disabled?: boolean) => {
    const combo = commandKey(id);
    return (
      <KeyRow
        key={id}
        id={id}
        name={name}
        combo={combo}
        defCombo={defCombo}
        capturing={capturing === id}
        disabled={disabled}
        onStart={() => {
          setCapturing(id);
          setMsg('');
        }}
        onStop={() => setCapturing((c) => (c === id ? null : c))}
        onAssign={(c) => assign(id, defCombo, c)}
        onClear={() => {
          write(id, '', defCombo);
          setCapturing(null);
          setMsg('');
        }}
      />
    );
  };
  const heading = (t: string) => <div className="pt-3 pb-1 text-[10.5px] font-semibold uppercase tracking-wide text-[color:var(--h-888888,#888888)]">{t}</div>;

  return (
    <div data-testid="keys-table">
      <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] pb-2 leading-snug">
        Kliknij pole i naciśnij kombinację klawiszy, np. Ctrl+Shift+K lub Alt+F2 (albo sam klawisz). Backspace lub × usuwa skrót, Esc anuluje. Zmiany działają od razu i są widoczne w menu oraz w podpowiedziach.
      </div>
      <input
        data-testid="keys-search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Szukaj narzędzia lub polecenia…"
        className={`${inputCls} w-full mb-1`}
      />
      {tools.length > 0 && (
        <>
          {heading('Narzędzia')}
          {tools.map((d) => row(d.id, d.name, d.key))}
        </>
      )}
      {groups.map((g) => {
        const list = editable.filter((cmd) => cmd.group === g && match(cmd.name, g));
        if (!list.length) return null;
        return (
          <React.Fragment key={g}>
            {heading(g)}
            {list.map((cmd) => row(cmd.id, cmd.name, DEFAULT_COMMAND_KEYS[cmd.id] ?? '', cmd.disabled))}
          </React.Fragment>
        );
      })}
      {needle && !tools.length && !groups.some((g) => editable.some((cmd) => cmd.group === g && match(cmd.name, g))) && <div className="py-4 text-[color:var(--h-888888,#888888)]">Nic nie pasuje do „{q}”.</div>}
      {(!needle || 'wbudowane'.includes(needle)) && (
        <details className="pt-3">
          <summary className="cursor-pointer text-[10.5px] font-semibold uppercase tracking-wide text-[color:var(--h-888888,#888888)]">Skróty wbudowane (stałe)</summary>
          <div className="grid grid-cols-2 gap-x-6 pt-1" data-testid="keys-fixed">
            {FIXED_SHORTCUTS.map((f) => (
              <div key={f.combo} className="flex items-center justify-between py-0.5 border-b border-[color:var(--h-2a2a2a,#2a2a2a)]">
                <span className="text-[color:var(--h-aaaaaa,#aaaaaa)] truncate pr-2">{f.name}</span>
                <span className="text-[color:var(--h-cccccc,#cccccc)] shrink-0">{formatCombo(f.combo)}</span>
              </div>
            ))}
          </div>
        </details>
      )}
      <div className="flex items-center justify-between pt-3 sticky bottom-0 bg-[color:var(--h-1e1e1e,#1e1e1e)] pb-1">
        <span data-testid="keys-msg" className="text-[color:var(--c-err,#ff8a80)] text-[11px] pr-2">
          {msg}
        </span>
        <button
          type="button"
          data-testid="keys-reset"
          onClick={() => {
            settings.set({ toolKeys: {} });
            setMsg('');
          }}
          className="px-3 py-1 shrink-0 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer"
        >
          Przywróć domyślne skróty
        </button>
      </div>
    </div>
  );
};


interface Props {
  onClose: () => void;
  /** pamięć zajmowana przez historię aktywnego dokumentu (bajty); null = brak dokumentu */
  historyBytes: number | null;
  initialCat?: Cat;
  /** polecenia z menu, którym można przypisać skróty */
  commands?: MenuCommand[];
  /** Ustawienia → Pliki → „Odinstaluj Figurę…” (tylko Tauri w Windows) */
  onUninstall?: () => void;
}

/** Edycja > Ustawienia…: wszystkie zmiany działają od razu i są zapamiętywane między sesjami. */
export const SettingsDialog: React.FC<Props> = ({ onClose, historyBytes, initialCat = 'perf', commands = [], onUninstall }) => {
  const [cat, setCat] = useState<Cat>(initialCat);
  const c = useSettings();
  const gpuInfo = React.useMemo(() => gpuRendererName().replace(/^ANGLE \((.*)\)$/, '$1'), []);
  const [confirmReset, setConfirmReset] = useState(false);
  const [ioMsg, setIoMsg] = useState<{ text: string; reload?: boolean; err?: boolean } | null>(null);
  const SETTINGS_FILTERS = [{ name: 'Ustawienia Figura (*.json)', extensions: ['json'] }];
  const exportSettings = async () => {
    try {
      await persist.flush();
      const json = JSON.stringify(persist.snapshot(), null, 2);
      const ref = await saveFile(new TextEncoder().encode(json), 'figura-ustawienia.json', SETTINGS_FILTERS, null, true);
      if (ref) setIoMsg({ text: 'Zapisano ustawienia do pliku.' });
    } catch (e: any) {
      setIoMsg({ text: `Nie udało się zapisać: ${e?.message ?? e}`, err: true });
    }
  };
  const importSettings = async () => {
    try {
      const f = (await openFiles(SETTINGS_FILTERS, false))[0];
      if (!f) return;
      const obj = JSON.parse(new TextDecoder().decode(f.data));
      if (!obj || typeof obj !== 'object' || Array.isArray(obj) || !Object.keys(obj).some((k) => k.startsWith('figura.'))) throw new Error('to nie jest plik ustawień Figura');
      persist.restore(obj);
      await persist.flush();
      settings.reload();
      setIoMsg({ text: 'Wczytano ustawienia. Ostatnie pliki, palety i presety pojawią się po ponownym uruchomieniu programu.', reload: true });
    } catch (e: any) {
      setIoMsg({ text: `Nie udało się wczytać: ${e?.message ?? e}`, err: true });
    }
  };

  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!dialogOwnsKey(e, 'settings-dialog')) return;
      // podczas nagrywania skrótu Esc tylko anuluje nagrywanie
      if ((document.activeElement as HTMLElement | null)?.dataset?.capturing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const mb = (n: number) => (n >= 1024 ? `${(n / 1024).toFixed(2)} GB` : `${Math.round(n)} MB`);

  return (
    <DialogWindow
      width={780}
      testId="settings-dialog"
      onClose={onClose}
      title={
        <>
          <Settings2 size={13} className="text-[color:var(--h-007acc,#007acc)]" />
          Ustawienia
        </>
      }
    >
      <div className="flex" style={{ height: 'min(540px, calc(100vh - 140px))' }}>
        <nav className="w-44 shrink-0 border-r border-[color:var(--h-2f2f2f,#2f2f2f)] bg-[color:var(--h-232324,#232324)] py-2">
          {CATS.filter((k) => k.id !== 'files' || fileAssoc.supported()).map((k) => (
            <button
              key={k.id}
              type="button"
              data-testid={`set-cat-${k.id}`}
              onClick={() => setCat(k.id)}
              className={`w-full text-left px-4 py-2 text-xs cursor-pointer ${cat === k.id ? 'bg-[color:var(--h-094771,#094771)] text-white' : 'text-[color:var(--h-bbbbbb,#bbbbbb)] hover:bg-[color:var(--h-2d2d2e,#2d2d2e)]'}`}
            >
              {k.label}
            </button>
          ))}
        </nav>
        <div className="flex-1 min-w-0 overflow-y-auto px-5 py-3" data-testid={`set-page-${cat}`}>
          {cat === 'perf' && (
            <>
              <div className="py-2 border-b border-[color:var(--h-2a2a2a,#2a2a2a)]">
                <div className="text-[color:var(--h-d4d4d4,#d4d4d4)] mb-2">Sposób renderowania</div>
                <div className="flex rounded overflow-hidden border border-[color:var(--h-444444,#444444)] w-fit">
                  {(['performance', 'balanced', 'quality'] as RenderMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      data-testid={`set-render-${m}`}
                      onClick={() => settings.set({ renderMode: m })}
                      className={`px-4 py-1.5 text-xs cursor-pointer ${c.renderMode === m ? 'bg-[color:var(--h-007acc,#007acc)] text-white' : 'bg-[color:var(--h-2d2d2d,#2d2d2d)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-3a3a3a,#3a3a3a)]'}`}
                    >
                      {RENDER_MODE_LABEL[m]}
                    </button>
                  ))}
                </div>
                <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] mt-1.5 leading-snug" data-testid="set-render-hint">
                  {RENDER_HINT[c.renderMode]}
                </div>
              </div>
              <Choice
                k="gpu"
                label="Przyspieszenie GPU"
                hint={`Składanie podglądu na karcie graficznej. „Wyłączone” wymusza tryb procesorowy (wolniejszy, ale niezależny od sterowników).${gpuInfo ? ` Wykryta karta: ${gpuInfo}.` : ''}`}
                options={[
                  { value: 'auto', label: 'Automatyczne' },
                  { value: 'off', label: 'Wyłączone' },
                ]}
              />
              <Toggle k="downscaleSmooth" label="Uśrednianie pikseli przy oddaleniu" hint="Poniżej 50% zoomu pokazuje obraz uśredniony (bez poszarpanych, „schodkowych” krawędzi i mory). Kopia odświeża się po krótkiej chwili bezruchu." />
              <NumberRow k="previewCacheMB" step={16} label="Pamięć podręczna podglądu edycji" hint="Większa = płynniejsze przesuwanie i zoom podczas edycji kształtów i gradientów." min={16} max={1024} unit="MB" />
              <NumberRow k="fxCacheMB" step={32} label="Pamięć podręczna efektów na GPU" hint="Przechowuje wyniki filtrów i stylizacji, by nie liczyć ich przy każdej klatce." min={64} max={2048} unit="MB" />
            </>
          )}
          {cat === 'history' && (
            <>
              <NumberRow k="historyMB" step={64} log label="Limit pamięci historii (cofnij / ponów)" hint="Po przekroczeniu najstarsze kroki są usuwane. Zawsze zostaje ostatni krok." min={64} max={16384} unit="MB" />
              <NumberRow k="historySteps" step={5} log label="Maksymalna liczba kroków historii" min={5} max={20000} unit="kroków" />
              <Toggle k="autosaveEnabled" label="Kopia zapasowa niezapisanych dokumentów" hint="W tle zapisuje kopię każdego zmienionego, niezapisanego dokumentu." />
              <NumberRow k="autosaveSeconds" step={10} label="Odstęp kopii zapasowej" hint="Kopia powstaje tylko wtedy, gdy dokument zmienił się od poprzedniej." min={10} max={3600} unit="s" />
              <Row label="Zajęta pamięć historii (aktywny dokument)" testId="set-history-usage">
                <span className="text-[color:var(--t-white,#fff)]" data-testid="set-history-usage-value">
                  {historyBytes === null ? '—' : mb(historyBytes / (1024 * 1024))}
                </span>
              </Row>
            </>
          )}
          {cat === 'look' && (
            <>
              <ThemeRows />
              <Choice
                k="transparency"
                label="Wyświetlanie przezroczystości"
                options={[
                  { value: 'checker', label: 'Szachownica' },
                  { value: 'white', label: 'Biała' },
                  { value: 'gray', label: 'Szara' },
                  { value: 'black', label: 'Czarna' },
                ]}
              />
              <Choice
                k="checkerStyle"
                label="Kontrast szachownicy"
                options={[
                  { value: 'light', label: 'Jasna' },
                  { value: 'medium', label: 'Średnia' },
                  { value: 'dark', label: 'Ciemna' },
                ]}
              />
              <Choice
                k="checkerSize"
                label="Wielkość kratki szachownicy"
                options={[
                  { value: 6, label: 'Mała (6 px)' },
                  { value: 8, label: 'Średnia (8 px)' },
                  { value: 12, label: 'Standardowa (12 px)' },
                  { value: 16, label: 'Duża (16 px)' },
                  { value: 24, label: 'Bardzo duża (24 px)' },
                ]}
              />
              <Choice
                k="workspace"
                label="Kolor obszaru roboczego"
                options={[
                  { value: 'dark', label: 'Ciemny' },
                  { value: 'gray', label: 'Szary' },
                  { value: 'light', label: 'Jasny' },
                  { value: 'black', label: 'Czarny' },
                ]}
              />
              <Choice
                k="pixelatedZoom"
                label="Ostre piksele od powiększenia"
                hint="Poniżej tej wartości obraz jest wygładzany, powyżej pokazywany jako ostre kwadraty."
                options={[
                  { value: 1, label: '100%' },
                  { value: 2, label: '200%' },
                  { value: 4, label: '400%' },
                  { value: 8, label: '800%' },
                  { value: 0, label: 'Nigdy' },
                ]}
              />
              <Choice
                k="gridMinZoom"
                label="Siatka pikseli widoczna od powiększenia"
                options={[
                  { value: 4, label: '400%' },
                  { value: 6, label: '600%' },
                  { value: 8, label: '800%' },
                  { value: 12, label: '1200%' },
                  { value: 16, label: '1600%' },
                ]}
              />
              <Choice
                k="gridStrength"
                label="Intensywność siatki pikseli"
                options={[
                  { value: 'low', label: 'Delikatna' },
                  { value: 'normal', label: 'Normalna' },
                  { value: 'high', label: 'Wyraźna' },
                ]}
              />
              <Toggle k="antsAnimated" label="Animacja maszerujących mrówek" hint="Wyłączenie zatrzymuje ruch kresek i odciąża procesor przy dużych zaznaczeniach." />
              <Choice
                k="antsSpeed"
                label="Prędkość maszerujących mrówek"
                options={[
                  { value: 'slow', label: 'Wolna' },
                  { value: 'normal', label: 'Normalna' },
                  { value: 'fast', label: 'Szybka' },
                ]}
              />
            </>
          )}
          {cat === 'newdoc' && (
            <>
              <Choice
                k="startupMode"
                label="Po uruchomieniu programu"
                hint="„Pusty ekran” pokazuje ostatnio dodane dokumenty z podglądem i logo programu, bez tworzenia nowego pliku. Zmiana działa od następnego uruchomienia."
                options={[
                  { value: 'new', label: 'Utwórz nowy dokument' },
                  { value: 'empty', label: 'Pusty ekran' },
                ]}
              />
              <Choice
                k="newDocBackground"
                label="Warstwa tła w nowym dokumencie"
                options={[
                  { value: 'white', label: 'Tak, białe tło' },
                  { value: 'secondary', label: 'Tak, w kolorze tła (drugi kolor)' },
                  { value: 'none', label: 'Nie (tylko przezroczysta warstwa)' },
                ]}
              />
              <NumberRow k="newDocWidth" log label="Domyślna szerokość" min={16} max={GraphicEngine.MAX_DOC_SIDE} unit="px" />
              <NumberRow k="newDocHeight" log label="Domyślna wysokość" min={16} max={GraphicEngine.MAX_DOC_SIDE} unit="px" />
              <Choice
                k="newDocDpi"
                label="Domyślna rozdzielczość"
                options={[72, 96, 150, 300, 600].map((v) => ({ value: v, label: `${v} DPI` }))}
              />
            </>
          )}
          {cat === 'view' && (
            <>
              <Choice k="lengthUnit" label="Jednostka długości" options={LENGTH_UNITS.map((u) => ({ value: u, label: UNIT_LABEL[u] }))} />
              <Toggle k="rulers" label="Linijki" />
              <Toggle k="grid" label="Siatka pikseli" />
              <Toggle k="guides" label="Prowadnice" />
              <Toggle k="snap" label="Przyciąganie" />
              <NumberRow k="snapRadius" label="Zasięg przyciągania" hint="Odległość w pikselach ekranu, przy której kursor jest przyciągany." min={2} max={40} unit="px" />
              <Choice
                k="wheelMode"
                label="Kółko myszy"
                hint="W trybie przewijania zoom daje Ctrl + kółko, a Shift + kółko przesuwa poziomo."
                options={[
                  { value: 'zoom', label: 'Powiększa i zmniejsza' },
                  { value: 'scroll', label: 'Przewija obraz' },
                ]}
              />
              <NumberRow k="wheelZoomStep" label="Krok zoomu kółkiem" min={5} max={100} unit="%" />
              <NumberRow k="zoomStep" label="Krok zoomu Powiększ / Zmniejsz" min={5} max={200} unit="%" />
              <Choice
                k="defaultInterpolation"
                label="Domyślne próbkowanie przekształceń"
                options={[
                  { value: 'nearest-neighbor', label: 'Najbliższe sąsiedztwo' },
                  { value: 'bilinear', label: 'Dwuliniowe' },
                  { value: 'bicubic', label: 'Dwusześcienne' },
                ]}
              />
            </>
          )}
          {cat === 'ai' && <AiSettingsPage />}
          {cat === 'keys' && <KeysTable commands={commands} />}
          {cat === 'files' && <FileAssocPage onUninstall={onUninstall} />}
        </div>
      </div>
      {ioMsg && (
        <div data-testid="settings-io-msg" className={`px-4 py-1.5 border-t border-[color:var(--h-2f2f2f,#2f2f2f)] text-xs flex items-center gap-3 ${ioMsg.err ? 'text-[color:var(--c-err,#ffb4a9)]' : 'text-[color:var(--h-cccccc,#cccccc)]'}`}>
          <span className="flex-1">{ioMsg.text}</span>
          {ioMsg.reload && (
            <button type="button" data-testid="settings-reload" onClick={() => window.location.reload()} className="px-2.5 py-1 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded cursor-pointer shrink-0" title="Niezapisane zmiany w otwartych dokumentach zostaną utracone">
              Uruchom ponownie teraz
            </button>
          )}
        </div>
      )}
      <div className="flex items-center justify-between px-4 py-2.5 border-t border-[color:var(--h-2f2f2f,#2f2f2f)] shrink-0">
        {confirmReset ? (
          <span className="flex items-center gap-2 text-[color:var(--c-err,#ffb4a9)]">
            Przywrócić wszystkie ustawienia?
            <button
              type="button"
              data-testid="settings-reset-yes"
              onClick={() => {
                settings.reset();
                setConfirmReset(false);
              }}
              className="px-2.5 py-1 bg-[#8a2a2a] hover:bg-[#a63333] rounded text-[color:var(--t-white,#fff)] cursor-pointer"
            >
              Tak
            </button>
            <button type="button" onClick={() => setConfirmReset(false)} className="px-2.5 py-1 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-[color:var(--h-cccccc,#cccccc)] cursor-pointer">
              Nie
            </button>
          </span>
        ) : (
<span className="flex items-center gap-2">
            <button type="button" data-testid="settings-export" onClick={() => void exportSettings()} title="Zapisz wszystkie ustawienia (skróty, wygląd, palety, ostatnie pliki) do pliku" className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer">
              Eksportuj…
            </button>
            <button type="button" data-testid="settings-import" onClick={() => void importSettings()} title="Wczytaj ustawienia z pliku zapisanego przez „Eksportuj”" className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer">
              Importuj…
            </button>
                      <button type="button" data-testid="settings-reset" onClick={() => setConfirmReset(true)} className="px-3 py-1.5 bg-[color:var(--h-2d2d2d,#2d2d2d)] hover:bg-[color:var(--h-3d3d3d,#3d3d3d)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] cursor-pointer">
            Przywróć wszystko do domyślnych
          </button>
          </span>
        )}
        <button type="button" data-testid="settings-close" onClick={onClose} className="px-5 py-1.5 bg-[color:var(--h-007acc,#007acc)] hover:bg-[color:var(--h-006bb3,#006bb3)] text-white rounded text-xs font-medium cursor-pointer">
          Zamknij
        </button>
      </div>
    </DialogWindow>
  );
};
