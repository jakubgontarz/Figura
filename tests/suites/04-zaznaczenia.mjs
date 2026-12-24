import { expect, isWhite, isRed, near, sleep } from '../lib.mjs';

export const suite = '04 · Zaznaczenia';

const BOX = [0, 0, 800, 600];
const FILL = ['Edycja', 'Wypełnij kolorem podstawowym'];

/** Zrzut bez nakładki zaznaczenia (mrówki): przełączamy na Nawigację i odznaczamy nie możemy, więc mierzymy tylko wypełnienie. */
async function view(a) {
  await a.tool('pan');
  await sleep(250);
  return a.snap();
}
async function fill(a) {
  await a.menu(...FILL);
  await sleep(150);
}
const inside = (st, [x0, y0, x1, y1], tol = 3) => st.box && Math.abs(st.box[0] - x0) <= tol && Math.abs(st.box[1] - y0) <= tol && Math.abs(st.box[2] - x1) <= tol && Math.abs(st.box[3] - y1) <= tol;

/** Zaznacza prostokąt (100,100)-(300,200) i rozszerza (albo zmniejsza) go przez Zaznacz > Rozszerz/zmniejsz zaznaczenie. */
async function growSelection(a, amount, shrink = false) {
  await a.tool('select-rect');
  await a.drag([[100, 100], [300, 200]]);
  await a.menu('Zaznacz', 'Rozszerz/zmniejsz zaznaczenie...');
  await a.waitId('selection-offset-dialog');
  if (shrink) await a.clickId('selo-shrink');
  const inp = a.page.locator('[data-testid=selo-amount] input').first();
  await inp.click();
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type(String(amount));
  await a.page.keyboard.press('Tab');
  await a.clickId('selo-ok');
  await a.waitGone('selection-offset-dialog');
  await sleep(400);
  await a.tool('select-rect');
}

/** Narzędzie lasso w trybie „Punkt po punkcie”. */
async function polygonLasso(a) {
  await a.tool('select-lasso');
  await a.page.getByText('Punkt po punkcie', { exact: true }).first().click();
  await sleep(150);
}

