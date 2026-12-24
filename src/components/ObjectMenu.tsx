/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AlignMode, BooleanOp, MirrorSide } from '../core/VectorTools.ts';

/** Co da się zrobić z aktualnym zaznaczeniem (menu pokazuje tylko to, co ma sens). */
export interface ObjectMenuCaps {
  count: number;
  /** liczba kształtów i krzywych zamkniętych (operacje logiczne od 2) */
  areas: number;
  canJoin: boolean;
  /** co najmniej dwie linie, krzywe lub kształty (podział w przecięciach) */
  canSplit: boolean;
  hasOpenPath: boolean;
  /** zaznaczona jest linia, krzywa lub kształt, które można odsunąć (krzywa równoległa) */
  canOffset: boolean;
  hasShapes: boolean;
  hasHoles: boolean;
  /** zaznaczony jest tekst i linia, krzywa lub kształt */
  canTextOnPath: boolean;
  /** zaznaczony jest tekst ułożony na ścieżce */
  hasPathText: boolean;
}

export type ObjectMenuAction =
  | { type: 'order'; mode: 'front' | 'forward' | 'backward' | 'back' }
  | { type: 'flip'; axis: 'x' | 'y' }
  | { type: 'mirror'; side: MirrorSide }
  | { type: 'array'; mode: 'grid' | 'circle' }
  | { type: 'duplicate' }
  | { type: 'align'; mode: AlignMode }
  | { type: 'distribute'; axis: 'x' | 'y' }
  | { type: 'boolean'; op: BooleanOp }
  | { type: 'join' }
  | { type: 'split' }
  | { type: 'close' }
  | { type: 'offset' }
  | { type: 'toCurve' }
  | { type: 'release' }
  | { type: 'textOnPath' }
  | { type: 'textOffPath' }
  | { type: 'textReverse' }
  | { type: 'delete' };

interface Props {
  /** punkt kliknięcia (współrzędne okna) */
  x: number;
  y: number;
  caps: ObjectMenuCaps;
  onAction: (a: ObjectMenuAction) => void;
  onClose: () => void;
}

const ROW =
  'w-full flex items-center gap-2 px-2 py-1 text-left cursor-pointer hover:bg-[color:var(--h-2a2d2e,#2a2d2e)] disabled:opacity-35 disabled:cursor-default disabled:hover:bg-transparent';
const CELL =
  'flex-1 h-6 flex items-center justify-center rounded cursor-pointer hover:bg-[color:var(--h-2a2d2e,#2a2d2e)] disabled:opacity-35 disabled:cursor-default disabled:hover:bg-transparent';

const Title: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="px-2 pt-1.5 pb-0.5 text-[10px] uppercase tracking-wider text-[color:var(--h-777777,#777777)]">{children}</div>
);
const Sep = () => <div className="my-1 border-t border-[color:var(--h-333333,#333333)]" />;

/** Małe ikony SVG (16 × 16) w stylu menu węzła. */
const Ico: React.FC<{ d: string; fill?: boolean }> = ({ d, fill }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
    <path d={d} />
  </svg>
);

/**
 * Menu obiektów: otwiera się po kliknięciu (bez przeciągania) już zaznaczonego obiektu albo zaznaczenia. Wzorowane na menu węzła
 * krzywej. Sekcje: kolejność, odbicie, powielanie, wyrównanie, operacje na kształtach i krzywych, usuwanie.
 */
