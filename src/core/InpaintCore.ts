/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Łatka (inpainting) - klasyczny algorytm bez modeli AI: wieloskalowe wypełnianie „z sąsiedztwa” metodą PatchMatch
 * (Barnes i in.) z uśrednianiem łat w stylu Wexlera (iteracje szukanie najlepszych łat -> głosowanie).
 *
 *  1. Maska (dziura) jest poszerzana o kilka pikseli, żeby objąć obwódki i półprzezroczyste brzegi usuwanego obiektu.
 *  2. Wokół dziury wycinany jest kontekst (`planInpaintCrop`); tylko on bierze udział w obliczeniach.
 *  3. Powstaje piramida obrazów (połowa rozdzielczości na poziom). Najgrubszy poziom jest wypełniany dyfuzją od brzegu,
 *     a potem na każdym poziomie powtarzane jest: PatchMatch (dla każdej łaty zachodzącej na dziurę szukamy najbardziej
 *     podobnej łaty ze znanej części obrazu) i głosowanie (piksel dziury = średnia ważona pikseli z dopasowanych łat).
 *  4. Wynik z gruboziarnistego poziomu jest powiększany i startuje kolejny, drobniejszy poziom.
 *
 * Obrazy są liczone jako RGBA z alfą przemnożoną (premultiplied), więc przezroczystość jest zwykłą czwartą składową:
 * wypełnienie przy krawędzi obiektu poprawnie „ucina” obiekt, a pusta warstwa zostaje pusta.
 * Moduł nie używa DOM i działa w wątku roboczym (InpaintWorker.ts) albo w głównym wątku (InpaintClient.ts).
 */

export interface InpaintOptions {
  /** Promień łaty w pikselach (łata ma (2r+1)² pikseli). Domyślnie 3 (łata 7×7). */
  patchRadius?: number;
  /** Mnożnik liczby iteracji (1 = standard, <1 szybciej, >1 dokładniej). */
  effort?: number;
  /** Ziarno generatora liczb losowych (wynik jest powtarzalny). */
  seed?: number;
  /** Raport postępu 0..1; zwrócenie `true` przerywa obliczenia (wynik: null). */
  onProgress?: (fraction: number) => boolean | void;
}

export interface InpaintCropPlan {
  /** Prostokąt kontekstu w pikselach warstwy (lewy górny róg i rozmiar) */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Wynik wyboru kontekstu: wycinek obrazu potrzebny do wypełnienia dziury o danych granicach (prawa i dolna krawędź wyłączone). */
export function planInpaintCrop(bx0: number, by0: number, bx1: number, by1: number, docW: number, docH: number): InpaintCropPlan {
  const bw = bx1 - bx0;
  const bh = by1 - by0;
  const margin = Math.max(48, Math.min(320, Math.round(Math.max(bw, bh) * 0.9)));
  const x0 = Math.max(0, bx0 - margin);
  const y0 = Math.max(0, by0 - margin);
  const x1 = Math.min(docW, bx1 + margin);
  const y1 = Math.min(docH, by1 + margin);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Odległość euklidesowa (w pikselach) każdego piksela od najbliższego piksela maski (0 w masce); dokładna transformata
 * odległości. Gdy maska jest pusta, wszędzie jest bardzo duża wartość.
 */
export function distanceToMask(mask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e12;
  const f = new Float64Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = mask[i] ? 0 : INF;
  const m = Math.max(w, h);
  const d = new Float64Array(m);
  const v = new Int32Array(m);
  const z = new Float64Array(m + 1);
  const g = new Float64Array(m);
  const edt1 = (len: number): void => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      const p = v[k];
      d[q] = (q - p) * (q - p) + g[p];
    }
  };
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) g[y] = f[y * w + x];
    edt1(h);
    for (let y = 0; y < h; y++) f[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) g[x] = f[y * w + x];
    edt1(w);
    for (let x = 0; x < w; x++) f[y * w + x] = d[x];
  }
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(f[i]);
  return out;
}

/**
 * Poszerza maskę o `n` pikseli (okrągłe sąsiedztwo). Zwraca nową maskę; `mask` zostaje bez zmian.
 */
export function growMask(mask: Uint8Array, w: number, h: number, n: number): Uint8Array {
  if (n <= 0) return mask.slice();
  const d = distanceToMask(mask, w, h);
  const out = new Uint8Array(w * h);
  const lim = Math.sqrt(n * n + 0.25);
  for (let i = 0; i < out.length; i++) out[i] = d[i] <= lim ? 1 : 0;
  return out;
}


