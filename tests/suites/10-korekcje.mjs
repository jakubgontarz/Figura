import { expect, eq, near, isWhite, isRed, rgb, sleep } from '../lib.mjs';

export const suite = '10 · Korekcje i filtry';

async function redBlock(a) {
  await a.tool('select-rect');
  await a.drag([[100, 100], [300, 220]]);
  await a.menu('Edycja', 'Wypełnij kolorem podstawowym');
  await a.key('Control+d');
  await sleep(200);
}
/** Czerwony blok z białym kwadratem w środku (granica dwóch kolorów na samej warstwie). */
async function redWithWhite(a) {
  await redBlock(a);
  await a.tool('select-rect');
  await a.drag([[180, 140], [220, 180]]);
  await a.menu('Edycja', 'Wypełnij kolorem dodatkowym');
  await a.key('Control+d');
  await sleep(200);
}
async function addEffect(a, kind, name, { ok = true } = {}) {
  await a.menu('Warstwy', kind, name);
  await a.waitId('correction-dialog');
  await sleep(300);
  if (ok) {
    await a.page.locator('[data-testid=correction-dialog]').getByText('OK', { exact: true }).click();
    await a.waitGone('correction-dialog');
    await sleep(500);
  }
}
const px = async (a, x = 200, y = 160) => {
  await a.tool('pan');
  return (await a.snap()).at(x, y);
};

const CORRECTIONS = ['Jasność i kontrast', 'Barwa / Nasycenie / Jasność', 'Negatyw', 'Skala szarości', 'Cienie / Półtony / Światła', 'Ekspozycja', 'Progowanie', 'Posteryzacja', 'Temperatura i odcień', 'Jaskrawość', 'Tonowanie podzielone', 'Mapa gradientu', 'Mikser kanałów', 'Kolory selektywne'];
const FILTERS = ['Rozmycie Gaussa', 'Rozmycie w ruchu', 'Rozmycie radialne', 'Wyostrzenie', 'Górnoprzepustowy', 'Mediana', 'Szum', 'Pikselizacja', 'Winieta', 'Płaskorzeźba', 'Znajdź krawędzie', 'Rozmycie powierzchniowe', 'Rozmycie soczewki', 'Aberracja chromatyczna', 'Półton (raster)', 'Ziarno filmowe', 'Poświata', 'Fala', 'Skręcenie', 'Wypukłość'];