export const ObjectMenu: React.FC<Props> = ({ x, y, caps, onAction, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x + 8, top: y + 8 });
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(4, Math.min(x + 8, window.innerWidth - r.width - 4));
    const top = Math.max(4, Math.min(y + 8, window.innerHeight - r.height - 4));
    setPos({ left, top });
  }, [x, y, caps]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const act = (a: ObjectMenuAction) => () => onAction(a);
  const many = caps.count > 1;
  const single = caps.count === 1;
  const anyShapeOps = caps.areas >= 2;
  const anyCurveOps = caps.canOffset || caps.canJoin || caps.canSplit || caps.hasOpenPath || caps.hasShapes || caps.hasHoles || caps.canTextOnPath || caps.hasPathText;

  return (
    <div className="fixed inset-0 z-[60]" onPointerDown={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }}>
      <div
        ref={ref}
        data-testid="object-menu"
        className="absolute w-56 max-h-[calc(100vh-8px)] overflow-y-auto bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-454545,#454545)] rounded shadow-2xl py-1 text-xs text-[color:var(--h-dddddd,#dddddd)]"
        style={pos}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <Title>Kolejność</Title>
        <div className="flex gap-0.5 px-1">
          <button type="button" className={CELL} title="Na wierzch" onClick={act({ type: 'order', mode: 'front' })}><Ico d="M3 3h10M8 13V6M5 9l3-3 3 3" /></button>
          <button type="button" className={CELL} title="O jedno wyżej" onClick={act({ type: 'order', mode: 'forward' })}><Ico d="M8 13V4M5 7l3-3 3 3" /></button>
          <button type="button" className={CELL} title="O jedno niżej" onClick={act({ type: 'order', mode: 'backward' })}><Ico d="M8 3v9M5 9l3 3 3-3" /></button>
          <button type="button" className={CELL} title="Na spód" onClick={act({ type: 'order', mode: 'back' })}><Ico d="M3 13h10M8 3v7M5 7l3 3 3-3" /></button>
        </div>

        <Sep />
        <Title>Odbicie</Title>
        <div className="flex gap-0.5 px-1">
          <button type="button" className={`${CELL} gap-1`} title="Odbij w poziomie (lewo ↔ prawo) w miejscu" onClick={act({ type: 'flip', axis: 'x' })}>
            <Ico d="M8 2v12M6 4L2 12h4zM10 4l4 8h-4z" /> <span>Poziomo</span>
          </button>
          <button type="button" className={`${CELL} gap-1`} title="Odbij w pionie (góra ↔ dół) w miejscu" onClick={act({ type: 'flip', axis: 'y' })}>
            <Ico d="M2 8h12M4 6l8-4v4zM4 10l8 4v-4z" /> <span>Pionowo</span>
          </button>
        </div>
        <div className="px-2 pt-1 text-[10.5px] text-[color:var(--h-888888,#888888)]">Kopia lustrzana</div>
        <div className="flex gap-0.5 px-1">
          <button type="button" className={CELL} title="Kopia lustrzana po lewej" onClick={act({ type: 'mirror', side: 'left' })}>←</button>
          <button type="button" className={CELL} title="Kopia lustrzana po prawej" onClick={act({ type: 'mirror', side: 'right' })}>→</button>
          <button type="button" className={CELL} title="Kopia lustrzana powyżej" onClick={act({ type: 'mirror', side: 'up' })}>↑</button>
          <button type="button" className={CELL} title="Kopia lustrzana poniżej" onClick={act({ type: 'mirror', side: 'down' })}>↓</button>
          <button type="button" className={CELL} title="Symetria w obu osiach: trzy kopie wokół zaznaczenia" onClick={act({ type: 'mirror', side: 'all' })}>✛</button>
        </div>

        <Sep />
        <Title>Powielanie</Title>
        <button type="button" className={ROW} onClick={act({ type: 'array', mode: 'grid' })} title="Kopie w siatce: kolumny, wiersze i odstępy w poziomie oraz w pionie">
          <Ico d="M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z" /> <span>Kopie w siatce…</span>
        </button>
        <button type="button" className={ROW} onClick={act({ type: 'array', mode: 'circle' })} title="Kopie rozmieszczone na okręgu lub łuku">
          <Ico d="M8 2.5a1.5 1.5 0 100 .01M13 8a1.5 1.5 0 100 .01M8 13.5a1.5 1.5 0 100 .01M3 8a1.5 1.5 0 100 .01M4.5 4.5a1 1 0 100 .01M11.5 4.5a1 1 0 100 .01M11.5 11.5a1 1 0 100 .01M4.5 11.5a1 1 0 100 .01" /> <span>Kopie na okręgu…</span>
        </button>
        <button type="button" className={ROW} onClick={act({ type: 'duplicate' })} title="Duplikuj (Ctrl+D)">
          <Ico d="M5.5 5.5h7v7h-7zM3.5 10.5v-7h7" /> <span>Duplikuj</span>
        </button>

        <Sep />
        <Title>{single ? 'Wyrównaj do płótna' : 'Wyrównaj'}</Title>
        <div className="flex gap-0.5 px-1">
          <button type="button" className={CELL} title="Do lewej" onClick={act({ type: 'align', mode: 'left' })}><Ico d="M3 2v12M5.5 4.5h7v3h-7zM5.5 9h4v3h-4z" /></button>
          <button type="button" className={CELL} title="Do środka w poziomie" onClick={act({ type: 'align', mode: 'hcenter' })}><Ico d="M8 2v12M4 4.5h8v3H4zM5.5 9h5v3h-5z" /></button>
          <button type="button" className={CELL} title="Do prawej" onClick={act({ type: 'align', mode: 'right' })}><Ico d="M13 2v12M3.5 4.5h7v3h-7zM6.5 9h4v3h-4z" /></button>
          <button type="button" className={CELL} title="Do góry" onClick={act({ type: 'align', mode: 'top' })}><Ico d="M2 3h12M4.5 5.5h3v7h-3zM9 5.5h3v4H9z" /></button>
          <button type="button" className={CELL} title="Do środka w pionie" onClick={act({ type: 'align', mode: 'vcenter' })}><Ico d="M2 8h12M4.5 4h3v8h-3zM9 5.5h3v5H9z" /></button>
          <button type="button" className={CELL} title="Do dołu" onClick={act({ type: 'align', mode: 'bottom' })}><Ico d="M2 13h12M4.5 3.5h3v7h-3zM9 6.5h3v4H9z" /></button>
        </div>
        {caps.count >= 3 && (
          <div className="flex gap-0.5 px-1 pt-0.5">
            <button type="button" className={`${CELL} gap-1`} title="Równe odstępy w poziomie (po środkach)" onClick={act({ type: 'distribute', axis: 'x' })}>
              <Ico d="M2 2v12M14 2v12M6 5h4v6H6z" /> <span>Poziomo</span>
            </button>
            <button type="button" className={`${CELL} gap-1`} title="Równe odstępy w pionie (po środkach)" onClick={act({ type: 'distribute', axis: 'y' })}>
              <Ico d="M2 2h12M2 14h12M5 6h6v4H5z" /> <span>Pionowo</span>
            </button>
          </div>
        )}

        {anyShapeOps && (
          <>
            <Sep />
            <Title>Kształty</Title>
            <button type="button" className={ROW} onClick={act({ type: 'boolean', op: 'union' })} title="Suma: jeden obiekt o wyglądzie najwyższego">
              <Ico d="M3 3h6v2h2v6H5V9H3z" fill /> <span>Dodaj (suma)</span>
            </button>
            <button type="button" className={ROW} onClick={act({ type: 'boolean', op: 'minus-back' })} title="Zostaje górny obiekt, w którym wycięty jest kształt obiektów leżących pod nim">
              <Ico d="M5 3h8v8H5zM3 5h6v6H3z" /> <span>Wytnij dolnym z górnego</span>
            </button>
            <button type="button" className={ROW} onClick={act({ type: 'boolean', op: 'minus-front' })} title="Zostaje dolny obiekt, w którym wycięty jest kształt obiektów leżących nad nim (jak „Odejmij kształt z przodu”)">
              <Ico d="M3 5h8v8H3zM7 3h6v6H7z" /> <span>Wytnij górnym z dolnego</span>
            </button>
            <button type="button" className={ROW} onClick={act({ type: 'boolean', op: 'intersect' })} title="Część wspólna wszystkich zaznaczonych">
              <Ico d="M3 3h7v7H3zM6 6h7v7H6z" /> <span>Część wspólna</span>
            </button>
            <button type="button" className={ROW} onClick={act({ type: 'boolean', op: 'xor' })} title="Wyklucz: zostaje wszystko poza częścią wspólną">
              <Ico d="M3 3h7v7H3zM6 6h7v7H6z" fill /> <span>Wyklucz (bez części wspólnej)</span>
            </button>
          </>
        )}

        {anyCurveOps && (
          <>
            <Sep />
            <Title>Krzywe</Title>
            {caps.canOffset && (
              <button type="button" className={ROW} data-testid="obj-offset" onClick={act({ type: 'offset' })} title="Tworzy krzywą równoległą w podanej odległości (jak OFFSET w programach CAD); oryginał zostaje">
                <Ico d="M2 12C4 4 9 3 14 5M2 15C5 8 10 7 14 9" /> <span>Odsuń…</span>
              </button>
            )}
            {caps.canJoin && (
              <button type="button" className={ROW} onClick={act({ type: 'join' })} title="Łączy krzywe i linie, których końce się stykają (wygląd najwyższej); dwie rozłączne łączy odcinkiem">
                <Ico d="M2 11c3-6 5 2 7-3M9 8l5-5" /> <span>Połącz krzywe</span>
              </button>
            )}
            {caps.canSplit && (
              <button type="button" className={ROW} onClick={act({ type: 'split' })} title="Dzieli linie, krzywe i kształty na osobne części w miejscach, w których się przecinają">
                <Ico d="M2 3l12 10M2 13L14 3" /> <span>Podziel w przecięciach</span>
              </button>
            )}
            {caps.hasOpenPath && (
              <button type="button" className={ROW} onClick={act({ type: 'close' })} title="Zamyka krzywą otwartą prostym odcinkiem">
                <Ico d="M3 12L6 4l5 3 2 5z" /> <span>Zamknij krzywą</span>
              </button>
            )}
            {caps.hasShapes && (
              <button type="button" className={ROW} onClick={act({ type: 'toCurve' })} title="Zamienia kształt na krzywą o edytowalnych węzłach">
                <Ico d="M2 12C4 2 12 2 14 12z" /> <span>Zamień na krzywą</span>
              </button>
            )}
            {caps.canTextOnPath && (
              <button type="button" className={ROW} data-testid="obj-text-on-path" onClick={act({ type: 'textOnPath' })} title="Układa tekst równomiernie wzdłuż zaznaczonej linii lub krzywej (ścieżka zostaje wchłonięta; edycja: zaznacz tekst i przesuwaj węzły ścieżki)">
                <Ico d="M2 12C4 4 9 4 14 9M4 7l1-2 2 1M8 5.5l1.5-1 1.5 1.5" /> <span>Tekst wzdłuż ścieżki</span>
              </button>
            )}
            {caps.hasPathText && (
              <button type="button" className={ROW} data-testid="obj-text-reverse" onClick={act({ type: 'textReverse' })} title="Odwraca kierunek ścieżki: tekst biegnie od drugiego końca, po drugiej stronie krzywej">
                <Ico d="M2 8h12M5 5L2 8l3 3M11 5l3 3-3 3" /> <span>Odwróć strony</span>
              </button>
            )}
            {caps.hasPathText && (
              <button type="button" className={ROW} data-testid="obj-text-off-path" onClick={act({ type: 'textOffPath' })} title="Zamienia tekst ze ścieżki z powrotem w zwykły tekst i osobną krzywą">
                <Ico d="M2 12C4 4 9 4 14 9M3 3h10" /> <span>Zwolnij tekst ze ścieżki</span>
              </button>
            )}
            {caps.hasHoles && (
              <button type="button" className={ROW} onClick={act({ type: 'release' })} title="Rozdziela krzywą z otworami na osobne krzywe zamknięte">
                <Ico d="M3 3h7v7H3zM8 8h5v5H8z" /> <span>Rozdziel krzywą z otworami</span>
              </button>
            )}
          </>
        )}

        <Sep />
        <button type="button" className={`${ROW} text-[color:var(--c-err,#f0a0a0)]`} onClick={act({ type: 'delete' })} title="Usuń zaznaczone obiekty (Delete)">
          <Ico d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8h5.8l.6-8M6.8 7v3.5M9.2 7v3.5" /> <span>{many ? 'Usuń obiekty' : 'Usuń obiekt'}</span>
        </button>
      </div>
    </div>
  );
};
