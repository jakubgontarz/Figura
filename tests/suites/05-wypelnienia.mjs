import { expect, eq, isWhite, isRed, near, sleep } from '../lib.mjs';

export const suite = '05 · Wypełnienie, gradient, pipeta, kolory';

const BOX = [0, 0, 800, 600];
const FILL = ['Edycja', 'Wypełnij kolorem podstawowym'];

async function redSquare(a, [x0, y0, x1, y1] = [200, 150, 400, 350]) {
  await a.tool('select-rect');
  await a.drag([[x0, y0], [x1, y1]]);
  await a.menu(...FILL);
  await a.key('Control+d');
}

export const tests = [
  {
    name: 'wiadro (F): klik na pustej warstwie wypełnia cały dokument kolorem głównym',
    async run(a) {
      await a.tool('bucket');
      await a.click(400, 300);
      await sleep(250);
      const st = await (await a.snap()).stats(BOX, [255, 255, 255], 60);
      expect(st.n > 470000, `wypełniono ${st.n} px`);
    },
  },
  {
    name: 'wiadro: wypełnia obszar na zewnątrz kwadratu, kwadrat zostaje',
    async run(a) {
      await redSquare(a);
      await a.swatch(0); // czarny
      await a.tool('bucket');
      await a.click(600, 500);
      await sleep(250);
      const s = await a.snap();
      expect(near(await s.at(700, 450), [0, 0, 0], 30), 'zewnątrze nie jest czarne'); // nie w punkcie kliknięcia: tam bywa jeszcze wskaźnik
      expect(isRed(await s.at(300, 250)), 'kwadrat został naruszony');
    },
  },
  {
    name: 'wiadro: klik wewnątrz kwadratu zmienia tylko kwadrat',
    async run(a) {
      await redSquare(a);
      await a.swatch(0);
      await a.tool('bucket');
      await a.click(300, 250);
      await sleep(250);
      const s = await a.snap();
      expect(near(await s.at(350, 300), [0, 0, 0], 30), 'kwadrat nie zmienił koloru');
      expect(isWhite(await s.at(600, 500)), 'zewnętrze zostało zmienione');
    },
  },
  {
    name: 'wiadro respektuje zaznaczenie',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 300]]);
      await a.tool('bucket');
      await a.click(200, 200);
      await sleep(250);
      const st = await (await a.snap()).stats(BOX, [255, 255, 255], 60);
      expect(st.n > 39000 && st.n < 41000, `wypełniono ${st.n} px (oczekiwano 40000)`);
    },
  },
  {
    name: 'gradient (G): przeciągnięcie daje płynne przejście z koloru głównego do dodatkowego',
    async run(a) {
      await a.tool('gradient');
      await a.drag([[100, 300], [700, 300]], { steps: 10 });
      await sleep(200);
      await a.key('Enter');
      await sleep(250);
      const s = await a.snap();
      const l = await s.at(110, 300), m = await s.at(400, 300), r = await s.at(690, 300);
      expect(isRed(l, 60), `lewy koniec ${l}`);
      expect(r[1] > 200 && r[2] > 200, `prawy koniec powinien być jasny: ${r}`);
      expect(m[1] > l[1] && m[1] < r[1] + 1, `środek ${m} nie leży pomiędzy końcami`);
    },
  },
  {
    name: 'okno „Gradient (presety i punkty)” otwiera się i zamyka',
    async run(a) {
      await a.menu('Edycja', 'Gradient (presety i punkty)...');
      await a.waitId('gradient-dialog');
      expect(await a.visibleId('gradient-preset-list'), 'brak listy presetów');
      await a.key('Escape');
      await a.waitGone('gradient-dialog');
    },
  },
  {
    name: 'pipeta (K): pobiera kolor z płótna do koloru głównego',
    async run(a) {
      await redSquare(a);
      await a.swatch(0); // główny czarny
      expect((await a.primaryHex()) === '#000000', 'kolor główny nie jest czarny');
      await a.tool('pipette');
      await a.click(300, 250);
      await sleep(250);
      expect((await a.primaryHex()) === '#FF0000', `po pipecie kolor główny ${await a.primaryHex()}`);
    },
  },
  {
    name: 'pole HEX ustawia kolor główny, pędzel maluje tym kolorem',
    async run(a) {
      await a.setPrimaryHex('#00FF00');
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      expect(near(await a.colorAt(200, 100), [0, 255, 0], 25), 'pędzel nie maluje na zielono');
    },
  },
  {
    name: 'Edycja > Wypełnij kolorem dodatkowym',
    async run(a) {
      await a.swatch(0, true); // dodatkowy czarny
      await a.key('Control+a');
      await a.menu('Edycja', 'Wypełnij kolorem dodatkowym');
      await a.tool('pan');
      await sleep(250);
      expect(near(await a.colorAt(400, 300), [0, 0, 0], 20), 'wypełnienie nie jest czarne');
    },
  },
  {
    name: 'Edycja > Wyczyść usuwa zawartość warstwy w zaznaczeniu',
    async run(a) {
      await a.key('Control+a');
      await a.menu(...FILL);
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 300]]);
      await a.menu('Edycja', 'Wyczyść');
      await a.tool('pan');
      await sleep(250);
      const s = await a.snap();
      expect(isWhite(await s.at(200, 200)), 'zaznaczony obszar nie został wyczyszczony');
      expect(isRed(await s.at(500, 400)), 'wyczyszczono więcej niż zaznaczenie');
    },
  },
  {
    name: 'krycie koloru: półprzezroczysty pędzel daje jaśniejszy kolor niż pełny',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      const full = await a.colorAt(200, 100);
      await a.key('Control+z');
      // suwak krycia w panelu Kolor: ustawiamy 50% przez pole liczbowe
      const op = a.page.locator('input').filter({ hasText: '' });
      const handle = await a.page.evaluateHandle(() => [...document.querySelectorAll('input')].find((e) => e.offsetWidth && e.value === '100%'));
      const el = handle.asElement();
      if (!el) throw new Error('brak pola krycia koloru');
      await el.click();
      await a.page.keyboard.press('Control+a');
      await a.page.keyboard.type('50');
      await a.page.keyboard.press('Tab');
      await sleep(150);
      await a.tool('brush');
      await a.drag([[100, 200], [300, 200]]);
      const half = await a.colorAt(200, 200);
      expect(half[1] > full[1] + 60, `krycie 50%: ${half}, pełne: ${full}`);
    },
  },
  {
    name: 'tryb mieszania pędzla: „Mnożenie” na białym tle nie zmienia bieli, na kolorze ciemnieje',
    async run(a) {
      await a.key('Control+a');
      await a.menu(...FILL);
      await a.key('Control+d');
      await a.swatch(0, false);
      await a.tool('brush');
      await a.pickOption('Tryb:', 'Mnożenie');
      await a.drag([[100, 100], [300, 100]]);
      const c = await a.colorAt(200, 100);
      expect(c[0] < 30 && c[1] < 30, `mnożenie czerni z czerwienią: ${c}`);
    },
  },
  {
    name: 'Alt+Backspace wypełnia zaznaczenie kolorem podstawowym',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[200, 150], [400, 350]]);
      await a.key('Alt+Backspace');
      await sleep(300);
      await a.tool('pan');
      const s = await a.snap();
      expect(isRed(await s.at(300, 250)), 'środek zaznaczenia nie jest wypełniony');
      expect(isWhite(await s.at(100, 250)), 'wypełnienie wyszło poza zaznaczenie');
    },
  },
  {
    name: 'Ctrl+Backspace wypełnia zaznaczenie kolorem dodatkowym',
    async run(a) {
      await a.setPrimaryHex('#00ff00');
      await a.key('x');
      await a.tool('select-rect');
      await a.drag([[200, 150], [400, 350]]);
      await a.key('Control+Backspace');
      await sleep(300);
      await a.tool('pan');
      const p = await (await a.snap()).at(300, 250);
      expect(p[1] > 200 && p[0] < 60, `kolor dodatkowy powinien być zielony, jest ${p}`);
    },
  },
  {
    name: 'Alt+Backspace bez zaznaczenia wypełnia całą warstwę',
    async run(a) {
      await a.selectLayer(1);
      await a.key('Alt+Backspace');
      await sleep(300);
      await a.tool('pan');
      expect(isRed(await (await a.snap()).at(650, 500)), 'warstwa nie została wypełniona');
    },
  },
  {
    name: 'Alt+Backspace można cofnąć (Ctrl+Z)',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[200, 150], [400, 350]]);
      await a.key('Alt+Backspace');
      await sleep(200);
      await a.key('Control+z');
      await sleep(300);
      await a.tool('pan');
      expect(isWhite(await (await a.snap()).at(300, 250)), 'wypełnienie nie zostało cofnięte');
    },
  },
  {
    name: 'Skróty Alt+Backspace i Ctrl+Backspace są podpowiedziane w menu Edycja i na liście skrótów w ustawieniach',
    async run(a) {
      await a.page.getByText('Edycja', { exact: true }).first().click();
      await sleep(300);
      const t = await a.bodyText();
      expect(t.includes('Alt+Backspace') && t.includes('Ctrl+Backspace'), 'brak podpowiedzi skrótów w menu');
      await a.key('Escape');
      await a.page.mouse.click(5, 5);
      await sleep(200);
      await a.menu('Edycja', 'Ustawienia...');
      await a.waitId('settings-dialog');
      await a.page.locator('[data-testid=settings-dialog]').getByText('Skróty klawiszowe', { exact: true }).first().click();
      await sleep(300);
      await a.waitId('keys-search');
      const k = await a.page.locator('[data-testid=keys-table]').innerText();
      expect(k.includes('Alt+Backspace') && k.includes('Ctrl+Backspace'), 'brak domyślnych skrótów na liście w ustawieniach');
      await a.key('Escape');
    },
  },
  {
    name: 'Ctrl+Backspace w polu tekstowym (wyszukiwarka skrótów) nie wypełnia zaznaczenia',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[200, 150], [400, 350]]);
      await a.menu('Edycja', 'Ustawienia...');
      await a.waitId('settings-dialog');
      await a.page.locator('[data-testid=settings-dialog]').getByText('Skróty klawiszowe', { exact: true }).first().click();
      await a.waitId('keys-search');
      await a.page.locator('[data-testid=keys-search]').click();
      await a.page.keyboard.type('abc def');
      await a.key('Control+Backspace');
      await sleep(200);
      eq((await a.page.locator('[data-testid=keys-search]').inputValue()).startsWith('abc'), true, 'Ctrl+Backspace nie skasowało słowa');
      await a.key('Escape');
      await a.waitGone('settings-dialog');
      await a.tool('pan');
      expect(isWhite(await (await a.snap()).at(300, 250)), 'zaznaczenie zostało wypełnione mimo pisania w polu');
    },
  },
];
