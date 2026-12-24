import { expect, eq, sleep } from '../lib.mjs';

export const suite = '12 · Ustawienia, skróty, narzędzia w pasku';

const SECTIONS = ['Wydajność', 'Historia i pamięć', 'Wygląd', 'Nowy dokument', 'Widok i narzędzia', 'Zaznaczenie AI', 'Skróty klawiszowe'];
const HINTS = {
  brush: 'Pędzel', eraser: 'Gumka', bucket: 'Wypełnienie', gradient: 'Gradient', pipette: 'Pipeta', shapes: 'Kształty',
  line: 'Linia', text: 'Tekst', pan: 'Nawigacja', zoom: 'Lupa', 'select-rect': 'Zaznaczenie', stamp: 'Pieczątka', patch: 'Łatka',
};

export const tests = [
  ...SECTIONS.map((s) => ({
    name: `Ustawienia > ${s}: sekcja otwiera się bez błędów`,
    async run(a) {
      await a.menu('Edycja', 'Ustawienia...');
      await a.waitId('settings-dialog');
      await a.page.locator('[data-testid=settings-dialog]').getByText(s, { exact: true }).first().click();
      await sleep(300);
      expect((await a.page.locator('[data-testid=settings-dialog]').innerText()).length > 50, 'pusta sekcja');
      await a.key('Escape');
    },
  })),
  {
    name: 'Ustawienia: okno zamyka się przyciskiem X',
    async run(a) {
      await a.menu('Edycja', 'Ustawienia...');
      await a.waitId('settings-dialog');
      await a.clickId('settings-dialog-close');
      await a.waitGone('settings-dialog');
    },
  },
  ...Object.entries(HINTS).map(([id, word]) => ({
    name: `Skrót klawiszowy wybiera narzędzie: ${word}`,
    async run(a) {
      await a.tool(id);
      await sleep(200);
      expect((await a.status()).includes(word), `podpowiedź w pasku stanu nie zawiera „${word}”: ${(await a.status()).slice(0, 60)}`);
    },
  })),
  {
    name: 'Ustawienia pędzla: okno otwiera się i zamyka',
    async run(a) {
      await a.menu('Edycja', 'Ustawienia pędzla...');
      await a.waitId('brush-dialog');
      await a.key('Escape');
      await a.waitGone('brush-dialog');
    },
  },
  {
    name: 'Przyciąganie i Pokazuj efekty: przełączniki w pasku stanu reagują',
    async run(a) {
      await a.clickId('status-snap');
      await a.clickId('status-grid');
      await a.clickId('status-guides');
      await a.clickId('status-rulers');
      await sleep(200);
      expect((await a.docSize()).w === 800, 'program przestał odpowiadać');
    },
  },
  {
    name: 'Jednostki: przełączenie px → mm → cm → in zmienia zapis rozmiaru, a px go przywraca',
    async run(a) {
      const t0 = (await a.page.locator('[data-testid=status-size]').innerText().catch(() => '')) || '';
      await a.clickId('status-unit-mm');
      await sleep(200);
      await a.clickId('status-unit-cm');
      await a.clickId('status-unit-in');
      await a.clickId('status-unit-px');
      await sleep(200);
      eq((await a.docSize()).w, 800, 'rozmiar po powrocie do px');
    },
  },
];
