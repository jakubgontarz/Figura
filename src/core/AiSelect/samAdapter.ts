/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type * as Ort from 'onnxruntime-web';
import { buildPromptTensors, makeInputMap, rgbaToTensorData, type InputMap } from './preprocess.ts';
import { chooseMask, gridRectFor, makeResult, pickMask } from './postprocess.ts';
import type { AdapterInfo, IoReport, ModelConfig, ModelFiles, SamAdapter, SegmentRequest, SegmentResult, SessionReport } from './types.ts';

type OrtModule = typeof Ort;

/** Nazwy wejść/wyjść jako czytelny tekst „nazwa [kształt]”. */
const fmtDims = (d: readonly (number | string)[] | undefined): string => (d ? `[${d.join(',')}]` : '?');

/** Podpowiedź automatycznego dopasowania: pierwsza rzeczywista nazwa zawierająca fragment oczekiwanej (bez rozróżniania wielkości liter). */
export function suggestName(expected: string, actual: string[]): string | undefined {
  const low = expected.toLowerCase();
  const exact = actual.find((a) => a.toLowerCase() === low);
  if (exact) return exact;
  const stem = low.replace(/^(input_|output_)/, '').replace(/[_\d]+$/g, '');
  return actual.find((a) => stem.length >= 3 && a.toLowerCase().includes(stem)) ?? actual.find((a) => low.includes(a.toLowerCase()) && a.length >= 3);
}

/** Porównuje nazwy z `model.json` z rzeczywistymi nazwami sesji. Czyste (bez ONNX), więc testowalne. */
export function checkIo(
  session: 'encoder' | 'decoder',
  expectedIn: { role: string; name: string | undefined; optional?: boolean }[],
  expectedOut: { role: string; name: string | undefined; optional?: boolean }[],
  inputNames: string[],
  outputNames: string[],
  inShapes: Record<string, string>,
  outShapes: Record<string, string>
): { io: IoReport[]; problems: string[] } {
  const io: IoReport[] = [];
  const problems: string[] = [];
  const check = (kind: 'wejście' | 'wyjście', list: typeof expectedIn, actual: string[], shapes: Record<string, string>) => {
    for (const e of list) {
      if (!e.name) continue;
      const found = actual.includes(e.name);
      const suggestion = found ? undefined : suggestName(e.name, actual);
      io.push({ role: `${session}: ${kind} ${e.role}`, expected: e.name, found, suggestion, dims: found ? shapes[e.name] : undefined });
      if (!found && !e.optional) {
        problems.push(`${session === 'encoder' ? 'Koder' : 'Dekoder'}: brak ${kind === 'wejście' ? 'wejścia' : 'wyjścia'} „${e.name}” (rola: ${e.role}). Rzeczywiste nazwy: ${actual.join(', ') || '(brak)'}.${suggestion ? ` Możliwe, że chodzi o „${suggestion}”.` : ''} Popraw sekcję "tensors" w model.json.`);
      }
    }
  };
  check('wejście', expectedIn, inputNames, inShapes);
  check('wyjście', expectedOut, outputNames, outShapes);
  return { io, problems };
}

/**
 * Adapter ONNX (SAM 1 / SAM 2), konfigurowany z `model.json`. Działa w wątku roboczym: `InferenceSession.run` nigdy nie
 * trafia do głównego wątku. Embedding trzymany jest w tym adapterze (nie jest przesyłany do głównego wątku).
 */
export class SamOnnxAdapter implements SamAdapter {
  readonly id: string;
  backend: 'webgpu' | 'wasm' = 'wasm';
  private enc: Ort.InferenceSession | null = null;
  private dec: Ort.InferenceSession | null = null;
  private reports: SessionReport[] = [];
  private embed: { key: string; map: InputMap; tensors: Record<string, Ort.Tensor> } | null = null;
  private readonly cfg: ModelConfig;

