/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useSyncExternalStore } from 'react';
import type { GraphicEngine } from '../GraphicEngine.ts';
import type { SelectionCombineMode, SelectionSettings, WandSampleSource } from '../types.ts';
import { modelManager } from './ModelManager.ts';
import { nextVariant } from './postprocess.ts';
import { makeInputMap, renderModelInput } from './preprocess.ts';
import { SamClient } from './SamClient.ts';
import type { BoxPrompt, PointPrompt, PromptLabel, SegmentRequest, SegmentResult } from './types.ts';

/**
 * Logika sesji „Zaznaczenie AI”: prompty (punkty, ramka, pociągnięcia pędzla), przeliczanie wyniku na żywo, podgląd pod
 * kursorem, zatwierdzanie i anulowanie. Wynik trafia do programu jako ZWYKŁE zaznaczenie (ta sama droga co Magiczna
 * różdżka: `SelectionManager.applyWandCrop`), więc działają tryby łączenia, historia i kontur „maszerujących mrówek”.
 */

/** Jedna czynność użytkownika; Ctrl+Z cofa po jednej. */
export interface PromptGroup {
  kind: 'point' | 'box' | 'stroke';
  points: PointPrompt[];
  box?: BoxPrompt;
}

export type AiPhase = 'no-model' | 'loading' | 'encoding' | 'ready' | 'computing' | 'error';

export interface AiStatus {
  phase: AiPhase;
  /** Tekst do paska opcji (po polsku). */
  text: string;
  /** Postęp wczytywania modelu 0..1 (gdy znany). */
  frac?: number;
  backend?: 'webgpu' | 'wasm';
  sessionActive: boolean;
  promptCount: number;
  /** Liczba kandydatów maski w ostatnim wyniku (przełączanie wariantów klawiszem Tab). */
  candidates: number;
  error: string | null;
}

/** Wspólny klient wątku roboczego (jedna kopia modelu w pamięci niezależnie od liczby dokumentów). */
export const samClient = new SamClient();

/** Maksymalna liczba punktów z jednego pociągnięcia pędzla. */
export const MAX_STROKE_POINTS = 12;

/**
 * Próbkuje tor pociągnięcia: do `maxPoints` punktów rozmieszczonych równo wg długości łuku, zawsze pierwszy i ostatni.
 * `minSpacing` (px dokumentu) ogranicza liczbę punktów przy krótkim torze.
 */
export function sampleStroke(path: { x: number; y: number }[], maxPoints: number = MAX_STROKE_POINTS, minSpacing: number = 0): { x: number; y: number }[] {
  if (path.length === 0) return [];
  if (path.length === 1) return [{ x: path[0].x, y: path[0].y }];
  const cum: number[] = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y));
  const len = cum[cum.length - 1];
  if (len === 0) return [{ x: path[0].x, y: path[0].y }];
  const byLen = minSpacing > 0 ? Math.floor(len / minSpacing) + 1 : maxPoints;
  const n = Math.max(2, Math.min(maxPoints, byLen));
  const out: { x: number; y: number }[] = [];
  let seg = 1;
  for (let k = 0; k < n; k++) {
    const d = (len * k) / (n - 1);
    while (seg < cum.length - 1 && cum[seg] < d) seg++;
    const span = cum[seg] - cum[seg - 1] || 1;
    const t = Math.min(1, Math.max(0, (d - cum[seg - 1]) / span));
    out.push({ x: path[seg - 1].x + (path[seg].x - path[seg - 1].x) * t, y: path[seg - 1].y + (path[seg].y - path[seg - 1].y) * t });
  }
  return out;
}

/** Żądanie dla dekodera z listy czynności: wszystkie punkty, ostatnia ramka wygrywa. */
export function requestFromGroups(groups: PromptGroup[], kind: 'session' | 'preview'): SegmentRequest {
  const points: PointPrompt[] = [];
  let box: BoxPrompt | null = null;
  for (const g of groups) {
    points.push(...g.points);
    if (g.box) box = g.box;
  }
  return { points, box, kind };
}

let controllerSeq = 0;

type Listener = () => void;

export class AiSelectController {
  public readonly client = samClient;
  private readonly uid = ++controllerSeq;
  private listeners = new Set<Listener>();

