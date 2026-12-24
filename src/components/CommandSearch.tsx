/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Wrench, ListChecks } from 'lucide-react';
import { dialogStack } from '../core/dialogStack.ts';

export interface SearchItem {
  id: string;
  kind: 'tool' | 'command';
  name: string;
  /** dodatkowy opis po prawej (grupa menu / skrót) */
  hint?: string;
  disabled?: boolean;
  run: () => void;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Okno wyszukiwania narzędzi i poleceń (Ctrl+F): wpisujemy fragment nazwy, Enter albo klik uruchamia wybraną pozycję. */
export const CommandSearch: React.FC<{ items: SearchItem[]; onClose: () => void }> = ({ items, onClose }) => {
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const found = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    const out = items
      .map((it) => {
        const n = norm(it.name);
        const hay = n + ' ' + norm(it.hint ?? '');
        if (!words.every((w) => hay.includes(w))) return null;
        const score = words.length === 0 ? 0 : words.some((w) => n.startsWith(w)) ? 0 : words.every((w) => n.includes(w)) ? 1 : 2;
        return { it, score };
      })
      .filter((x): x is { it: SearchItem; score: number } => !!x);
    out.sort((a, b) => a.score - b.score || Number(!!a.it.disabled) - Number(!!b.it.disabled) || (a.it.kind === b.it.kind ? 0 : a.it.kind === 'tool' ? -1 : 1));
    return out.map((x) => x.it);
  }, [q, items]);

  useEffect(() => {
    dialogStack.open('command-search');
    input.current?.focus();
    return () => dialogStack.close('command-search');
  }, []);
  useEffect(() => setHi(0), [q]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-idx="${hi}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [hi]);

  const go = (it: SearchItem | undefined) => {
    if (!it || it.disabled) return;
    onClose();
    // po zamknięciu okna, żeby fokus wrócił na płótno, zanim polecenie ruszy
    setTimeout(() => it.run(), 0);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), onClose());
    else if (e.key === 'ArrowDown') (e.preventDefault(), setHi((h) => Math.min(found.length - 1, h + 1)));
    else if (e.key === 'ArrowUp') (e.preventDefault(), setHi((h) => Math.max(0, h - 1)));
    else if (e.key === 'Enter') (e.preventDefault(), go(found[hi]));
  };

  return (
    <div className="fixed inset-0 z-[100000] flex items-start justify-center pt-[12vh] bg-black/30" data-testid="command-search" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-[520px] max-w-[92vw] rounded border border-[color:var(--h-007acc,#007acc)] bg-[color:var(--h-1e1e1e,#1e1e1e)] shadow-[0_10px_30px_rgba(0,0,0,0.55)] text-[12px] text-[color:var(--h-cccccc,#cccccc)]">
        <div className="flex items-center gap-2 px-3 h-9 border-b border-[color:var(--h-333333,#333333)]">
          <Search size={14} className="opacity-70 shrink-0" />
          <input
            ref={input}
            data-testid="command-search-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Szukaj narzędzia lub polecenia…"
            className="flex-1 bg-transparent outline-none text-[13px] text-[color:var(--t-white,#fff)] placeholder:text-[color:var(--h-777777,#777777)]"
          />
        </div>
        <div ref={list} className="max-h-[360px] overflow-y-auto py-1" role="listbox">
          {found.length === 0 && <div className="px-3 py-3 text-[color:var(--h-888888,#888888)]">Nic nie znaleziono</div>}
          {found.map((it, i) => (
            <div
              key={it.id}
              role="option"
              aria-selected={i === hi}
              data-idx={i}
              data-testid="command-search-item"
              onMouseEnter={() => setHi(i)}
              onClick={() => go(it)}
              className={`flex items-center gap-2 px-3 py-1 ${it.disabled ? 'opacity-40 cursor-default' : 'cursor-pointer'} ${i === hi && !it.disabled ? 'bg-[color:var(--h-094771,#094771)] text-white' : ''}`}
            >
              {it.kind === 'tool' ? <Wrench size={13} className="shrink-0 opacity-80" /> : <ListChecks size={13} className="shrink-0 opacity-80" />}
              <span className="flex-1 truncate">{it.name}</span>
              {it.hint && <span className="shrink-0 text-[11px] text-[color:var(--h-999999,#999999)]">{it.hint}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
