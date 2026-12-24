/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';

export interface SegOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  title?: string;
  disabled?: boolean;
}

interface Props<T extends string | number> {
  value: T;
  options: SegOption<T>[];
  onChange: (v: T) => void;
  testId?: string;
  title?: string;
  disabled?: boolean;
  /** niski (paski, panele) albo zwykły (okna dialogowe) */
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Przełącznik lewy / prawy zamiast listy rozsuwanej z dwiema opcjami (jak wybór jednostki na pasku statusu).
 * Aktywna połowa w kolorze akcentu z ustawień; nie zabiera fokusu (edytor tekstu na płótnie zachowuje kursor).
 */
export function SegSwitch<T extends string | number>({ value, options, onChange, testId, title, disabled, size = 'md', className = '' }: Props<T>) {
  const h = size === 'sm' ? 'h-5 text-[10.5px] px-2' : 'h-6 text-xs px-3';
  return (
    <div
      role="group"
      title={title}
      data-testid={testId}
      className={`inline-flex shrink-0 ${h.split(' ')[0]} ${className}`}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            disabled={disabled || o.disabled}
            aria-pressed={on}
            title={o.title}
            data-testid={testId ? `${testId}-${o.value}` : undefined}
            data-value={String(o.value)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChange(o.value)}
            className={`h-full ${h.split(' ').slice(1).join(' ')} whitespace-nowrap transition-colors border -ml-px first:ml-0 first:rounded-l last:rounded-r ${
              on
                ? 'relative z-10 border-[color:var(--h-007acc,#007acc)] bg-[color:var(--h-094771,#094771)] text-white font-semibold'
                : 'border-[color:var(--h-3e3e3e,#3e3e3e)] bg-[color:var(--h-282828,#282828)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)]'
            } ${disabled ? 'opacity-60 cursor-default' : 'cursor-pointer'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Przycisk-przełącznik z podpisem (zastępuje pole wyboru): wciśnięty = opcja włączona.
 * Styl zgodny z pozostałymi przyciskami programu (zaokrąglona ramka, wciśnięty w kolorze akcentu).
 */
export const ToggleButton: React.FC<{
  active: boolean;
  onChange: (next: boolean) => void;
  children: React.ReactNode;
  title?: string;
  /** Pionowa kreska z lewej, oddzielająca przełącznik od poprzednich opcji. */
  divider?: boolean;
  testId?: string;
  /** Pozycja grupy wyboru jednego z kilku (np. Pionowa / Pozioma): kliknięcie zawsze włącza, a nie przełącza. */
  radio?: boolean;
}> = ({ active, onChange, children, title, divider, testId, radio }) => {
  const btn = (
    <button
      type="button"
      role={radio ? 'radio' : 'switch'}
      aria-checked={active}
      data-testid={testId}
      title={title}
      // bez przejmowania fokusu, żeby np. edytor tekstu na płótnie zachował kursor
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onChange(radio ? true : !active)}
      className={`h-5 px-2 flex items-center gap-1 rounded border text-[11px] whitespace-nowrap cursor-pointer flex-shrink-0 transition-colors ${
        active
          ? 'bg-[color:var(--h-094771,#094771)] border-[color:var(--h-007acc,#007acc)] text-white'
          : 'bg-[color:var(--h-282828,#282828)] border-[color:var(--h-3e3e3e,#3e3e3e)] text-[color:var(--h-cccccc,#cccccc)] hover:bg-[color:var(--h-383838,#383838)] hover:text-[color:var(--t-white,#fff)]'
      }`}
    >
      {children}
    </button>
  );
  return divider ? <div className="flex-shrink-0 border-l border-[color:var(--h-444444,#444444)] pl-2.5">{btn}</div> : btn;
};