  constructor(
    private readonly ort: OrtModule,
    cfg: ModelConfig,
    private readonly files: ModelFiles
  ) {
    this.cfg = cfg;
    this.id = cfg.id;
  }

  private threads(): number {
    const hc = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 1 : 1;
    return typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated ? Math.max(1, Math.min(4, hc)) : 1;
  }

  /** Tworzy sesję: osobne próby dostawców (nie obu naraz), zwraca użytego dostawcę. */
  private async createSession(buf: ArrayBuffer, providers: ('webgpu' | 'wasm')[], opts: Ort.InferenceSession.SessionOptions, label = ''): Promise<{ s: Ort.InferenceSession; provider: 'webgpu' | 'wasm'; errors: string[] }> {
    const errors: string[] = [];
    for (const p of providers) {
      try {
        // kopia bufora: nieudana próba mogłaby go zużyć, a kolejna (wasm) potrzebuje go całego
        const s = await this.ort.InferenceSession.create(new Uint8Array(buf.slice(0)), { ...opts, executionProviders: [p] });
        return { s, provider: p, errors };
      } catch (e) {
        errors.push(`${p}: ${(e as Error)?.message ?? e}`);
      }
    }
    throw new Error(`Nie udało się utworzyć sesji ONNX${label ? ` (${label})` : ''}. ${errors.join(' | ')}`);
  }

  private describe(session: 'encoder' | 'decoder', file: string, s: Ort.InferenceSession, loadMs: number, provider: string): SessionReport {
    const inputNames = [...s.inputNames];
    const outputNames = [...s.outputNames];
    const shapeOf = (meta: readonly Ort.InferenceSession.ValueMetadata[], names: readonly string[]): Record<string, string> => {
      const o: Record<string, string> = {};
      meta.forEach((m, i) => {
        const mm = m as { isTensor?: boolean; shape?: readonly (number | string)[]; type?: string };
        o[names[i]] = mm.isTensor ? `${mm.type ?? ''}${fmtDims(mm.shape)}` : 'nie-tensor';
      });
      return o;
    };
    const sx = s as unknown as { inputMetadata?: readonly Ort.InferenceSession.ValueMetadata[]; outputMetadata?: readonly Ort.InferenceSession.ValueMetadata[] };
    const inputShapes = sx.inputMetadata ? shapeOf(sx.inputMetadata, inputNames) : {};
    const outputShapes = sx.outputMetadata ? shapeOf(sx.outputMetadata, outputNames) : {};
    const t = this.cfg.tensors;
    const spec =
      session === 'encoder'
        ? {
            ins: [{ role: 'obraz', name: t.encoderIn as string | undefined }],
            outs: t.encoderOut.map((n, i) => ({ role: `wynik ${i + 1}`, name: n as string | undefined })),
          }
        : {
            ins: [
              { role: 'embedding', name: t.decoderIn.embed as string | undefined },
              { role: 'cechy 0', name: t.decoderIn.feats0, optional: true },
              { role: 'cechy 1', name: t.decoderIn.feats1, optional: true },
              { role: 'współrzędne punktów', name: t.decoderIn.pointCoords as string | undefined },
              { role: 'etykiety punktów', name: t.decoderIn.pointLabels as string | undefined },
              { role: 'maska wejściowa', name: t.decoderIn.maskInput as string | undefined },
              { role: 'czy jest maska', name: t.decoderIn.hasMaskInput as string | undefined },
              { role: 'rozmiar oryginału', name: t.decoderIn.origSize, optional: true },
            ],
            outs: [
              { role: 'maski', name: t.decoderOut.masks as string | undefined },
              { role: 'oceny', name: t.decoderOut.scores as string | undefined },
            ],
          };
    const { io, problems } = checkIo(session, spec.ins, spec.outs, inputNames, outputNames, inputShapes, outputShapes);
    return {
      session,
      file,
      loadMs,
      provider,
      inputNames,
      outputNames,
      inputShapes,
      outputShapes,
      io,
      problems,
    };
  }

