/**
 * Własne, nakładkowe suwaki przewijania (jak cienkie suwaki Firefoksa): cienkie, rozszerzają się po najechaniu i NIE zajmują
 * miejsca w układzie (zawartość paneli się nie zwęża). Natywne suwaki są ukryte w `index.css`
 * (`scrollbar-width: none`), a ten moduł dorysowuje suwaki dla wszystkich przewijanych elementów w oknach i panelach.
 *
 * Suwaki leżą w jednej warstwie `position: fixed` nad całą stroną; każdy dopasowuje się do prostokąta swojego elementu. Suwak elementu
 * zasłoniętego (np. panel pod oknem dialogowym) jest ukrywany (sprawdzenie `elementFromPoint`).
 * Element można wyłączyć: klasa `scrollbar-none` albo atrybut `data-no-overlay-scrollbar`.
 */

const CANDIDATES = '[class*="overflow"], textarea, [style*="overflow"], pre';
const MIN_THUMB = 28;
const BAR_PX = 14; // szerokość obszaru suwaka (miejsce na rozszerzony suwak)

interface Bar {
  box: HTMLDivElement;
  thumb: HTMLDivElement;
}
interface Entry {
  y: Bar | null;
  x: Bar | null;
}

const entries = new Map<HTMLElement, Entry>();
let layer: HTMLDivElement | null = null;
let raf = 0;
let scanTimer = 0;

function ensureLayer(): HTMLDivElement {
  if (layer) return layer;
  layer = document.createElement('div');
  layer.className = 'ovsb-layer';
  document.body.appendChild(layer);
  return layer;
}

function makeBar(el: HTMLElement, axis: 'x' | 'y'): Bar {
  const box = document.createElement('div');
  box.className = 'ovsb-bar ovsb-' + axis;
  const thumb = document.createElement('div');
  thumb.className = 'ovsb-thumb';
  box.appendChild(thumb);
  ensureLayer().appendChild(box);
  const prop = axis === 'y' ? 'scrollTop' : 'scrollLeft';
  const max = () => (axis === 'y' ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth);
  const trackLen = () => (axis === 'y' ? box.clientHeight : box.clientWidth);
  const thumbLen = () => (axis === 'y' ? thumb.offsetHeight : thumb.offsetWidth);

  thumb.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    thumb.setPointerCapture(e.pointerId);
    box.classList.add('ovsb-drag');
    const start = axis === 'y' ? e.clientY : e.clientX;
    const startScroll = el[prop];
    const move = (ev: PointerEvent) => {
      const free = trackLen() - thumbLen();
      if (free <= 0) return;
      const d = (axis === 'y' ? ev.clientY : ev.clientX) - start;
      el[prop] = startScroll + (d / free) * max();
    };
    const up = () => {
      box.classList.remove('ovsb-drag');
      thumb.removeEventListener('pointermove', move);
      thumb.removeEventListener('pointerup', up);
      thumb.removeEventListener('pointercancel', up);
      schedule();
    };
    thumb.addEventListener('pointermove', move);
    thumb.addEventListener('pointerup', up);
    thumb.addEventListener('pointercancel', up);
  });
  // klik w tor: przewinięcie o stronę w stronę kliknięcia
  box.addEventListener('pointerdown', (e) => {
    if (e.target !== box) return;
    e.preventDefault();
    const r = thumb.getBoundingClientRect();
    const before = axis === 'y' ? e.clientY < r.top : e.clientX < r.left;
    const page = (axis === 'y' ? el.clientHeight : el.clientWidth) * 0.9;
    el[prop] += before ? -page : page;
  });
  // kółko myszy nad suwakiem przewija element
  box.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (axis === 'y') el.scrollBy({ top: e.deltaY });
      else el.scrollBy({ left: e.deltaX || e.deltaY });
    },
    { passive: false }
  );
  return { box, thumb };
}

function dropBar(b: Bar | null): void {
  b?.box.remove();
}