// ---------------------------------------------------------------------------------------------------------------------

interface Level {
  w: number;
  h: number;
  /** RGBA przemnożone, 4 liczby na piksel (0..255) */
  img: Float32Array;
  /** 1 = piksel do wypełnienia */
  hole: Uint8Array;
  /** 1 = środek łaty, której okno w całości leży w obrazie i nie dotyka dziury (można z niej brać piksele) */
  valid: Uint8Array;
  validList: Int32Array;
  /** środki łat zachodzących na dziurę, w kolejności skanowania */
  targets: Int32Array;
  /** indeks środka najlepszej łaty źródłowej dla każdego celu (-1 = brak) */
  nnf: Int32Array;
  dist: Float32Array;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Liczba pikseli dziury w każdym oknie (2r+1)² (całka obrazu); wynik w indeksach środków, poza obrazem 0. */
function holeWindowCount(hole: Uint8Array, w: number, h: number, r: number): Int32Array {
  const W1 = w + 1;
  const sat = new Int32Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += hole[y * w + x];
      sat[(y + 1) * W1 + x + 1] = sat[y * W1 + x + 1] + row;
    }
  }
  const out = new Int32Array(w * h).fill(-1);
  for (let y = r; y < h - r; y++) {
    for (let x = r; x < w - r; x++) {
      const x0 = x - r;
      const y0 = y - r;
      const x1 = x + r + 1;
      const y1 = y + r + 1;
      out[y * w + x] = sat[y1 * W1 + x1] - sat[y0 * W1 + x1] - sat[y1 * W1 + x0] + sat[y0 * W1 + x0];
    }
  }
  return out;
}

function finishLevel(L: Level, r: number): void {
  const { w, h } = L;
  const cnt = holeWindowCount(L.hole, w, h, r);
  const valid = new Uint8Array(w * h);
  let nv = 0;
  let nt = 0;
  for (let i = 0; i < cnt.length; i++) {
    if (cnt[i] === 0) {
      valid[i] = 1;
      nv++;
    } else if (cnt[i] > 0) nt++;
  }
  L.valid = valid;
  L.validList = new Int32Array(nv);
  L.targets = new Int32Array(nt);
  let a = 0;
  let b = 0;
  for (let i = 0; i < cnt.length; i++) {
    if (cnt[i] === 0) L.validList[a++] = i;
    else if (cnt[i] > 0) L.targets[b++] = i;
  }
  L.nnf = new Int32Array(w * h).fill(-1);
  L.dist = new Float32Array(w * h);
}

function downLevel(P: Level): Level {
  const w = Math.max(1, (P.w + 1) >> 1);
  const h = Math.max(1, (P.h + 1) >> 1);
  const img = new Float32Array(w * h * 4);
  const hole = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let n = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let anyHole = 0;
      for (let dy = 0; dy < 2; dy++) {
        const sy = Math.min(P.h - 1, y * 2 + dy);
        for (let dx = 0; dx < 2; dx++) {
          const sx = Math.min(P.w - 1, x * 2 + dx);
          const si = sy * P.w + sx;
          if (P.hole[si]) {
            anyHole = 1;
            continue;
          }
          const o = si * 4;
          r += P.img[o];
          g += P.img[o + 1];
          b += P.img[o + 2];
          a += P.img[o + 3];
          n++;
        }
      }
      const i = y * w + x;
      hole[i] = anyHole;
      if (n > 0) {
        const o = i * 4;
        img[o] = r / n;
        img[o + 1] = g / n;
        img[o + 2] = b / n;
        img[o + 3] = a / n;
      }
    }
  }
  return { w, h, img, hole, valid: new Uint8Array(0), validList: new Int32Array(0), targets: new Int32Array(0), nnf: new Int32Array(0), dist: new Float32Array(0) };
}