  /** Czynności bieżącej sesji. */
  public groups: PromptGroup[] = [];
  /** Czy sesja (zestaw promptów z jednym wynikiem) trwa. */
  public get sessionActive(): boolean {
    return this.groups.length > 0;
  }

  private toolActive = false;
  private sampleSource: WandSampleSource = 'image';
  private sessionMode: SelectionCombineMode = 'replace';
  private sessionFeather = 0;
  private sessionSettings: SelectionSettings | null = null;
  private before: ReturnType<GraphicEngine['selectionManager']['getMaskSnapshot']> | null = null;
  private runSeq = 0;
  private computing = 0;
  private variant: number | null = null;
  public lastResult: SegmentResult | null = null;

  // embedding
  private embedId: string | null = null;
  private embedKey: string | null = null;
  private embedSeq = 0;
  private encodeP: Promise<boolean> | null = null;
  private encodeKey: string | null = null;
  private loadP: Promise<boolean> | null = null;
  private loadText = '';
  private loadFrac: number | undefined;
  private unloadTimer: ReturnType<typeof setTimeout> | null = null;

  // podgląd pod kursorem
  public hover: { x: number; y: number } | null = null;
  public previewMask: { canvas: HTMLCanvasElement; grid: SegmentResult['grid'] } | null = null;
  private previewBusy = false;
  private previewPending: { x: number; y: number } | null = null;
  /** Wyłączenie podglądu (ustawienie paska opcji). */
  public previewEnabled = true;

  /** Licznik zmian stanu rysowanego na nakładce (podgląd, prompty). */
  public version = 0;

  private snap: AiStatus | null = null;

  private lastModelId: string | null = modelManager.getState().selectedId;
  private readonly unsubModels: () => void;

  constructor(private readonly engine: GraphicEngine) {
    // wybór modelu odbywa się w Ustawieniach: aktywne narzędzie ma od razu przejść na nowy model
    this.unsubModels = modelManager.subscribe(() => {
      const id = modelManager.getState().selectedId;
      if (id === this.lastModelId) return;
      this.lastModelId = id;
      this.onModelChanged();
    });
  }

  // ---- stan dla interfejsu ----

  subscribe = (cb: Listener): (() => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };

  private touch(): void {
    this.snap = null;
    this.version++;
    for (const l of [...this.listeners]) l();
  }

  getStatus = (): AiStatus => {
    if (this.snap) return this.snap;
    const c = this.client;
    const mm = modelManager.getState();
    let phase: AiPhase;
    let text: string;
    if (!mm.selectedId || !mm.entries.length) {
      phase = 'no-model';
      text = 'Model nie jest zainstalowany';
    } else if (this.loadP || c.state === 'loading') {
      phase = 'loading';
      text = this.loadText || 'Ładowanie modelu…';
    } else if (c.state === 'error') {
      phase = 'error';
      text = c.error ?? 'Błąd modelu';
    } else if (c.state !== 'ready' || c.modelId !== mm.selectedId) {
      phase = 'loading';
      text = 'Ładowanie modelu…';
    } else if (this.encodeP) {
      phase = 'encoding';
      text = 'Analiza obrazu…';
    } else if (this.computing > 0) {
      phase = 'computing';
      text = 'Obliczanie…';
    } else {
      phase = 'ready';
      const b = c.info?.backend;
      text = b === 'webgpu' ? 'Gotowe (WebGPU)' : b === 'wasm' ? 'Gotowe (CPU, wolniej)' : 'Gotowe';
    }
    const err = c.runError ?? (phase === 'error' ? c.error : null);
    this.snap = { phase, text, frac: phase === 'loading' ? this.loadFrac : undefined, backend: c.info?.backend, sessionActive: this.sessionActive, promptCount: this.groups.length, candidates: this.lastResult?.candidates ?? 0, error: err };
    return this.snap;
  };

  // ---- model i embedding ----

  /** Klucz bieżącego obrazu (cache unieważnia się razem z pikselami dokumentu) + identyfikator kontrolera i modelu. */
  private keyNow(): string {
    return `${this.uid}|${this.engine.getAiSampleKey(this.sampleSource)}|${this.client.modelId ?? ''}`;
  }

