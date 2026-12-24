/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Brush, Check, Download, Save, Trash2, Upload, X } from 'lucide-react';
import { DialogWindow } from './DialogWindow.tsx';
import { Select } from './Select.tsx';
import { ScrubField } from './ScrubField.tsx';
import { SegSwitch, ToggleButton } from './Switches.tsx';
import { Seg, SectionTitle, btnGhost, CHECKER_STYLE } from './formBits.tsx';
import { useFormDialogKeys } from '../core/dialogStack.ts';
import { openFiles, saveFile } from '../platform/index.ts';
import type { BrushAngleMode, BrushParams, BrushSettings, BrushShape, DynMap, DynSource, StampColor, StampMode } from '../core/types.ts';
import { addStampSet, getStampSet, importStampsFromRyc, preloadStampSet, pruneStampSets, stampVersion, subscribeStamps } from '../core/StampLibrary.ts';
import { BRUSH_SHAPES, DYN_SOURCES, DabWalker, TipRenderer, defaultParams, renderSampleStroke, type WalkBrush } from '../core/BrushTip.ts';
import {
  BRUSH_FILE_FILTERS, BUILTIN_BRUSHES, BrushPreset, brushCoreOf, brushesFromFile, brushesToFile, loadUserBrushes, newId, sameAsPreset, saveUserBrushes,
} from '../core/BrushPresets.ts';

const tips = new TipRenderer();

/** Odświeża komponent, gdy w bibliotece pojawi się zestaw albo zdekodują się bitmapy pieczątek. */
const useStampVersion = (): number => {
  const [v, setV] = useState(stampVersion());
  useEffect(() => subscribeStamps(() => setV(stampVersion())), []);
  return v;
};
const RYC_FILTERS = [{ name: 'Pliki Figury (.ryc)', extensions: ['ryc'] }];
const SEL = 'h-6 bg-[color:var(--h-282828,#282828)] border border-[color:var(--h-3e3e3e,#3e3e3e)] rounded px-1.5 text-[11px] text-[color:var(--h-dddddd,#dddddd)] focus:outline-none focus:border-[color:var(--h-007acc,#007acc)] cursor-pointer';
const ICON_BTN =
  'w-6 h-6 shrink-0 flex items-center justify-center bg-[color:var(--h-282828,#282828)] border border-[color:var(--h-3e3e3e,#3e3e3e)] rounded text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)] cursor-pointer disabled:opacity-40 disabled:cursor-default disabled:hover:bg-[color:var(--h-282828,#282828)]';

/** Miniatura pociągnięcia wybranego presetu. */
const PresetThumb: React.FC<{ preset: BrushPreset }> = ({ preset }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const sv = useStampVersion();
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    renderSampleStroke(cv, { size: Math.min(preset.size, 22), hardness: preset.hardness, spacing: preset.spacing, antiAliasing: preset.antiAliasing, color: { r: 225, g: 225, b: 225 }, params: preset.params }, tips);
  }, [preset, sv]);
  return <canvas ref={ref} width={190} height={34} className="block w-[190px] h-[34px]" />;
};

/** Miniatura kształtu końcówki. */
const ShapeThumb: React.FC<{ shape: BrushShape }> = ({ shape }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 32, 32);
    tips.draw(ctx, { x: 16, y: 16, size: 26, hardness: shape === 'chalk' ? 0.8 : 1, roundness: 1, angle: 0, alpha: 1, dh: 0, ds: 0, dl: 0, stamp: -1 }, { ...defaultParams(), shape }, { r: 230, g: 230, b: 230 });
  }, [shape]);
  return <canvas ref={ref} width={32} height={32} className="block w-8 h-8" />;
};

const Row: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <div className="flex items-center justify-between gap-3 min-h-[26px]" title={hint}>
    <span className="text-[12px] text-[color:var(--h-cccccc,#cccccc)]">{label}</span>
    <span className="shrink-0">{children}</span>
  </div>
);

