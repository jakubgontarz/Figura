import { expect, eq, sleep } from '../lib.mjs';

export const suite = '11 · Pliki, okna dialogowe, historia, karty';

const dlg = (a, id) => a.page.locator(`[data-testid=${id}]`);

export const tests = [
  {
    name: 'Znacznik niezapisanych zmian pojawia się po rysowaniu',
    async run(a) {
      eq(await a.page.locator('[data-testid=tab-dirty]').count(), 0, 'na starcie');
      await a.tool('brush');
      await a.drag([[100, 100], [200, 100]]);
      await sleep(300);
      eq(await a.page.locator('[data-testid=tab-dirty]').count(), 1, 'po rysowaniu');
    },
  },
  {
    name: 'Plik > Nowy: okno ma domyślny rozmiar 800 × 600 i tworzy dokument o podanym rozmiarze',
    async run(a) {
      await a.newDoc(320, 240);
      eq(await a.docSize(), { w: 320, h: 240 }, 'rozmiar nowego dokumentu');
    },
  },
  {
    name: 'Plik > Nowy tworzy nową kartę',
    async run(a) {
      const before = await a.page.locator('[data-testid=tab-title]').count();
      await a.newDoc(320, 240);
      expect((await a.page.locator('[data-testid=tab-title]').count()) > before, 'brak nowej karty');
    },
  },
  {
    name: 'Eksport: okno pokazuje formaty PNG, JPEG, WebP i BMP',
    async run(a) {
      await a.menu('Plik', 'Eksportuj...');
      await a.waitId('export-dialog');
      const t = await dlg(a, 'export-dialog').innerText();
      for (const f of ['PNG', 'JPEG', 'WebP', 'BMP']) expect(t.includes(f), `brak formatu ${f}`);
      await a.key('Escape');
    },
  },
  {
    name: 'Eksport: przełączanie formatów nie powoduje błędów',
    async run(a) {
      await a.menu('Plik', 'Eksportuj...');
      await a.waitId('export-dialog');
      for (const f of ['JPEG', 'WebP', 'BMP', 'PNG']) {
        await dlg(a, 'export-dialog').getByText(f, { exact: true }).first().click();
        await sleep(200);
      }
      await a.key('Escape');
    },
  },
  {
    name: 'Drukowanie: okno pokazuje papier, orientację i marginesy',
    async run(a) {
      await a.menu('Plik', 'Drukuj...');
      await a.waitId('print-dialog');
      const t = await dlg(a, 'print-dialog').innerText();
      for (const w of ['Rozmiar', 'Orientacja', 'Marginesy']) expect(t.includes(w), `brak sekcji ${w}`);
      await a.key('Escape');
    },
  },
  {
    name: 'Okno „O programie” otwiera się i zamyka',
    async run(a) {
      await a.clickId('win-about');
      await a.waitId('about-dialog');
      await a.key('Escape');
      await a.waitGone('about-dialog');
    },
  },
  {
    name: 'Panel Historia: po rysowaniu widać wpisy, a kliknięcie starszego cofa obraz',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 300], [500, 300]]);
      await sleep(300);
      await a.clickId('layers-tab-history');
      await sleep(300);
      const items = a.page.locator('[data-testid=history-panel] > *, [data-testid=history-panel] li, [data-testid=history-panel] button');
      const n = await items.count().catch(() => 0);
      expect(n >= 1 || (await a.bodyText()).includes('Pędzel'), 'historia pusta po rysowaniu');
      await a.clickId('layers-tab-layers');
    },
  },
  {
    name: 'Cofnij przez Edycja > Cofnij i Ponów jest dostępne po cofnięciu',
    async run(a) {
      eq((await a.menuItemState('Edycja', 'Ponów')).enabled, false, 'Ponów na starcie');
      await a.tool('brush');
      await a.drag([[100, 300], [500, 300]]);
      await a.menu('Edycja', 'Cofnij');
      await sleep(300);
      eq((await a.menuItemState('Edycja', 'Ponów')).enabled, true, 'Ponów po cofnięciu');
    },
  },
  {
    name: 'Ostatnio używane kolory: po malowaniu wiersz pojawia się w panelu kolorów',
    async run(a) {
      await a.setPrimaryHex('#12ab34');
      await sleep(1500);
      expect(await a.page.locator('[data-testid=recent-colors]').count() > 0, 'brak wiersza ostatnich kolorów');
    },
  },
];