  /** Czy embedding w wątku odpowiada bieżącemu obrazowi. */
  public embeddingValid(): boolean {
    return !!this.embedId && this.client.encodedKey === this.embedId && this.embedKey === this.keyNow();
  }

  /** Wczytuje wybrany model (jeśli jeszcze nie jest wczytany). */
  public ensureModel(): Promise<boolean> {
    const entry = modelManager.selected();
    if (!entry) return Promise.resolve(false);
    if (this.client.state === 'ready' && this.client.modelId === entry.id) return Promise.resolve(true);
    if (this.loadP) return this.loadP;
    this.embedId = null;
    this.embedKey = null;
    this.loadText = 'Ładowanie modelu…';
    this.loadFrac = undefined;
    const p = this.client
      .load(entry, (text, frac) => {
        this.loadText = text;
        this.loadFrac = frac;
        this.touch();
      })
      .finally(() => {
        this.loadP = null;
        this.touch();
      });
    this.loadP = p;
    this.touch();
    return p;
  }

  /** Zapewnia aktualny embedding (koduje w tle, gdy obraz się zmienił). */
  public ensureEncoded(): Promise<boolean> {
    if (this.embeddingValid()) return Promise.resolve(true);
    const key = this.keyNow();
    if (this.encodeP && this.encodeKey === key) return this.encodeP;
    const p = (async () => {
      if (!(await this.ensureModel())) return false;
      const cfg = this.client.config!;
      const { canvas, key: k } = this.engine.getAiSampleImage(this.sampleSource);
      const map = makeInputMap(cfg.resize, cfg.inputSize, this.engine.width, this.engine.height);
      const rgba = renderModelInput(canvas, map);
      const full = `${this.uid}|${k}|${this.client.modelId ?? ''}`;
      const id = `e${this.uid}.${++this.embedSeq}`;
      this.embedId = id;
      this.embedKey = null;
      const r = await this.client.encode(id, rgba, this.engine.width, this.engine.height);
      if (!r.ok || this.embedId !== id) return false;
      this.embedKey = full;
      return true;
    })().finally(() => {
      if (this.encodeKey === key) {
        this.encodeP = null;
        this.encodeKey = null;
      }
      this.touch();
    });
    this.encodeP = p;
    this.encodeKey = key;
    this.touch();
    return p;
  }

  // ---- cykl życia narzędzia ----

  /** Narzędzie zostało wybrane (albo zmieniło się źródło próbkowania): wczytaj model i zakoduj obraz w tle. */
  public activate(sampleSource: WandSampleSource): void {
    if (this.unloadTimer) {
      clearTimeout(this.unloadTimer);
      this.unloadTimer = null;
    }
    const srcChanged = this.sampleSource !== sampleSource;
    this.sampleSource = sampleSource;
    this.toolActive = true;
    if (srcChanged && this.sessionActive) this.commit();
    void modelManager.refresh().then(() => {
      if (!this.toolActive) return;
      void this.ensureEncoded();
    });
    this.touch();
  }

  /** Narzędzie opuszczone: zatwierdź sesję i zwolnij embedding (sesje modelu zostają jeszcze na chwilę, na wypadek powrotu). */
  public deactivate(): void {
    if (!this.toolActive) return;
    this.toolActive = false;
    this.commit();
    this.clearHover();
    this.releaseEmbedding();
    if (this.unloadTimer) clearTimeout(this.unloadTimer);
    // pamięć modelu (sesje ONNX) zwalniamy po minucie bez używania narzędzia
    this.unloadTimer = setTimeout(() => {
      this.unloadTimer = null;
      if (!this.toolActive) this.client.unload();
    }, 60000);
  }

  /** Zwalnia embedding (np. po zmianie dokumentu). */
  public releaseEmbedding(): void {
    if (this.embedId && this.client.encodedKey === this.embedId) this.client.releaseEmbedding();
    this.embedId = null;
    this.embedKey = null;
    this.touch();
  }

  /** Zmiana wybranego modelu w trakcie pracy: zwolnij stare sesje i embedding, wczytaj nowy bez restartu programu. */
  public onModelChanged(): void {
    if (!this.toolActive) return;
    const entry = modelManager.selected();
    if (entry && this.client.modelId === entry.id && this.client.state === 'ready') return;
    if (this.sessionActive) this.commit();
    this.embedId = null;
    this.embedKey = null;
    this.client.unload();
    this.lastResult = null;
    void this.ensureEncoded();
    this.touch();
  }

