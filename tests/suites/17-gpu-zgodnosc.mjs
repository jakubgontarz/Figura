import { expect } from '../lib.mjs';

export const suite = '17 · Zgodność GPU i CPU (korekcje i filtry)';

/**
 * Każdy test liczy efekt dwa razy na tym samym obrazie: na procesorze (GPU wyłączone) i w sesji GPU (jak podczas
 * edycji na żywo), po czym porównuje piksele. Gdy przeglądarka nie ma WebGL2, test przechodzi z adnotacją.
 */
async function parity(a, spec) {
  const r = await a.page.evaluate(async (sp) => {
    const G = await import('/Figura/src/core/GpuFx.ts');
    const C = await import('/Figura/src/core/Corrections.ts');
    const F = await import('/Figura/src/core/Filters.ts');
    const w = 96;
    const h = 72;
    const base = new Uint8ClampedArray(w * h * 4);
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const blockA = x > 30 && x < 60 && y > 20 && y < 50;
        base[i] = blockA ? 230 : (x * 255) / w;
        base[i + 1] = blockA ? 40 : (y * 255) / h;
        base[i + 2] = blockA ? 90 : 128 + 100 * Math.sin(x / 7) * Math.cos(y / 5);
        // drobny szum, żeby wartości nie były samymi gładkimi gradientami
        base[i] += (rnd() - 0.5) * 24;
        base[i + 1] += (rnd() - 0.5) * 24;
        base[i + 2] += (rnd() - 0.5) * 24;
        base[i + 3] = sp.transparent && ((x < 18 && y < 18) || (x > 70 && y > 50 && x % 3 === 0)) ? 0 : 255;
      }
    }
    const merge = (t, s) => {
      if (Array.isArray(s) || typeof s !== 'object' || s === null) return s;
      const o = { ...t };
      for (const k of Object.keys(s)) o[k] = merge(t ? t[k] : undefined, s[k]);
      return o;
    };
    const list = [C.createCorrection(sp.type, merge(C.defaultParams(sp.type), sp.params ?? {}))];
    const chain = F.compileChain(list);
    const fx = { scale: sp.scale ?? 1, docX0: sp.docX0 ?? 0, docY0: sp.docY0 ?? 0, docW: w, docH: h };
    G.gpuTestForceOff(true);
    const cpu = new Uint8ClampedArray(base);
    F.runChain(chain, cpu, w, h, fx);
    G.gpuTestForceOff(false);
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    // dostępność GPU
    const probe = document.createElement('canvas');
    probe.width = 8;
    probe.height = 8;
    const avail = G.gpuSessionBegin(probe);
    if (avail) G.gpuSessionAbort();
    if (!avail) return { avail: false };
    ctx.putImageData(new ImageData(new Uint8ClampedArray(base), w, h), 0, 0);
    const supported = F.chainGpuSupported(chain, w, h, fx.scale);
    const ok = supported && F.runChainOnCanvas(chain, cv, fx);
    const gpu = ctx.getImageData(0, 0, w, h).data;
    let changed = 0;
    for (let i = 0; i < base.length; i += 4) if (Math.abs(cpu[i] - base[i]) + Math.abs(cpu[i + 1] - base[i + 1]) + Math.abs(cpu[i + 2] - base[i + 2]) + Math.abs(cpu[i + 3] - base[i + 3]) > 2) changed++;
    let maxDiff = 0;
    let bad = 0;
    let worst = '';
    for (let i = 0; i < gpu.length; i += 4) {
      if (cpu[i + 3] === 0 && gpu[i + 3] === 0) continue;
      let m = Math.abs(cpu[i + 3] - gpu[i + 3]);
      if (m === 0 || cpu[i + 3] !== 0) for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(cpu[i + c] - gpu[i + c]));
      if (m > maxDiff) {
        maxDiff = m;
        worst = `px ${(i / 4) % w},${Math.floor(i / 4 / w)} cpu=${[...cpu.slice(i, i + 4)]} gpu=${[...gpu.slice(i, i + 4)]}`;
      }
      if (m > sp.tol) bad++;
    }
    return { avail: true, supported, ok, maxDiff, bad, worst, changed: changed / (w * h) };
  }, spec);
  if (!r.avail) return; // brak WebGL2 w tej przeglądarce
  expect(r.changed > 0.1, `${spec.type}: efekt prawie nie zmienił obrazu (${Math.round(r.changed * 100)}% pikseli), test nic by nie sprawdzał`);
  expect(r.supported, `łańcuch ${spec.type} nie jest oznaczony jako obsługiwany przez GPU`);
  expect(r.ok, `sesja GPU dla ${spec.type} nie powiodła się`);
  expect(r.bad === 0, `${spec.type}: ${r.bad} pikseli różni się o więcej niż ${spec.tol} (maks. ${r.maxDiff}; ${r.worst})`);
}

const PT = 3;
const rows = (red, green, blue, constant = 0) => ({ red, green, blue, constant });
const rng = (c, m, y, k) => ({ cyan: c, magenta: m, yellow: y, black: k });