interface Props {
  settings: BrushSettings;
  onChange: (patch: Partial<BrushSettings>) => void;
  presetId: string;
  onPresetId: (id: string) => void;
  onClose: () => void;
}

/**
 * Okno „Ustawienia pędzla”: presety (wbudowane i własne, eksport/import), końcówka (kształt, zwężenie, kąt), rozrzut i ziarno,
 * dynamika (nacisk pisaka, prędkość, nachylenie, zanikanie → rozmiar, przepływ, twardość, zwężenie) oraz pole próbne.
 * Okno nie blokuje programu: zmiany działają od razu na pędzel, a płótno można w tym czasie używać.
 */
export const BrushDialog: React.FC<Props> = ({ settings, onChange, presetId, onPresetId, onClose }) => {
  const P: BrushParams = settings.params ?? defaultParams();
  const setP = (patch: Partial<BrushParams>) => onChange({ params: { ...P, ...patch } });
  const setDyn = (k: 'dynSize' | 'dynFlow' | 'dynHardness' | 'dynRoundness' | 'dynHue' | 'dynSat' | 'dynLight', patch: Partial<DynMap>) => setP({ [k]: { ...P[k], ...patch } } as Partial<BrushParams>);

  const [user, setUser] = useState<BrushPreset[]>(loadUserBrushes);
  const sv = useStampVersion();
  // biblioteka trzyma tylko zestawy pieczątek używane przez zapisane pędzle i bieżący pędzel
  useEffect(() => {
    pruneStampSets(new Set([...user.map((p) => p.params.stamp?.setId), P.stamp?.setId].filter((x): x is string => !!x)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (naming) nameRef.current?.focus();
  }, [naming]);

  useFormDialogKeys('brush-dialog', onClose, () => {}, true);

  const all = useMemo(() => [...BUILTIN_BRUSHES, ...user], [user]);
  const active = all.find((p) => p.id === presetId) ?? null;
  const modified = !!active && !sameAsPreset(settings, active);

  const commit = (next: BrushPreset[]) => {
    setUser(next);
    saveUserBrushes(next);
  };
  const apply = (p: BrushPreset) => {
    onChange(brushCoreOf(p));
    onPresetId(p.id);
    setMsg('');
  };
  const core = () => ({ size: settings.size, hardness: settings.hardness, spacing: settings.spacing, antiAliasing: settings.antiAliasing, params: JSON.parse(JSON.stringify(P)) as BrushParams });

  const saveNew = () => {
    const n = name.trim();
    setNaming(false);
    setName('');
    if (!n) return;
    const existing = user.find((p) => p.name.toLowerCase() === n.toLowerCase());
    if (existing) {
      commit(user.map((p) => (p.id === existing.id ? { ...p, ...core() } : p)));
      onPresetId(existing.id);
    } else {
      const p: BrushPreset = { id: newId(), name: n, ...core() };
      commit([...user, p]);
      onPresetId(p.id);
    }
  };
  const overwrite = () => {
    if (active && !active.builtin) commit(user.map((p) => (p.id === active.id ? { ...p, ...core() } : p)));
  };
  const remove = () => {
    if (!active || active.builtin) return;
    commit(user.filter((p) => p.id !== active.id));
    onPresetId('');
  };

  const doExport = async (list: BrushPreset[], file: string) => {
    if (!list.length) {
      setMsg('Brak własnych pędzli do wyeksportowania.');
      return;
    }
    try {
      const ref = await saveFile(brushesToFile(list), file, BRUSH_FILE_FILTERS, null, true);
      if (ref) setMsg(`Zapisano ${list.length} ${list.length === 1 ? 'pędzel' : 'pędzli'}: ${ref.name}`);
    } catch (e: any) {
      setMsg(`Nie udało się zapisać pliku: ${e?.message ?? e}`);
    }
  };
  const doImport = async () => {
    try {
      const f = (await openFiles(BRUSH_FILE_FILTERS, false))[0];
      if (!f) return;
      const got = brushesFromFile(f.data);
      if (!got.length) {
        setMsg('Ten plik nie zawiera pędzli Figury.');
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
      setMsg(`Zaimportowano pędzli: ${fixed.length}`);
    } catch (e: any) {
      setMsg(`Nie udało się wczytać pliku: ${e?.message ?? e}`);
    }
  };

  const stampSet = getStampSet(P.stamp?.setId);
  const importStamps = async () => {
    try {
      const f = (await openFiles(RYC_FILTERS, false))[0];
      if (!f) return;
      const r = await importStampsFromRyc(f.data, f.ref.name);
      if (!r) {
        setMsg('Ten plik nie jest plikiem .ryc.');
        return;
      }
      if (!r.set.items.length) {
        setMsg('W pliku nie ma warstw rastrowych z zawartością (grupy, korekcje i warstwy wektorowe są pomijane).');
        return;
      }
      const stored = addStampSet(r.set);
      preloadStampSet(r.set.id);
      setP({ kind: 'stamp', stamp: { setId: r.set.id, mode: P.stamp?.mode ?? 'index', index: 1, color: P.stamp?.color ?? 'original' } });
      setMsg(
        `Wczytano pieczątek: ${r.set.items.length}` +
          (r.skipped ? `, pominięto warstw: ${r.skipped}` : '') +
          (r.overLimit ? `, ponad limit: ${r.overLimit}` : '') +
          (stored ? '' : '. Zestaw nie zmieścił się w pamięci przeglądarki i będzie dostępny tylko do końca sesji.')
      );
    } catch (e: any) {
      setMsg(`Nie udało się wczytać pliku: ${e?.message ?? e}`);
    }
  };

  // ---- pole próbne ----
  const pad = useRef<HTMLCanvasElement>(null);
  const walker = useRef<DabWalker | null>(null);
  const [pen, setPen] = useState<{ type: string; p: number } | null>(null);
  const walkBrush = (): WalkBrush => ({
    size: Math.min(settings.size, 90), hardness: settings.hardness, spacing: settings.spacing, antiAliasing: settings.antiAliasing,
    color: { r: settings.color.r, g: settings.color.g, b: settings.color.b }, params: P,
  });
  const sig = JSON.stringify([sv, settings.size, settings.hardness, settings.spacing, settings.antiAliasing, settings.color.r, settings.color.g, settings.color.b, P]);
  useEffect(() => {
    if (pad.current) renderSampleStroke(pad.current, walkBrush(), tips);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const padPoint = (e: React.PointerEvent | PointerEvent) => {
    const r = pad.current!.getBoundingClientRect();
    const isPen = e.pointerType === 'pen';
    return { x: ((e.clientX - r.left) / r.width) * pad.current!.width, y: ((e.clientY - r.top) / r.height) * pad.current!.height, p: isPen ? Math.max(0.02, e.pressure) : 1, tilt: isPen ? Math.min(1, Math.hypot(e.tiltX, e.tiltY) / 90) : 0, t: e.timeStamp };
  };
  const onPadDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const ctx = pad.current!.getContext('2d')!;
    if (!walker.current) ctx.clearRect(0, 0, pad.current!.width, pad.current!.height);
    walker.current = new DabWalker(ctx, walkBrush(), tips, (Math.random() * 1e9) | 0);
    const q = padPoint(e);
    walker.current.add(q.x, q.y, q.p, q.tilt, q.t);
    setPen({ type: e.pointerType, p: q.p });
  };
  const onPadMove = (e: React.PointerEvent) => {
    if (!walker.current) return;
    const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [];
    for (const ev of evs.length ? evs : [e.nativeEvent as PointerEvent]) {
      const q = padPoint(ev);
      walker.current.add(q.x, q.y, q.p, q.tilt, q.t);
      setPen({ type: ev.pointerType, p: q.p });
    }
  };
  const onPadUp = () => {
    walker.current = null;
  };

  const dynRows: { k: 'dynSize' | 'dynFlow' | 'dynHardness' | 'dynRoundness'; label: string }[] = [
    { k: 'dynSize', label: 'Rozmiar' },
    { k: 'dynFlow', label: 'Przepływ (przezroczystość)' },
    { k: 'dynHardness', label: 'Twardość' },
    { k: 'dynRoundness', label: 'Zwężenie' },
  ];
  const colorRows: { k: 'dynHue' | 'dynSat' | 'dynLight'; label: string; lim: number; unit: string }[] = [
    { k: 'dynHue', label: 'Odcień', lim: 180, unit: '°' },
    { k: 'dynSat', label: 'Nasycenie', lim: 100, unit: '%' },
    { k: 'dynLight', label: 'Jasność', lim: 100, unit: '%' },
  ];
  const allRows = [...dynRows.map((r) => r.k), ...colorRows.map((r) => r.k)];
  const usesFade = allRows.some((k) => P[k].src === 'fade');
  const usesPressure = allRows.some((k) => P[k].src === 'pressure');
  const sw = 150;

  return (
    <DialogWindow
      width={860}
      testId="brush-dialog"
      onClose={onClose}
      title={
        <>
          <Brush size={13} className="text-[color:var(--h-007acc,#007acc)]" />
          Ustawienia pędzla
        </>
      }
    >
      <div className="flex" style={{ height: 'min(640px, calc(100vh - 90px))' }}>
        {/* ---- Presety ---- */}
        <div className="w-[236px] shrink-0 flex flex-col border-r border-[color:var(--h-333333,#333333)]">
          <div className="px-2 pt-2 flex">
            <SegSwitch<'param' | 'stamp'>
              value={P.kind}
              testId="brush-kind"
              className="w-full [&>button]:flex-1"
              title="Rodzaj końcówki: parametryczna (kształt i parametry) albo pieczątki z bitmap wczytanych z pliku .ryc"
              options={[{ value: 'param', label: 'Parametryczne' }, { value: 'stamp', label: 'Pieczątki' }]}
              onChange={(k) => setP({ kind: k })}
            />
          </div>
          <div className="flex items-center gap-1 p-2 border-b border-[color:var(--h-333333,#333333)]">
            {naming ? (
              <>
                <input
                  ref={nameRef}
                  value={name}
                  placeholder="Nazwa pędzla"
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
                <button type="button" className={`${ICON_BTN} !w-auto px-2 gap-1 text-[11px]`} title="Zapisz bieżące ustawienia jako nowy pędzel" onClick={() => { setName(''); setNaming(true); }}>
                  <Save size={12} /> Zapisz jako…
                </button>
                <button type="button" className={ICON_BTN} disabled={!active || active.builtin || !modified} title="Zapisz zmiany w wybranym pędzlu" onClick={overwrite}><Check size={13} /></button>
                <button type="button" className={ICON_BTN} disabled={!active || active.builtin} title="Usuń wybrany pędzel" onClick={remove}><Trash2 size={13} /></button>
              </>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 pr-3.5 space-y-0.5" data-testid="brush-preset-list">
            {[{ title: 'Wbudowane', list: BUILTIN_BRUSHES }, { title: 'Moje pędzle', list: user }].map((g) => (
              <React.Fragment key={g.title}>
                <div className="text-[10px] uppercase tracking-wider text-[color:var(--h-777777,#777777)] px-1 pt-1.5">{g.title}</div>
                {g.list.length === 0 && <div className="text-[11px] text-[color:var(--h-777777,#777777)] px-1 py-1">Brak – „Zapisz jako…” lub import.</div>}
                {g.list.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => apply(p)}
                    title={p.name}
                    className={`w-full text-left rounded px-1.5 pt-1 pb-0.5 cursor-pointer border ${p.id === presetId ? 'border-[color:var(--h-007acc,#007acc)] bg-[color:var(--h-094771,#094771)]/60' : 'border-transparent hover:bg-[color:var(--h-2d2d2d,#2d2d2d)]'}`}
                  >
                    <div className="text-[11px] text-[color:var(--h-dddddd,#dddddd)] truncate">{p.name}{p.id === presetId && modified ? ' *' : ''}</div>
                    <PresetThumb preset={p} />
                  </button>
                ))}
              </React.Fragment>
            ))}
          </div>
          <div className="p-2 border-t border-[color:var(--h-333333,#333333)] flex items-center gap-1">
            <button type="button" className={`${btnGhost} !px-2 !py-1 flex items-center gap-1 text-[11px]`} onClick={() => void doImport()} title="Wczytaj pędzle z pliku">
              <Upload size={12} /> Importuj
            </button>
            <button type="button" className={`${btnGhost} !px-2 !py-1 flex items-center gap-1 text-[11px]`} onClick={() => void doExport(user, 'figura-pedzle.fbrush')} title="Zapisz wszystkie własne pędzle do pliku">
              <Download size={12} /> Eksportuj
            </button>
            <button type="button" className={`${btnGhost} !px-2 !py-1 flex items-center gap-1 text-[11px]`} disabled={!active || !!active.builtin} onClick={() => active && void doExport([active], `${active.name}.fbrush`)} title="Zapisz tylko wybrany pędzel">
              <Download size={12} /> Ten
            </button>
          </div>
        </div>

        {/* ---- Ustawienia ---- */}
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="p-2.5 border-b border-[color:var(--h-333333,#333333)] shrink-0">
            <div className="rounded overflow-hidden border border-[color:var(--h-3a3a3a,#3a3a3a)]" style={CHECKER_STYLE}>
              <canvas
                ref={pad}
                width={560}
                height={110}
                className="block w-full h-[110px] cursor-crosshair touch-none"
                data-testid="brush-test-pad"
                onPointerDown={onPadDown}
                onPointerMove={onPadMove}
                onPointerUp={onPadUp}
                onPointerCancel={onPadUp}
              />
            </div>
            <div className="flex justify-between mt-1 text-[10.5px] text-[color:var(--h-888888,#888888)]">
              <span>Pole próbne: narysuj coś (mysz lub pisak), żeby sprawdzić pędzel.</span>
              <span>{pen ? `${pen.type === 'pen' ? 'Pisak' : pen.type === 'touch' ? 'Dotyk' : 'Mysz'}${pen.type === 'pen' ? `: nacisk ${Math.round(pen.p * 100)}%` : ''}` : ''}</span>
            </div>
            {msg && <div className="mt-1 text-[11px] text-[color:var(--h-e5c07b,#e5c07b)]">{msg}</div>}
          </div>

          <div className="flex-1 overflow-y-auto pl-3 pr-4 pb-3 space-y-1">
            <SectionTitle>Końcówka</SectionTitle>
            {P.kind === 'stamp' ? (
              <div className="py-1 space-y-1.5" data-testid="stamp-panel">
                <div className="flex items-center gap-2">
                  <button type="button" className={`${btnGhost} !px-2 !py-1 flex items-center gap-1 text-[11px]`} onClick={() => void importStamps()} title="Każda niepusta warstwa rastrowa pliku .ryc zostanie osobną pieczątką" data-testid="stamp-import">
                    <Upload size={12} /> Wczytaj z pliku .ryc…
                  </button>
                  <span className="text-[11px] text-[color:var(--h-aaaaaa,#aaaaaa)] truncate">{stampSet ? `${stampSet.name}: ${stampSet.items.length} szt.` : 'Brak wczytanych pieczątek'}</span>
                </div>
                {stampSet && P.stamp && (
                  <>
                    <div className="flex flex-wrap gap-1 max-h-[148px] overflow-y-auto p-1 rounded border border-[color:var(--h-3a3a3a,#3a3a3a)]" style={CHECKER_STYLE}>
                      {stampSet.items.map((it, i) => {
                        const on = P.stamp!.mode === 'index' && Math.min(stampSet.items.length, P.stamp!.index) === i + 1;
                        return (
                          <button
                            key={i}
                            type="button"
                            title={`${i + 1}. ${it.name}`}
                            onClick={() => setP({ stamp: { ...P.stamp!, mode: 'index', index: i + 1 } })}
                            className={`relative w-[46px] h-[46px] rounded border cursor-pointer bg-[color:var(--h-1e1e1e,#1e1e1e)]/70 ${on ? 'border-[color:var(--h-007acc,#007acc)] ring-1 ring-[color:var(--h-007acc,#007acc)]' : 'border-[color:var(--h-3e3e3e,#3e3e3e)] hover:border-[color:var(--h-888888,#888888)]'}`}
                          >
                            <img src={it.png} alt="" className="w-full h-full object-contain p-0.5" draggable={false} />
                            <span className="absolute left-0.5 bottom-0 text-[9px] leading-none text-[color:var(--h-cccccc,#cccccc)] [text-shadow:0_0_2px_#000]">{i + 1}</span>
                          </button>
                        );
                      })}
                    </div>
                    <Row label="Wybór pieczątki" hint="Numer: zawsze wybrana pieczątka. Po kolei: kolejne pieczątki zestawu po każdej odbitce. Losowo: każda odbitka inna.">
                      <Seg<StampMode> value={P.stamp.mode} options={[{ id: 'index', label: 'Numer' }, { id: 'sequence', label: 'Po kolei' }, { id: 'random', label: 'Losowo' }]} onChange={(v) => setP({ stamp: { ...P.stamp!, mode: v } })} />
                    </Row>
                    <Row label="Numer pieczątki">
                      <ScrubField value={Math.min(stampSet.items.length, P.stamp.index)} min={1} max={stampSet.items.length} width={sw} disabled={P.stamp.mode !== 'index'} onChange={(v) => setP({ stamp: { ...P.stamp!, index: Math.round(v) } })} />
                    </Row>
                    <Row label="Kolor" hint="Oryginalny: bitmapa bez zmian. Kolor pędzla: kształt z przezroczystości albo z ciemnych miejsc (dla szarych, nieprzezroczystych bitmap). Odchylenie koloru działa tylko z kolorem pędzla.">
                      <Select value={P.stamp.color} onChange={(e) => setP({ stamp: { ...P.stamp!, color: e.target.value as StampColor } })} className={SEL}>
                        <option value="original">Oryginalne kolory</option>
                        <option value="alpha">Kolor pędzla (z przezroczystości)</option>
                        <option value="dark">Kolor pędzla (ciemne = kryje)</option>
                      </Select>
                    </Row>
                  </>
                )}
              </div>
            ) : (
              <>
            <div className="grid grid-cols-8 gap-1 py-1">
              {BRUSH_SHAPES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  title={s.label}
                  onClick={() => setP({ shape: s.id })}
                  className={`flex flex-col items-center rounded border py-1 cursor-pointer ${P.shape === s.id ? 'border-[color:var(--h-007acc,#007acc)] bg-[color:var(--h-094771,#094771)]' : 'border-[color:var(--h-3e3e3e,#3e3e3e)] bg-[color:var(--h-282828,#282828)] hover:bg-[color:var(--h-383838,#383838)]'}`}
                >
                  <ShapeThumb shape={s.id} />
                  <span className="text-[10px] text-[color:var(--h-cccccc,#cccccc)]">{s.label}</span>
                </button>
              ))}
            </div>
              </>
            )}
            <Row label="Rozmiar"><ScrubField value={settings.size} min={1} max={2000} curve={2.6} width={sw} suffix=" px" onChange={(v) => onChange({ size: v })} /></Row>
            {P.kind !== 'stamp' && <Row label="Twardość" hint="Miękkość brzegu końcówki"><ScrubField value={settings.hardness} min={0} max={100} suffix="%" width={sw} onChange={(v) => onChange({ hardness: v })} /></Row>}
            <Row label="Zwężenie" hint="100% = koło lub pełny kształt, mniej = coraz węższa końcówka (pędzel płaski, kaligrafia)"><ScrubField value={P.roundness} min={5} max={100} suffix="%" width={sw} onChange={(v) => setP({ roundness: v })} /></Row>
            <Row label="Kąt końcówki"><ScrubField value={P.angle} min={-180} max={180} suffix="°" width={sw} disabled={P.angleMode === 'random'} onChange={(v) => setP({ angle: v })} /></Row>
            <Row label="Tryb kąta" hint="Stały: zawsze ten sam kąt. Podążający: kąt jest odmierzany od kierunku ruchu. Losowy: każda odbitka pod innym kątem.">
              <Seg<BrushAngleMode> value={P.angleMode} options={[{ id: 'fixed', label: 'Stały' }, { id: 'follow', label: 'Podążający' }, { id: 'random', label: 'Losowy' }]} onChange={(v) => setP({ angleMode: v })} />
            </Row>
            <Row label="Zmienność kąta"><ScrubField value={P.angleJitter} min={0} max={100} suffix="%" width={sw} disabled={P.angleMode === 'random'} onChange={(v) => setP({ angleJitter: v })} /></Row>
            <Row label="Odstęp między odbitkami"><ScrubField value={settings.spacing} min={1} max={500} curve={2.2} suffix="%" width={sw} onChange={(v) => onChange({ spacing: v })} /></Row>
            <Row label="Wygładzanie krawędzi">
              <ToggleButton active={settings.antiAliasing} onChange={(v) => onChange({ antiAliasing: v })}>{settings.antiAliasing ? 'Włączone' : 'Wyłączone'}</ToggleButton>
            </Row>

            <SectionTitle>Przepływ i stabilizacja</SectionTitle>
            <Row label="Przepływ" hint="Krycie pojedynczej odbitki: niski przepływ daje efekt aerografu, krycie narasta przy kolejnych przejściach"><ScrubField value={P.flow} min={1} max={100} suffix="%" width={sw} onChange={(v) => setP({ flow: v })} /></Row>
            <Row label="Stabilizacja" hint="Wygładza drżenie ręki: pędzel podąża za wskaźnikiem na „linie” (kosztem opóźnienia)"><ScrubField value={P.smoothing} min={0} max={100} width={sw} onChange={(v) => setP({ smoothing: v })} /></Row>

            <SectionTitle>Rozrzut i faktura</SectionTitle>
            <Row label="Zmienność rozmiaru"><ScrubField value={P.sizeJitter} min={0} max={100} suffix="%" width={sw} onChange={(v) => setP({ sizeJitter: v })} /></Row>
            <Row label="Rozrzut" hint="Odległość, o jaką odbitki są losowo odsuwane od linii pociągnięcia (% rozmiaru)"><ScrubField value={P.scatter} min={0} max={300} suffix="%" width={sw} onChange={(v) => setP({ scatter: v })} /></Row>
            <Row label="Odbitek na krok"><ScrubField value={P.count} min={1} max={8} width={sw} onChange={(v) => setP({ count: Math.round(v) })} /></Row>
            <Row label="Ziarno papieru" hint="Faktura przyklejona do płótna (nie przesuwa się z pędzlem): pędzel zostawia ślad tylko na „wypukłościach” papieru"><ScrubField value={P.grain} min={0} max={100} suffix="%" width={sw} onChange={(v) => setP({ grain: v })} /></Row>
            <Row label="Skala ziarna"><ScrubField value={P.grainScale} min={25} max={400} suffix="%" width={sw} disabled={P.grain === 0} onChange={(v) => setP({ grainScale: v })} /></Row>

            <SectionTitle>Dynamika (pisak, ruch)</SectionTitle>
            <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] pb-1">
              Wybierz, co steruje parametrem, i ustaw zakres: „od” to wartość przy źródle równym 0, „do” przy źródle równym maksimum (od może być większe niż do). Mysz ma stały nacisk 100%.
            </div>
            <div className="grid grid-cols-[1fr_130px_96px_96px] gap-x-2 gap-y-1 items-center">
              <span className="text-[10px] uppercase text-[color:var(--h-777777,#777777)]">Parametr</span>
              <span className="text-[10px] uppercase text-[color:var(--h-777777,#777777)]">Źródło</span>
              <span className="text-[10px] uppercase text-[color:var(--h-777777,#777777)]">Od</span>
              <span className="text-[10px] uppercase text-[color:var(--h-777777,#777777)]">Do</span>
              {dynRows.map((r) => {
                const m = P[r.k];
                const off = m.src === 'none';
                return (
                  <React.Fragment key={r.k}>
                    <span className="text-[12px] text-[color:var(--h-cccccc,#cccccc)]">{r.label}</span>
                    <Select value={m.src} onChange={(e) => setDyn(r.k, { src: e.target.value as DynSource })} className={SEL}>
                      {DYN_SOURCES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </Select>
                    <ScrubField value={m.min} min={0} max={100} suffix="%" width={92} disabled={off} onChange={(v) => setDyn(r.k, { min: v })} />
                    <ScrubField value={m.max} min={0} max={100} suffix="%" width={92} disabled={off} onChange={(v) => setDyn(r.k, { max: v })} />
                  </React.Fragment>
                );
              })}
            </div>
            <SectionTitle>Odchylenie koloru</SectionTitle>
            <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] pb-1">
              Każdy składnik ma własne źródło i zakres odchylenia od koloru pędzla: „od” przy źródle równym 0, „do” przy maksimum (wartości ujemne przyciemniają / przesuwają w drugą stronę). Losowo: każda odbitka dostaje inne, niezależne odchylenie z tego zakresu.
            </div>
            <div className="grid grid-cols-[1fr_130px_96px_96px] gap-x-2 gap-y-1 items-center">
              <span className="text-[10px] uppercase text-[color:var(--h-777777,#777777)]">Składnik</span>
              <span className="text-[10px] uppercase text-[color:var(--h-777777,#777777)]">Źródło</span>
              <span className="text-[10px] uppercase text-[color:var(--h-777777,#777777)]">Od</span>
              <span className="text-[10px] uppercase text-[color:var(--h-777777,#777777)]">Do</span>
              {colorRows.map((r) => {
                const m = P[r.k];
                const off = m.src === 'none';
                return (
                  <React.Fragment key={r.k}>
                    <span className="text-[12px] text-[color:var(--h-cccccc,#cccccc)]">{r.label}</span>
                    <Select value={m.src} onChange={(e) => setDyn(r.k, { src: e.target.value as DynSource })} className={SEL}>
                      {DYN_SOURCES.map((s) => <option key={s.id} value={s.id}>{s.id === 'none' ? 'Brak (wyłączone)' : s.label}</option>)}
                    </Select>
                    <ScrubField value={m.min} min={-r.lim} max={r.lim} suffix={r.unit} width={92} disabled={off} onChange={(v) => setDyn(r.k, { min: Math.round(v) })} />
                    <ScrubField value={m.max} min={-r.lim} max={r.lim} suffix={r.unit} width={92} disabled={off} onChange={(v) => setDyn(r.k, { max: Math.round(v) })} />
                  </React.Fragment>
                );
              })}
            </div>
            <Row label="Czułość nacisku" hint="Dodatnia: lekki nacisk daje już duży efekt. Ujemna: potrzebny mocniejszy nacisk."><ScrubField value={P.sensitivity} min={-100} max={100} width={sw} disabled={!usesPressure} onChange={(v) => setP({ sensitivity: v })} /></Row>
            <Row label="Długość zanikania" hint="Na jakiej drodze działa źródło „Zanikanie”"><ScrubField value={P.fadeLength} min={20} max={5000} curve={2} suffix=" px" width={sw} disabled={!usesFade} onChange={(v) => setP({ fadeLength: v })} /></Row>
          </div>
        </div>
      </div>
    </DialogWindow>
  );
};
