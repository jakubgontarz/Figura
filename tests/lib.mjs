/**
 * Biblioteka pomocnicza testów Figury (Playwright, sterowanie programem jak użytkownik: mysz, klawiatura, menu).
 * Wyniki sprawdzamy na pikselach płótna (zrzut ekranu) i na tekstach interfejsu, a nie na wewnętrznym stanie programu,
 * dzięki czemu testy łapią to, co widzi użytkownik.
 */

export class Fail extends Error {}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export { sleep };

/** Domyślne skróty narzędzi (jak w core/ToolKeys.ts); testy mogą też wybierać narzędzie klawiszem. */
export const TOOL_KEYS = {
  'select-rect': 's', 'select-lasso': 'l', 'magic-wand': 'w', 'ai-select': 'Shift+w',
  'transform-selection': 't', 'transform-content': 'Control+t', brush: 'b', eraser: 'e', 'correction-brush': 'j',
  'color-replace': 'r', stamp: 'c', deform: 'd', patch: 'i', pipette: 'k', bucket: 'f', gradient: 'g', shapes: 'o', line: 'u',
  bezier: 'p', text: 'y', pan: 'h', zoom: 'z', 'vector-select': 'v', pen: 'n',
};

export class App {
  constructor(page, aux, errors) {
    this.page = page;
    this.aux = aux;
    this.errors = errors;
    this._snapId = 0;
  }