  async init(onProgress: (s: string, frac?: number) => void): Promise<void> {
    const cfg = this.cfg;
    const providers = cfg.providers ?? ['webgpu', 'wasm'];
    onProgress('Tworzenie sesji kodera…', 0.1);
    const encOpts: Ort.InferenceSession.SessionOptions = {};
    // koder SAM 2 na WebGPU: zgodnie z przykładem autorów eksportu bez optymalizacji grafu (do zweryfikowania na prawdziwym modelu)
    const go = cfg.encoderGraphOptimization ?? (cfg.family === 'sam2' ? 'disabled' : undefined);
    if (go) encOpts.graphOptimizationLevel = go;
    const t0 = performance.now();
    let created: { s: Ort.InferenceSession; provider: 'webgpu' | 'wasm'; errors: string[] } | null = null;
    let encFile = this.files.encoderName;
    try {
      created = await this.createSession(this.files.encoder, providers, encOpts, `enkoder: ${this.cfg.encoder.file}`);
    } catch (e) {
      const fb = this.files.encoderFallback;
      if (!fb) throw e;
      onProgress(`Plik ${encFile} nie zadziałał, próbuję ${fb.name}…`, 0.2);
      created = await this.createSession(fb.buf, providers, encOpts, `enkoder zapasowy: ${this.cfg.encoder.fallbackFile ?? ''}`);
      encFile = fb.name;
    }
    this.enc = created.s;
    this.backend = created.provider;
    this.reports.push(this.describe('encoder', encFile, created.s, performance.now() - t0, created.provider));
    onProgress('Tworzenie sesji dekodera…', 0.6);
    const t1 = performance.now();
    // dekoder jest mały: ten sam dostawca co koder (osobna próba, z przejściem na WASM)
    const decProviders = created.provider === 'webgpu' ? (['webgpu', 'wasm'] as ('webgpu' | 'wasm')[]) : (['wasm'] as ('webgpu' | 'wasm')[]);
    const dec = await this.createSession(this.files.decoder, decProviders, {}, `dekoder: ${this.cfg.decoder.file}`);
    this.dec = dec.s;
    this.reports.push(this.describe('decoder', cfg.decoder.file, dec.s, performance.now() - t1, dec.provider));
    const problems = this.reports.flatMap((r) => r.problems);
    if (problems.length) throw new Error(problems.join('\n'));
    onProgress('Gotowe', 1);
  }

  async encode(key: string, rgba: Uint8ClampedArray, docW: number, docH: number): Promise<{ ms: number }> {
    if (!this.enc) throw new Error('Sesja kodera nie jest wczytana');
    const t0 = performance.now();
    const cfg = this.cfg;
    const map = makeInputMap(cfg.resize, cfg.inputSize, docW, docH);
    const data = rgbaToTensorData(rgba, map, cfg.normalize);
    const input = new this.ort.Tensor('float32', data, [1, 3, map.S, map.S]);
    let out: Record<string, Ort.Tensor>;
    try {
      out = await this.enc.run({ [cfg.tensors.encoderIn]: input });
    } finally {
      input.dispose?.();
    }
    this.releaseEmbed();
    const tensors: Record<string, Ort.Tensor> = {};
    for (const n of cfg.tensors.encoderOut) {
      if (!out[n]) throw new Error(`Koder nie zwrócił wyjścia „${n}” (są: ${Object.keys(out).join(', ')})`);
      tensors[n] = out[n];
    }
    // pozostałe wyjścia (nieużywane) zwalniamy od razu
    for (const n of Object.keys(out)) if (!(n in tensors)) out[n].dispose?.();
    this.embed = { key, map, tensors };
    return { ms: performance.now() - t0 };
  }

  private releaseEmbed(): void {
    if (this.embed) for (const t of Object.values(this.embed.tensors)) t.dispose?.();
    this.embed = null;
  }

