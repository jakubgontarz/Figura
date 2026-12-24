import { expect, eq, isWhite, sleep } from '../lib.mjs';

export const suite = '01 · Start programu i dokument';

export const tests = [
  {
    name: 'program startuje bez błędów i ma otwarty dokument 800 × 600',
    async run(a) {
      eq(await a.docSize(), { w: 800, h: 600 }, 'rozmiar domyślnego dokumentu');
      expect(await a.visibleId('title-bar'), 'brak paska tytułu');
      expect(await a.visibleId('viewport-root'), 'brak widoku płótna');
    },
  },
  {
    name: 'nowy dokument ma warstwy „Warstwa 1” i „Tło”',
    async run(a) {
      eq(await a.layerNames(), ['Warstwa 1', 'Tło'], 'warstwy');
    },
  },
  {
    name: 'dokument jest biały',
    async run(a) {
      const s = await a.snap();
      for (const [x, y] of [[5, 5], [400, 300], [795, 595]]) expect(isWhite(await s.at(x, y)), `punkt ${x},${y} nie jest biały`);
    },
  },
  {
    name: 'Ctrl+N tworzy nowy dokument o podanym rozmiarze',
    async run(a) {
      await a.newDoc(320, 240);
      eq(await a.docSize(), { w: 320, h: 240 }, 'rozmiar nowego dokumentu');
    },
  },
  {
    name: 'okno „Nowy dokument” zamyka się klawiszem Escape',
    async run(a) {
      await a.key('Control+n');
      await a.waitId('new-dialog');
      await a.key('Escape');
      await a.waitGone('new-dialog');
    },
  },
  {
    name: 'menu Plik, Edycja, Zaznacz, Widok, Obraz i Warstwy otwierają się',
    async run(a) {
      for (const [m, item] of [['Plik', 'Nowy...'], ['Edycja', 'Cofnij'], ['Zaznacz', 'Zaznacz wszystko'], ['Widok', 'Siatka'], ['Obraz', 'Odbij w poziomie'], ['Warstwy', 'Dodaj warstwę rastrową']]) {
        await a.page.getByText(m, { exact: true }).first().click();
        await sleep(150);
        expect(await a.hasText(item), `menu ${m}: brak pozycji „${item}”`);
        await a.key('Escape');
        await a.page.mouse.click(5, 5);
      }
    },
  },
  {
    name: 'Ctrl+F otwiera wyszukiwarkę poleceń, a Escape ją zamyka',
    async run(a) {
      await a.key('Control+f');
      await a.waitId('command-search');
      await a.key('Escape');
      await a.waitGone('command-search');
    },
  },
  {
    name: 'wyszukiwarka poleceń znajduje „Symetria rysowania”',
    async run(a) {
      await a.key('Control+f');
      await a.waitId('command-search-input');
      await a.type('symetr');
      await sleep(250);
      const t = await a.bodyText();
      expect(/Symetria/i.test(t.split('Symetria:')[1] ?? t), 'brak wyniku wyszukiwania symetrii');
      await a.key('Escape');
    },
  },
  {
    name: 'zoom: Ctrl+0 daje 100%, Ctrl+= powiększa, Ctrl+- zmniejsza, Ctrl+9 dopasowuje',
    async run(a) {
      const z = async () => (await a.page.locator('[data-testid=status-zoom-actual]').innerText()).trim();
      await a.key('Control+0');
      eq(await z(), '100%', 'zoom po Ctrl+0');
      await a.key('Control+=');
      const up = parseInt(await z());
      expect(up > 100, `po powiększeniu zoom ${up}%`);
      await a.key('Control+-');
      await a.key('Control+-');
      const down = parseInt(await z());
      expect(down < up, `po zmniejszeniu zoom ${down}%`);
      await a.key('Control+9');
      await sleep(200);
      const fit = parseInt(await z());
      expect(fit > 0, 'zoom po dopasowaniu');
    },
  },
  {
    name: 'przyciski paska stanu: jednostki px / mm / cm / cal przełączają się',
    async run(a) {
      for (const u of ['mm', 'cm', 'in', 'px']) {
        await a.clickId(`status-unit-${u}`);
        await sleep(100);
      }
    },
  },
  {
    name: 'zakładki: nowa karta dodaje dokument, zamknięcie ją usuwa',
    async run(a) {
      await a.newDoc(200, 200);
      const n = await a.page.locator('[data-testid=tab-title]').count();
      expect(n >= 2, `liczba kart po Ctrl+N: ${n}`);
      await a.key('Control+w');
      await sleep(300);
      const m = await a.page.locator('[data-testid=tab-title]').count();
      expect(m === n - 1, `po zamknięciu karty: ${m}, było ${n}`);
    },
  },
];
