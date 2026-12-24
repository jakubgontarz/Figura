/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { SegSwitch } from './Switches.tsx';

/**
 * Lista rozsuwana zamiast natywnego `<select>`: ten sam sposób użycia (`value`, `onChange` z `e.target.value`,
 * dzieci `<option>`), ale rozwinięta lista ma kolory motywu i kolor akcentu z ustawień programu
 * (natywna lista w systemie ignoruje oba).
 */
interface OptItem {
  value: string;
  label: React.ReactNode;
  title?: string;
  style?: React.CSSProperties;
  disabled?: boolean;
  icon?: React.ReactNode;
}

const withIcon = (o: OptItem): React.ReactNode =>
  o.icon ? (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex w-4 shrink-0 items-center justify-center">{o.icon}</span>
      {o.label}
    </span>
  ) : (
    o.label
  );

function collect(children: React.ReactNode, out: OptItem[] = []): OptItem[] {
  React.Children.forEach(children, (ch) => {
    if (!React.isValidElement(ch)) return;
    const p = ch.props as Record<string, any>;
    if (ch.type === React.Fragment) {
      collect(p.children, out);
    } else if (ch.type === 'option') {
      const label = Array.isArray(p.children) ? p.children.join('') : p.children;
      out.push({ value: String(p.value ?? (typeof label === 'string' ? label : '')), label, title: p.title, style: p.style, disabled: p.disabled });
    }
  });
  return out;
}

/** Powyżej tylu pozycji lista nie rysuje niewidocznych etykiet do ustalania szerokości, a pozycje poza widokiem nie są układane. */
const SIZER_MAX = 40;

/** Tryb kompaktowy: gdy `true`, zamknięta lista z ikoną pokazuje samą ikonę (nazwa trafia do podpowiedzi). Ustawia go np. pasek opcji, gdy się nie mieści. */
export const CompactSelectCtx = createContext(false);

type Props = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value'> & {
  value: string | number;
  /** ikony pozycji wg wartości (pokazywane przed nazwą na liście i w polu) */
  icons?: Record<string, React.ReactNode>;
  /** krótkie nazwy pozycji wg wartości, pokazywane w polu w trybie kompaktowym (gdy brak ikon) */
  compactLabels?: Record<string, string>;
  onChange?: (e: { target: { value: string }; currentTarget: { value: string } }) => void;
  'data-testid'?: string;
};