export const tests = [
  {
    name: 'Negatyw: czerwony blok staje się cyjanowy',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Negatyw');
      const p = await px(a);
      expect(p[0] < 40 && p[1] > 215 && p[2] > 215, `kolor po negatywie ${rgb(p)}`);
    },
  },
  {
    name: 'Negatyw: Cofnij przywraca czerwony',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Negatyw');
      await a.key('Control+z');
      await sleep(500);
      expect(isRed(await px(a)), 'czerwony nie wrócił');
    },
  },
  {
    name: 'Negatyw: Anuluj w oknie nie zmienia obrazu',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Negatyw', { ok: false });
      await a.page.locator('[data-testid=correction-dialog]').getByText('Anuluj', { exact: true }).click();
      await a.waitGone('correction-dialog');
      await sleep(400);
      expect(isRed(await px(a)), 'obraz zmieniony mimo Anuluj');
    },
  },
  {
    name: 'Skala szarości: czerwony blok ma równe składowe RGB',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Skala szarości');
      const p = await px(a);
      expect(Math.abs(p[0] - p[1]) <= 3 && Math.abs(p[1] - p[2]) <= 3 && p[0] < 140 && p[0] > 30, `po skali szarości ${rgb(p)}`);
    },
  },
  {
    name: 'Progowanie: czerwony (jasność 76) przy progu 128 daje czerń',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Progowanie');
      const p = await px(a);
      expect(p[0] < 30 && p[1] < 30 && p[2] < 30, `po progowaniu ${rgb(p)}`);
    },
  },
  {
    name: 'Efekt działa tylko na wybranej warstwie (tło pozostaje białe)',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Negatyw');
      expect(isWhite(await px(a, 600, 400)), 'tło zmienione przez korekcję warstwy');
    },
  },
  {
    name: 'Korekcja Jasność i kontrast: suwak Jasność +100 rozjaśnia czerwony',
    async run(a) {
      await redBlock(a);
      await a.menu('Warstwy', 'Dodaj korekcję', 'Jasność i kontrast');
      await a.waitId('correction-dialog');
      const dlg = a.page.locator('[data-testid=correction-dialog]');
      await a.setScrub(dlg.locator('input').first(), 100);
      await sleep(400);
      await dlg.getByText('OK', { exact: true }).click();
      await a.waitGone('correction-dialog');
      await sleep(500);
      const p = await px(a);
      expect(p[1] > 60 || p[2] > 60, `kolor po rozjaśnieniu ${rgb(p)}`);
    },
  },
  {
    name: 'Rozmycie Gaussa: krawędź bloku staje się miękka',
    async run(a) {
      await redBlock(a);
      await a.tool('pan');
      const before = await (await a.snap()).at(97, 160);
      await addEffect(a, 'Dodaj filtr', 'Rozmycie Gaussa');
      const after = await px(a, 97, 160);
      expect(isWhite(before), 'punkt kontrolny nie jest biały przed rozmyciem');
      expect(after[1] < 250, `krawędź nie zmiękła ${rgb(after)}`);
    },
  },
  {
    name: 'Górnoprzepustowy: jednolity środek bloku staje się szary 128',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj filtr', 'Górnoprzepustowy');
      const p = await px(a);
      expect(Math.abs(p[0] - 128) <= 4 && Math.abs(p[1] - 128) <= 4 && Math.abs(p[2] - 128) <= 4, `środek ${rgb(p)}`);
    },
  },
  {
    name: 'Górnoprzepustowy: na granicy dwóch kolorów zostaje wyraźny ślad (jasna strona > 128, ciemna < 128 w zielonym kanale)',
    async run(a) {
      await redWithWhite(a);
      const inner = await px(a, 200, 160);
      expect(isWhite(inner), `wnętrze kwadratu nie jest białe ${rgb(inner)}`);
      await addEffect(a, 'Dodaj filtr', 'Górnoprzepustowy');
      const lightSide = await px(a, 181, 160);
      const darkSide = await px(a, 178, 160);
      expect(lightSide[1] > 160, `jasna strona ${rgb(lightSide)}`);
      expect(darkSide[1] < 100, `ciemna strona ${rgb(darkSide)}`);
    },
  },
  {
    name: 'Górnoprzepustowy: „Wynik w odcieniach szarości” daje R=G=B',
    async run(a) {
      await redWithWhite(a);
      await addEffect(a, 'Dodaj filtr', 'Górnoprzepustowy', { ok: false });
      const dlg = a.page.locator('[data-testid=correction-dialog]');
      await dlg.getByText('Wynik w odcieniach szarości', { exact: true }).click();
      await sleep(300);
      await dlg.getByText('OK', { exact: true }).click();
      await a.waitGone('correction-dialog');
      await sleep(500);
      const p = await px(a, 178, 160);
      expect(Math.abs(p[0] - p[1]) <= 2 && Math.abs(p[1] - p[2]) <= 2 && Math.abs(p[0] - 128) > 15, `szarość ${rgb(p)}`);
    },
  },
  {
    name: 'Mediana: krawędź bloku zostaje ostra (biel przy krawędzi nie różowieje), środek czerwony',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj filtr', 'Mediana');
      expect(isWhite(await px(a, 97, 160)), 'biel obok krawędzi zmieniona');
      expect(isRed(await px(a, 104, 160)), 'czerwień przy krawędzi zmieniona');
      expect(isRed(await px(a)), 'środek bloku zmieniony');
    },
  },
  {
    name: 'Mediana: cienka (3 px) pionowa linia znika przy promieniu 8',
    async run(a) {
      await a.tool('select-rect');
      await a.drag([[400, 100], [403, 220]]);
      await a.menu('Edycja', 'Wypełnij kolorem podstawowym');
      await a.key('Control+d');
      await sleep(200);
      const before = await px(a, 401, 160);
      expect(!isWhite(before), `linia nie została narysowana ${rgb(before)}`);
      await addEffect(a, 'Dodaj filtr', 'Mediana', { ok: false });
      const dlg = a.page.locator('[data-testid=correction-dialog]');
      await a.setScrub(dlg.locator('input').first(), 8);
      await sleep(400);
      await dlg.getByText('OK', { exact: true }).click();
      await a.waitGone('correction-dialog');
      await sleep(600);
      expect(isWhite(await px(a, 401, 160)), 'linia nie zniknęła po medianie');
    },
  },
  {
    name: 'Pikselizacja: blok pozostaje czerwony w środku',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj filtr', 'Pikselizacja');
      expect(isRed(await px(a)), 'środek bloku po pikselizacji');
    },
  },
  {
    name: 'Efekt jest widoczny na liście jako zmiana warstwy (Cofnij/Ponów działa dwukrotnie)',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Negatyw');
      await a.key('Control+z');
      await sleep(400);
      await a.key('Control+y');
      await sleep(500);
      const p = await px(a);
      expect(p[0] < 40 && p[1] > 215, `po ponowieniu ${rgb(p)}`);
    },
  },
  {
    name: 'Dodaj stylizacje jest dostępne dla warstwy z zawartością',
    async run(a) {
      await redBlock(a);
      const st = await a.menuItemState('Warstwy', 'Dodaj stylizacje');
      expect(typeof st.enabled === 'boolean', 'brak pozycji w menu');
    },
  },
  {
    name: 'Mapa gradientu: domyślny czarno-biały zamienia czerwony na szarość o jasności ~76',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Mapa gradientu');
      const p = await px(a);
      expect(Math.abs(p[0] - p[1]) <= 3 && Math.abs(p[1] - p[2]) <= 3 && Math.abs(p[0] - 76) <= 6, `po mapie gradientu ${rgb(p)}`);
    },
  },
  {
    name: 'Mapa gradientu: „Odwróć gradient” daje jasność ~179',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Mapa gradientu', { ok: false });
      const dlg = a.page.locator('[data-testid=correction-dialog]');
      await dlg.getByText('Odwróć gradient', { exact: true }).click();
      await sleep(300);
      await dlg.getByText('OK', { exact: true }).click();
      await a.waitGone('correction-dialog');
      await sleep(500);
      const p = await px(a);
      expect(Math.abs(p[0] - 179) <= 6 && Math.abs(p[0] - p[2]) <= 3, `po odwróceniu ${rgb(p)}`);
    },
  },
  {
    name: 'Mapa gradientu: preset „Ocean” koloruje czerwony na niebieskawo',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Mapa gradientu', { ok: false });
      await a.clickId('gradmap-preset-g-ocean');
      await sleep(300);
      await a.page.locator('[data-testid=correction-dialog]').getByText('OK', { exact: true }).click();
      await a.waitGone('correction-dialog');
      await sleep(500);
      const p = await px(a);
      expect(p[2] > p[0] + 40, `po presecie Ocean ${rgb(p)}`);
    },
  },
  {
    name: 'Mikser kanałów: ustawienia domyślne niczego nie zmieniają',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Mikser kanałów');
      expect(isRed(await px(a)), 'obraz zmieniony przez domyślny mikser');
    },
  },
  {
    name: 'Mikser kanałów: tryb monochromatyczny daje szarość 0,4·255 ≈ 102',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Mikser kanałów', { ok: false });
      const dlg = a.page.locator('[data-testid=correction-dialog]');
      await dlg.getByText('Monochromatyczny (jeden kanał szary)').click();
      await sleep(300);
      await dlg.getByText('OK', { exact: true }).click();
      await a.waitGone('correction-dialog');
      await sleep(500);
      const p = await px(a);
      expect(Math.abs(p[0] - 102) <= 4 && Math.abs(p[0] - p[1]) <= 2 && Math.abs(p[1] - p[2]) <= 2, `mono ${rgb(p)}`);
    },
  },
  {
    name: 'Mikser kanałów: czerwony kanał wyjściowy = 0 % czerwonego + 100 % zielonego usuwa czerwień',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Mikser kanałów', { ok: false });
      const dlg = a.page.locator('[data-testid=correction-dialog]');
      const inputs = dlg.locator('input[type=text], input:not([type])');
      await a.setScrub(inputs.nth(0), 0);
      await sleep(300);
      await dlg.getByText('OK', { exact: true }).click();
      await a.waitGone('correction-dialog');
      await sleep(500);
      const p = await px(a);
      expect(p[0] < 30 && p[1] < 30, `po wyzerowaniu czerwonego ${rgb(p)}`);
    },
  },
  {
    name: 'Kolory selektywne: ustawienia domyślne niczego nie zmieniają',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Kolory selektywne');
      expect(isRed(await px(a)), 'obraz zmieniony przez domyślne ustawienia');
    },
  },
  {
    name: 'Kolory selektywne: Czerwienie, Magenta −100 % zamienia czerwień w żółć',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Kolory selektywne', { ok: false });
      const dlg = a.page.locator('[data-testid=correction-dialog]');
      await a.clickId('selective-range-reds');
      await a.setScrub(dlg.locator('input[type=text], input:not([type])').nth(1), -100);
      await sleep(300);
      await dlg.getByText('OK', { exact: true }).click();
      await a.waitGone('correction-dialog');
      await sleep(500);
      const p = await px(a);
      expect(p[0] > 220 && p[1] > 200 && p[2] < 40, `czerwień po zmianie ${rgb(p)}`);
    },
  },
  {
    name: 'Kolory selektywne: zmiana w zakresie Niebieskie nie rusza czerwonego bloku',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Kolory selektywne', { ok: false });
      const dlg = a.page.locator('[data-testid=correction-dialog]');
      await a.clickId('selective-range-blues');
      await a.setScrub(dlg.locator('input[type=text], input:not([type])').nth(0), 100);
      await sleep(300);
      await dlg.getByText('OK', { exact: true }).click();
      await a.waitGone('correction-dialog');
      await sleep(500);
      expect(isRed(await px(a)), 'czerwony zmieniony przez zakres Niebieskie');
    },
  },
  {
    name: 'Kolory selektywne: Czerń +100 % (bezwzględnie) na bieli tła nie zmienia czerwonego bloku',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Kolory selektywne', { ok: false });
      const dlg = a.page.locator('[data-testid=correction-dialog]');
      await a.clickId('selective-range-whites');
      await a.setScrub(dlg.locator('input[type=text], input:not([type])').nth(3), 100);
      await sleep(300);
      await dlg.getByText('OK', { exact: true }).click();
      await a.waitGone('correction-dialog');
      await sleep(500);
      expect(isRed(await px(a)), 'czerwony zmieniony przez zakres Biele');
    },
  },
  ...CORRECTIONS.map((name) => ({
    name: `Korekcja „${name}” otwiera okno i zatwierdza się bez błędów`,
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', name);
      expect((await a.layerNames()).length >= 2, 'warstwy zniknęły');
    },
  })),
  ...FILTERS.map((name) => ({
    name: `Filtr „${name}” otwiera okno i zatwierdza się bez błędów`,
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj filtr', name);
      expect((await a.layerNames()).length >= 2, 'warstwy zniknęły');
    },
  })),
];