function holeBounds(L: Level): { w: number; h: number } {
  let x0 = L.w;
  let y0 = L.h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < L.h; y++) {
    for (let x = 0; x < L.w; x++) {
      if (L.hole[y * L.w + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? { w: 0, h: 0 } : { w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Wypełnia dziurę „obieraniem cebuli”: kolejne warstwy od brzegu dostają średnią już znanych sąsiadów, potem lekkie wygładzenie. */
function diffuseFill(L: Level): boolean {
  const { w, h, img, hole } = L;
  const filled = new Uint8Array(w * h);
  let remaining = 0;
  for (let i = 0; i < filled.length; i++) {
    filled[i] = hole[i] ? 0 : 1;
    if (hole[i]) remaining++;
  }
  if (remaining === w * h) return false;
  const nbr = (i: number, out: number[]): void => {
    out.length = 0;
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        out.push(yy * w + xx);
      }
    }
  };
  const tmp: number[] = [];
  let frontier: number[] = [];
  for (let i = 0; i < hole.length; i++) {
    if (!hole[i]) continue;
    nbr(i, tmp);
    if (tmp.some((j) => filled[j])) frontier.push(i);
  }
  while (frontier.length) {
    const vals: number[] = [];
    for (const i of frontier) {
      nbr(i, tmp);
      let n = 0;
      let a = 0;
      let b = 0;
      let c = 0;
      let d = 0;
      for (const j of tmp) {
        if (!filled[j]) continue;
        const o = j * 4;
        a += img[o];
        b += img[o + 1];
        c += img[o + 2];
        d += img[o + 3];
        n++;
      }
      vals.push(a / n, b / n, c / n, d / n);
    }
    const next: number[] = [];
    for (let k = 0; k < frontier.length; k++) {
      const i = frontier[k];
      img[i * 4] = vals[k * 4];
      img[i * 4 + 1] = vals[k * 4 + 1];
      img[i * 4 + 2] = vals[k * 4 + 2];
      img[i * 4 + 3] = vals[k * 4 + 3];
      filled[i] = 1;
      remaining--;
    }
    for (const i of frontier) {
      nbr(i, tmp);
      for (const j of tmp) {
        if (hole[j] && !filled[j] && !next.includes(j)) next.push(j);
      }
    }
    frontier = next;
  }
  // wygładzanie (Gauss-Seidel, sąsiedztwo 4)
  const holes: number[] = [];
  for (let i = 0; i < hole.length; i++) if (hole[i]) holes.push(i);
  for (let it = 0; it < 24; it++) {
    for (const i of holes) {
      const x = i % w;
      const y = (i - x) / w;
      let n = 0;
      const s = [0, 0, 0, 0];
      const add = (j: number) => {
        n++;
        for (let c = 0; c < 4; c++) s[c] += img[j * 4 + c];
      };
      if (x > 0) add(i - 1);
      if (x < w - 1) add(i + 1);
      if (y > 0) add(i - w);
      if (y < h - 1) add(i + w);
      for (let c = 0; c < 4; c++) img[i * 4 + c] = s[c] / n;
    }
  }
  return true;
}

/** Suma kwadratów różnic łat o środkach a i b (okna w całości w obrazie); przerywa po przekroczeniu `limit`. */
function patchDist(L: Level, r: number, a: number, b: number, limit: number): number {
  const w = L.w;
  const img = L.img;
  const stride = w * 4;
  const rowLen = (2 * r + 1) * 4;
  let pa = (a - r * w - r) * 4;
  let pb = (b - r * w - r) * 4;
  let s = 0;
  for (let dy = 0; dy <= 2 * r; dy++) {
    for (let k = 0; k < rowLen; k++) {
      const d = img[pa + k] - img[pb + k];
      s += d * d;
    }
    if (s >= limit) return s;
    pa += stride;
    pb += stride;
  }
  return s;
}

function patchMatchPass(L: Level, r: number, forward: boolean, rnd: () => number): void {
  const { w, h, targets, nnf, dist, valid } = L;
  const n = targets.length;
  const maxRad = Math.max(w, h);
  for (let k = 0; k < n; k++) {
    const y = targets[forward ? k : n - 1 - k];
    let best = nnf[y];
    let bd = dist[y];
    const yx = y % w;
    // propagacja z sąsiadów
    const p1 = forward ? y - 1 : y + 1;
    const x1ok = forward ? yx > 0 : yx < w - 1;
    if (x1ok) {
      const nb = nnf[p1];
      if (nb >= 0) {
        const c = forward ? nb + 1 : nb - 1;
        const cx = c % w;
        const nx = nb % w;
        if (c >= 0 && c < w * h && Math.abs(cx - nx) === 1 && valid[c]) {
          const d = patchDist(L, r, y, c, bd);
          if (d < bd) {
            bd = d;
            best = c;
          }
        }
      }
    }
    const p2 = forward ? y - w : y + w;
    if (p2 >= 0 && p2 < w * h) {
      const nb = nnf[p2];
      if (nb >= 0) {
        const c = forward ? nb + w : nb - w;
        if (c >= 0 && c < w * h && valid[c]) {
          const d = patchDist(L, r, y, c, bd);
          if (d < bd) {
            bd = d;
            best = c;
          }
        }
      }
    }
    // szukanie losowe w malejącym promieniu
    const bx = best % w;
    const by = (best - bx) / w;
    for (let rad = maxRad; rad >= 1; rad >>= 1) {
      const cx = bx + Math.round((rnd() * 2 - 1) * rad);
      const cy = by + Math.round((rnd() * 2 - 1) * rad);
      if (cx < r || cx >= w - r || cy < r || cy >= h - r) continue;
      const c = cy * w + cx;
      if (!valid[c] || c === best) continue;
      const d = patchDist(L, r, y, c, bd);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    nnf[y] = best;
    dist[y] = bd;
  }
}

/** Głosowanie: każdy piksel dziury dostaje średnią ważoną pikseli z łat dopasowanych do wszystkich łat, które go zakrywają. */
function vote(L: Level, r: number): void {
  const { w, h, img, hole, targets, nnf, dist } = L;
  const n = targets.length;
  if (n === 0) return;
  let mean = 0;
  for (let k = 0; k < n; k++) mean += dist[targets[k]];
  mean = mean / n + 1e-3;
  const acc = new Float32Array(w * h * 4);
  const ws = new Float32Array(w * h);
  for (let k = 0; k < n; k++) {
    const y = targets[k];
    const s = nnf[y];
    if (s < 0) continue;
    const wt = Math.exp(-dist[y] / mean);
    for (let dy = -r; dy <= r; dy++) {
      const rowT = y + dy * w;
      const rowS = s + dy * w;
      for (let dx = -r; dx <= r; dx++) {
        const t = rowT + dx;
        if (!hole[t]) continue;
        const so = (rowS + dx) * 4;
        const to = t * 4;
        acc[to] += wt * img[so];
        acc[to + 1] += wt * img[so + 1];
        acc[to + 2] += wt * img[so + 2];
        acc[to + 3] += wt * img[so + 3];
        ws[t] += wt;
      }
    }
  }
  for (let i = 0; i < w * h; i++) {
    if (!hole[i] || ws[i] <= 0) continue;
    const o = i * 4;
    const inv = 1 / ws[i];
    img[o] = acc[o] * inv;
    img[o + 1] = acc[o + 1] * inv;
    img[o + 2] = acc[o + 2] * inv;
    img[o + 3] = acc[o + 3] * inv;
  }
}

function randomInit(L: Level, rnd: () => number): void {
  const { targets, nnf, validList } = L;
  for (let k = 0; k < targets.length; k++) nnf[targets[k]] = validList[Math.floor(rnd() * validList.length)];
}

function recomputeDist(L: Level, r: number): void {
  for (let k = 0; k < L.targets.length; k++) {
    const y = L.targets[k];
    L.dist[y] = patchDist(L, r, y, L.nnf[y], Infinity);
  }
}

/** Przenosi wynik z grubszego poziomu `C` na drobniejszy `F`: kolory w dziurze (interpolacja dwuliniowa) i początkowe dopasowania. */
function upsample(C: Level, F: Level, r: number, rnd: () => number): void {
  const { w, h } = F;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!F.hole[i]) continue;
      const fx = Math.min(C.w - 1, Math.max(0, (x - 0.5) / 2));
      const fy = Math.min(C.h - 1, Math.max(0, (y - 0.5) / 2));
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(C.w - 1, x0 + 1);
      const y1 = Math.min(C.h - 1, y0 + 1);
      const tx = fx - x0;
      const ty = fy - y0;
      for (let c = 0; c < 4; c++) {
        const a = C.img[(y0 * C.w + x0) * 4 + c];
        const b = C.img[(y0 * C.w + x1) * 4 + c];
        const d = C.img[(y1 * C.w + x0) * 4 + c];
        const e = C.img[(y1 * C.w + x1) * 4 + c];
        F.img[i * 4 + c] = (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty;
      }
    }
  }
  for (let k = 0; k < F.targets.length; k++) {
    const y = F.targets[k];
    const x = y % w;
    const yy = (y - x) / w;
    const cx = Math.min(C.w - 1, x >> 1);
    const cy = Math.min(C.h - 1, yy >> 1);
    const cn = C.nnf[cy * C.w + cx];
    let pick = -1;
    if (cn >= 0) {
      const sx = (cn % C.w) * 2 + (x & 1);
      const sy = Math.floor(cn / C.w) * 2 + (yy & 1);
      if (sx >= r && sx < w - r && sy >= r && sy < h - r && F.valid[sy * w + sx]) pick = sy * w + sx;
    }
    F.nnf[y] = pick >= 0 ? pick : F.validList[Math.floor(rnd() * F.validList.length)];
  }
}

/**
 * Wypełnia dziurę (`mask` = 1) w obrazie RGBA (nieprzemnożonym, 0..255) o rozmiarze w×h. Zwraca nowe piksele
 * (tylko piksele dziury różnią się od wejścia) albo null, gdy przerwano (`onProgress`) lub nie ma skąd brać treści.
 */
export function inpaintRGBA(data: Uint8ClampedArray, w: number, h: number, mask: Uint8Array, opts: InpaintOptions = {}): Uint8ClampedArray | null {
  const r = Math.max(1, Math.min(6, Math.round(opts.patchRadius ?? 3)));
  const effort = Math.max(0.25, opts.effort ?? 1);
  const rnd = mulberry32(opts.seed ?? 12345);
  const report = (f: number): boolean => !!opts.onProgress && opts.onProgress(Math.min(1, f)) === true;

  let holeCount = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) holeCount++;
  const out = new Uint8ClampedArray(data);
  if (holeCount === 0) return out;
  if (holeCount === w * h) return null;

  // poziom 0: obraz przemnożony
  const img0 = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3];
    const k = a / 255;
    img0[i * 4] = data[i * 4] * k;
    img0[i * 4 + 1] = data[i * 4 + 1] * k;
    img0[i * 4 + 2] = data[i * 4 + 2] * k;
    img0[i * 4 + 3] = a;
  }
  const L0: Level = { w, h, img: img0, hole: Uint8Array.from(mask, (v) => (v ? 1 : 0)), valid: new Uint8Array(0), validList: new Int32Array(0), targets: new Int32Array(0), nnf: new Int32Array(0), dist: new Float32Array(0) };
  finishLevel(L0, r);
  if (L0.validList.length === 0 || L0.targets.length === 0) return null;

  // piramida: dopóki dziura jest większa od łaty, a obraz zostaje dość duży
  const levels: Level[] = [L0];
  const minSide = 4 * (2 * r + 1);
  for (let guard = 0; guard < 10; guard++) {
    const cur = levels[levels.length - 1];
    const hb = holeBounds(cur);
    if (Math.max(hb.w, hb.h) <= 2 * r + 2) break;
    if (Math.min(cur.w, cur.h) / 2 < minSide) break;
    const nx = downLevel(cur);
    finishLevel(nx, r);
    if (nx.validList.length < 16 || nx.targets.length === 0) break;
    levels.push(nx);
  }

  // koszt do raportowania postępu
  const iterPlan = (li: number): { em: number; pm: number } => {
    const fine = li === 0;
    return { em: Math.max(1, Math.round((fine ? 3 : li === 1 ? 4 : 6) * effort)), pm: fine ? 2 : 3 };
  };
  let totalCost = 0;
  const costs = levels.map((L, li) => {
    const c = L.targets.length * iterPlan(li).em;
    totalCost += c;
    return c;
  });
  let doneCost = 0;

  const top = levels[levels.length - 1];
  if (!diffuseFill(top)) return null;
  randomInit(top, rnd);
  recomputeDist(top, r);

  for (let li = levels.length - 1; li >= 0; li--) {
    const L = levels[li];
    if (li < levels.length - 1) {
      upsample(levels[li + 1], L, r, rnd);
      recomputeDist(L, r);
    }
    const plan = iterPlan(li);
    for (let em = 0; em < plan.em; em++) {
      recomputeDist(L, r);
      for (let p = 0; p < plan.pm; p++) patchMatchPass(L, r, (em + p) % 2 === 0, rnd);
      vote(L, r);
      doneCost += costs[li] / plan.em;
      if (report(doneCost / totalCost)) return null;
    }
  }

  // wynik poziomu 0: tylko piksele dziury, z powrotem do alfy prostej
  const F = L0.img;
  for (let i = 0; i < w * h; i++) {
    if (!L0.hole[i]) continue;
    const o = i * 4;
    const a = Math.max(0, Math.min(255, F[o + 3]));
    if (a < 0.5) {
      out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
    } else {
      const k = 255 / a;
      out[o] = Math.max(0, Math.min(255, Math.round(F[o] * k)));
      out[o + 1] = Math.max(0, Math.min(255, Math.round(F[o + 1] * k)));
      out[o + 2] = Math.max(0, Math.min(255, Math.round(F[o + 2] * k)));
      out[o + 3] = Math.round(a);
    }
  }
  return out;
}