  /** Wywoływane po zmianie pikseli dokumentu (np. Cofnij): przelicza embedding i bieżący wynik. */
  public onDocumentChanged(): void {
    if (!this.toolActive) return;
    if (!this.embeddingValid()) {
      void this.ensureEncoded().then((ok) => {
        if (ok && this.sessionActive) void this.run();
      });
    }
  }

  // ---- podgląd pod kursorem ----

  public hoverAt(x: number, y: number): void {
    if (!this.toolActive || !this.previewEnabled) return;
    if (x < 0 || y < 0 || x >= this.engine.width || y >= this.engine.height) {
      this.clearHover();
      return;
    }
    this.hover = { x, y };
    if (!this.embeddingValid()) {
      void this.ensureEncoded();
      return;
    }
    this.previewPending = { x, y };
    if (!this.previewBusy) void this.pumpPreview();
  }

  public clearHover(): void {
    this.hover = null;
    this.previewPending = null;
    if (this.previewMask) {
      this.previewMask = null;
      this.touch();
    }
  }

  private async pumpPreview(): Promise<void> {
    this.previewBusy = true;
    try {
      while (this.previewPending) {
        const p = this.previewPending;
        this.previewPending = null;
        if (!this.embeddingValid()) break;
        const res = await this.client.segment(this.embedId!, { points: [{ x: p.x, y: p.y, label: 1 }], box: null, kind: 'preview' });
        if (!this.hover || this.previewPending) continue; // kursor odjechał albo jest nowszy punkt
        this.previewMask = res && res.lowRes ? { canvas: this.maskToCanvas(res), grid: res.grid } : null;
        this.touch();
      }
    } finally {
      this.previewBusy = false;
    }
  }

