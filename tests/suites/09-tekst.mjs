import { expect, eq, isWhite, sleep } from '../lib.mjs';

export const suite = '09 · Narzędzie Tekst';

async function typeText(a, text, box = [[100, 100], [500, 220]]) {
  await a.tool('text');
  await a.drag(box);
  await sleep(300);
  await a.type(text);
  await sleep(250);
}
const ink = async (a, rect = [0, 0, 800, 600]) => {
  await a.tool('pan');
  return (await a.snap()).stats(rect, [255, 255, 255], 40);
};

export const tests = [
  {
    name: 'Tekst: wpisany napis pojawia się na płótnie',
    async run(a) {
      await typeText(a, 'HELLO');
      const st = await (await a.snap()).stats([0, 0, 800, 600], [255, 255, 255], 40);
      expect(st.n > 300, `napis niewidoczny (${st.n} px)`);
    },
  },
  {
    name: 'Tekst: Esc anuluje niezatwierdzony napis',
    async run(a) {
      await typeText(a, 'HELLO');
      await a.key('Escape');
      await sleep(400);
      const st = await ink(a);
      eq(st.n, 0, 'piksele po Esc');
    },
  },
  {
    name: 'Tekst: Ctrl+Enter zatwierdza napis',
    async run(a) {
      await typeText(a, 'HELLO');
      await a.key('Control+Enter');
      await sleep(500);
      const st = await ink(a);
      expect(st.n > 300, `napis zniknął po zatwierdzeniu (${st.n} px)`);
    },
  },
  {
    name: 'Tekst: przełączenie narzędzia zatwierdza napis',
    async run(a) {
      await typeText(a, 'HELLO');
      await a.page.locator('button[title*="Nawigacja"]').first().click();
      await sleep(500);
      const st = await (await a.snap()).stats([0, 0, 800, 600], [255, 255, 255], 40);
      expect(st.n > 300, `napis zniknął po zmianie narzędzia (${st.n} px)`);
    },
  },
  {
    name: 'Tekst: Cofnij usuwa zatwierdzony napis',
    async run(a) {
      await typeText(a, 'HELLO');
      await a.key('Control+Enter');
      await sleep(400);
      await a.key('Control+z');
      await sleep(500);
      eq((await ink(a)).n, 0, 'piksele po cofnięciu');
    },
  },
  {
    name: 'Tekst: napis jest narysowany kolorem głównym (czerwonym)',
    async run(a) {
      await typeText(a, 'HHHH');
      await a.key('Control+Enter');
      await sleep(400);
      const st = await ink(a);
      expect(st.n > 300, 'brak napisu');
      const cnt = await (await a.snap()).stats([0, 0, 800, 600], [255, 0, 0], 60);
      expect(cnt.n > 150, `za mało czerwonych pikseli (${cnt.n})`);
    },
  },
  {
    name: 'Tekst: większy rozmiar czcionki daje więcej pikseli',
    async run(a) {
      await typeText(a, 'AB');
      await a.key('Control+Enter');
      await sleep(400);
      const small = (await ink(a)).n;
      await a.key('Control+z');
      await sleep(300);
      await a.tool('text');
      const f = a.page.locator('label', { hasText: 'Rozmiar:' }).first().locator('xpath=..').locator('input').first();
      await a.setScrub(f, 120);
      await a.drag([[100, 100], [700, 400]]);
      await sleep(300);
      await a.type('AB');
      await a.key('Control+Enter');
      await sleep(400);
      const big = (await ink(a)).n;
      expect(big > small * 2, `mały ${small} px, duży ${big} px`);
    },
  },
  {
    name: 'Tekst: wiele linijek (Enter) zajmuje więcej miejsca w pionie',
    async run(a) {
      await typeText(a, 'AAA');
      await a.key('Control+Enter');
      await sleep(400);
      const h1 = (await ink(a)).box;
      await a.key('Control+z');
      await sleep(300);
      await a.tool('text');
      await a.drag([[100, 100], [500, 400]]);
      await sleep(300);
      await a.type('AAA');
      await a.key('Enter');
      await a.type('AAA');
      await a.key('Control+Enter');
      await sleep(400);
      const h2 = (await ink(a)).box;
      expect(h2[3] - h2[1] > (h1[3] - h1[1]) * 1.5, `wysokość ${h1[3] - h1[1]} → ${h2[3] - h2[1]}`);
    },
  },
  {
    name: 'Tekst: Backspace usuwa znak',
    async run(a) {
      await typeText(a, 'WWWW');
      const full = (await (await a.snap()).stats([0, 0, 800, 600], [255, 255, 255], 40)).n;
      await a.key('Backspace');
      await a.key('Backspace');
      await sleep(300);
      const less = (await (await a.snap()).stats([0, 0, 800, 600], [255, 255, 255], 40)).n;
      expect(less < full * 0.8, `po Backspace ${full} → ${less}`);
    },
  },
  {
    name: 'Tekst na warstwie wektorowej tworzy edytowalny obiekt tekstowy',
    async run(a) {
      await a.menu('Warstwy', 'Dodaj warstwę wektorową');
      await sleep(300);
      await typeText(a, 'HELLO');
      await a.key('Control+Enter');
      await sleep(500);
      const st = await ink(a);
      expect(st.n > 300, 'napis wektorowy niewidoczny');
      await a.tool('vector-select');
      await a.click(150, 140);
      await sleep(300);
      eq((await a.menuItemState('Warstwy', 'Usuń zaznaczone obiekty')).enabled, true, 'obiekt tekstowy zaznaczalny');
    },
  },
  ...[
    ['piksele', false, 'A', 1],
    ['wektory', true, 'A', 1],
    ['piksele', false, 'HELLO', 5],
    ['wektory', true, 'HELLO', 5],
  ].map(([mode, vec, txt, n]) => ({
    name: `Tekst na wierzchu warstwy (${mode}): skasowanie całej treści (${txt === 'A' ? 'Backspace' : 'Ctrl+A, Delete'}) od razu znika z płótna`,
    async run(a) {
      await a.menu('Warstwy', 'Dodaj warstwę wektorową');
      await sleep(300);
      if (vec) {
        await a.tool('shapes');
        await a.drag([[600, 400], [700, 480]]);
        await a.key('Enter');
        await sleep(300);
        await a.clickId('status-render-vectors');
        await sleep(300);
      }
      await typeText(a, txt);
      await a.key('Control+Enter');
      await sleep(500);
      // ponowna edycja tekstu (jest najwyżej w warstwie)
      await a.tool('vector-select');
      await a.dblclick(108, 120);
      await sleep(500);
      const red = async () => 560 * 380 - (await (await a.snap()).stats([0, 0, 560, 380], [255, 0, 0], 60)).n;
      const before = { n: await red() };
      expect(before.n > 50, 'tekst niewidoczny przed skasowaniem');
      if (txt === 'A') {
        await a.key('Control+End');
        await a.key('Backspace');
      }
      else {
        await a.key('Control+a');
        await a.key('Delete');
      }
      await sleep(700);
      const after = { n: await red() };
      eq(after.n, 0, 'litery zostały na płótnie po skasowaniu treści (pikseli: ' + after.n + ')');
      await a.key('Escape');
    },
  })),
];
