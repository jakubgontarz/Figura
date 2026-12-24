import { expect, eq, isWhite, isRed, near, sleep } from '../lib.mjs';

export const suite = '07 · Obraz, widok, schowek, właściwości dokumentu';

const BOX = [0, 0, 800, 600];
const FILL = ['Edycja', 'Wypełnij kolorem podstawowym'];
const field = (a, dlg, id) => a.page.locator(`[data-testid=${dlg}] [data-testid=${id}]`);

async function openDlg(a, item, id) {
  await a.menu('Obraz', item);
  await a.waitId(id);
}
async function redBlock(a, [x0, y0, x1, y1] = [100, 100, 200, 160]) {
  await a.tool('select-rect');
  await a.drag([[x0, y0], [x1, y1]]);
  await a.menu(...FILL);
  await a.key('Control+d');
}

export const tests = [
  {
    name: 'Obraz > Zmień rozmiar: szerokość 400 przy zablokowanych proporcjach daje 400 × 300',
    async run(a) {
      await openDlg(a, 'Zmień rozmiar...', 'resize-dialog');
      await a.setScrub(field(a, 'resize-dialog', 'resize-width'), 400);
      await a.clickId('resize-ok');
      await a.waitGone('resize-dialog');
      await sleep(400);
      eq(await a.docSize(), { w: 400, h: 300 }, 'rozmiar po zmianie');
    },
  },
  {
    name: 'Obraz > Zmień rozmiar w procentach: 50% daje 400 × 300',
    async run(a) {
      await openDlg(a, 'Zmień rozmiar...', 'resize-dialog');
      await a.setScrub(field(a, 'resize-dialog', 'resize-width-pct'), 50);
      await a.clickId('resize-ok');
      await a.waitGone('resize-dialog');
      await sleep(400);
      eq(await a.docSize(), { w: 400, h: 300 }, 'rozmiar po zmianie');
    },
  },
  {
    name: 'Zmiana rozmiaru skaluje zawartość (blok 100 px po zmniejszeniu o połowę ma 50 px)',
    async run(a) {
      await redBlock(a, [100, 100, 200, 200]);
      await openDlg(a, 'Zmień rozmiar...', 'resize-dialog');
      await a.setScrub(field(a, 'resize-dialog', 'resize-width-pct'), 50);
      await a.clickId('resize-ok');
      await a.waitGone('resize-dialog');
      await sleep(400);
      await a.key('Control+0');
      await a.tool('pan');
      const st = await (await a.snap()).stats([0, 0, 400, 300], [255, 255, 255], 60);
      expect(st.box && Math.abs(st.box[2] - st.box[0] - 50) <= 3, `szerokość bloku po skalowaniu ${st.box}`);
    },
  },
  {
    name: 'Cofnij po zmianie rozmiaru przywraca 800 × 600',
    async run(a) {
      await openDlg(a, 'Zmień rozmiar...', 'resize-dialog');
      await a.setScrub(field(a, 'resize-dialog', 'resize-width-pct'), 50);
      await a.clickId('resize-ok');
      await a.waitGone('resize-dialog');
      await sleep(300);
      await a.key('Control+z');
      await sleep(400);
      eq(await a.docSize(), { w: 800, h: 600 }, 'rozmiar po cofnięciu');
    },
  },
  {
    name: 'Obraz > Rozmiar płótna (względny): +200 px szerokości daje 1000 × 600',
    async run(a) {
      await openDlg(a, 'Rozmiar płótna...', 'canvas-dialog');
      await a.setScrub(field(a, 'canvas-dialog', 'canvas-width'), 1000);
      await a.clickId('canvas-ok');
      await a.waitGone('canvas-dialog');
      await sleep(400);
      eq((await a.docSize()).w, 1000, 'szerokość po zmianie płótna');
    },
  },
  {
    name: 'Rozmiar płótna: kotwica na środku przesuwa zawartość o połowę dodanej szerokości',
    async run(a) {
      await redBlock(a, [0, 0, 100, 100]);
      await openDlg(a, 'Rozmiar płótna...', 'canvas-dialog');
      await a.setScrub(field(a, 'canvas-dialog', 'canvas-width'), 1000);
      await a.clickId('canvas-anchor-11');
      await a.clickId('canvas-ok');
      await a.waitGone('canvas-dialog');
      await sleep(400);
      await a.key('Control+0');
      await a.tool('pan');
      const st = await (await a.snap()).stats([0, 0, 1000, 600], [255, 255, 255], 60);
      expect(st.box && Math.abs(st.box[0] - 100) <= 3, `lewa krawędź bloku po zmianie płótna ${st.box}`);
    },
  },
  {
    name: 'Obraz > Odbij w poziomie odbija cały obraz względem środka dokumentu',
    async run(a) {
      await redBlock(a, [100, 100, 200, 160]);
      await a.menu('Obraz', 'Odbij w poziomie');
      await sleep(400);
      await a.tool('pan');
      const s = await a.snap();
      expect(isRed(await s.at(650, 130)), 'blok powinien być po prawej');
      expect(isWhite(await s.at(150, 130)), 'dawne miejsce bloku powinno być puste');
    },
  },
  {
    name: 'Obraz > Odbij w pionie',
    async run(a) {
      await redBlock(a, [100, 100, 200, 160]);
      await a.menu('Obraz', 'Odbij w pionie');
      await sleep(400);
      await a.tool('pan');
      const s = await a.snap();
      expect(isRed(await s.at(150, 470)), 'blok powinien być na dole');
      expect(isWhite(await s.at(150, 130)), 'dawne miejsce bloku powinno być puste');
    },
  },
  {
    name: 'Obraz > Obróć w prawo zamienia wymiary na 600 × 800',
    async run(a) {
      await a.menu('Obraz', 'Obróć w prawo');
      await sleep(400);
      eq(await a.docSize(), { w: 600, h: 800 }, 'rozmiar po obrocie');
    },
  },
  {
    name: 'Obraz > Obróć w lewo zamienia wymiary na 600 × 800 i przenosi blok z lewego górnego rogu w lewy dolny',
    async run(a) {
      await redBlock(a, [0, 0, 100, 60]);
      await a.menu('Obraz', 'Obróć w lewo');
      await sleep(400);
      await a.key('Control+0');
      await a.tool('pan');
      eq(await a.docSize(), { w: 600, h: 800 }, 'rozmiar po obrocie');
      const s = await a.snap();
      expect(isRed(await s.at(30, 750)), 'blok powinien być w lewym dolnym rogu');
    },
  },
  {
    name: 'Obraz > Obróć o 180° przenosi blok z lewego górnego rogu w prawy dolny',
    async run(a) {
      await redBlock(a, [0, 0, 100, 60]);
      await a.menu('Obraz', 'Obróć o 180°');
      await sleep(400);
      await a.tool('pan');
      const s = await a.snap();
      eq(await a.docSize(), { w: 800, h: 600 }, 'rozmiar');
      expect(isRed(await s.at(750, 570)), 'blok powinien być w prawym dolnym rogu');
    },
  },
  {
    name: 'Obraz > Przytnij do przezroczystości (po usunięciu białego tła) dopasowuje dokument do zawartości',
    async run(a) {
      await a.selectLayer(1);
      await a.menu('Warstwy', 'Usuń warstwę');
      await a.selectLayer(0);
      await redBlock(a, [100, 100, 300, 200]);
      await a.menu('Obraz', 'Przytnij do przezroczystości');
      await sleep(500);
      const sz = await a.docSize();
      expect(sz && Math.abs(sz.w - 200) <= 2 && Math.abs(sz.h - 100) <= 2, `rozmiar po przycięciu ${JSON.stringify(sz)}`);
    },
  },
  {
    name: 'Obraz > Spłaszcz łączy wszystkie warstwy w jedną',
    async run(a) {
      await a.menu('Warstwy', 'Dodaj warstwę rastrową');
      await a.menu('Obraz', 'Spłaszcz');
      await sleep(300);
      eq((await a.layerNames()).length, 1, 'liczba warstw po spłaszczeniu');
    },
  },
  {
    name: 'Widok > Siatka włącza i wyłącza siatkę (widoczną od dużego powiększenia)',
    async run(a) {
      await a.menu('Widok', 'Rozmiar rzeczywisty');
      for (let i = 0; i < 12; i++) await a.menu('Widok', 'Powiększ');
      await a.tool('pan');
      const shot = async () => a.page.locator('[data-testid=viewport-root]').screenshot();
      const before = await shot();
      await a.menu('Widok', 'Siatka');
      await sleep(400);
      const on = await shot();
      expect(!before.equals(on), 'włączenie siatki nic nie zmieniło na ekranie');
      await a.menu('Widok', 'Siatka');
      await sleep(400);
      const off = await shot();
      expect(!on.equals(off), 'wyłączenie siatki nic nie zmieniło na ekranie');
    },
  },
  {
    name: 'Widok > Linijka pokazuje i chowa linijki',
    async run(a) {
      const had = await a.visibleId('ruler-top');
      await a.menu('Widok', 'Linijka');
      await sleep(250);
      const now = await a.visibleId('ruler-top');
      expect(had !== now, `linijka nie zmieniła widoczności (było ${had}, jest ${now})`);
    },
  },
  {
    name: 'Narzędzie Prowadnice: kliknięcie wstawia prowadnicę, Delete ją usuwa',
    async run(a) {
      await a.tool('pan');
      const s0 = await a.snap();
      const base = await s0.stats([395, 0, 405, 600], [255, 255, 255], 15);
      await a.page.locator('button[title*="Prowadnice"]').first().click();
      await a.click(400, 300);
      await sleep(300);
      await a.page.mouse.move(5, 5);
      const s1 = await a.snap();
      const withG = await s1.stats([395, 0, 405, 600], [255, 255, 255], 15);
      expect(withG.n > base.n + 300, `prowadnica niewidoczna (${base.n} → ${withG.n} px)`);
      await a.key('Delete');
      await sleep(300);
      const s2 = await a.snap();
      const gone = await s2.stats([395, 0, 405, 600], [255, 255, 255], 15);
      expect(gone.n <= base.n + 50, `prowadnica nie zniknęła (${gone.n} px)`);
    },
  },
  {
    name: 'Widok > Powiększ / Zmniejsz / Rozmiar rzeczywisty zmieniają zoom w pasku stanu',
    async run(a) {
      const z = async () => parseInt(await a.page.locator('[data-testid=status-zoom-actual]').innerText());
      await a.menu('Widok', 'Rozmiar rzeczywisty');
      eq(await z(), 100, 'zoom 100%');
      await a.menu('Widok', 'Powiększ');
      expect((await z()) > 100, 'powiększenie nie działa');
      await a.menu('Widok', 'Rozmiar rzeczywisty');
      await a.menu('Widok', 'Zmniejsz');
      expect((await z()) < 100, 'zmniejszenie nie działa');
      await a.menu('Widok', 'Dopasuj do okna');
      expect((await z()) > 0, 'dopasowanie do okna');
    },
  },
  {
    name: 'Widok > Dopasuj do zaznaczenia jest nieaktywne bez zaznaczenia, a aktywne z zaznaczeniem',
    async run(a) {
      eq((await a.menuItemState('Widok', 'Dopasuj do zaznaczenia')).enabled, false, 'bez zaznaczenia');
      await a.tool('select-rect');
      await a.drag([[100, 100], [200, 200]]);
      eq((await a.menuItemState('Widok', 'Dopasuj do zaznaczenia')).enabled, true, 'z zaznaczeniem');
    },
  },
  {
    name: 'Edycja > Kopiuj i Wklej do nowej warstwy rastrowej duplikują zaznaczony fragment',
    async run(a) {
      await redBlock(a, [100, 100, 200, 160]);
      await a.tool('select-rect');
      await a.drag([[90, 90], [210, 170]]);
      await a.menu('Edycja', 'Kopiuj');
      await a.menu('Edycja', 'Wklej do nowej warstwy rastrowej');
      await sleep(500);
      expect((await a.layerNames()).length === 3, `liczba warstw po wklejeniu: ${(await a.layerNames()).length}`);
    },
  },
  {
    name: 'Edycja > Wytnij usuwa zaznaczony fragment',
    async run(a) {
      await redBlock(a, [100, 100, 200, 160]);
      await a.tool('select-rect');
      await a.drag([[90, 90], [210, 170]]);
      await a.menu('Edycja', 'Wytnij');
      await sleep(300);
      await a.tool('pan');
      expect(isWhite(await (await a.snap()).at(150, 130)), 'wycięty fragment nadal widoczny');
    },
  },
  {
    name: 'Ctrl+C / Ctrl+V: skrót wklejania przywraca skopiowany fragment',
    async run(a) {
      await redBlock(a, [100, 100, 200, 160]);
      await a.tool('select-rect');
      await a.drag([[90, 90], [210, 170]]);
      await a.key('Control+c');
      await a.key('Delete');
      await sleep(250);
      await a.tool('pan');
      expect(isWhite(await (await a.snap()).at(150, 130)), 'blok powinien zniknąć po Delete');
      await a.key('Control+v');
      await sleep(600);
      await a.tool('pan');
      expect(isRed(await (await a.snap()).at(150, 130)), 'Ctrl+V nie wkleił bloku');
    },
  },
  {
    name: 'Plik > Właściwości dokumentu pokazuje wymiary i liczbę warstw',
    async run(a) {
      await a.menu('Plik', 'Właściwości dokumentu...');
      await a.waitId('docprops-dialog');
      const t = await a.page.locator('[data-testid=docprops-dialog]').innerText();
      expect(/800 × 600 px/.test(t), 'brak wymiarów 800 × 600 px');
      expect(/2 \(2 rastr\.\)/.test(t), 'brak liczby warstw');
      await a.key('Escape');
      await a.waitGone('docprops-dialog');
    },
  },
  {
    name: 'Właściwości dokumentu: zmiana DPI zmienia rozmiar wydruku, nie liczbę pikseli',
    async run(a) {
      await a.menu('Plik', 'Właściwości dokumentu...');
      await a.waitId('docprops-dialog');
      await a.setScrub(a.page.locator('[data-testid=dp-dpi]'), 200);
      await a.clickId('dp-apply');
      await sleep(250);
      const t = await a.page.locator('[data-testid=docprops-dialog]').innerText();
      expect(/800 × 600 px/.test(t), 'liczba pikseli się zmieniła');
      expect(/10\.16 × 7\.62 cm/.test(t), `rozmiar wydruku po 200 DPI: ${t.match(/Rozmiar wydruku\n([^\n]+)/)?.[1]}`);
    },
  },
  {
    name: 'Navigator pokazuje podgląd dokumentu',
    async run(a) {
      await a.page.getByText('Nawigator', { exact: true }).first().click();
      await a.waitId('navigator-panel');
      expect(await a.visibleId('navigator-box'), 'brak podglądu nawigatora');
    },
  },
  {
    name: 'Tryb Wektory: przy oddalaniu przybliżona stara klatka jest ukryta (widać płótno dokumentu), po pełnym renderze wraca',
    async run(a) {
      await a.clickId('status-render-vectors');
      await sleep(300);
      await redBlock(a, [100, 100, 300, 200]);
      await a.menu('Warstwy', 'Dodaj warstwę wektorową');
      await sleep(300);
      await a.tool('shapes');
      await a.drag([[400, 300], [500, 400]]);
      await a.key('Enter');
      await sleep(500);
      const sampler = a.page.evaluate(
        () =>
          new Promise((resolve) => {
            const cs = [...document.querySelectorAll('canvas')];
            const doc = cs.find((c) => c.width === 800 && c.height === 600);
            const tile = cs.find((c) => c.className.includes('pointer-events-none') && c.style.zIndex === '3');
            const seen = [];
            const t0 = performance.now();
            const tick = () => {
              seen.push([doc ? doc.style.visibility : 'brak', tile ? tile.style.visibility : 'brak']);
              if (performance.now() - t0 < 1500) setTimeout(tick, 10);
              else resolve(seen);
            };
            tick();
          })
      );
      await a.key('Control+-');
      const seen = await sampler;
      expect(seen.some((x) => x[1] === 'hidden' && x[0] !== 'hidden'), 'w trakcie oddalania kafelki nie były ukryte');
      const last = seen[seen.length - 1];
      expect(last[1] !== 'hidden', `po pełnym renderze kafelki powinny wrócić: ${last}`);
      await a.clickId('status-render-pixels');
    },
  },
  {
    name: 'Tryb Wektory: nowy obiekt w pierwszej edycji w zoomie jest rysowany pikselowo (podkład), nie znika, a po zoomie wraca ostry',
    async run(a) {
      await a.clickId('status-render-vectors');
      await sleep(300);
      await a.page.evaluate(() => { window.__figuraGpuCompose = false; });
      await a.menu('Warstwy', 'Dodaj warstwę wektorową');
      await sleep(300);
      await a.tool('shapes');
      await a.pickOption('Wypełnienie:', 'kolor główny');
      await a.drag([[100, 100], [200, 180]]);
      await a.key('Enter');
      await sleep(300);
      await a.drag([[300, 200], [500, 400]]);
      await sleep(400);
      // drugi obiekt jest nadal w pierwszej edycji (bez Enter)
      const sampler = a.page.evaluate(
        () =>
          new Promise((resolve) => {
            const tile = [...document.querySelectorAll('canvas')].find((c) => c.className.includes('pointer-events-none') && c.style.zIndex === '3');
            const pv = document.querySelector('[data-testid="doc-preview-canvas"]');
            const red = (cv) => {
              const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
              let n = 0;
              for (let i = 0; i < d.length; i += 4 * 97) if (d[i] > 180 && d[i + 1] < 90 && d[i + 3] > 200) n++;
              return n;
            };
            const seen = [];
            const t0 = performance.now();
            const tick = () => {
              const tileHidden = tile.style.visibility === 'hidden';
              const pvShown = pv.style.visibility !== 'hidden';
              seen.push({ tileHidden, pvShown, tileRed: !tileHidden && tile.width > 1 ? red(tile) : 0, pvRed: pvShown ? red(pv) : 0 });
              if (performance.now() - t0 < 1800) setTimeout(tick, 15);
              else resolve(seen);
            };
            tick();
          })
      );
      await a.key('Control+-');
      const seen = await sampler;
      expect(seen.some((x) => x.tileHidden && x.pvShown && x.pvRed > 0), 'nowy obiekt nie był rysowany pikselowo na podkładzie podczas zoomu');
      const bad = seen.filter((x, i) => i > 0 && x.tileRed === 0 && x.pvRed === 0);
      expect(bad.length === 0, `obiekt znikał w ${bad.length} z ${seen.length} próbek`);
      const last = seen[seen.length - 1];
      expect(!last.tileHidden && !last.pvShown && last.tileRed > 0, 'po zoomie obiekt nie wrócił do ostrego renderu na kafelkach');
      await a.key('Enter');
      await a.clickId('status-render-pixels');
    },
  },
  {
    name: 'Tab chowa i przywraca panele, pasek narzędzi i pasek opcji, ale tylko w głównym oknie',
    async run(a) {
      const vis = async () => ({
        panels: await a.page.locator('[data-testid=right-top]').isVisible(),
        tools: await a.page.locator('button[title^="Pędzel"]').first().isVisible(),
        opts: await a.page.locator('[data-testid=brush-settings-btn]').first().isVisible(),
      });
      await a.tool('brush');
      let v = await vis();
      expect(v.panels && v.tools && v.opts, 'na starcie wszystko widoczne ' + JSON.stringify(v));
      await a.key('Tab');
      await sleep(200);
      v = await vis();
      expect(!v.panels && !v.tools && !v.opts, 'Tab powinien schować paski i panele ' + JSON.stringify(v));
      await a.key('Tab');
      await sleep(200);
      v = await vis();
      expect(v.panels && v.tools && v.opts, 'Tab powinien przywrócić paski i panele ' + JSON.stringify(v));
      // przy otwartym oknie dodatkowym Tab nie chowa niczego
      await a.menu('Edycja', 'Ustawienia...');
      await a.waitId('settings-dialog');
      await a.key('Tab');
      await sleep(200);
      expect(await a.page.locator('[data-testid=right-top]').isVisible(), 'Tab w oknie dialogowym nie powinien chować paneli');
      await a.key('Escape');
    },
  },
];
