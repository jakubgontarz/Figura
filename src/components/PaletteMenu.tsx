/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, FilePlus, Palette as PaletteIcon, Pencil, Trash2, Upload } from 'lucide-react';
import { palettes, paletteFromGpl, paletteToGpl, usePalettes } from '../core/Palettes.ts';
import { downloadBytes, openFiles, saveFile } from '../platform/index.ts';

const ITEM = 'w-full flex items-center gap-2 px-2 py-1 text-left text-xs text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-094771,#094771)] hover:text-white cursor-pointer';
const ICON_BTN = 'w-5 h-5 shrink-0 flex items-center justify-center rounded text-[color:var(--h-aaaaaa,#aaaaaa)] hover:text-[color:var(--t-white,#fff)] hover:bg-[color:var(--h-444444,#444444)] cursor-pointer';

/** Przycisk palety w panelu kolorów: lista zapisanych palet (wybór, dodanie, zmiana nazwy, usunięcie, import i eksport .gpl). */
export const PaletteMenu: React.FC = () => {
  const { all, active } = usePalettes();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; maxH: number } | null>(null);
  const [edit, setEdit] = useState<{ mode: 'new' | 'rename'; id?: string; value: string } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);

  const close = () => {
    setOpen(false);
    setEdit(null);
    setConfirmId(null);
    setMsg('');
  };

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const W = 240;
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const up = below < 300 && above > below;
    const maxH = Math.min(420, up ? above : below);
    setPos({ left: Math.max(8, Math.min(window.innerWidth - W - 8, r.right - W)), top: up ? Math.max(8, r.top - Math.min(420, maxH) - 4) : r.bottom + 4, maxH });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (box.current?.contains(t) || btn.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const submitEdit = () => {
    if (!edit) return;
    if (edit.mode === 'new') palettes.create(edit.value);
    else if (edit.id) palettes.rename(edit.id, edit.value);
    setEdit(null);
  };

  const doImport = async () => {
    try {
      const files = await openFiles([{ name: 'Paleta GIMP (.gpl)', extensions: ['gpl'] }], false);
      const f = files[0];
      if (!f) return;
      const p = paletteFromGpl(new TextDecoder().decode(f.data), f.ref.name.replace(/\.[^/.]+$/, ''));
      if (!p) {
        setMsg('To nie jest poprawny plik palety GIMP (.gpl)');
        return;
      }
      palettes.create(p.name, p.colors);
      setMsg(`Zaimportowano „${p.name}” (${p.colors.length} kolorów)`);
    } catch (e: any) {
      setMsg(`Nie udało się zaimportować: ${e?.message ?? e}`);
    }
  };

  const doExport = async () => {
    const bytes = new TextEncoder().encode(paletteToGpl(active));
    const name = `${active.name.replace(/[\\/:*?"<>|]+/g, '_')}.gpl`;
    try {
      const ref = await saveFile(bytes, name, [{ name: 'Paleta GIMP (.gpl)', extensions: ['gpl'] }], null, true);
      if (ref) setMsg(`Zapisano: ${ref.name}`);
    } catch {
      downloadBytes(bytes, name);
    }
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        data-testid="palette-menu-btn"
        onClick={() => (open ? close() : setOpen(true))}
        title="Palety próbek: wybierz, dodaj, usuń"
        className={`w-6 h-5.5 flex items-center justify-center border rounded transition-colors cursor-pointer ${
          open
            ? 'bg-[color:var(--h-094771,#094771)] border-[color:var(--h-007acc,#007acc)] text-white'
            : 'bg-[color:var(--h-282828,#282828)] border-[color:var(--h-3e3e3e,#3e3e3e)] hover:bg-[color:var(--h-383838,#383838)] text-[color:var(--h-cccccc,#cccccc)] hover:text-[color:var(--t-white,#fff)]'
        }`}
      >
        <PaletteIcon size={12} />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={box}
            data-testid="palette-menu"
            data-select-popup=""
            className="fixed w-[240px] flex flex-col rounded border border-[color:var(--h-007acc,#007acc)] bg-[color:var(--h-1e1e1e,#1e1e1e)] shadow-[0_6px_18px_rgba(0,0,0,0.45)] text-xs"
            style={{ left: pos.left, top: pos.top, maxHeight: pos.maxH, zIndex: 2147483000 }}
          >
            <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-[color:var(--h-888888,#888888)]">Palety</div>
            <div className="overflow-y-auto min-h-0 flex-1">
              {all.map((p, i) => (
                <React.Fragment key={p.id}>
                  {p.builtin !== all[i - 1]?.builtin && i > 0 && <div className="my-0.5 border-t border-[color:var(--h-2a2a2a,#2a2a2a)]" />}
                  {edit?.mode === 'rename' && edit.id === p.id ? (
                    <div className="px-2 py-1">
                      <input
                        autoFocus
                        data-testid="palette-name-input"
                        value={edit.value}
                        onChange={(e) => setEdit({ ...edit, value: e.target.value })}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') submitEdit();
                          if (e.key === 'Escape') setEdit(null);
                        }}
                        onBlur={submitEdit}
                        className="w-full h-6 px-1.5 rounded bg-[color:var(--h-121212,#121212)] border border-[color:var(--h-007acc,#007acc)] text-[color:var(--t-white,#fff)] outline-none"
                      />
                    </div>
                  ) : (
                    <div className="group flex items-center hover:bg-[color:var(--h-2a2d2e,#2a2d2e)]" data-testid={`palette-item-${p.id}`}>
                      <button type="button" onClick={() => { palettes.select(p.id); close(); }} className={`${ITEM} flex-1 min-w-0 !hover:bg-transparent`} style={{ background: 'transparent' }} title={`${p.name} (${p.colors.length} kolorów)`}>
                        <Check size={12} className={p.id === active.id ? 'text-[color:var(--h-007acc,#007acc)]' : 'opacity-0'} />
                        <span className="truncate flex-1">{p.name}</span>
                        <span className="flex shrink-0 gap-px">
                          {p.colors.slice(0, 5).map((c, k) => (
                            <span key={k} className="w-2 h-3" style={{ background: c }} />
                          ))}
                        </span>
                      </button>
                      {!p.builtin &&
                        (confirmId === p.id ? (
                          <button type="button" data-testid="palette-delete-confirm" onClick={() => { palettes.remove(p.id); setConfirmId(null); }} className="shrink-0 mr-1 px-1.5 h-5 rounded bg-[#8a2a2a] hover:bg-[#a63333] text-white cursor-pointer">
                            Usuń?
                          </button>
                        ) : (
                          <>
                            <button type="button" title="Zmień nazwę" aria-label={`Zmień nazwę: ${p.name}`} onClick={() => setEdit({ mode: 'rename', id: p.id, value: p.name })} className={ICON_BTN}>
                              <Pencil size={11} />
                            </button>
                            <button type="button" title="Usuń paletę" aria-label={`Usuń paletę: ${p.name}`} data-testid={`palette-delete-${p.id}`} onClick={() => setConfirmId(p.id)} className={`${ICON_BTN} mr-1`}>
                              <Trash2 size={11} />
                            </button>
                          </>
                        ))}
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>
            <div className="border-t border-[color:var(--h-2a2a2a,#2a2a2a)] py-0.5">
              {edit?.mode === 'new' ? (
                <div className="px-2 py-1">
                  <input
                    autoFocus
                    data-testid="palette-name-input"
                    placeholder="Nazwa nowej palety"
                    value={edit.value}
                    onChange={(e) => setEdit({ ...edit, value: e.target.value })}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') submitEdit();
                      if (e.key === 'Escape') setEdit(null);
                    }}
                    onBlur={() => setEdit(null)}
                    className="w-full h-6 px-1.5 rounded bg-[color:var(--h-121212,#121212)] border border-[color:var(--h-007acc,#007acc)] text-[color:var(--t-white,#fff)] outline-none"
                  />
                </div>
              ) : (
                <button type="button" data-testid="palette-new" className={ITEM} onClick={() => setEdit({ mode: 'new', value: '' })}>
                  <FilePlus size={12} /> Nowa paleta…
                </button>
              )}
              <button type="button" data-testid="palette-duplicate" className={ITEM} onClick={() => palettes.duplicate(active.id)} title="Kopia aktywnej palety, którą można edytować">
                <Copy size={12} /> Duplikuj aktywną
              </button>
              <button type="button" data-testid="palette-import" className={ITEM} onClick={() => void doImport()}>
                <Upload size={12} /> Importuj z pliku .gpl…
              </button>
              <button type="button" data-testid="palette-export" className={ITEM} onClick={() => void doExport()}>
                <Download size={12} /> Eksportuj aktywną (.gpl)…
              </button>
            </div>
            <div className="px-2 pb-1.5 pt-0.5 text-[10px] leading-snug text-[color:var(--h-888888,#888888)]" data-testid="palette-msg">
              {msg || 'Plus dodaje bieżący kolor do aktywnej palety, Shift+klik na próbce usuwa ją. Palety wbudowane są tylko do odczytu: dodanie koloru tworzy ich kopię.'}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