  /** Niskorozdzielcza maska jako półprzezroczysty obrazek (rysowany na nakładce w układzie dokumentu). */
  private maskToCanvas(res: SegmentResult): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = res.lowResW;
    cv.height = res.lowResH;
    const ctx = cv.getContext('2d')!;
    const img = ctx.createImageData(res.lowResW, res.lowResH);
    const thr = this.client.config?.maskThreshold ?? 0;
    const d = img.data;
    const low = res.lowRes!;
    for (let i = 0; i < low.length; i++) {
      if (low[i] > thr) {
        const o = i * 4;
        d[o] = 0;
        d[o + 1] = 200;
        d[o + 2] = 255;
        d[o + 3] = 110;
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  // ---- sesja ----

  /** Rozpoczyna sesję: zapamiętuje zaznaczenie sprzed niej (do Esc i historii) i stan bazowy dla trybów łączenia. */
  private begin(mode: SelectionCombineMode, settings: SelectionSettings): void {
    const sm = this.engine.selectionManager;
    this.engine.flushPendingFill();
    this.before = sm.getMaskSnapshot();
    sm.snapshotWandBase();
    sm.wandSeedPoint = null;
    this.sessionMode = mode;
    this.sessionFeather = settings.feather;
    this.sessionSettings = settings;
    this.variant = null;
    this.lastResult = null;
  }

  /**
   * Dodaje czynność (punkt, ramka, pociągnięcie) do sesji i przelicza wynik. `newObject` zatwierdza bieżącą sesję i zaczyna
   * kolejny obiekt z podanym trybem łączenia (Ctrl+klik = dodaj obiekt do zaznaczenia).
   */
  public addPrompt(group: PromptGroup, opts: { settings: SelectionSettings; newObject?: boolean; mode?: SelectionCombineMode }): void {
    if (opts.newObject && this.sessionActive) this.commit();
    if (!this.sessionActive) this.begin(opts.mode ?? opts.settings.mode, opts.settings);
    this.groups.push(group);
    this.clearHover();
    this.touch();
    void this.run();
  }

  /** Cofa ostatnią czynność sesji (nie całą sesję). Zwraca false, gdy sesja nie trwa. */
  public undoPrompt(): boolean {
    if (!this.sessionActive) return false;
    this.groups.pop();
    this.variant = null;
    if (this.groups.length === 0) {
      this.restoreBefore();
      this.touch();
      return true;
    }
    this.touch();
    void this.run();
    return true;
  }

  /** Przełącza wariant maski (Tab) wśród kandydatów modelu. */
  public cycleVariant(): void {
    const r = this.lastResult;
    if (!this.sessionActive || !r || r.candidates < 2) return;
    const single = this.groups.reduce((n, g) => n + g.points.length, 0) <= 1 && !this.groups.some((g) => g.box);
    this.variant = nextVariant(this.variant ?? r.chosen, r.candidates, single);
    void this.run();
  }

  private async run(): Promise<void> {
    const seq = ++this.runSeq;
    const req = requestFromGroups(this.groups, 'session');
    // wynik wymaga co najmniej jednego punktu dodatniego albo ramki
    if (!req.box && !req.points.some((p) => p.label === 1)) {
      this.applyEmpty();
      return;
    }
    this.computing++;
    this.touch();
    try {
      if (!(await this.ensureEncoded())) return;
      if (seq !== this.runSeq) return;
      const cfg = this.client.config;
      req.variant = this.variant;
      if (cfg?.useMaskFeedback && this.lastResult?.lowRes) req.prevLowRes = this.lastResult.lowRes;
      const res = await this.client.segment(this.embedId!, req);
      if (seq !== this.runSeq || !res || !this.sessionActive) return;
      this.lastResult = res;
      this.applyResult(res);
    } finally {
      this.computing--;
      this.touch();
    }
  }

  private applyEmpty(): void {
    this.lastResult = null;
    this.applyCrop(null, []);
  }

  private applyResult(res: SegmentResult): void {
    this.applyCrop(res.crop, res.crop ? res.geom : []);
  }

  private applyCrop(crop: SegmentResult['crop'], geom: SegmentResult['geom']): void {
    const sm = this.engine.selectionManager;
    const st = { ...this.sessionSettings!, mode: this.sessionMode, feather: this.sessionFeather };
    const sig = `ai|${this.embedKey}|${this.groups.length}|${this.variant ?? 'a'}|${this.sessionMode}|${this.sessionFeather}`;
    if (this.sessionFeather > 0) sm.applyWandCropFeathered(crop, st);
    else sm.applyWandCrop(crop, geom, st, sig);
    this.engine.onAsyncUpdate?.(true);
  }

  private restoreBefore(): void {
    if (this.before) this.engine.selectionManager.restoreMaskSnapshot(this.before);
    this.before = null;
    this.groups = [];
    this.lastResult = null;
    this.runSeq++;
    this.engine.onAsyncUpdate?.(true);
  }

  /** Zatwierdza sesję: jeden wpis „Zaznaczenie AI” w historii (Cofnij/Ponów). */
  public commit(): void {
    if (!this.sessionActive) return;
    this.runSeq++; // spóźnione wyniki nie nadpiszą zatwierdzonego zaznaczenia
    const before = this.before;
    this.before = null;
    this.groups = [];
    this.lastResult = null;
    this.variant = null;
    if (!before) return;
    const valid = this.embeddingValid();
    const after = this.engine.selectionManager.getMaskSnapshot();
    this.engine.pushSelectionAction(before, after, 'Zaznaczenie AI');
    this.engine.markAllLayersDirty();
    // markAllLayersDirty zmienia sygnaturę podkładu, ale piksele się nie zmieniły: embedding zostaje ważny (jak próbka różdżki)
    if (valid) this.embedKey = this.keyNow();
    this.engine.onAsyncUpdate?.(true);
    this.touch();
  }

  /** Anuluje sesję i przywraca zaznaczenie sprzed niej. */
  public cancel(): void {
    if (!this.sessionActive) return;
    this.restoreBefore();
    this.touch();
  }

  /** Pełne zwolnienie (zamknięcie dokumentu). */
  public dispose(): void {
    this.unsubModels();
    this.toolActive = false;
    this.groups = [];
    this.before = null;
    this.runSeq++;
    if (this.unloadTimer) clearTimeout(this.unloadTimer);
    this.releaseEmbedding();
    this.listeners.clear();
  }
}

/** Stan narzędzia w komponencie React. */
export function useAiStatus(ctrl: AiSelectController): AiStatus {
  return useSyncExternalStore(ctrl.subscribe, ctrl.getStatus);
}

export type { PromptLabel };
