import { expect, eq, isWhite, isRed, rgb, sleep } from '../lib.mjs';

export const suite = '13 · Pozostałe narzędzia';

const px = async (a, x, y) => {
  await a.tool('pan');
  return (await a.snap()).at(x, y);
};
async function redBlock(a, r = [[100, 100], [300, 220]]) {
  await a.tool('select-rect');
  await a.drag(r);
  await a.menu('Edycja', 'Wypełnij kolorem podstawowym');
  await a.key('Control+d');
  await sleep(200);
}

/** Czeka, aż Łatka skończy liczyć (znika podpis „Łatka…” z nakładki, a piksel spełnia warunek). */
async function waitPatch(a, x, y, pred, ms = 20000) {
  const t0 = Date.now();
  let p;
  while (Date.now() - t0 < ms) {
    await sleep(300);
    p = await px(a, x, y);
    if (pred(p)) return p;
    await a.tool('patch');
  }
  return p;
}
const isBgWhite = (p) => p[0] > 235 && p[1] > 235 && p[2] > 235;
/** Zamalowuje Łatką cały blok z redBlock() (pędzel 30 px, przejścia co 25 px). */
async function patchOverBlock(a, x0 = 85, x1 = 315) {
  await a.tool('patch');
  await a.drag([[x0, 108], [x1, 108], [x1, 133], [x0, 133], [x0, 158], [x1, 158], [x1, 183], [x0, 183], [x0, 208], [x1, 208], [x1, 228], [x0, 228]]);
}