  static async open(browser, url, { width = 1500, height = 900 } = {}) {
    const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    // pomocnicza karta do dekodowania zrzutów powstaje PIERWSZA: aktywna karta ma pełne 60 klatek/s, a karta w tle tylko 1/s
    const aux = await ctx.newPage();
    await aux.goto('about:blank');
    const page = await ctx.newPage();
    await page.bringToFront();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`Wyjątek: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') {
        const t = m.text();
        // zasoby opcjonalne (modele AI, czcionki systemowe) nie są błędem programu
        if (/Failed to load resource|favicon|net::ERR|models\//i.test(t)) return;
        errors.push(`console.error: ${t.slice(0, 300)}`);
      }
    });
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForSelector('[data-testid=viewport-root]', { timeout: 30000 });
    await sleep(700);
    const app = new App(page, aux, errors);
    app.ctx = ctx;
    return app;
  }

  async close() {
    await this.ctx.close();
  }

  // ---------------------------------------------------------------- klawiatura / mysz

  /** Naciśnięcie kombinacji, np. 'Control+z', 'b', 'Shift+Control+z'. */
  async key(combo) {
    await this.page.keyboard.press(combo);
    await sleep(60);
  }
  async tool(id) {
    const k = TOOL_KEYS[id];
    if (!k) throw new Fail(`nieznane narzędzie ${id}`);
    await this.key(k);
  }
  async type(text) {
    await this.page.keyboard.type(text, { delay: 15 });
  }

  /** Prostokąt dokumentu na ekranie (płótno `mip-canvas`) i skala (ekran/dokument). */
  async docBox() {
    const box = await this.page.locator('[data-testid=mip-canvas]').boundingBox();
    const sz = await this.docSize();
    return { x: box.x, y: box.y, w: box.width, h: box.height, scale: sz ? box.width / sz.w : 1 };
  }
  /** Rozmiar dokumentu z paska stanu ("800 × 600 px", gdy jednostką są piksele). */
  async docSize() {
    const t = await this.page.evaluate(() => {
      const el = [...document.querySelectorAll('span')].find((e) => e.children.length === 0 && /^\d+ × \d+ px$/.test(e.textContent.trim()));
      return el ? el.textContent.trim() : '';
    });
    const m = t.match(/(\d+)\s*×\s*(\d+)/);
    return m ? { w: +m[1], h: +m[2] } : null;
  }
  /** Przelicza punkt dokumentu na punkt ekranu (przy zoomie 100% to samo co przesunięcie). */
  async S(x, y) {
    const b = await this.docBox();
    return { x: b.x + x * b.scale, y: b.y + y * b.scale };
  }
  /** Kliknięcie w punkcie dokumentu; opts: { button, modifiers: ['Shift', 'Alt', 'Control'] }. */
  async click(x, y, opts = {}) {
    const p = await this.S(x, y);
    const { modifiers = [], ...rest } = opts;
    for (const k of modifiers) await this.page.keyboard.down(k);
    await this.page.mouse.click(p.x, p.y, rest);
    for (const k of modifiers.slice().reverse()) await this.page.keyboard.up(k);
    await sleep(60);
  }
  async dblclick(x, y) {
    const p = await this.S(x, y);
    await this.page.mouse.dblclick(p.x, p.y);
    await sleep(80);
  }
  async rclick(x, y) {
    await this.click(x, y, { button: 'right' });
  }
  /** Przeciągnięcie po punktach dokumentu [[x,y],...]; mods: ['Shift', 'Alt', 'Control']. */
  async drag(points, { mods = [], steps = 8, button = 'left', hold = false } = {}) {
    const m = this.page.mouse;
    const pts = [];
    for (const [x, y] of points) pts.push(await this.S(x, y));
    for (const k of mods) await this.page.keyboard.down(k);
    await m.move(pts[0].x, pts[0].y);
    await m.down({ button });
    for (let i = 1; i < pts.length; i++) await m.move(pts[i].x, pts[i].y, { steps });
    if (!hold) await m.up({ button });
    for (const k of mods.slice().reverse()) await this.page.keyboard.up(k);
    await sleep(120);
  }
  async mouseUp() {
    await this.page.mouse.up();
    await sleep(120);
  }
  async move(x, y) {
    const p = await this.S(x, y);
    await this.page.mouse.move(p.x, p.y);
  }

  // ---------------------------------------------------------------- interfejs

  /** Kliknięcie po tekście (dokładnym). */
  async clickText(text, { nth = 0, timeout = 4000 } = {}) {
    await this.page.getByText(text, { exact: true }).nth(nth).click({ timeout });
    await sleep(80);
  }
  async hasText(text) {
    return (await this.page.getByText(text, { exact: true }).count()) > 0;
  }
  async bodyText() {
    return this.page.innerText('body');
  }
  async testid(id) {
    return this.page.locator(`[data-testid="${id}"]`);
  }
  async clickId(id) {
    await this.page.locator(`[data-testid="${id}"]`).first().click();
    await sleep(80);
  }
  async visibleId(id) {
    return (await this.page.locator(`[data-testid="${id}"]`).count()) > 0;
  }
  async waitId(id, timeout = 5000) {
    await this.page.locator(`[data-testid="${id}"]`).first().waitFor({ state: 'visible', timeout });
  }
  async waitGone(id, timeout = 5000) {
    await this.page.locator(`[data-testid="${id}"]`).first().waitFor({ state: 'detached', timeout });
  }

  /**
   * Wybór pozycji z menu: menu('Edycja', 'Symetria rysowania', 'Pionowa oś (lustro lewo–prawo)').
   * Podmenu otwierają się po najechaniu, więc pozycje pośrednie są tylko najeżdżane.
   */
  async menu(...path) {
    const top = this.page.locator('div,button,span').filter({ hasText: new RegExp(`^${esc(path[0])}$`) }).first();
    await this.page.getByText(path[0], { exact: true }).first().click();
    await sleep(120);
    for (let i = 1; i < path.length; i++) {
      const item = this.page
        .locator('button')
        .filter({ has: this.page.locator('span', { hasText: new RegExp(`^${esc(path[i])}$`) }) })
        .first();
      await item.waitFor({ state: 'visible', timeout: 4000 });
      if (i < path.length - 1) await item.hover();
      else await item.click();
      await sleep(100);
    }
    await sleep(100);
  }
  /** Czy pozycja menu jest aktywna (nie wyszarzona)? Menu zostaje zamknięte. */
  async menuItemState(...path) {
    await this.page.getByText(path[0], { exact: true }).first().click();
    await sleep(120);
    let state = null;
    for (let i = 1; i < path.length; i++) {
      const item = this.page
        .locator('button')
        .filter({ has: this.page.locator('span', { hasText: new RegExp(`^${esc(path[i])}$`) }) })
        .first();
      await item.waitFor({ state: 'visible', timeout: 4000 });
      if (i < path.length - 1) await item.hover();
      else state = { enabled: await item.isEnabled() };
    }
    await this.page.keyboard.press('Escape');
    await this.page.mouse.click(5, 5);
    await sleep(80);
    return state;
  }

  /**
   * Wpisuje wartość w pole przewijane (ScrubField: pole jest tylko do odczytu, dopóki nie wejdzie w tryb edycji –
   * robi to fokus). `locator` wskazuje element <input> pola.
   */
  async setScrub(locator, value, commit = 'Tab') {
    await locator.click();
    await sleep(60);
    await this.page.keyboard.press('Control+a');
    await this.page.keyboard.type(String(value), { delay: 10 });
    await this.page.keyboard.press(commit);
    await sleep(80);
  }

  /** Czeka, aż okno z danym testid zniknie, albo je zamyka klawiszem Escape. */
  async closeDialog(id) {
    await this.key('Escape');
    await this.waitGone(id).catch(() => {});
  }

  // ---------------------------------------------------------------- piksele płótna

  /**
   * Zrzut obszaru dokumentu (ekranowego prostokąta `mip-canvas`); zwraca obiekt z próbkowaniem w pikselach DOKUMENTU
   * (przy zoomie 100%) – kolejne wywołania `at`, `stats` czytają ten sam zrzut.
   */
  async snap() {
    // wskaźnik pędzla i podpowiedzi nie mogą wpaść do zrzutu: mysz w szarym polu roboczym obok dokumentu
    // (poza oknem widoku wskaźnik zostaje na ostatniej pozycji, więc nie wystarczy wyprowadzić myszy z okna)
    const vr = await this.page.locator('[data-testid=viewport-root]').boundingBox();
    await this.page.mouse.move(vr.x + 12, vr.y + 12);
    await sleep(150);
    const b = await this.docBox();
    const buf = await this.page.screenshot({ clip: { x: b.x, y: b.y, width: Math.round(b.w), height: Math.round(b.h) } });
    const id = ++this._snapId;
    await this.aux.evaluate(async ({ b64, id }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0);
      window.__snaps = window.__snaps || {};
      window.__snaps[id] = { c, x, d: x.getImageData(0, 0, c.width, c.height) };
    }, { b64: buf.toString('base64'), id });
    const aux = this.aux;
    return {
      id,
      scale: b.scale,
      /** kolor [r,g,b,a] w punkcie dokumentu */
      at: (x, y) => aux.evaluate(({ id, x, y, s }) => {
        const d = window.__snaps[id].d;
        const px = Math.min(d.width - 1, Math.max(0, Math.round(x * s))), py = Math.min(d.height - 1, Math.max(0, Math.round(y * s)));
        const i = (py * d.width + px) * 4;
        return [d.data[i], d.data[i + 1], d.data[i + 2], d.data[i + 3]];
      }, { id, x, y, s: b.scale }),
      /**
       * Statystyki prostokąta (x0,y0,x1,y1 w px dokumentu): liczba pikseli różniących się od `bg` o więcej niż `tol`,
       * ich obwiednia i średni kolor.
       */
      stats: (rect, bg = [255, 255, 255], tol = 24) => aux.evaluate(({ id, rect, bg, tol, s }) => {
        const d = window.__snaps[id].d;
        const [x0, y0, x1, y1] = rect.map((v) => Math.round(v * s));
        let n = 0, minX = 1e9, minY = 1e9, maxX = -1, maxY = -1, r = 0, g = 0, bl = 0;
        for (let y = Math.max(0, y0); y < Math.min(d.height, y1); y++) {
          for (let x = Math.max(0, x0); x < Math.min(d.width, x1); x++) {
            const i = (y * d.width + x) * 4;
            const dr = Math.abs(d.data[i] - bg[0]), dg = Math.abs(d.data[i + 1] - bg[1]), db = Math.abs(d.data[i + 2] - bg[2]);
            if (dr > tol || dg > tol || db > tol) {
              n++;
              if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y;
              r += d.data[i]; g += d.data[i + 1]; bl += d.data[i + 2];
            }
          }
        }
        return n ? { n, box: [minX / s, minY / s, (maxX + 1) / s, (maxY + 1) / s], avg: [Math.round(r / n), Math.round(g / n), Math.round(bl / n)] } : { n: 0, box: null, avg: null };
      }, { id, rect, bg, tol, s: b.scale }),
    };
  }
  /** Kolor jednego punktu dokumentu. */
  async colorAt(x, y) {
    const s = await this.snap();
    return s.at(x, y);
  }

  // ---------------------------------------------------------------- dokument

  /** Nowy dokument przez Plik > Nowy: wypełnia szerokość i wysokość, zatwierdza i czeka na zmianę rozmiaru. */
  async newDoc(w = 400, h = 300) {
    await this.key('Control+n');
    await this.waitId('new-dialog');
    const dlg = this.page.locator('[data-testid=new-dialog]');
    const inputs = dlg.locator('input[type=text]');
    // kolejność pól: nazwa, szerokość, wysokość, DPI
    await this.setScrub(inputs.nth(1), w);
    await this.setScrub(inputs.nth(2), h);
    await dlg.getByText('Utwórz', { exact: true }).click();
    await this.waitGone('new-dialog');
    await sleep(500);
    await this.key('Control+0');
    await sleep(300);
  }

  /** Wiersze listy warstw (od góry). */
  layerRows() {
    return this.page.locator('[class*="group/layer"]');
  }
  /** Kolor z palety próbek: index 0..31; right = kolor dodatkowy (PPM). */
  async swatch(i, right = false) {
    await this.page.locator('[data-testid=swatch-grid] > *').nth(i).click({ button: right ? 'right' : 'left' });
    await sleep(80);
  }
  /** Wybór pozycji z listy rozwijanej `Select` na pasku opcji po etykiecie (np. „Symetria:”). */
  async pickOption(label, optionText) {
    const sel = this.page.locator('label', { hasText: label }).first().locator('xpath=following-sibling::*[1]');
    await sel.click();
    await sleep(100);
    await this.page.getByText(optionText, { exact: true }).last().click();
    await sleep(100);
  }
  async layerNames() {
    const rows = this.layerRows();
    const out = [];
    for (let i = 0; i < (await rows.count()); i++) out.push((await rows.nth(i).locator('span.truncate').first().innerText()).trim());
    return out;
  }
  /** Zaznacza warstwę o danym numerze na liście (0 = najwyższa). */
  async selectLayer(i) {
    await this.layerRows().nth(i).click({ position: { x: 60, y: 10 } });
    await sleep(100);
  }
  async status() {
    return (await this.page.locator('[data-testid=status-hint]').innerText().catch(() => '')) || '';
  }

  /** Kończy test błędem, jeśli program zgłosił nieobsłużony wyjątek lub console.error. */
  assertNoErrors() {
    if (this.errors.length) throw new Fail('Błędy programu w trakcie testu: ' + this.errors.slice(0, 3).join(' || '));
  }
}

// ---------------------------------------------------------------- asercje

export const near = (c, want, tol = 30) => c.slice(0, 3).every((v, i) => Math.abs(v - want[i]) <= tol);
export const isWhite = (c, tol = 12) => near(c, [255, 255, 255], tol);
export const isRed = (c, tol = 40) => near(c, [255, 0, 0], tol);
export const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

export function expect(cond, msg) {
  if (!cond) throw new Fail(msg);
}
export function eq(a, b, msg) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Fail(`${msg}: oczekiwano ${JSON.stringify(b)}, jest ${JSON.stringify(a)}`);
}

/** Pole szesnastkowe koloru w panelu „Kolor” (np. „#FF0000”). */
App.prototype.primaryHex = async function () {
  return this.page.evaluate(() => {
    const i = [...document.querySelectorAll('input')].find((e) => e.offsetWidth && /^#[0-9A-Fa-f]{6}$/.test(e.value));
    return i ? i.value.toUpperCase() : null;
  });
};
/** Ustawia kolor główny przez pole HEX w panelu „Kolor”. */
App.prototype.setPrimaryHex = async function (hex) {
  const i = this.page.locator('input').filter({ hasNot: this.page.locator('x') });
  const handle = await this.page.evaluateHandle(() => [...document.querySelectorAll('input')].find((e) => e.offsetWidth && /^#[0-9A-Fa-f]{6}$/.test(e.value)));
  const el = handle.asElement();
  await el.click({ clickCount: 3 });
  await this.page.keyboard.type(hex.startsWith('#') ? hex : '#' + hex, { delay: 10 });
  await this.page.keyboard.press('Enter');
  await el.evaluate((e) => e.blur()); // inaczej skróty klawiszowe (np. B) trafiałyby do pola
  await sleep(150);
};
