/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FolderOpen, X } from 'lucide-react';
import { ScrubField } from './ScrubField.tsx';
import { ToggleButton } from './Switches.tsx';
import { importTextureFiles, listTextures, removeTexture, subscribeTextures, textureName, textureThumb } from '../core/Textures.ts';

/** Ustawienia wypełnienia teksturą wybierane na pasku opcji (kolory wzoru pochodzą z koloru głównego i dodatkowego). */
export interface FillTexOpts {
  id: string;
  scale: number;
  angle: number;
  /** tło wzoru = kolor dodatkowy (wyłączone: przezroczyste) */
  bg: boolean;
  /** wiadro z farbą: wypełniaj teksturą zamiast kolorem */
  bucket: boolean;
  /** kolory wzoru przejęte z otwartego obiektu (puste: z koloru głównego / dodatkowego) */
  fg?: string;
  bgc?: string;
}
export const DEFAULT_FILL_TEX_OPTS: FillTexOpts = { id: 'b:hatch', scale: 100, angle: 0, bg: false, bucket: false };

/** Odświeża komponent po zmianie biblioteki tekstur. */
export const useTextureList = () => {
  const [, setN] = useState(0);
  useEffect(() => subscribeTextures(() => setN((n) => n + 1)), []);
  return listTextures();
};

/** Przycisk z miniaturą i nazwą wybranej tekstury; rozwija siatkę wzorów, tekstur użytkownika i wczytywanie z pliku. */
export const TexturePicker: React.FC<{ id: string; onPick: (id: string) => void; testId?: string }> = ({ id, onPick, testId }) => {
  const list = useTextureList();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; maxH: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const up = below < 260 && above > below;
    const maxH = Math.min(360, Math.max(140, up ? above : below));
    setPos({ left: Math.min(r.left, Math.max(8, window.innerWidth - 300)), top: up ? r.top - maxH : r.bottom + 2, maxH });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (pop.current?.contains(t) || btn.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const load = async (files: FileList | null) => {
    if (!files || !files.length) return;
    const nid = await importTextureFiles([...files]);
    if (nid) onPick(nid);
    if (file.current) file.current.value = '';
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        data-testid={testId}
        onClick={() => setOpen((o) => !o)}
        title="Tekstura: wzory wbudowane i własne tekstury z plików graficznych"
        className="h-5 pl-1 pr-2 flex items-center gap-1.5 rounded border text-[11px] whitespace-nowrap cursor-pointer flex-shrink-0 bg-[color:var(--h-282828,#282828)] border-[color:var(--h-3e3e3e,#3e3e3e)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)]"
      >
        <img src={textureThumb(id, 32)} alt="" width={14} height={14} style={{ width: 14, height: 14, borderRadius: 2, imageRendering: 'pixelated' }} />
        <span className="max-w-[130px] truncate">{textureName(id)}</span>
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={pop}
            data-testid="texture-popover"
            className="fixed rounded border p-2 shadow-lg bg-[color:var(--h-252526,#252526)] border-[color:var(--h-454545,#454545)]"
            style={{ left: pos.left, top: pos.top, width: 292, maxHeight: pos.maxH, overflowY: "auto", zIndex: 9999 }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 48px)', gap: 6 }}>
              {list.map((t) => (
                <div key={t.id} style={{ position: 'relative' }} className="group">
                  <button
                    type="button"
                    data-testid={`texture-${t.id}`}
                    title={t.name}
                    onClick={() => {
                      onPick(t.id);
                      setOpen(false);
                    }}
                    className={`block rounded border p-0 cursor-pointer ${t.id === id ? 'border-[color:var(--h-007acc,#007acc)]' : 'border-[color:var(--h-3e3e3e,#3e3e3e)] hover:border-[color:var(--h-888888,#888)]'}`}
                    style={{ width: 48, height: 48, background: '#2b2b2b' }}
                  >
                    <img src={textureThumb(t.id, 44)} alt={t.name} width={44} height={44} style={{ width: 44, height: 44, display: 'block', margin: '1px auto', imageRendering: 'pixelated' }} />
                  </button>
                  {t.user && (
                    <button
                      type="button"
                      title="Usuń teksturę z biblioteki (obiekty, które jej używają, zachowują ją; jest zapisana w pliku projektu)"
                      onClick={() => removeTexture(t.id)}
                      className="hidden group-hover:flex absolute items-center justify-center rounded cursor-pointer bg-[#000a] text-white hover:bg-[#a33]"
                      style={{ top: 1, right: 1, width: 14, height: 14 }}
                    >
                      <X size={10} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => file.current?.click()}
              className="mt-2 w-full h-6 flex items-center justify-center gap-1.5 rounded border text-[11px] cursor-pointer bg-[color:var(--h-282828,#282828)] border-[color:var(--h-3e3e3e,#3e3e3e)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)]"
            >
              <FolderOpen size={12} /> Wczytaj teksturę z pliku…
            </button>
            <input ref={file} data-testid="texture-file" type="file" accept="image/*" multiple className="hidden" onChange={(e) => void load(e.target.files)} />
          </div>,
          document.body
        )}
    </>
  );
};

/** Kontrolki wypełnienia teksturą na pasku opcji: wybór wzoru, skala, kąt i tło. */
export const FillTextureControls: React.FC<{ opts: FillTexOpts; onChange: (patch: Partial<FillTexOpts>) => void }> = ({ opts, onChange }) => (
  <>
    <TexturePicker id={opts.id} onPick={(id) => onChange({ id })} testId="fill-texture-picker-btn" />
    <ScrubField value={opts.scale} min={10} max={800} suffix="%" width={72} onChange={(v) => onChange({ scale: Math.round(v) })} title="Skala wzoru" />
    <ScrubField value={opts.angle} min={-180} max={180} suffix="°" width={72} onChange={(v) => onChange({ angle: Math.round(v) })} title="Kąt obrotu wzoru" />
    <ToggleButton active={opts.bg} onChange={(v) => onChange({ bg: v })} title="Tło wzoru w kolorze dodatkowym (wyłączone: przezroczyste). Dotyczy wzorów wbudowanych">
      Tło
    </ToggleButton>
  </>
);