export const tests = [
  {
    name: 'zaznaczenie prostokątne + wypełnienie: czerwony prostokąt dokładnie w zaznaczeniu',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 200]]);
      await fill(a);
      const st = await (await view(a)).stats(BOX, [255, 255, 255], 60);
      expect(inside(st, [100, 100, 300, 200]), `obwiednia wypełnienia ${st.box}`);
      expect(st.n > 19000 && st.n < 20500, `pole wypełnienia ${st.n} px (oczekiwano 20000)`);
    },
  },
  {
    name: 'zaznaczenie eliptyczne + wypełnienie: środek wypełniony, narożnik pusty',
    async run(a) {
      await a.tool('select-rect'); await a.pickOption('Kształt:', 'Elipsa / Koło');
      await a.drag([[100, 100], [300, 200]]);
      await fill(a);
      const s = await view(a);
      expect(isRed(await s.at(200, 150)), 'środek elipsy nie jest wypełniony');
      expect(isWhite(await s.at(106, 106)), 'narożnik ramki nie powinien być wypełniony');
      const st = await s.stats(BOX, [255, 255, 255], 60);
      expect(st.n > 14500 && st.n < 16800, `pole elipsy ${st.n} px (oczekiwano ok. 15700)`);
    },
  },
  {
    name: 'zaznaczenie odręczne (lasso): trójkąt',
    async run(a) {
      await a.tool('select-lasso');
      await a.drag([[100, 300], [300, 300], [200, 100], [100, 300]], { steps: 6 });
      await fill(a);
      const s = await view(a);
      expect(isRed(await s.at(200, 250)), 'wnętrze trójkąta nie jest wypełnione');
      expect(isWhite(await s.at(110, 120)), 'punkt poza trójkątem jest wypełniony');
    },
  },
  {
    name: 'Ctrl+A zaznacza wszystko: wypełnienie obejmuje cały dokument',
    async run(a) {
      await a.key('Control+a');
      await fill(a);
      // rama zaznaczenia (mrówki) przykrywa skrajny piksel, więc sprawdzamy wnętrze bez 2-pikselowego marginesu
      const st = await (await view(a)).stats([2, 2, 798, 598], [255, 255, 255], 60);
      expect(st.n === 796 * 596, `wypełniono ${st.n} z ${796 * 596} px`);
    },
  },
  {
    name: 'Ctrl+D odznacza: kolejne rysowanie nie jest ograniczone',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [200, 200]]);
      await a.key('Control+d');
      await a.tool('brush');
      await a.drag([[300, 400], [500, 400]]);
      const s = await view(a);
      expect(isRed(await s.at(400, 400)), 'po odznaczeniu pędzel nie maluje');
    },
  },
  {
    name: 'Ctrl+I odwraca zaznaczenie: wypełnienie obejmuje wszystko poza prostokątem',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 200]]);
      await a.key('Control+i');
      await fill(a);
      const s = await view(a);
      expect(isWhite(await s.at(200, 150)), 'wnętrze pierwotnego zaznaczenia nie powinno być wypełnione');
      expect(isRed(await s.at(500, 400)) && isRed(await s.at(10, 10)), 'zewnętrze nie jest wypełnione');
    },
  },
  {
    name: 'pędzel maluje tylko wewnątrz zaznaczenia',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[200, 100], [400, 300]]);
      await a.tool('brush');
      await a.drag([[100, 200], [500, 200]], { steps: 20 });
      const s = await view(a);
      expect(isRed(await s.at(300, 200)), 'wewnątrz zaznaczenia brak koloru');
      expect(isWhite(await s.at(150, 200)) && isWhite(await s.at(450, 200)), 'pędzel wyszedł poza zaznaczenie');
    },
  },
  {
    name: 'gumka działa tylko wewnątrz zaznaczenia',
    async run(a) {
      await a.key('Control+a');
      await fill(a);
      await a.key('Control+d');
      await a.tool('select-rect');
      await a.drag([[200, 100], [400, 300]]);
      await a.tool('eraser');
      await a.drag([[100, 200], [500, 200]], { steps: 20 });
      const s = await view(a);
      expect(isWhite(await s.at(300, 200)), 'wewnątrz zaznaczenia gumka nic nie wymazała');
      expect(isRed(await s.at(150, 200)) && isRed(await s.at(450, 200)), 'gumka wyszła poza zaznaczenie');
    },
  },
  {
    name: 'klawisz Delete czyści zaznaczony obszar warstwy',
    async run(a) {
      await a.key('Control+a');
      await fill(a);
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 200]]);
      await a.key('Delete');
      await sleep(200);
      const s = await view(a);
      expect(isWhite(await s.at(200, 150)), 'zaznaczony obszar nie został wyczyszczony');
      expect(isRed(await s.at(400, 400)), 'wyczyszczono za dużo');
    },
  },
  {
    name: 'Ctrl dodaje do zaznaczenia (suma dwóch prostokątów)',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [200, 200]]);
      await a.drag([[300, 100], [400, 200]], { mods: ['Control'] });
      await fill(a);
      const s = await view(a);
      expect(isRed(await s.at(150, 150)) && isRed(await s.at(350, 150)), 'jedna z części sumy nie jest wypełniona');
      expect(isWhite(await s.at(250, 150)), 'przerwa między prostokątami jest wypełniona');
    },
  },
  {
    name: 'Shift przy zaznaczaniu daje kwadrat',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 180]], { mods: ['Shift'] });
      await fill(a);
      const st = await (await view(a)).stats(BOX, [255, 255, 255], 60);
      const w = st.box[2] - st.box[0], h = st.box[3] - st.box[1];
      expect(Math.abs(w - h) <= 2, `zaznaczenie ${w} × ${h} nie jest kwadratem`);
    },
  },
  {
    name: 'Ctrl+Alt zostawia część wspólną dwóch prostokątów',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 300]]);
      await a.drag([[200, 200], [400, 400]], { mods: ['Control', 'Alt'] });
      await fill(a);
      const st = await (await view(a)).stats(BOX, [255, 255, 255], 60);
      expect(inside(st, [200, 200, 300, 300], 3), `część wspólna ${st.box}`);
    },
  },
  {
    name: 'Alt odejmuje od zaznaczenia (dziura w prostokącie)',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [400, 300]]);
      await a.drag([[200, 150], [300, 250]], { mods: ['Alt'] });
      await fill(a);
      const s = await view(a);
      expect(isRed(await s.at(120, 120)), 'rama zaznaczenia nie jest wypełniona');
      expect(isWhite(await s.at(250, 200)), 'wycięta część jest wypełniona');
    },
  },
  {
    name: 'magiczna różdżka zaznacza obszar o jednolitym kolorze',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 200]]);
      await fill(a);
      await a.key('Control+d');
      await a.swatch(0); // czarny
      await a.tool('magic-wand');
      await a.click(200, 150);
      await fill(a);
      const s = await view(a);
      expect(near(await s.at(200, 150), [0, 0, 0], 30), 'wnętrze prostokąta nie zostało przemalowane na czarno');
      expect(isWhite(await s.at(500, 400)), 'poza prostokątem nie powinno być zmian');
    },
  },
  {
    name: 'magiczna różdżka kliknięta w tło zaznacza wszystko poza prostokątem',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 200]]);
      await fill(a);
      await a.key('Control+d');
      await a.swatch(0);
      await a.tool('magic-wand');
      await a.click(600, 400);
      await fill(a);
      const s = await view(a);
      expect(near(await s.at(600, 400), [0, 0, 0], 30), 'tło nie zostało zaznaczone');
      expect(isRed(await s.at(200, 150)), 'prostokąt został naruszony');
    },
  },
  {
    name: 'Zaznacz > Rozszerz/zmniejsz zaznaczenie: powiększenie o 10 px',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[200, 200], [300, 300]]);
      await a.menu('Zaznacz', 'Rozszerz/zmniejsz zaznaczenie...');
      await a.waitId('selection-offset-dialog');
      await a.setScrub(a.page.locator('[data-testid=selo-amount] input').first(), 10);
      await a.clickId('selo-ok');
      await a.waitGone('selection-offset-dialog');
      await fill(a);
      const st = await (await view(a)).stats(BOX, [255, 255, 255], 60);
      expect(inside(st, [190, 190, 310, 310], 4), `obwiednia po rozszerzeniu ${st.box}`);
    },
  },
  {
    name: 'Zaznacz > Zapisz zaznaczenie i Wczytaj zaznaczenie',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [200, 200]]);
      await a.menu('Zaznacz', 'Zapisz zaznaczenie');
      await sleep(250);
      await a.key('Control+d');
      await a.menu('Zaznacz', 'Wczytaj zaznaczenie');
      await sleep(200);
      const body = await a.bodyText();
      expect(/Zaznaczenie|Kanał|Alfa/i.test(body), 'brak pozycji zapisanego zaznaczenia w podmenu');
      await a.key('Escape');
    },
  },
  {
    name: 'Obraz > Przytnij do zaznaczenia zmienia rozmiar dokumentu',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 250]]);
      await a.menu('Obraz', 'Przytnij do zaznaczenia');
      await sleep(400);
      const sz = await a.docSize();
      expect(sz && Math.abs(sz.w - 200) <= 2 && Math.abs(sz.h - 150) <= 2, `rozmiar po przycięciu ${JSON.stringify(sz)}`);
    },
  },
  {
    name: 'Cofnij po przycięciu przywraca rozmiar 800 × 600',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 250]]);
      await a.menu('Obraz', 'Przytnij do zaznaczenia');
      await sleep(300);
      await a.key('Control+z');
      await sleep(400);
      const sz = await a.docSize();
      expect(sz && sz.w === 800 && sz.h === 600, `rozmiar po cofnięciu ${JSON.stringify(sz)}`);
    },
  },
  {
    name: 'zaznaczenie można przesunąć narzędziem „Przekształć zaznaczenie” (T)',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [200, 200]]);
      await a.tool('transform-selection');
      await a.drag([[130, 130], [330, 230]]);
      await a.key('Enter');
      await sleep(200);
      await fill(a);
      const st = await (await view(a)).stats(BOX, [255, 255, 255], 60);
      expect(st.n > 8000, `po przesunięciu wypełniono ${st.n} px`);
      expect(st.box[0] > 180, `zaznaczenie nie przesunęło się (lewa krawędź ${st.box[0]})`);
    },
  },
  {
    name: 'Escape podczas rysowania zaznaczenia nie zostawia zaznaczenia',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 200]], { hold: true });
      await a.key('Escape');
      await a.mouseUp();
      await sleep(150);
      await a.key('Control+d');
      await a.key('Control+a');
      await a.key('Control+d');
    },
  },
  {
    name: 'zaznaczenie wyprowadzone poza płótno jest przycinane do dokumentu',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[700, 500], [900, 700]]);
      await fill(a);
      const st = await (await view(a)).stats(BOX, [255, 255, 255], 60);
      expect(inside(st, [700, 500, 800, 600]), `obwiednia wypełnienia ${st.box}`);
    },
  },
  {
    name: 'Po Rozszerz zaznaczenie: tryb „dodaj” (Ctrl) dołącza nowy prostokąt do istniejącego zaznaczenia',
    async run(a) {
      await growSelection(a, 20);
      await a.drag([[400, 100], [500, 200]], { mods: ['Control'] });
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(90, 150)), 'rozszerzone zaznaczenie zniknęło po dodaniu');
      expect(isRed(await v.at(450, 150)), 'nowy prostokąt nie został dodany');
    },
  },
  {
    name: 'Po Rozszerz zaznaczenie: tryb „odejmij” (Alt) wycina dziurę, reszta zostaje',
    async run(a) {
      await growSelection(a, 20);
      await a.drag([[150, 120], [250, 180]], { mods: ['Alt'] });
      await fill(a);
      const v = await view(a);
      expect(isWhite(await v.at(200, 150)), 'dziura nie została wycięta');
      expect(isRed(await v.at(90, 150)), 'reszta zaznaczenia zniknęła po odejmowaniu');
      expect(isRed(await v.at(300, 210)), 'reszta zaznaczenia zniknęła po odejmowaniu (prawy dolny róg)');
    },
  },
  {
    name: 'Po Rozszerz zaznaczenie: tryb „część wspólna” (Ctrl+Alt) zostawia tylko przecięcie',
    async run(a) {
      await growSelection(a, 20);
      await a.drag([[200, 100], [400, 300]], { mods: ['Control', 'Alt'] });
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(250, 150)), 'brak części wspólnej');
      expect(isWhite(await v.at(100, 150)), 'poza częścią wspólną nadal jest wypełnione (lewa strona)');
      expect(isWhite(await v.at(350, 150)), 'poza częścią wspólną nadal jest wypełnione (prawa strona)');
    },
  },
  {
    name: 'Po Zmniejsz zaznaczenie: tryb „dodaj” działa tak samo jak na zwykłym zaznaczeniu',
    async run(a) {
      await growSelection(a, 20, true);
      await a.drag([[400, 100], [500, 200]], { mods: ['Control'] });
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(150, 150)), 'zmniejszone zaznaczenie zniknęło po dodaniu');
      expect(isWhite(await v.at(105, 150)), 'zaznaczenie nie zostało zmniejszone');
      expect(isRed(await v.at(450, 150)), 'nowy prostokąt nie został dodany');
    },
  },
  {
    name: 'Po Rozszerz zaznaczenie: tryb „dodaj” przy zaznaczeniu elipsą i lassem również działa',
    async run(a) {
      await growSelection(a, 10);
      await a.tool('select-rect'); await a.pickOption('Kształt:', 'Elipsa / Koło');
      await a.drag([[400, 100], [500, 200]], { mods: ['Control'] });
      await a.tool('select-lasso');
      await a.drag([[100, 300], [300, 300], [200, 400], [100, 300]], { mods: ['Control'] });
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(95, 150)), 'rozszerzone zaznaczenie zniknęło');
      expect(isRed(await v.at(450, 150)), 'elipsa nie została dodana');
      expect(isRed(await v.at(200, 330)), 'lasso nie zostało dodane');
    },
  },
  {
    name: 'lasso punkt po punkcie: Backspace cofa ostatnio kliknięty punkt',
    async run(a) {
      await polygonLasso(a);
      for (const [x, y] of [[100, 100], [300, 100], [300, 300], [100, 300]]) await a.click(x, y);
      await a.key('Backspace');
      await a.key('Enter');
      await sleep(300);
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(250, 150)), 'trójkąt A-B-C powinien być zaznaczony');
      expect(isWhite(await v.at(150, 250)), 'ostatni punkt nie został cofnięty (zaznaczony jest cały kwadrat)');
    },
  },
  {
    name: 'lasso punkt po punkcie: Backspace cofa całe pociągnięcie swobodne (od wciśnięcia do puszczenia), a nie jeden punkt',
    async run(a) {
      await polygonLasso(a);
      await a.click(100, 100);
      await a.click(300, 100);
      await a.drag([[300, 150], [330, 190], [310, 230], [330, 270], [300, 300]], { steps: 12 });
      await a.key('Backspace');
      await a.click(100, 300);
      await a.key('Enter');
      await sleep(300);
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(150, 150)), 'trójkąt A-B-D powinien być zaznaczony');
      expect(isWhite(await v.at(250, 250)), 'pociągnięcie zostało cofnięte tylko częściowo (zaznaczenie sięga w jego stronę)');
      expect(isWhite(await v.at(320, 200)), 'ślad pociągnięcia nadal należy do zaznaczenia');
    },
  },
  {
    name: 'lasso punkt po punkcie: kolejne Backspace cofają akcje po kolei aż do końca sesji',
    async run(a) {
      await polygonLasso(a);
      await a.click(100, 100);
      await a.drag([[300, 100], [330, 200], [300, 300]], { steps: 10 });
      await a.click(100, 300);
      await a.key('Backspace');
      await a.key('Backspace');
      await a.key('Backspace');
      // sesja powinna być zakończona: nowe kliknięcia zaczynają świeże lasso, niezwiązane ze starymi punktami
      for (const [x, y] of [[500, 100], [700, 100], [500, 300]]) await a.click(x, y);
      await a.key('Enter');
      await sleep(300);
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(550, 150)), 'nowy trójkąt powinien być zaznaczony');
      expect(isWhite(await v.at(150, 150)), 'stare punkty nie zostały usunięte (zaznaczenie sięga do starego obszaru)');
      expect(isWhite(await v.at(320, 200)), 'ślad starego pociągnięcia nadal należy do zaznaczenia');
    },
  },
  {
    name: 'Zaznacz > Obramowanie: pas 20 px po 10 px z każdej strony krawędzi, środek pusty',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 200]]);
      await a.menu('Zaznacz', 'Obramowanie zaznaczenia...');
      await a.waitId('selection-border-dialog');
      await a.setScrub(a.page.locator('[data-testid=selb-width] input').first(), 20);
      await a.clickId('selb-ok');
      await a.waitGone('selection-border-dialog');
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(105, 150)), 'pas wewnątrz krawędzi nie jest wypełniony');
      expect(isRed(await v.at(95, 150)), 'pas na zewnątrz krawędzi nie jest wypełniony');
      expect(isWhite(await v.at(85, 150)), 'pas jest szerszy niż 10 px na zewnątrz');
      expect(isWhite(await v.at(115, 150)), 'pas jest szerszy niż 10 px do środka');
      expect(isWhite(await v.at(200, 150)), 'środek zaznaczenia nie został wydrążony');
    },
  },
  {
    name: 'Zaznacz > Obramowanie: Ctrl+Z przywraca poprzednie zaznaczenie',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 200]]);
      await a.menu('Zaznacz', 'Obramowanie zaznaczenia...');
      await a.waitId('selection-border-dialog');
      await a.clickId('selb-ok');
      await a.waitGone('selection-border-dialog');
      await sleep(200);
      await a.key('Control+z');
      await sleep(250);
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(200, 150)), 'po cofnięciu środek zaznaczenia nie jest zaznaczony');
    },
  },
  {
    name: 'Zaznacz > Wygładź: zaokrągla narożniki, krawędzie proste i środek zostają',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 200]]);
      await a.menu('Zaznacz', 'Wygładź zaznaczenie...');
      await a.waitId('selection-smooth-dialog');
      await a.setScrub(a.page.locator('[data-testid=selsm-radius] input').first(), 20);
      await a.clickId('selsm-ok');
      await a.waitGone('selection-smooth-dialog');
      await fill(a);
      const v = await view(a);
      expect(isWhite(await v.at(102, 102)), 'narożnik nie został zaokrąglony');
      expect(isRed(await v.at(200, 150)), 'środek zniknął');
      expect(isRed(await v.at(200, 102)), 'prosta krawędź górna została naruszona');
      expect(isRed(await v.at(102, 150)), 'prosta krawędź lewa została naruszona');
    },
  },
  {
    name: 'Zaznacz > Wygładź i Obramowanie są widoczne w wyszukiwarce poleceń (Ctrl+F)',
    async run(a) {
      await a.key('Control+f');
      await sleep(250);
      await a.page.keyboard.type('Obramowanie');
      await sleep(250);
      expect(/Obramowanie zaznaczenia/.test(await a.bodyText()), 'brak polecenia w wyszukiwarce');
      await a.key('Escape');
      await a.key('Control+f');
      await sleep(250);
      await a.page.keyboard.type('Wygładź zaz');
      await sleep(250);
      expect(/Wygładź zaznaczenie/.test(await a.bodyText()), 'brak polecenia Wygładź w wyszukiwarce');
      await a.key('Escape');
    },
  },
  {
    name: 'Zaznaczenie kształtem: gwiazda – środek wypełniony, róg ramki i wcięcie między ramionami puste',
    async run(a) {
      await a.tool('select-rect');
      await a.pickOption('Kształt:', 'Gwiazda');
      await a.drag([[100, 100], [300, 300]]);
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(200, 200)), 'środek gwiazdy pusty');
      expect(isRed(await v.at(200, 112)), 'górne ramię puste');
      expect(isWhite(await v.at(104, 104)), 'róg ramki nie powinien być wypełniony');
    },
  },
  {
    name: 'Zaznaczenie kształtem: trójkąt – wierzchołek u góry, dolne rogi wypełnione, górne rogi puste',
    async run(a) {
      await a.tool('select-rect');
      await a.pickOption('Kształt:', 'Trójkąt');
      await a.drag([[100, 100], [300, 300]]);
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(200, 250)), 'środek trójkąta pusty');
      expect(isRed(await v.at(110, 292)), 'dolny lewy róg pusty');
      expect(isWhite(await v.at(110, 110)), 'górny lewy róg powinien być pusty');
      expect(isWhite(await v.at(290, 110)), 'górny prawy róg powinien być pusty');
    },
  },
  {
    name: 'Zaznaczenie kształtem: Shift daje proporcje 1:1 (koło), cofnięcie usuwa zaznaczenie kształtu',
    async run(a) {
      await a.tool('select-rect');
      await a.pickOption('Kształt:', 'Elipsa / Koło');
      await a.drag([[100, 100], [300, 180]], { mods: ['Shift'] });
      await fill(a);
      const v = await view(a);
      expect(isRed(await v.at(200, 200)), 'koło 1:1 powinno sięgać w dół poza 180');
      await a.key('Control+z');
      await a.key('Control+z');
      await sleep(200);
      const w = await view(a);
      expect(isWhite(await w.at(200, 200)), 'cofnięcie nie usunęło wypełnienia');
    },
  },
  {
    name: 'Zaznaczenie kształtem: tylko jedno narzędzie (brak „Zaznaczenie eliptyczne”) w wyszukiwarce poleceń',
    async run(a) {
      await a.key('Control+f');
      await sleep(250);
      await a.page.keyboard.type('Zaznaczenie');
      await sleep(250);
      const t = await a.bodyText();
      expect(/Zaznaczenie kształtem/.test(t), 'brak narzędzia Zaznaczenie kształtem');
      expect(!/Zaznaczenie eliptyczne/.test(t) && !/Zaznaczenie prostokątne/.test(t), 'stare narzędzia nadal widoczne');
      await a.key('Escape');
    },
  },
  {
    name: 'Warstwa wektorowa: narzędzia zaznaczenia są na pasku i działają; Ctrl+X tylko kopiuje (obiekt zostaje)',
    async run(a) {
      await a.menu('Warstwy', 'Dodaj warstwę wektorową');
      await sleep(300);
      for (const t of ['Zaznaczenie kształtem', 'Zaznaczanie odręczne', 'Magiczna różdżka', 'Zaznaczenie AI', 'Przekształć zaznaczenie']) {
        const n = await a.page.locator(`button[title^="${t}"]`).count();
        expect(n === 1, `brak przycisku „${t}” na pasku narzędzi warstwy wektorowej`);
      }
      await a.tool('shapes');
      await a.pickOption('Wypełnienie:', 'kolor główny');
      await a.drag([[100, 100], [300, 200]]);
      await a.key('Enter');
      await sleep(300);
      await a.tool('select-rect');
      await a.drag([[50, 50], [350, 250]]);
      await sleep(300);
      // zaznaczenie działa: przycisk narzędzia jest aktywny (nie zostało odrzucone na „Manipulację”)
      const active = await a.page.locator('button[title^="Zaznaczenie kształtem"]').evaluate((b) => b.className.includes('094771'));
      expect(active, 'narzędzie zaznaczenia nie jest aktywne na warstwie wektorowej');
      const before = await (await a.snap()).stats([100, 100, 300, 200], [255, 0, 0], 60);
      await a.key('Control+x');
      await sleep(400);
      const after = await (await a.snap()).stats([100, 100, 300, 200], [255, 0, 0], 60);
      expect(after.n === before.n, `Ctrl+X na zaznaczeniu pikseli nie powinno nic usuwać (przed ${before.n}, po ${after.n})`);
    },
  },
];
