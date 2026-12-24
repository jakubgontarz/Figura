/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Save, Trash2, Upload, X, Blend } from 'lucide-react';
import { DialogWindow } from './DialogWindow.tsx';
import { GradientEditor } from './StylesDialog.tsx';
import { btnGhost, SectionTitle, CHECKER_STYLE } from './formBits.tsx';
import { useFormDialogKeys } from '../core/dialogStack.ts';
import { openFiles, saveFile } from '../platform/index.ts';
import type { GradStop } from '../core/Styles.ts';
import {
  BUILTIN_GRADIENTS, COLORS_GRADIENT_ID, GRADIENT_FILE_FILTERS, GradientPreset, gradientCss, gradientsFromFile, gradientsToFile, loadUserGradients,
  newGradientId, saveUserGradients, sameStops,
} from '../core/GradientPresets.ts';

const ICON_BTN =
  'w-6 h-6 shrink-0 flex items-center justify-center bg-[color:var(--h-282828,#282828)] border border-[color:var(--h-3e3e3e,#3e3e3e)] rounded text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)] cursor-pointer disabled:opacity-40 disabled:cursor-default disabled:hover:bg-[color:var(--h-282828,#282828)]';
const toHex = (c: { r: number; g: number; b: number }) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

const Strip: React.FC<{ stops: GradStop[]; className?: string }> = ({ stops, className = '' }) => (
  <div className={`rounded border border-[color:var(--h-444444,#444444)] ${className}`} style={{ backgroundImage: `${gradientCss(stops)}, repeating-conic-gradient(#555 0% 25%, #333 0% 50%)`, backgroundSize: '100% 100%, 8px 8px' }} />
);

interface Props {
  /** Własne punkty bieżącego gradientu; undefined = kolor główny → dodatkowy */
  stops: GradStop[] | undefined;
  presetId: string;
  primary: { r: number; g: number; b: number };
  secondary: { r: number; g: number; b: number };
  onStops: (stops: GradStop[] | undefined) => void;
  onPresetId: (id: string) => void;
  onClose: () => void;
}

/**
 * Okno „Gradient”: presety (wbudowane i własne, zapis, eksport i import) oraz ten sam edytor punktów co w efekcie
 * „Nakładka gradientu”. Okno nie jest modalne: zmiany od razu zmieniają gradient narzędzia.
 */