  async segment(key: string, req: SegmentRequest): Promise<SegmentResult> {
    const dec = this.dec;
    const emb = this.embed;
    if (!dec || !emb) throw new Error('Obraz nie został zakodowany');
    if (emb.key !== key) throw new Error('Nieaktualny klucz obrazu');
    const t0 = performance.now();
    const cfg = this.cfg;
    const map = emb.map;
    const din = cfg.tensors.decoderIn;
    const pt = buildPromptTensors(map, req, cfg.padPoint);
    if (pt.n === 0) throw new Error('Brak promptów');
    const L = cfg.lowResSize;
    const feeds: Record<string, Ort.Tensor> = {};
    const made: Ort.Tensor[] = [];
    const mk = (type: 'float32', data: Float32Array, dims: number[]) => {
      const t = new this.ort.Tensor(type, data, dims);
      made.push(t);
      return t;
    };
    // embedding (i mapy wysokiej rozdzielczości SAM 2) wskazują na tensory kodera: nie zwalniamy ich po dekodowaniu
    const encNames = cfg.tensors.encoderOut;
    feeds[din.embed] = emb.tensors[encNames[0]];
    if (din.feats0) feeds[din.feats0] = emb.tensors[encNames[1]];
    if (din.feats1) feeds[din.feats1] = emb.tensors[encNames[2]];
    feeds[din.pointCoords] = mk('float32', pt.coords, [1, pt.n, 2]);
    feeds[din.pointLabels] = mk('float32', pt.labels, [1, pt.n]);
    const useFb = cfg.useMaskFeedback && !!req.prevLowRes && req.prevLowRes.length === L * L;
    feeds[din.maskInput] = mk('float32', useFb ? req.prevLowRes! : new Float32Array(L * L), [1, 1, L, L]);
    feeds[din.hasMaskInput] = mk('float32', Float32Array.of(useFb ? 1 : 0), [1]);
    if (din.origSize) feeds[din.origSize] = mk('float32', Float32Array.of(map.docH, map.docW), [2]);

    let out: Record<string, Ort.Tensor>;
    try {
      out = await dec.run(feeds);
    } finally {
      for (const t of made) t.dispose?.();
    }
    try {
      const mt = out[cfg.tensors.decoderOut.masks];
      const st = out[cfg.tensors.decoderOut.scores];
      if (!mt || !st) throw new Error(`Dekoder nie zwrócił wyjść „${cfg.tensors.decoderOut.masks}” i „${cfg.tensors.decoderOut.scores}” (są: ${Object.keys(out).join(', ')})`);
      const masksData = (mt.data as Float32Array) ?? (await mt.getData());
      const scores = (st.data as Float32Array) ?? (await st.getData());
      const dims = mt.dims;
      const nCand = dims.length >= 4 ? dims[1] : dims.length === 3 ? dims[0] : 1;
      const idx = chooseMask(scores, nCand, req.points.length, !!req.box, req.variant);
      const m = pickMask(masksData, dims, idx);
      const docSpace = m.w === map.docW && m.h === map.docH && !(map.docW === L && map.docH === L);
      const grid = gridRectFor(cfg.resize, map.docW, map.docH, docSpace);
      return makeResult({ low: m.data, lw: m.w, lh: m.h, grid, docW: map.docW, docH: map.docH, thr: cfg.maskThreshold, kind: req.kind, score: scores[idx] ?? 0, candidates: m.n, chosen: idx, t0 });
    } finally {
      for (const t of Object.values(out)) t.dispose?.();
    }
  }

  info(): AdapterInfo {
    return { backend: this.backend, reports: this.reports, ortVersion: (this.ort as unknown as { env?: { versions?: { common?: string } } }).env?.versions?.common };
  }

  releaseEncoded(): void {
    this.releaseEmbed();
  }

  dispose(): void {
    this.releaseEmbed();
    void this.enc?.release?.();
    void this.dec?.release?.();
    this.enc = null;
    this.dec = null;
  }
}

export { makeInputMap };