export const tests = [
  {
    name: 'Wiadro: kliknięcie w puste tło wypełnia obszar kolorem głównym',
    async run(a) {
      await a.selectLayer(1);
      await a.tool('bucket');
      await a.click(400, 300);
      await sleep(500);
      expect(isRed(await px(a, 600, 450)), 'tło niewypełnione');
    },
  },
  {
    name: 'Wiadro: wypełnienie zatrzymuje się na krawędzi narysowanego bloku',
    async run(a) {
      await redBlock(a);
      await a.tool('bucket');
      await a.setPrimaryHex('#0000ff');
      await a.click(200, 160);
      await sleep(500);
      const p = await px(a, 200, 160);
      expect(p[2] > 200 && p[0] < 60, `środek bloku ${rgb(p)}`);
      expect(isWhite(await px(a, 600, 450)), 'wypełnienie wyciekło poza blok');
    },
  },
  {
    name: 'Gradient: przeciągnięcie tworzy przejście kolorów (lewy i prawy brzeg różne)',
    async run(a) {
      await a.selectLayer(1);
      await a.tool('gradient');
      await a.drag([[50, 300], [750, 300]]);
      await a.key('Enter');
      await sleep(500);
      const l = await px(a, 60, 300), r = await px(a, 740, 300);
      expect(Math.abs(l[0] - r[0]) + Math.abs(l[1] - r[1]) + Math.abs(l[2] - r[2]) > 100, `lewy ${rgb(l)}, prawy ${rgb(r)}`);
    },
  },
  {
    name: 'Pipeta: pobiera kolor spod kursora do koloru głównego',
    async run(a) {
      await redBlock(a);
      await a.setPrimaryHex('#00ff00');
      await a.tool('pipette');
      await a.click(200, 160);
      await sleep(400);
      eq((await a.primaryHex()).toLowerCase().replace('#', ''), 'ff0000', 'kolor główny po pipecie');
    },
  },
  {
    name: 'Gumka: przeciągnięcie przez blok usuwa jego piksele',
    async run(a) {
      await redBlock(a);
      await a.tool('eraser');
      await a.drag([[90, 160], [310, 160]]);
      await sleep(300);
      expect(isWhite(await px(a, 200, 160)), 'blok nadal widoczny na linii gumki');
      expect(isRed(await px(a, 200, 110)), 'gumka zmazała za dużo');
    },
  },
  {
    name: 'Pędzel: linia ma kolor główny, a Cofnij ją usuwa',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 300], [500, 300]]);
      expect(isRed(await px(a, 300, 300)), 'brak linii pędzla');
      await a.key('Control+z');
      await sleep(400);
      expect(isWhite(await px(a, 300, 300)), 'linia po cofnięciu');
    },
  },
  {
    name: 'Różdżka: kliknięcie w blok zaznacza go, wypełnienie nie wychodzi poza blok',
    async run(a) {
      await redBlock(a);
      await a.tool('magic-wand');
      await a.click(200, 160);
      await sleep(400);
      await a.setPrimaryHex('#0000ff');
      await a.menu('Edycja', 'Wypełnij kolorem podstawowym');
      await sleep(300);
      const p = await px(a, 200, 160);
      expect(p[2] > 200, `środek bloku ${rgb(p)}`);
      expect(isWhite(await px(a, 400, 400)), 'wypełnienie poza zaznaczeniem');
    },
  },
  {
    name: 'Zaznaczenie elipsy: wypełnienie omija róg ramki',
    async run(a) {
      await a.selectLayer(1);
      await a.tool('select-rect'); await a.pickOption('Kształt:', 'Elipsa / Koło');
      await a.drag([[100, 100], [300, 300]]);
      await a.menu('Edycja', 'Wypełnij kolorem podstawowym');
      await sleep(300);
      expect(isRed(await px(a, 200, 200)), 'środek');
      expect(isWhite(await px(a, 106, 106)), 'róg ramki');
    },
  },
  {
    name: 'Lasso: zamknięty trójkąt zaznacza obszar',
    async run(a) {
      await a.selectLayer(1);
      await a.tool('select-lasso');
      await a.drag([[100, 300], [300, 300], [200, 120], [100, 300]]);
      await a.menu('Edycja', 'Wypełnij kolorem podstawowym');
      await sleep(300);
      expect(isRed(await px(a, 200, 260)), 'wnętrze trójkąta');
      expect(isWhite(await px(a, 110, 130)), 'poza trójkątem');
    },
  },
  {
    name: 'Lupa: kliknięcie powiększa widok',
    async run(a) {
      const z = async () => parseInt(await a.page.locator('[data-testid=status-zoom-actual]').innerText());
      const z0 = await z();
      await a.tool('zoom');
      await a.click(400, 300);
      await sleep(400);
      expect((await z()) > z0, `zoom ${z0} → ${await z()}`);
    },
  },
  {
    name: 'Nawigacja (Ręka): przeciągnięcie nie zmienia obrazu',
    async run(a) {
      await redBlock(a);
      await a.tool('pan');
      await a.drag([[400, 300], [450, 330]]);
      await sleep(300);
      await a.key('Control+0');
      await sleep(300);
      expect(isRed(await px(a, 200, 160)), 'zawartość zmieniona przez Rękę');
    },
  },
  {
    name: 'Przekształcenie zawartości: Ctrl+T otwiera tryb i Esc go zamyka bez zmian',
    async run(a) {
      await redBlock(a);
      await a.tool('transform-content');
      await sleep(300);
      await a.key('Escape');
      await sleep(300);
      expect(isRed(await px(a, 200, 160)), 'blok zmieniony po Esc');
    },
  },
  {
    name: 'Pieczątka klonująca: Ctrl+klik ustawia źródło, a malowanie kopiuje',
    async run(a) {
      await redBlock(a);
      await a.tool('stamp');
      await a.click(200, 160, { modifiers: ['Control'] });
      await a.drag([[500, 400], [520, 400]]);
      await sleep(400);
      expect(isRed(await px(a, 510, 400)), 'brak skopiowanego koloru');
    },
  },
  {
    name: 'Pieczątka: podgląd w trakcie pociągnięcia nie czyści obrazu (także po użyciu gumki)',
    async run(a) {
      await redBlock(a);
      await a.tool('eraser');
      await a.drag([[500, 400], [560, 400]]);
      await a.tool('stamp');
      await a.click(200, 160, { modifiers: ['Control'] });
      await a.drag([[190, 150], [230, 150]], { hold: true });
      await sleep(300);
      expect(isRed(await px(a, 200, 150)), 'podgląd pieczątki wyczyścił obraz pod pociągnięciem');
      await a.mouseUp();
      await sleep(300);
      expect(isRed(await px(a, 200, 150)), 'po puszczeniu obraz jest nieprawidłowy');
    },
  },
  {
    name: 'Zastępowanie koloru: malowanie po niebieskim bloku zmienia go na kolor główny',
    async run(a) {
      await a.setPrimaryHex('#0000ff');
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 220]]);
      await a.menu('Edycja', 'Wypełnij kolorem podstawowym');
      await a.key('Control+d');
      await a.setPrimaryHex('#ff0000');
      await a.tool('color-replace');
      await a.drag([[110, 160], [290, 160]]);
      await sleep(400);
      const p = await px(a, 200, 160);
      expect(p[0] > 150 && p[2] < 120, `kolor po zastąpieniu ${rgb(p)}`);
    },
  },
  {
    name: 'Deformacja i pędzel korekcyjny: wybór narzędzia i przeciągnięcie nie powoduje błędów',
    async run(a) {
      await redBlock(a);
      await a.tool('deform');
      await a.drag([[200, 160], [260, 200]]);
      await a.tool('correction-brush');
      await a.drag([[150, 130], [250, 130]]);
      await sleep(300);
      eq((await a.layerNames()).length >= 2, true, 'warstwy');
    },
  },
  {
    name: 'Łatka (I): zamalowanie bloku usuwa go z warstwy, a Cofnij go przywraca',
    async run(a) {
      await redBlock(a);
      await patchOverBlock(a);
      const p = await waitPatch(a, 200, 160, isBgWhite);
      expect(isBgWhite(p), `blok nadal widoczny po wypełnieniu: ${rgb(p)}`);
      expect(isBgWhite(await px(a, 120, 120)), 'róg bloku nie został wypełniony');
      await a.key('Control+z');
      await sleep(500);
      expect(isRed(await px(a, 200, 160)), 'Cofnij nie przywróciło bloku');
    },
  },
  {
    name: 'Łatka: wypełnienie dziury w gradiencie kontynuuje tło (brak koloru usuwanego obiektu)',
    async run(a) {
      await a.selectLayer(1);
      await a.tool('gradient');
      await a.drag([[50, 300], [750, 300]]);
      await a.key('Enter');
      await sleep(500);
      await a.tool('select-rect');
      await a.drag([[350, 250], [450, 350]]);
      await a.setPrimaryHex('#00ff00');
      await a.menu('Edycja', 'Wypełnij kolorem podstawowym');
      await a.key('Control+d');
      await sleep(300);
      expect((await px(a, 400, 300))[1] > 200, 'zielony blok nie powstał');
      await a.tool('patch');
      await a.drag([[340, 255], [460, 255], [460, 285], [340, 285], [340, 315], [460, 315], [460, 345], [340, 345]]);
      const p = await waitPatch(a, 400, 300, (q) => q[0] > 200 && q[1] < 200); // nakładka postępu (pomarańczowa) nie spełnia warunku
      const l = await px(a, 330, 300), r = await px(a, 470, 300);
      const lo = Math.min(l[0], r[0]) - 40, hi = Math.max(l[0], r[0]) + 40;
      expect(p[0] >= lo && p[0] <= hi && !(p[1] > 200 && p[0] < 60), `środek ${rgb(p)}, otoczenie ${rgb(l)} / ${rgb(r)}`);
    },
  },
  {
    name: 'Łatka: respektuje zaznaczenie (poza zaznaczeniem piksele zostają)',
    async run(a) {
      await redBlock(a);
      await a.tool('select-rect');
      await a.drag([[90, 90], [200, 240]]);
      await patchOverBlock(a);
      const l = await waitPatch(a, 150, 160, isBgWhite);
      expect(isBgWhite(l), `lewa część w zaznaczeniu nadal czerwona: ${rgb(l)}`);
      await sleep(500);
      expect(isRed(await px(a, 280, 160)), 'prawa część poza zaznaczeniem została zmieniona');
    },
  },
  {
    name: 'Łatka: na zablokowanej warstwie nic nie zmienia',
    async run(a) {
      await redBlock(a);
      await a.menu('Warstwy', 'Zablokuj warstwę');
      await patchOverBlock(a);
      await sleep(1500);
      expect(isRed(await px(a, 200, 160)), 'Łatka zmieniła zablokowaną warstwę');
    },
  },
  {
    name: 'Łatka: Esc w trakcie liczenia nie zmienia obrazu i nie powoduje błędów',
    async run(a) {
      await redBlock(a);
      await a.tool('patch');
      await a.drag([[85, 108], [315, 108], [315, 228], [85, 228]], { hold: true });
      await a.key('Escape');
      await a.mouseUp();
      await sleep(1200);
      expect(isRed(await px(a, 200, 160)), 'blok zniknął mimo anulowania');
    },
  },
  {
    name: 'Łatka: kliknięcie bez przeciągania i pociągnięcie poza płótnem nie powodują błędów',
    async run(a) {
      await redBlock(a);
      await a.tool('patch');
      await a.click(500, 400);
      await a.drag([[-40, 300], [30, 300]]);
      await sleep(1500);
      expect(isRed(await px(a, 200, 160)), 'blok zmieniony');
    },
  },
  {
    name: 'Zaznaczenie AI / transformacja zaznaczenia: wybór narzędzia nie powoduje błędów',
    async run(a) {
      await a.tool('transform-selection');
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 200]]);
      await a.tool('transform-selection');
      await sleep(300);
      await a.key('Escape');
      eq((await a.layerNames()).length, 2, 'warstwy');
    },
  },
];
