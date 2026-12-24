/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { DialogWindow } from './DialogWindow.tsx';
import { useFormDialogKeys } from '../core/dialogStack.ts';
import { btnGhost, btnPrimary } from './formBits.tsx';
import { reportText, runDiagnostics, type DiagReport } from '../core/AiSelect/diagnostics.ts';
import { modelManager } from '../core/AiSelect/ModelManager.ts';

const Ok: React.FC<{ ok: boolean; children: React.ReactNode }> = ({ ok, children }) => (
  <span className={ok ? 'text-[color:var(--h-6fcf7f,#6fcf7f)]' : 'text-[color:var(--h-ff6b6b,#ff6b6b)]'}>{children}</span>
);

/** Ekran „Test modelu”: środowisko, pliki, rzeczywiste nazwy tensorów, test na obrazku wzorcowym i raport do skopiowania. */
export const AiSelectDiagnostics: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  useFormDialogKeys('ai-diag-dialog', onClose, onClose);
  const [report, setReport] = useState<DiagReport | null>(null);
  const [step, setStep] = useState('Uruchamianie testu…');
  const [copied, setCopied] = useState(false);
  const started = useRef(false);

  const run = () => {
    setReport(null);
    setStep('Uruchamianie testu…');
    void runDiagnostics(setStep).then(setReport);
  };
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void modelManager.refresh().then(run);
  }, []);

  const copy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(reportText(report));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* użytkownik może zaznaczyć tekst ręcznie */
    }
  };

  const e = report?.env;
  return (
    <DialogWindow title="Zaznaczenie AI: test modelu" width={640} modal testId="ai-diag-dialog" onClose={onClose}>
      <div className="px-4 pt-3 pb-2 text-[12px] text-[color:var(--h-dddddd,#dddddd)] max-h-[70vh] overflow-auto" data-testid="ai-diag-body">
        {!report && <div data-testid="ai-diag-step">{step}</div>}
        {report && e && (
          <div className="space-y-3">
            <section>
              <div className="font-semibold mb-1">1. Środowisko</div>
              <div>WebGPU: <Ok ok={e.webgpu === 'dostępne'}>{e.webgpu}</Ok>{e.gpuAdapter ? ` (${e.gpuAdapter})` : ''}</div>
              <div>crossOriginIsolated: <Ok ok={e.crossOriginIsolated}>{e.crossOriginIsolated ? 'tak (wielowątkowy WASM)' : 'nie (WASM jednowątkowy, wolniejszy)'}</Ok></div>
              <div>Wątki procesora: {e.hardwareConcurrency}; obliczenia w osobnym wątku: {e.threaded ? 'tak' : 'nie (tryb awaryjny)'}</div>
              <div>onnxruntime-web: {e.ortVersion ?? 'brak danych (model nie wczytany)'}</div>
              <div className="text-[color:var(--h-999999,#999999)] break-all">{e.userAgent}</div>
            </section>
            <section>
              <div className="font-semibold mb-1">2. Model i pliki</div>
              {!report.modelId && <Ok ok={false}>{report.loadError}</Ok>}
              {report.modelId && (
                <>
                  <div>Model: <b>{report.modelId}</b> ({report.family})</div>
                  {report.files.map((f) => (
                    <div key={f.name}>{f.name}: {f.mb} MB</div>
                  ))}
                  {report.loadError && <div data-testid="ai-diag-loaderr"><Ok ok={false}>Błąd wczytywania: {report.loadError}</Ok></div>}
                  {report.info?.reports.map((s) => (
                    <div key={s.session}>
                      {s.session === 'encoder' ? 'Koder' : 'Dekoder'} {s.file}: sesja w {Math.round(s.loadMs)} ms, dostawca <b>{s.provider}</b>
                    </div>
                  ))}
                </>
              )}
            </section>
            {report.info && report.info.reports.length > 0 && (
              <section>
                <div className="font-semibold mb-1">3. Nazwy i kształty wejść/wyjść (rzeczywiste a model.json)</div>
                {report.info.reports.map((s) => (
                  <div key={s.session} className="mb-2">
                    <div className="text-[color:var(--h-999999,#999999)]">{s.session === 'encoder' ? 'Koder' : 'Dekoder'}</div>
                    {s.io.map((x, i) => (
                      <div key={i}>
                        <Ok ok={x.found}>{x.found ? '✔' : '✘'}</Ok> {x.role}: „{x.expected}”{x.dims ? ` ${x.dims}` : ''}
                        {!x.found && x.suggestion ? <span> → możliwe „{x.suggestion}”</span> : null}
                      </div>
                    ))}
                    <div className="text-[color:var(--h-999999,#999999)] break-all">
                      wejścia: {s.inputNames.map((n) => `${n} ${s.inputShapes[n] ?? ''}`).join('; ')}
                      <br />
                      wyjścia: {s.outputNames.map((n) => `${n} ${s.outputShapes[n] ?? ''}`).join('; ')}
                    </div>
                  </div>
                ))}
              </section>
            )}
            <section>
              <div className="font-semibold mb-1">4. Test na obrazku wzorcowym (jasne koło, 512×512)</div>
              {!report.test.ran && <div>Test nie został uruchomiony (model niegotowy).</div>}
              {report.test.ran && report.test.error && <Ok ok={false}>Błąd: {report.test.error}</Ok>}
              {report.test.ran && !report.test.error && (
                <div data-testid="ai-diag-test">
                  <div>Kodowanie: {report.test.encodeMs} ms; dekodowanie (punkt w środku): {report.test.decodeMs} ms</div>
                  <div>
                    Pole maski: {report.test.maskArea} px, oczekiwane: {report.test.expectedArea} px, stosunek {report.test.ratio}{' '}
                    <Ok ok={!!report.test.ok}>{report.test.ok ? '✔ zgodne' : '✘ niezgodne (maska powinna zajmować ok. całe koło)'}</Ok>
                  </div>
                  <div className="flex gap-3 mt-1">
                    <img src={report.test.imageUrl} width={140} height={140} alt="obrazek testowy" />
                    <img src={report.test.maskUrl} width={140} height={140} alt="maska" />
                  </div>
                </div>
              )}
            </section>
            <section>
              <div className="font-semibold mb-1">5. Raport do wysłania</div>
              <textarea readOnly value={reportText(report)} className="w-full h-28 bg-[color:var(--h-1e1e1e,#1e1e1e)] border border-[color:var(--h-444444,#444444)] rounded p-1 text-[11px] font-mono select-text" data-testid="ai-diag-report" />
            </section>
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 px-3 py-2.5 border-t border-[color:var(--h-333333,#333333)]">
        <button type="button" className={btnGhost} onClick={run} data-testid="ai-diag-rerun">Powtórz test</button>
        <button type="button" className={btnGhost} onClick={copy} disabled={!report} data-testid="ai-diag-copy">{copied ? 'Skopiowano' : 'Kopiuj raport'}</button>
        <button type="button" className={btnPrimary} onClick={onClose} data-testid="ai-diag-close">Zamknij</button>
      </div>
    </DialogWindow>
  );
};