export const GradientDialog: React.FC<Props> = ({ stops, presetId, primary, secondary, onStops, onPresetId, onClose }) => {
  const [user, setUser] = useState<GradientPreset[]>(loadUserGradients);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (naming) nameRef.current?.focus();
  }, [naming]);
  useFormDialogKeys('gradient-dialog', onClose, () => {}, true);

  const all = useMemo(() => [...BUILTIN_GRADIENTS, ...user], [user]);
  const active = all.find((p) => p.id === presetId) ?? null;
  const modified = !!active && !!stops && !sameStops(stops, active.stops);
  const colorStops: GradStop[] = [{ pos: 0, color: toHex(primary), alpha: 100 }, { pos: 100, color: toHex(secondary), alpha: 100 }];
  const shown = stops ?? colorStops;

  const commit = (next: GradientPreset[]) => {
    setUser(next);
    saveUserGradients(next);
  };
  const apply = (p: GradientPreset) => {
    onStops(p.stops.map((s) => ({ ...s })));
    onPresetId(p.id);
    setMsg('');
  };
  const edit = (next: GradStop[]) => onStops(next);

  const saveNew = () => {
    const n = name.trim();
    setNaming(false);
    setName('');
    if (!n || !stops) return;
    const same = user.find((p) => p.name.toLowerCase() === n.toLowerCase());
    if (same) {
      commit(user.map((p) => (p.id === same.id ? { ...p, stops: stops.map((s) => ({ ...s })) } : p)));
      onPresetId(same.id);
    } else {
      const p: GradientPreset = { id: newGradientId(), name: n, stops: stops.map((s) => ({ ...s })) };
      commit([...user, p]);
      onPresetId(p.id);
    }
  };
  const overwrite = () => {
    if (active && !active.builtin && stops) commit(user.map((p) => (p.id === active.id ? { ...p, stops: stops.map((s) => ({ ...s })) } : p)));
  };
  const remove = () => {
    if (!active || active.builtin) return;
    commit(user.filter((p) => p.id !== active.id));
    onPresetId('');
  };

  const doExport = async (list: GradientPreset[], file: string) => {
    if (!list.length) {
      setMsg('Brak własnych gradientów do wyeksportowania.');
      return;
    }
    try {
      const ref = await saveFile(gradientsToFile(list), file, GRADIENT_FILE_FILTERS, null, true);
      if (ref) setMsg(`Zapisano gradientów: ${list.length} (${ref.name})`);
    } catch (e: any) {
      setMsg(`Nie udało się zapisać pliku: ${e?.message ?? e}`);
    }
  };
  const doImport = async () => {
    try {
      const f = (await openFiles(GRADIENT_FILE_FILTERS, false))[0];
      if (!f) return;
      const got = gradientsFromFile(f.data);
      if (!got.length) {
        setMsg('Ten plik nie zawiera gradientów Figury.');
        return;
      }
      const taken = new Set(all.map((p) => p.name.toLowerCase()));
      const fixed = got.map((p) => {
        let n = p.name, i = 2;
        while (taken.has(n.toLowerCase())) n = `${p.name} (${i++})`;
        taken.add(n.toLowerCase());
        return { ...p, name: n };
      });
      commit([...user, ...fixed]);
      apply(fixed[0]);
      setMsg(`Zaimportowano gradientów: ${fixed.length}`);
    } catch (e: any) {
      setMsg(`Nie udało się wczytać pliku: ${e?.message ?? e}`);
    }
  };

  const Item: React.FC<{ id: string; title: string; preview: GradStop[]; onPick: () => void }> = ({ id, title, preview, onPick }) => (
    <button
      type="button"
      onClick={onPick}
      title={title}
      className={`w-full text-left rounded px-1.5 pt-1 pb-1 cursor-pointer border ${id === presetId ? 'border-[color:var(--h-007acc,#007acc)] bg-[color:var(--h-094771,#094771)]/60' : 'border-transparent hover:bg-[color:var(--h-2d2d2d,#2d2d2d)]'}`}
    >
      <div className="text-[11px] text-[color:var(--h-dddddd,#dddddd)] truncate mb-0.5">{title}{id === presetId && modified ? ' *' : ''}</div>
      <Strip stops={preview} className="h-4" />
    </button>
  );

  return (
    <DialogWindow
      width={680}
      testId="gradient-dialog"
      onClose={onClose}
      title={
        <>
          <Blend size={13} className="text-[color:var(--h-007acc,#007acc)]" />
          Gradient
        </>
      }
    >
      <div className="flex" style={{ height: 'min(520px, calc(100vh - 90px))' }}>
        <div className="w-[230px] shrink-0 flex flex-col border-r border-[color:var(--h-333333,#333333)]">
          <div className="flex items-center gap-1 p-2 border-b border-[color:var(--h-333333,#333333)]">
            {naming ? (
              <>
                <input
                  ref={nameRef}
                  value={name}
                  placeholder="Nazwa gradientu"
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); saveNew(); }
                    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setNaming(false); }
                  }}
                  className="flex-1 min-w-0 h-6 bg-[color:var(--h-111111,#111111)] border border-[color:var(--h-007acc,#007acc)] rounded px-1.5 text-[11px] text-[color:var(--t-white,#fff)] focus:outline-none"
                />
                <button type="button" className={ICON_BTN} title="Zapisz pod tą nazwą" onClick={saveNew}><Check size={13} /></button>
                <button type="button" className={ICON_BTN} title="Anuluj" onClick={() => setNaming(false)}><X size={13} /></button>
              </>
            ) : (
              <>
                <button type="button" className={`${ICON_BTN} !w-auto px-2 gap-1 text-[11px]`} disabled={!stops} title="Zapisz bieżący gradient jako nowy preset" onClick={() => { setName(''); setNaming(true); }}>
                  <Save size={12} /> Zapisz jako…
                </button>
                <button type="button" className={ICON_BTN} disabled={!active || active.builtin || !modified} title="Zapisz zmiany w wybranym gradiencie" onClick={overwrite}><Check size={13} /></button>
                <button type="button" className={ICON_BTN} disabled={!active || active.builtin} title="Usuń wybrany gradient" onClick={remove}><Trash2 size={13} /></button>
              </>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5" data-testid="gradient-preset-list">
            <Item id={COLORS_GRADIENT_ID} title="Kolor główny → dodatkowy" preview={colorStops} onPick={() => { onStops(undefined); onPresetId(COLORS_GRADIENT_ID); setMsg(''); }} />
            {[{ title: 'Wbudowane', list: BUILTIN_GRADIENTS }, { title: 'Moje gradienty', list: user }].map((grp) => (
              <React.Fragment key={grp.title}>
                <div className="text-[10px] uppercase tracking-wider text-[color:var(--h-777777,#777777)] px-1 pt-1.5">{grp.title}</div>
                {grp.list.length === 0 && <div className="text-[11px] text-[color:var(--h-777777,#777777)] px-1 py-1">Brak – „Zapisz jako…” lub import.</div>}
                {grp.list.map((p) => <Item key={p.id} id={p.id} title={p.name} preview={p.stops} onPick={() => apply(p)} />)}
              </React.Fragment>
            ))}
          </div>
          <div className="p-2 border-t border-[color:var(--h-333333,#333333)] flex items-center gap-1">
            <button type="button" className={`${btnGhost} !px-2 !py-1 flex items-center gap-1 text-[11px]`} onClick={() => void doImport()} title="Wczytaj gradienty z pliku"><Upload size={12} /> Importuj</button>
            <button type="button" className={`${btnGhost} !px-2 !py-1 flex items-center gap-1 text-[11px]`} onClick={() => void doExport(user, 'figura-gradienty.fgrad')} title="Zapisz wszystkie własne gradienty do pliku"><Download size={12} /> Eksportuj</button>
            <button type="button" className={`${btnGhost} !px-2 !py-1 flex items-center gap-1 text-[11px]`} disabled={!active || !!active.builtin} onClick={() => active && void doExport([active], `${active.name}.fgrad`)} title="Zapisz tylko wybrany gradient"><Download size={12} /> Ten</button>
          </div>
        </div>

        <div className="flex-1 min-w-0 overflow-y-auto p-3">
          <div className="rounded overflow-hidden" style={CHECKER_STYLE}>
            <div className="h-14" style={{ backgroundImage: gradientCss(shown) }} />
          </div>
          {msg && <div className="mt-1.5 text-[11px] text-[color:var(--h-e5c07b,#e5c07b)]">{msg}</div>}
          <SectionTitle>Punkty gradientu</SectionTitle>
          {stops ? (
            <>
              <GradientEditor stops={stops} onChange={edit} />
              <div className="flex gap-1.5">
                <button type="button" className={`${btnGhost} !px-2 !py-1 text-[11px]`} title="Odwraca kolejność kolorów w samych punktach (różni się od przełącznika „Odwróć” na pasku opcji, który działa w czasie rysowania)" onClick={() => edit(stops.map((s) => ({ ...s, pos: 100 - s.pos })))}>Odwróć punkty</button>
                <button type="button" className={`${btnGhost} !px-2 !py-1 text-[11px]`} title="Rozmieszcza punkty w równych odstępach" onClick={() => { const o = [...stops].sort((a, b) => a.pos - b.pos); edit(o.map((s, i) => ({ ...s, pos: Math.round((i / (o.length - 1)) * 100) }))); }}>Rozłóż równo</button>
              </div>
              <div className="mt-2 text-[10.5px] text-[color:var(--h-888888,#888888)]">Kliknij pasek, aby dodać punkt; przeciągnij punkt, aby go przesunąć. Krycie koloru głównego nadal działa jako ogólne krycie gradientu.</div>
            </>
          ) : (
            <div className="text-[12px] text-[color:var(--h-bbbbbb,#bbbbbb)]">
              <p className="mb-2">Gradient przechodzi z koloru głównego w dodatkowy. Wybierz preset z listy albo zacznij od własnych punktów:</p>
              <button type="button" className={`${btnGhost} !px-2 !py-1 text-[11px]`} onClick={() => { onStops(colorStops); onPresetId(''); }}>Edytuj jako własny gradient</button>
            </div>
          )}
        </div>
      </div>
    </DialogWindow>
  );
};