export const Select: React.FC<Props> = ({ value, icons, compactLabels, onChange, children, className = '', style, disabled, title, 'data-testid': testId }) => {
  const items = useMemo(() => collect(children).map((o) => (icons && icons[o.value] ? { ...o, icon: icons[o.value] } : o)), [children, icons]);
  const compactMode = useContext(CompactSelectCtx);
  const cur = String(value ?? '');
  const sel = items.find((o) => o.value === cur);
  const iconOnly = compactMode && !!sel?.icon;
  // długa lista (np. czcionki): niewidoczne etykiety wszystkich pozycji zmuszałyby przeglądarkę do wczytania i zmierzenia każdej czcionki; szerokość ustala wtedy klasa pola
  const sized = items.length <= SIZER_MAX;
  const shortLabel = compactMode && !iconOnly ? compactLabels?.[cur] : undefined;
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxH: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ s: '', t: 0 });

  const close = () => setOpen(false);

  // Kółko myszy nad zamkniętą listą zmienia wybraną pozycję (do góry poprzednia, w dół następna; wyłączone są pomijane)
  const wheelRef = useRef({ items, cur, onChange, disabled, open });
  wheelRef.current = { items, cur, onChange, disabled, open };
  useEffect(() => {
    const el = btn.current;
    if (!el) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      const w = wheelRef.current;
      if (w.disabled || w.open) return;
      e.preventDefault();
      // zwykłe kółko daje duże przyrosty, gładzik drobne, które sumujemy do progu
      acc += e.deltaY || e.deltaX;
      if (Math.abs(acc) < 50) return;
      const dir = acc > 0 ? 1 : -1;
      acc = 0;
      let i = w.items.findIndex((o) => o.value === w.cur) + dir;
      while (i >= 0 && i < w.items.length && w.items[i].disabled) i += dir;
      if (i < 0 || i >= w.items.length) return;
      w.onChange?.({ target: { value: w.items[i].value }, currentTarget: { value: w.items[i].value } });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });
  const pick = (o: OptItem) => {
    if (o.disabled) return;
    close();
    if (o.value !== cur) onChange?.({ target: { value: o.value }, currentTarget: { value: o.value } });
  };
  const openList = () => {
    if (disabled) return;
    setHi(Math.max(0, items.findIndex((o) => o.value === cur)));
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const up = below < 160 && above > below;
    setPos({ left: r.left, top: up ? r.top : r.bottom, width: r.width, maxH: Math.min(320, Math.max(100, up ? above : below)), up });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (list.current?.contains(t) || btn.current?.contains(t)) return;
      close();
    };
    const onScroll = (e: Event) => {
      if (list.current && e.target instanceof Node && list.current.contains(e.target)) return;
      close();
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, [open]);

  useEffect(() => {
    if (!open || hi < 0) return;
    list.current?.querySelector<HTMLElement>(`[data-idx="${hi}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, hi, pos]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    const move = (d: number) => {
      let i = hi;
      for (let n = 0; n < items.length; n++) {
        i = (i + d + items.length) % items.length;
        if (!items[i].disabled) break;
      }
      setHi(i);
      return i;
    };
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        openList();
      }
      return;
    }
    if (e.key !== 'Tab') e.stopPropagation();
    if (e.key === 'ArrowDown') (e.preventDefault(), move(1));
    else if (e.key === 'ArrowUp') (e.preventDefault(), move(-1));
    else if (e.key === 'Home') (e.preventDefault(), setHi(0));
    else if (e.key === 'End') (e.preventDefault(), setHi(items.length - 1));
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (items[hi]) pick(items[hi]);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault();
      close();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
      // wpisanie początku nazwy przeskakuje do pasującej pozycji
      const now = Date.now();
      typed.current.s = (now - typed.current.t > 700 ? '' : typed.current.s) + e.key.toLowerCase();
      typed.current.t = now;
      const i = items.findIndex((o) => typeof o.label === 'string' && o.label.toLowerCase().startsWith(typed.current.s));
      if (i >= 0) setHi(i);
    }
  };

  // dokładnie dwie pozycje (i wybrana jest jedną z nich) to przełącznik lewo / prawo, a nie lista
  if (items.length === 2 && items.every((o) => o.value !== '') && sel && !items.some((o) => typeof o.label !== 'string')) {
    return (
      <SegSwitch
        size="sm"
        testId={testId}
        title={title}
        disabled={disabled}
        value={cur}
        options={items.map((o) => ({ value: o.value, label: withIcon(o), title: o.title }))}
        onChange={(v) => onChange?.({ target: { value: v }, currentTarget: { value: v } })}
      />
    );
  }

  return (
    <>
      <button
        ref={btn}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        title={iconOnly || shortLabel !== undefined ? (typeof sel?.label === 'string' ? (title ? `${title}: ${sel.label}` : sel.label) : title) : title}
        data-testid={testId}
        data-value={cur}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
        onBlur={() => setTimeout(() => setOpen((o) => (document.activeElement === btn.current ? o : false)), 0)}
        style={style}
        className={`${className} inline-flex items-center justify-between gap-1 text-left ${open ? '!border-[color:var(--h-007acc,#007acc)]' : ''} ${disabled ? 'opacity-60 !cursor-default' : ''}`}
      >
        {/* niewidoczne etykiety wszystkich pozycji ustalają szerokość jak w natywnej liście (bez skakania przy zmianie wyboru) */}
        <span className="grid min-w-0 flex-1">
          {sized && !iconOnly && shortLabel === undefined && items.map((o, i) => (
            <span key={i} aria-hidden className="invisible whitespace-nowrap overflow-hidden col-start-1 row-start-1 h-0" style={o.style}>
              {withIcon(o)}
            </span>
          ))}
          <span className="col-start-1 row-start-1 truncate" style={sel?.style}>
            {sel ? (iconOnly ? sel.icon : (shortLabel ?? withIcon(sel))) : ''}
          </span>
        </span>
        <ChevronDown size={11} className="shrink-0 opacity-70" />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={list}
            role="listbox"
            data-select-popup=""
            onMouseDown={(e) => e.preventDefault()}
            className="fixed overflow-y-auto rounded border border-[color:var(--h-007acc,#007acc)] bg-[color:var(--h-1e1e1e,#1e1e1e)] py-0.5 shadow-[0_6px_18px_rgba(0,0,0,0.45)] text-xs"
            style={{
              left: pos.left,
              minWidth: pos.width,
              maxHeight: pos.maxH,
              zIndex: 2147483000,
              ...(pos.up ? { bottom: window.innerHeight - pos.top + 2 } : { top: pos.top + 2 }),
            }}
          >
            {items.map((o, i) => {
              const on = o.value === cur;
              return (
                <div
                  key={i}
                  role="option"
                  aria-selected={on}
                  data-idx={i}
                  data-value={o.value}
                  title={o.title}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => pick(o)}
                  style={items.length > SIZER_MAX ? { ...o.style, contentVisibility: 'auto', containIntrinsicSize: 'auto 24px' } : o.style}
                  className={`px-2 py-1 whitespace-nowrap cursor-pointer ${
                    o.disabled
                      ? 'opacity-40 cursor-default'
                      : i === hi
                        ? 'bg-[color:var(--h-094771,#094771)] text-white'
                        : on
                          ? 'text-[color:var(--t-white,#fff)] font-semibold'
                          : 'text-[color:var(--h-cccccc,#cccccc)]'
                  }`}
                >
                  {withIcon(o)}
                </div>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
};