const SPECS = [
  { name: 'Mikser kanałów (kolorowy)', type: 'channelMixer', tol: PT, params: { red: rows(30, 80, -10, 5), green: rows(60, 20, 40), blue: rows(-20, 10, 120, -3) } },
  { name: 'Mikser kanałów (monochromatyczny)', type: 'channelMixer', tol: PT, params: { monochrome: true, gray: rows(50, 30, 20, 4) } },
  { name: 'Mapa gradientu (trzy kolory)', type: 'gradientMap', tol: PT, params: { stops: [{ pos: 0, color: '#102040', alpha: 100 }, { pos: 40, color: '#e0a030', alpha: 100 }, { pos: 100, color: '#fff0c0', alpha: 100 }] } },
  { name: 'Mapa gradientu (odwrócona, z przezroczystością obrazu)', type: 'gradientMap', tol: PT, transparent: true, params: { reverse: true } },
  { name: 'Kolory selektywne (względnie)', type: 'selectiveColor', tol: PT, params: { mode: 'relative', reds: rng(-40, 60, 30, 10), yellows: rng(20, -30, 0, 0), greens: rng(0, 30, -40, 0), blues: rng(30, 0, 0, -20), whites: rng(10, 10, 10, 0), neutrals: rng(0, 0, 20, 10), blacks: rng(0, 0, 0, 40) } },
  { name: 'Kolory selektywne (bezwzględnie)', type: 'selectiveColor', tol: PT, params: { mode: 'absolute', reds: rng(0, -50, 20, 0), cyans: rng(30, 0, 0, 10), magentas: rng(0, 40, -20, 0), whites: rng(0, 0, 0, -20), neutrals: rng(10, -10, 0, 0), blacks: rng(0, 0, 0, 30) } },
  { name: 'Jaskrawość (dodatnia)', type: 'vibrance', tol: PT, params: { amount: 70 } },
  { name: 'Jaskrawość (ujemna)', type: 'vibrance', tol: PT, params: { amount: -50 } },
  { name: 'Tonowanie podzielone', type: 'splitToning', tol: PT, params: { shadowHue: 220, shadowAmount: 60, highlightHue: 40, highlightAmount: 50, balance: 20 } },
  { name: 'Górnoprzepustowy', type: 'highPass', tol: PT, params: { radius: 3, grayscale: false } },
  { name: 'Górnoprzepustowy (szary, z przezroczystością)', type: 'highPass', tol: PT, transparent: true, params: { radius: 5, grayscale: true } },
  { name: 'Mediana (promień 1)', type: 'median', tol: 0, params: { radius: 1 } },
  { name: 'Mediana (promień 3, z przezroczystością)', type: 'median', tol: 0, transparent: true, params: { radius: 3 } },
  { name: 'Mediana (promień 5)', type: 'median', tol: 0, params: { radius: 5 } },
  { name: 'Szum (równomierny, kolorowy)', type: 'noise', tol: PT, params: { amount: 30, distribution: 'uniform', monochrome: false, seed: 5 } },
  { name: 'Szum (Gaussa, monochromatyczny)', type: 'noise', tol: PT, params: { amount: 20, distribution: 'gaussian', monochrome: true, seed: 77 } },
  { name: 'Ziarno filmowe (tonalne)', type: 'filmGrain', tol: PT, params: { amount: 25, size: 1.5, tonal: true, monochrome: true, seed: 9 } },
  { name: 'Ziarno filmowe (kolorowe, przesunięte okno)', type: 'filmGrain', tol: PT, docX0: 13, docY0: 7, params: { amount: 25, size: 0.5, tonal: false, monochrome: false, seed: 3 } },
  { name: 'Pikselizacja (środek komórki)', type: 'pixelate', tol: 0, params: { size: 7, mode: 'center' } },
  { name: 'Pikselizacja (średnia)', type: 'pixelate', tol: PT, params: { size: 9, mode: 'average' } },
  { name: 'Pikselizacja (średnia, z przezroczystością, przesunięte okno)', type: 'pixelate', tol: PT, transparent: true, docX0: 5, docY0: 3, params: { size: 6, mode: 'average' } },
];

export const tests = [
  ...SPECS.map((sp) => ({
    name: `GPU = CPU: ${sp.name}`,
    async run(a) {
      await parity(a, sp);
    },
  })),
  {
    name: 'GPU: Mediana o dużym promieniu (> 5 px) nie jest zgłaszana jako obsługiwana przez GPU, a mała tak',
    async run(a) {
      const r = await a.page.evaluate(async () => {
        const C = await import('/Figura/src/core/Corrections.ts');
        const F = await import('/Figura/src/core/Filters.ts');
        const mk = (radius) => F.compileChain([C.createCorrection('median', { radius })]);
        return { small: F.chainGpuSupported(mk(4), 64, 64, 1), big: F.chainGpuSupported(mk(12), 64, 64, 1), zoomed: F.chainGpuSupported(mk(4), 64, 64, 2) };
      });
      expect(r.small === true && r.big === false && r.zoomed === false, JSON.stringify(r));
    },
  },
];
