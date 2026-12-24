/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';
import { persist } from '../Persist.ts';

/** Opcje narzędzia „Zaznaczenie AI” specyficzne dla tego narzędzia (reszta to zwykłe `SelectionSettings`). */
export interface AiOptions {
  /** `click` = klik i ramka, `brush` = przeciągnięcie to pociągnięcie pędzlem (do 12 punktów). */
  input: 'click' | 'brush';
  /** Podgląd obiektu pod kursorem przed kliknięciem. */
  preview: boolean;
}

const KEY = 'figura.ai.options.v1';
let state: AiOptions = { input: 'click', preview: true };
try {
  const raw = persist.get(KEY);
  if (raw) {
    const j = JSON.parse(raw) as Partial<AiOptions>;
    state = { input: j.input === 'brush' ? 'brush' : 'click', preview: j.preview !== false };
  }
} catch {
  /* domyślne */
}
const ls = new Set<() => void>();

export const aiOptions = {
  get: (): AiOptions => state,
  set(p: Partial<AiOptions>): void {
    state = { ...state, ...p };
    try {
      persist.set(KEY, JSON.stringify(state));
    } catch {
      /* ignoruj */
    }
    for (const l of [...ls]) l();
  },
  subscribe(cb: () => void): () => void {
    ls.add(cb);
    return () => {
      ls.delete(cb);
    };
  },
};

export function useAiOptions(): AiOptions {
  return useSyncExternalStore(aiOptions.subscribe, aiOptions.get);
}