interface Clip {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Widoczny prostokąt elementu: część wspólna z polami wszystkich przodków, które przycinają zawartość (overflow inne niż visible) i z oknem. */
function visibleClip(el: HTMLElement): Clip {
  const c: Clip = { l: 0, t: 0, r: window.innerWidth, b: window.innerHeight };
  for (let p = el.parentElement; p; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
    const r = p.getBoundingClientRect();
    const l = r.left + p.clientLeft;
    const t = r.top + p.clientTop;
    if (cs.overflowX !== 'visible') {
      c.l = Math.max(c.l, l);
      c.r = Math.min(c.r, l + p.clientWidth);
    }
    if (cs.overflowY !== 'visible') {
      c.t = Math.max(c.t, t);
      c.b = Math.min(c.b, t + p.clientHeight);
    }
  }
  // element z `data-scrollbar-outset`: jego suwak ma prawo wejść w margines, który przycinający przodkowie (opakowania paneli o
  // szerokości samego obszaru) odcinają, ale który nadal jest wolnym miejscem kolumny
  const n = Number(el.getAttribute('data-scrollbar-outset'));
  if (n > 0) c.r = Math.min(window.innerWidth, c.r + n);
  return c;
}

/** Suwak elementu z atrybutem `data-scrollbar-outset="N"` wysuwa się w wolny margines poza nim (maks. N px, ale nie poza widoczny obszar). */
function outsetOf(el: HTMLElement, room: number): number {
  const n = Number(el.getAttribute('data-scrollbar-outset'));
  return n > 0 ? Math.max(0, Math.min(n, room)) : 0;
}

function removeEntry(el: HTMLElement): void {
  const e = entries.get(el);
  if (!e) return;
  dropBar(e.y);
  dropBar(e.x);
  entries.delete(el);
}

function scan(): void {
  document.querySelectorAll<HTMLElement>(CANDIDATES).forEach((el) => {
    if (entries.has(el) || el.classList.contains('scrollbar-none') || el.hasAttribute('data-no-overlay-scrollbar')) return;
    entries.set(el, { y: null, x: null });
  });
}

/** Ustawia suwak osi `axis` elementu (albo go ukrywa, gdy nie ma czego przewijać). */
function place(el: HTMLElement, ent: Entry, axis: 'x' | 'y', can: boolean, other: boolean, clip: Clip): void {
  let bar = axis === 'y' ? ent.y : ent.x;
  if (!can) {
    if (bar) {
      dropBar(bar);
      if (axis === 'y') ent.y = null;
      else ent.x = null;
    }
    return;
  }
  if (!bar) {
    bar = makeBar(el, axis);
    if (axis === 'y') ent.y = bar;
    else ent.x = bar;
  }
  const r = el.getBoundingClientRect();
  const left = r.left + el.clientLeft;
  const top = r.top + el.clientTop;
  const cw = el.clientWidth;
  const ch = el.clientHeight;
  const s = bar.box.style;
  const gap = other ? BAR_PX : 0;
  let bx: number;
  let by: number;
  let bw: number;
  let bh: number;
  if (axis === 'y') {
    bx = left + cw - BAR_PX + outsetOf(el, clip.r - (left + cw));
    by = top;
    bw = BAR_PX;
    bh = Math.max(0, ch - gap);
  } else {
    bx = left;
    by = top + ch - BAR_PX + outsetOf(el, clip.b - (top + ch));
    bw = Math.max(0, cw - gap);
    bh = BAR_PX;
  }
  s.left = bx + 'px';
  s.top = by + 'px';
  s.width = bw + 'px';
  s.height = bh + 'px';
  // suwak zagnieżdżonego elementu chowa się za granicą przewijanego przodka (przycięcie do widocznego prostokąta)
  const cT = Math.max(0, clip.t - by);
  const cL = Math.max(0, clip.l - bx);
  const cR = Math.max(0, bx + bw - clip.r);
  const cB = Math.max(0, by + bh - clip.b);
  if (cT + cB >= bh || cL + cR >= bw) {
    s.display = 'none';
    return;
  }
  s.display = '';
  s.clipPath = cT || cL || cR || cB ? `inset(${cT}px ${cR}px ${cB}px ${cL}px)` : '';
  const total = axis === 'y' ? el.scrollHeight : el.scrollWidth;
  const view = axis === 'y' ? ch : cw;
  const track = Math.max(0, (axis === 'y' ? ch : cw) - gap);
  const len = Math.max(Math.min(MIN_THUMB, track), (track * view) / total);
  const range = total - view;
  const pos = range > 0 ? ((axis === 'y' ? el.scrollTop : el.scrollLeft) / range) * (track - len) : 0;
  const t = bar.thumb.style;
  if (axis === 'y') {
    t.height = len + 'px';
    t.top = pos + 'px';
  } else {
    t.width = len + 'px';
    t.left = pos + 'px';
  }
}

function update(): void {
  raf = 0;
  if (!layer && entries.size === 0) return;
  const lay = ensureLayer();
  // elementFromPoint ma widzieć stronę, a nie nasze suwaki
  lay.style.display = 'none';
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const todo: Array<() => void> = [];
  for (const [el, ent] of entries) {
    if (!el.isConnected || el.classList.contains('scrollbar-none') || el.hasAttribute('data-no-overlay-scrollbar')) {
      removeEntry(el);
      continue;
    }
    const cs = getComputedStyle(el);
    const ok = cs.display !== 'none' && cs.visibility !== 'hidden' && el.clientWidth > 0 && el.clientHeight > 0;
    const canY = ok && (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight - el.clientHeight > 1;
    const canX = ok && (cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth - el.clientWidth > 1;
    let visible = canY || canX;
    const clip = visibleClip(el);
    if (visible) {
      // element zasłonięty (np. dialog nad panelem) albo poza ekranem: bez suwaka
      const r = el.getBoundingClientRect();
      const l = Math.max(clip.l, r.left + el.clientLeft);
      const t = Math.max(clip.t, r.top + el.clientTop);
      const rr = Math.min(clip.r, r.left + el.clientLeft + el.clientWidth);
      const bb = Math.min(clip.b, r.top + el.clientTop + el.clientHeight);
      const hit = rr > l + 1 && bb > t + 1 ? document.elementFromPoint(Math.min(vw - 1, (l + rr) / 2), Math.min(vh - 1, (t + bb) / 2)) : null;
      visible = !!hit && (el === hit || el.contains(hit));
    }
    todo.push(() => {
      place(el, ent, 'y', visible && canY, visible && canX, clip);
      place(el, ent, 'x', visible && canX, visible && canY, clip);
    });
  }
  lay.style.display = '';
  for (const f of todo) f();
}

function schedule(): void {
  if (!raf) raf = requestAnimationFrame(update);
}

/** Włącza nakładkowe suwaki w całej aplikacji (wołać raz przy starcie). */
export function installOverlayScrollbars(): void {
  document.addEventListener('scroll', schedule, { capture: true, passive: true });
  window.addEventListener('resize', schedule);
  const mo = new MutationObserver(() => {
    // usunięcie / ukrycie elementu (zamknięcie okna) odświeża suwaki jeszcze przed najbliższym malowaniem, bez opóźnienia skanu
    schedule();
    if (scanTimer) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = 0;
      scan();
      schedule();
    }, 120);
  });
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  window.setInterval(() => {
    if (document.hidden) return;
    scan();
    schedule();
  }, 600);
  scan();
  schedule();
}
