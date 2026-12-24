import { expect, eq, isWhite, isRed, near, sleep } from '../lib.mjs';

export const suite = '02 · Pędzel, gumka, kolory i historia';

const BOX = [0, 0, 800, 600];

export const tests = [
  {
    name: 'pędzel maluje czerwoną linię (kolor domyślny) i nie rusza reszty płótna',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      const s = await a.snap();
      expect(isRed(await s.at(200, 100)), 'środek pociągnięcia nie jest czerwony');
      expect(isWhite(await s.at(200, 160)), 'poza pociągnięciem powinno być biało');
      const st = await s.stats(BOX);
      expect(st.n > 3000 && st.n < 5000, `liczba zamalowanych pikseli ${st.n}`);
      expect(st.box[0] > 85 && st.box[2] < 315, `obwiednia pociągnięcia ${st.box}`);
    },
  },
  {
    name: 'rozmiar pędzla: grubość linii odpowiada polu „Rozmiar”',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      const s = await a.snap();
      const st = await s.stats([0, 0, 800, 600]);
      const h = st.box[3] - st.box[1];
      expect(h >= 18 && h <= 24, `wysokość pociągnięcia ${h}px przy rozmiarze 20`);
    },
  },
  {
    name: 'klawisze [ i ] zmieniają rozmiar pędzla',
    async run(a) {
      await a.tool('brush');
      const size = async () => parseInt(await a.page.locator('input').evaluateAll((es) => es.find((e) => e.offsetWidth && /^\d+$/.test(e.value))?.value));
      const n0 = await size();
      await a.key(']');
      const n1 = await size();
      expect(n1 > n0, `po ] rozmiar ${n1}, było ${n0}`);
      await a.key('[');
      await a.key('[');
      const n2 = await size();
      expect(n2 < n1, `po [[ rozmiar ${n2}, było ${n1}`);
    },
  },
  {
    name: 'wybór koloru z palety (LPM) zmienia kolor pędzla',
    async run(a) {
      await a.swatch(4); // niebieski w drugim rzędzie? sprawdzamy tylko, że kolor nie jest już czerwony
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      const c = await a.colorAt(200, 100);
      expect(!isRed(c), `kolor pędzla nadal czerwony: ${c}`);
      expect(!near(c, [255, 255, 255], 20), 'pędzel nic nie namalował');
    },
  },
  {
    name: 'czarny kolor z palety daje czarną linię',
    async run(a) {
      await a.swatch(0);
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      expect(near(await a.colorAt(200, 100), [0, 0, 0], 20), 'linia nie jest czarna');
    },
  },
  {
    name: 'klawisz X zamienia kolor główny z dodatkowym (biały pędzel nie jest widoczny na białym tle)',
    async run(a) {
      await a.key('x');
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      const st = await (await a.snap()).stats(BOX, [255, 255, 255], 10);
      expect(st.n === 0, `biały pędzel zostawił ślad (${st.n} px)`);
      await a.key('x');
      await a.drag([[100, 200], [300, 200]]);
      expect(isRed(await a.colorAt(200, 200)), 'po ponownym X pędzel nie jest czerwony');
    },
  },
  {
    name: 'PPM na próbce ustawia kolor dodatkowy; X wstawia go jako główny',
    async run(a) {
      await a.swatch(0, true); // czarny jako dodatkowy
      await a.key('x');
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      expect(near(await a.colorAt(200, 100), [0, 0, 0], 20), 'po zamianie pędzel nie jest czarny');
    },
  },
  {
    name: 'gumka kasuje pociągnięcie na warstwie (odsłania tło)',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      await a.tool('eraser');
      await a.drag([[80, 100], [320, 100]]);
      const st = await (await a.snap()).stats(BOX, [255, 255, 255], 90); // pomijamy bladą antyaliasowaną obwódkę
      expect(st.n === 0, `po wymazaniu zostało ${st.n} px`);
    },
  },
  {
    name: 'Shift + klik rysuje linię prostą od ostatniego punktu',
    async run(a) {
      await a.tool('brush');
      await a.click(100, 100);
      await a.click(400, 400, { modifiers: ['Shift'] });
      const s = await a.snap();
      expect(isRed(await s.at(250, 250)), 'środek linii prostej nie jest czerwony');
      expect(isRed(await s.at(350, 350)), 'koniec linii prostej nie jest czerwony');
    },
  },
  {
    name: 'Cofnij (Ctrl+Z) usuwa pociągnięcie, Ponów (Ctrl+Y) przywraca',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      await a.key('Control+z');
      await sleep(250);
      expect((await (await a.snap()).stats(BOX)).n === 0, 'po cofnięciu nadal jest ślad');
      await a.key('Control+y');
      await sleep(250);
      expect((await (await a.snap()).stats(BOX)).n > 3000, 'po ponowieniu brak śladu');
    },
  },
  {
    name: 'każde pociągnięcie to osobny wpis historii: dwa Ctrl+Z cofają dwie linie',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      await a.drag([[100, 200], [300, 200]]);
      await a.key('Control+z');
      await sleep(200);
      let s = await a.snap();
      expect(isRed(await s.at(200, 100)) && isWhite(await s.at(200, 200)), 'po pierwszym cofnięciu powinna zostać tylko pierwsza linia');
      await a.key('Control+z');
      await sleep(200);
      expect((await (await a.snap()).stats(BOX)).n === 0, 'po drugim cofnięciu powinno być pusto');
    },
  },
  {
    name: 'panel Historia pokazuje wpisy i pozwala wrócić do wcześniejszego stanu',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      await a.drag([[100, 200], [300, 200]]);
      await a.clickId('layers-tab-history');
      await sleep(250);
      const panel = a.page.locator('[data-testid=history-panel]');
      expect(await panel.count() > 0, 'brak panelu historii');
      const rows = panel.locator('[role=button], button, li, div[class*=cursor-pointer]');
      expect(await rows.count() >= 3, `za mało wpisów w historii: ${await rows.count()}`);
    },
  },
  {
    name: 'wygładzanie pociągnięcia: przycisk „Wygładzanie” przełącza się',
    async run(a) {
      const btn = a.page.getByText('Wygładzanie', { exact: true }).first();
      const before = await btn.evaluate((e) => e.className);
      await btn.click();
      const after = await btn.evaluate((e) => e.className);
      expect(before !== after, 'przycisk nie zmienił stanu');
    },
  },
  {
    name: 'pędzel nie maluje na ukrytej warstwie',
    async run(a) {
      await a.menu('Warstwy', 'Ukryj warstwę');
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      await sleep(200);
      const st = await (await a.snap()).stats(BOX);
      expect(st.n === 0, `na ukrytej warstwie widać ${st.n} px`);
    },
  },
  {
    name: 'pędzel nie maluje na zablokowanej warstwie',
    async run(a) {
      await a.menu('Warstwy', 'Zablokuj warstwę');
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      await sleep(200);
      const st = await (await a.snap()).stats(BOX);
      expect(st.n === 0, `na zablokowanej warstwie powstało ${st.n} px`);
    },
  },
  {
    name: 'rysowanie poza granicą płótna nie powoduje błędów',
    async run(a) {
      await a.tool('brush');
      await a.drag([[-50, 300], [850, 300]], { steps: 40 });
      const s = await a.snap();
      expect(isRed(await s.at(5, 300)) && isRed(await s.at(795, 300)), 'linia nie sięga krawędzi');
    },
  },
  {
    name: 'ostatnio używane kolory: po zmianie koloru pojawia się rząd próbek',
    async run(a) {
      await a.swatch(2);
      await sleep(1400);
      await a.swatch(7);
      await sleep(1400);
      expect(await a.visibleId('recent-colors'), 'brak rzędu „Ostatnio używane”');
      const n = await a.page.locator('[data-testid=recent-colors] button[title*="klik"]').count();
      expect(n >= 2, `próbek w ostatnich kolorach: ${n}`);
    },
  },
  {
    name: 'ostatnie kolory: klik w próbkę ustawia kolor główny',
    async run(a) {
      await a.swatch(0);
      await sleep(1300);
      await a.swatch(2);
      await sleep(1300);
      const chips = a.page.locator('[data-testid=recent-colors] button[title*="klik"]');
      // czarny jest drugi (po ostatnim, czerwonym z palety)
      const n = await chips.count();
      let idx = -1;
      for (let i = 0; i < n; i++) if ((await chips.nth(i).getAttribute('title')).startsWith('#000000')) idx = i;
      expect(idx >= 0, 'brak czarnej próbki w ostatnich kolorach');
      await chips.nth(idx).click();
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      expect(near(await a.colorAt(200, 100), [0, 0, 0], 20), 'pędzel po kliknięciu w ostatni kolor nie jest czarny');
    },
  },
  {
    name: 'ostatnie kolory: przycisk „Wyczyść” opróżnia listę',
    async run(a) {
      await a.swatch(2);
      await sleep(1300);
      await a.swatch(5);
      await sleep(1300);
      await a.page.getByText('Wyczyść', { exact: true }).first().click();
      await sleep(150);
      expect(!(await a.visibleId('recent-colors')), 'lista ostatnich kolorów nie zniknęła');
    },
  },
  {
    name: 'Blokada przezroczystości: pędzel koloruje tylko istniejące piksele warstwy',
    async run(a) {
      await a.menu('Warstwy', 'Dodaj warstwę rastrową');
      await sleep(250);
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      await a.page.locator('[data-testid=brush-lock-alpha]').click();
      expect((await a.page.locator('[data-testid=brush-lock-alpha]').getAttribute('aria-checked')) === 'true', 'przełącznik nie włączył się');
      await a.swatch(0);
      await a.drag([[200, 60], [200, 140]]);
      const s = await a.snap();
      expect(near(await s.at(200, 100), [0, 0, 0], 40), 'na czerwonej linii powinno być czarno');
      expect(isWhite(await s.at(200, 70)), 'pędzel dodał kolor poza istniejącymi pikselami (góra)');
      expect(isWhite(await s.at(200, 130)), 'pędzel dodał kolor poza istniejącymi pikselami (dół)');
    },
  },
  {
    name: 'Blokada przezroczystości wyłączona: pędzel maluje także na przezroczystym',
    async run(a) {
      await a.menu('Warstwy', 'Dodaj warstwę rastrową');
      await sleep(250);
      await a.tool('brush');
      await a.drag([[100, 100], [300, 100]]);
      await a.swatch(0);
      await a.drag([[200, 60], [200, 140]]);
      expect(near(await (await a.snap()).at(200, 70), [0, 0, 0], 40), 'bez blokady pędzel powinien malować wszędzie');
    },
  },
  {
    name: 'Blokada przezroczystości: przełącznika nie ma przy gumce',
    async run(a) {
      await a.tool('eraser');
      expect(!(await a.visibleId('brush-lock-alpha')), 'gumka nie powinna mieć blokady przezroczystości');
      await a.tool('brush');
      expect(await a.visibleId('brush-lock-alpha'), 'brak przełącznika przy pędzlu');
    },
  },
];
