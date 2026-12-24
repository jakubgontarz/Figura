/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { FilePlus, FolderOpen, FileImage, X } from 'lucide-react';
import type { RecentItem } from '../core/Recent.ts';
import { favoriteDims, favoritePx, type FavoriteFormat } from '../core/FavoriteFormats.ts';

interface Props {
  /** Ulubione formaty nowego dokumentu (karty z podglądem pustej kartki) */
  favorites: FavoriteFormat[];
  onCreateFavorite: (f: FavoriteFormat) => void;
  onRemoveFavorite: (f: FavoriteFormat) => void;
  recents: RecentItem[];
  onNew: () => void;
  onOpen: () => void;
  onOpenRecent: (item: RecentItem) => void;
  onRemoveRecent: (item: RecentItem) => void;
  onClearRecent: () => void;
}

const BTN =
  'h-8 px-4 flex items-center gap-2 bg-[color:var(--h-282828,#282828)] border border-[color:var(--h-3e3e3e,#3e3e3e)] rounded text-xs text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)] cursor-pointer transition-colors';

/** „2 godz. temu”, „wczoraj”, „12.03.2026” */
function ago(t: number): string {
  const d = Date.now() - t;
  if (d < 60_000) return 'przed chwilą';
  if (d < 3_600_000) return `${Math.floor(d / 60_000)} min temu`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)} godz. temu`;
  if (d < 2 * 86_400_000) return 'wczoraj';
  return new Date(t).toLocaleDateString('pl-PL');
}

/** Podgląd pustej kartki w proporcjach formatu (mieści się w polu 120 × 88 px, z miejscem na krzyżyk usuwania). */
const PAGE_MAX_W = 120;
const PAGE_MAX_H = 88;
function pageSize(f: FavoriteFormat): { w: number; h: number } {
  const aspect = f.width / f.height;
  const w = aspect >= PAGE_MAX_W / PAGE_MAX_H ? PAGE_MAX_W : PAGE_MAX_H * aspect;
  const h = aspect >= PAGE_MAX_W / PAGE_MAX_H ? PAGE_MAX_W / aspect : PAGE_MAX_H;
  return { w: Math.max(6, Math.round(w)), h: Math.max(6, Math.round(h)) };
}

/**
 * Logo w lewym dolnym rogu: plik `public/figuraLogo.png`. Gdy go nie ma, pokazujemy ikonę programu i napis,
 * a w ostateczności sam napis.
 */
const Logo: React.FC = () => {
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  const base = import.meta.env.BASE_URL;
  return (
    <div className="absolute left-6 bottom-5 w-[256px] pointer-events-none select-none" data-testid="welcome-logo">
      {stage === 0 && <img src={`${base}figuraLogo.png`} alt="Figura" draggable={false} onError={() => setStage(1)} className="block max-w-[256px] max-h-[256px]" />}
      {stage === 1 && (
        <div className="flex items-end gap-4 opacity-90">
          <img src={`${base}figuraIcon64.png`} alt="" draggable={false} onError={() => setStage(2)} className="w-20 h-20" />
          <span className="text-6xl font-light tracking-wide text-[color:var(--h-cccccc,#cccccc)] leading-none pb-1">Figura</span>
        </div>
      )}
      {stage === 2 && <span className="text-6xl font-light tracking-wide text-[color:var(--h-cccccc,#cccccc)] leading-none">Figura</span>}
    </div>
  );
};

/** Tło programu bez otwartych dokumentów: skróty do Nowy / Otwórz, ostatnie dokumenty z podglądem i duże logo. */
export const WelcomeScreen: React.FC<Props> = ({ favorites, onCreateFavorite, onRemoveFavorite, recents, onNew, onOpen, onOpenRecent, onRemoveRecent, onClearRecent }) => (
  <div className="relative flex-1 min-h-0 select-none bg-[color:var(--h-252526,#252526)]" data-testid="welcome-screen">
    <Logo />
    <div className="absolute inset-0 overflow-auto" style={{ paddingLeft: 'clamp(24px, calc((100% - 600px) / 2), 304px)', paddingRight: 'clamp(24px, calc((100% - 600px) / 2), 304px)' }}>
     {/* przyciski startują w pionowym środku okna, a przy dłuższej liście przewijają się w górę razem z nią; gdy są i ulubione, i ostatnie dokumenty, treści jest tyle, że górny odstęp jest mały */}
     <div style={{ height: favorites.length > 0 && recents.length > 0 ? 'clamp(24px, 6%, 56px)' : 'calc(50% - 16px)' }} />
     <div className="pb-8">
      <div className="flex items-center justify-center gap-2 mb-8">
        <button type="button" data-testid="welcome-new" onClick={onNew} className={BTN}>
          <FilePlus size={14} /> Nowy dokument <span className="text-[color:var(--h-777777,#777777)]">Ctrl+N</span>
        </button>
        <button type="button" data-testid="welcome-open" onClick={onOpen} className={BTN}>
          <FolderOpen size={14} /> Otwórz <span className="text-[color:var(--h-777777,#777777)]">Ctrl+O</span>
        </button>
      </div>
      {favorites.length > 0 && (
        <div className="mb-8" data-testid="welcome-favorites-section">
          <div className="text-sm text-[color:var(--h-cccccc,#cccccc)] text-center mb-3">Ulubione formaty</div>
          <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, 176px)', justifyContent: 'center' }} data-testid="welcome-favorites">
            {favorites.map((f) => {
              const px = favoritePx(f);
              const dims = favoriteDims(f);
              const pg = pageSize(f);
              return (
                <div key={f.id} className="relative group" data-testid={`welcome-favorite-${f.id}`}>
                  <button
                    type="button"
                    onClick={() => onCreateFavorite(f)}
                    title={`Nowy dokument: ${f.name ? `${f.name}, ` : ''}${dims}, ${f.dpi} dpi (${px.w} × ${px.h} px)`}
                    className="block w-full text-left rounded border border-[color:var(--h-3e3e3e,#3e3e3e)] bg-[color:var(--h-282828,#282828)] hover:border-[color:var(--h-007acc,#007acc)] hover:bg-[color:var(--h-2d2d2d,#2d2d2d)] cursor-pointer transition-colors overflow-hidden"
                  >
                    <div className="h-[118px] flex items-center justify-center bg-[color:var(--h-1e1e1e,#1e1e1e)]">
                      <span className="block bg-white shadow-[0_1px_6px_rgba(0,0,0,0.6)]" style={{ width: pg.w, height: pg.h }} data-testid="welcome-favorite-page" />
                    </div>
                    <div className="px-2 py-1.5">
                      <div className="text-xs text-[color:var(--h-dddddd,#dddddd)] truncate">{f.name || dims}</div>
                      <div className="text-[10.5px] text-[color:var(--h-888888,#888888)] truncate">{f.name ? `${dims} · ${f.dpi} dpi` : `${f.dpi} dpi`}</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    title="Usuń z ulubionych"
                    aria-label={`Usuń z ulubionych: ${f.name || dims}`}
                    onClick={() => onRemoveFavorite(f)}
                    className="absolute top-1 right-1 w-5 h-5 flex items-center justify-center rounded bg-[color:var(--h-1e1e1e,#1e1e1e)]/80 text-[color:var(--h-aaaaaa,#aaaaaa)] hover:text-[color:var(--t-white,#fff)] hover:bg-[color:var(--h-444444,#444444)] cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {recents.length > 0 ? (
        <>
          <div className="flex items-baseline justify-center gap-3 mb-3">
            <div className="text-sm text-[color:var(--h-cccccc,#cccccc)]">Ostatnio dodane dokumenty</div>
            <button type="button" data-testid="welcome-clear" onClick={onClearRecent} className="text-[11px] text-[color:var(--h-888888,#888888)] hover:text-[color:var(--t-white,#fff)] cursor-pointer">
              Wyczyść listę
            </button>
          </div>
          <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, 176px)', justifyContent: 'center' }} data-testid="welcome-recents">
            {recents.map((r) => (
              <div key={r.id} className="relative group" data-testid={`welcome-recent-${r.id}`}>
                <button
                  type="button"
                  onClick={() => onOpenRecent(r)}
                  title={r.path || r.name}
                  className="block w-full text-left rounded border border-[color:var(--h-3e3e3e,#3e3e3e)] bg-[color:var(--h-282828,#282828)] hover:border-[color:var(--h-007acc,#007acc)] hover:bg-[color:var(--h-2d2d2d,#2d2d2d)] cursor-pointer transition-colors overflow-hidden"
                >
                  <div className="h-[118px] flex items-center justify-center bg-[color:var(--h-1e1e1e,#1e1e1e)]">
                    {r.thumb ? (
                      <span
                        className="inline-flex leading-none"
                        style={{
                          backgroundImage: 'linear-gradient(45deg,#8883 25%,transparent 25%,transparent 75%,#8883 75%),linear-gradient(45deg,#8883 25%,transparent 25%,transparent 75%,#8883 75%)',
                          backgroundSize: '12px 12px',
                          backgroundPosition: '0 0, 6px 6px',
                        }}
                      >
                        <img src={r.thumb} alt="" draggable={false} className="block max-w-full max-h-[118px] object-contain" data-testid="welcome-thumb" />
                      </span>
                    ) : (
                      <FileImage size={34} className="text-[color:var(--h-555555,#555555)]" />
                    )}
                  </div>
                  <div className="px-2 py-1.5">
                    <div className="text-xs text-[color:var(--h-dddddd,#dddddd)] truncate">{r.name}</div>
                    <div className="text-[10.5px] text-[color:var(--h-888888,#888888)]">{ago(r.time)}</div>
                  </div>
                </button>
                <button
                  type="button"
                  title="Usuń z listy"
                  aria-label={`Usuń z listy: ${r.name}`}
                  onClick={() => onRemoveRecent(r)}
                  className="absolute top-1 right-1 w-5 h-5 flex items-center justify-center rounded bg-[color:var(--h-1e1e1e,#1e1e1e)]/80 text-[color:var(--h-aaaaaa,#aaaaaa)] hover:text-[color:var(--t-white,#fff)] hover:bg-[color:var(--h-444444,#444444)] cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="text-center text-[color:var(--h-888888,#888888)] text-sm">Brak otwartych dokumentów</div>
      )}
     </div>
    </div>
  </div>
);
