/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';
import { persist } from '../Persist.ts';
import { settings } from '../Settings.ts';
import { BrowserPickedSource, isModelError, TauriFolderSource, type ModelEntry, type ModelError, type ModelSource } from './modelSources.ts';
import type { ModelFiles } from './types.ts';

/**
 * Menedżer modeli: skanuje źródła, trzyma listę (suma ze wszystkich dostępnych źródeł, bez duplikatów po `id`),
 * pamięta wybór użytkownika między uruchomieniami i wczytuje pliki wybranego modelu z postępem.
 */

const SEL_KEY = 'figura.ai.model.v1';

export interface ModelListState {
  entries: ModelEntry[];
  errors: ModelError[];
  /** Czy lista została już raz wczytana. */
  loaded: boolean;
  loading: boolean;
  selectedId: string | null;
}

type Listener = () => void;

export class ModelManager {
  public readonly tauri = new TauriFolderSource(() => settings.get().aiModelsDir);
  public readonly browser = new BrowserPickedSource();
  /** Podmiana źródeł (testy). */
  public sources: ModelSource[] = [this.tauri, this.browser];

  private state: ModelListState = { entries: [], errors: [], loaded: false, loading: false, selectedId: null };
  private listeners = new Set<Listener>();
  private refreshing: Promise<void> | null = null;

  constructor() {
    try {
      this.state = { ...this.state, selectedId: persist.get(SEL_KEY) };
    } catch {
      /* brak pamięci: bez zapamiętanego wyboru */
    }
  }

  subscribe = (cb: Listener): (() => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  getState = (): ModelListState => this.state;

  private set(patch: Partial<ModelListState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of [...this.listeners]) l();
  }

  /** Skanuje wszystkie dostępne źródła. Równoległe wywołania łączą się w jedno. */
  refresh(): Promise<void> {
    if (this.refreshing) return this.refreshing;
    this.set({ loading: true });
    this.refreshing = (async () => {
      const entries: ModelEntry[] = [];
      const errors: ModelError[] = [];
      const seen = new Set<string>();
      for (const src of this.sources) {
        if (!src.available()) continue;
        let items: (ModelEntry | ModelError)[] = [];
        try {
          items = await src.list();
        } catch (e) {
          errors.push({ id: src.kind, error: `nie udało się przeskanować źródła: ${(e as Error).message}` });
        }
        for (const it of items) {
          if (seen.has(it.id)) continue;
          seen.add(it.id);
          if (isModelError(it)) errors.push(it);
          else entries.push(it);
        }
      }
      let sel = this.state.selectedId;
      if (!sel || !entries.some((e) => e.id === sel)) sel = entries[0]?.id ?? null;
      this.set({ entries, errors, loaded: true, loading: false, selectedId: sel });
    })().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  select(id: string | null): void {
    try {
      if (id) persist.set(SEL_KEY, id);
      else persist.remove(SEL_KEY);
    } catch {
      /* ignoruj */
    }
    this.set({ selectedId: id });
  }

  selected(): ModelEntry | null {
    const { entries, selectedId } = this.state;
    return entries.find((e) => e.id === selectedId) ?? null;
  }

  sourceOf(entry: ModelEntry): ModelSource {
    const s = this.sources.find((x) => x.kind === entry.source);
    if (!s) throw new Error('Źródło modelu jest niedostępne');
    return s;
  }

  /** Wczytuje pliki modelu do pamięci (ArrayBuffer-y do przekazania wątkowi roboczemu). */
  async loadFiles(entry: ModelEntry, onProgress: (text: string, frac?: number) => void, preferFallback = false): Promise<ModelFiles | null> {
    const src = this.sourceOf(entry);
    const c = entry.config;
    const have = new Set(entry.files.map((f) => f.name));
    const encName = preferFallback && c.encoder.fallbackFile && have.has(c.encoder.fallbackFile) ? c.encoder.fallbackFile : have.has(c.encoder.file) ? c.encoder.file : c.encoder.fallbackFile!;
    const mb = (n: string) => ((entry.files.find((f) => f.name === n)?.size ?? 0) / 1048576).toFixed(0);
    onProgress(`Wczytywanie ${encName} (${mb(encName)} MB)…`, 0);
    const encoder = await src.readFile(entry, encName, (f) => onProgress(`Wczytywanie ${encName} (${mb(encName)} MB)…`, f * 0.8));
    onProgress(`Wczytywanie ${c.decoder.file}…`, 0.8);
    const decoder = await src.readFile(entry, c.decoder.file, (f) => onProgress(`Wczytywanie ${c.decoder.file}…`, 0.8 + f * 0.2));
    return { encoder, encoderName: encName, encoderFallback: null, decoder };
  }

  /** Czy dla modelu istnieje zapasowy plik kodera, którego jeszcze nie próbowano. */
  hasFallback(entry: ModelEntry, usedName: string): boolean {
    const fb = entry.config.encoder.fallbackFile;
    return !!fb && fb !== usedName && entry.files.some((f) => f.name === fb);
  }
}

export const modelManager = new ModelManager();

/** Lista modeli w komponencie React. */
export function useAiModels(): ModelListState {
  return useSyncExternalStore(modelManager.subscribe, modelManager.getState);
}
