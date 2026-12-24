import { expect, eq, isWhite, isRed, sleep } from '../lib.mjs';

export const suite = '15 · Zaokrąglij, Zetnij (węzły) i Odsuń (krzywe)';

async function vecLayer(a) {
  await a.menu('Warstwy', 'Dodaj warstwę wektorową');
  await sleep(300);
}
/** Krzywa otwarta: (100,100) → (300,100) → (300,250), zakończona prawym przyciskiem. */
async function corner(a) {
  await vecLayer(a);
  await a.tool('bezier');
  await a.click(100, 100);
  await a.click(300, 100);
  await a.click(300, 250);
  await sleep(200);
  await a.rclick(500, 500);
  await sleep(300);
}
async function setField(a, testId, value) {
  const inp = a.page.locator(`[data-testid=${testId}] input`).first();
  await inp.click();
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type(String(value));
  await a.page.keyboard.press('Tab');
  await sleep(100);
}
async function nodeMenu(a, x, y) {
  await a.rclick(x, y);
  await sleep(350);
}
async function pixel(a, x, y) {
  await a.tool('pan');
  return (await a.snap()).at(x, y);
}
async function roundWith(a, id, value) {
  await nodeMenu(a, 300, 100);
  await a.clickId(id);
  await a.waitId('corner-dialog');
  await setField(a, 'corner-value', value);
  await a.clickId('corner-ok');
  await sleep(500);
}
async function rectShape(a) {
  await vecLayer(a);
  await a.tool('shapes');
  await a.drag([[200, 200], [400, 320]]);
  await a.key('Enter');
  await sleep(300);
}
async function lineObj(a) {
  await vecLayer(a);
  await a.tool('line');
  await a.drag([[100, 300], [500, 300]]);
  await a.key('Enter');
  await sleep(300);
}
async function offsetWith(a, [x, y], dist, sideId) {
  await a.tool('vector-select');
  await a.click(x, y);
  await sleep(300);
  await a.rclick(x, y);
  await sleep(350);
  await a.clickId('obj-offset');
  await a.waitId('offset-dialog');
  await setField(a, 'offset-distance', dist);
  if (sideId) await a.clickId(sideId);
  await a.clickId('offset-ok');
  await a.waitGone('offset-dialog');
  await sleep(500);
}

export const tests = [
  {
    name: 'Menu węzła: ostry węzeł środkowy ma pozycje „Zaokrąglij…” i „Zetnij…”',
    async run(a) {
      await corner(a);
      await nodeMenu(a, 300, 100);
      expect(await a.visibleId('pen-node-fillet'), 'brak „Zaokrąglij…”');
      expect(await a.visibleId('pen-node-chamfer'), 'brak „Zetnij…”');
    },
  },
  {
    name: 'Menu węzła: końcowy węzeł krzywej otwartej nie ma zaokrąglania ani ścięcia',
    async run(a) {
      await corner(a);
      await nodeMenu(a, 100, 100);
      expect(!(await a.visibleId('pen-node-fillet')), '„Zaokrąglij…” na końcu krzywej');
      expect(!(await a.visibleId('pen-node-chamfer')), '„Zetnij…” na końcu krzywej');
    },
  },
  {
    name: 'Zaokrąglij r = 40: róg znika, łuk i proste odcinki zostają',
    async run(a) {
      await corner(a);
      await roundWith(a, 'pen-node-fillet', 40);
      eq(await a.visibleId('corner-dialog'), false, 'okno powinno się zamknąć');
      expect(isWhite(await pixel(a, 297, 103)), 'róg nadal ostry');
      expect(isRed(await pixel(a, 288, 112)), 'brak łuku (punkt 45° łuku)');
      expect(isRed(await pixel(a, 200, 100)), 'prosty odcinek poziomy');
      expect(isRed(await pixel(a, 300, 200)), 'prosty odcinek pionowy');
    },
  },
  {
    name: 'Zetnij o 40: róg zastąpiony ukośnym odcinkiem',
    async run(a) {
      await corner(a);
      await a.tool('bezier');
      await roundWith(a, 'pen-node-chamfer', 40);
      expect(isWhite(await pixel(a, 297, 103)), 'róg nadal ostry');
      expect(isRed(await pixel(a, 280, 120)), 'brak ukośnego odcinka w środku ścięcia');
      expect(isRed(await pixel(a, 200, 100)), 'prosty odcinek poziomy');
    },
  },
  {
    name: 'Zaokrąglenie: zbyt duży promień pokazuje komunikat i zostawia okno otwarte',
    async run(a) {
      await corner(a);
      await a.tool('bezier');
      await roundWith(a, 'pen-node-fillet', 400);
      expect(await a.visibleId('corner-error'), 'brak komunikatu o zbyt dużej wartości');
      expect(await a.visibleId('corner-dialog'), 'okno zniknęło mimo błędu');
      await a.key('Escape');
      await a.waitGone('corner-dialog');
      expect(isRed(await pixel(a, 299, 101)), 'róg zmieniony mimo błędu');
    },
  },
  {
    name: 'Zaokrąglenie: Esc zamyka okno bez zmian',
    async run(a) {
      await corner(a);
      await a.tool('bezier');
      await nodeMenu(a, 300, 100);
      await a.clickId('pen-node-fillet');
      await a.waitId('corner-dialog');
      await a.key('Escape');
      await a.waitGone('corner-dialog');
      expect(isRed(await pixel(a, 299, 101)), 'róg zmieniony po Esc');
    },
  },
  {
    name: 'Zaokrąglenie: po operacji węzeł można dalej edytować (menu węzła nadal działa)',
    async run(a) {
      await corner(a);
      await a.tool('bezier');
      await roundWith(a, 'pen-node-chamfer', 30);
      await nodeMenu(a, 100, 100);
      expect(await a.visibleId('pen-node-fillet') === false, 'koniec krzywej nie powinien mieć zaokrąglania');
      await a.key('Escape');
    },
  },
  {
    name: 'Odsuń (kształt) na zewnątrz o 30 px: kopia obrysu po obu stronach prostokąta',
    async run(a) {
      await rectShape(a);
      await offsetWith(a, [200, 260], 30);
      expect(isRed(await pixel(a, 170, 260)), 'brak odsuniętej lewej krawędzi (x = 170)');
      expect(isRed(await pixel(a, 300, 170)), 'brak odsuniętej górnej krawędzi (y = 170)');
      expect(isRed(await pixel(a, 430, 260)), 'brak odsuniętej prawej krawędzi (x = 430)');
      expect(isRed(await pixel(a, 300, 200)), 'oryginał powinien zostać');
    },
  },
  {
    name: 'Odsuń (kształt) do wewnątrz o 30 px: mniejszy prostokąt w środku',
    async run(a) {
      await rectShape(a);
      await offsetWith(a, [200, 260], 30, 'offset-side-b');
      expect(isRed(await pixel(a, 230, 260)), 'brak odsuniętej lewej krawędzi (x = 230)');
      expect(isWhite(await pixel(a, 170, 260)), 'nie powinno być kopii na zewnątrz');
      expect(isWhite(await pixel(a, 215, 260)), 'między obrysami powinna być pustka');
    },
  },
  {
    name: 'Odsuń (linia): strona 1 daje kopię nad linią, strona 2 pod nią',
    async run(a) {
      await lineObj(a);
      await offsetWith(a, [300, 300], 40, 'offset-side-a');
      expect(isRed(await pixel(a, 300, 260)), 'brak kopii nad linią (y = 260)');
      expect(isWhite(await pixel(a, 300, 340)), 'kopia nie powinna być pod linią');
    },
  },
  {
    name: 'Odsuń (linia): druga strona',
    async run(a) {
      await lineObj(a);
      await offsetWith(a, [300, 300], 40, 'offset-side-b');
      expect(isRed(await pixel(a, 300, 340)), 'brak kopii pod linią (y = 340)');
      expect(isWhite(await pixel(a, 300, 260)), 'kopia nie powinna być nad linią');
    },
  },
  {
    name: 'Odsuń (linia): „Obie” tworzy kopie po obu stronach',
    async run(a) {
      await lineObj(a);
      await offsetWith(a, [300, 300], 40, 'offset-side-both');
      expect(isRed(await pixel(a, 300, 260)), 'brak kopii nad linią');
      expect(isRed(await pixel(a, 300, 340)), 'brak kopii pod linią');
      expect(isRed(await pixel(a, 300, 300)), 'oryginał zniknął');
    },
  },
  {
    name: 'Odsuń: Cofnij usuwa odsunięcie, oryginał zostaje',
    async run(a) {
      await lineObj(a);
      await offsetWith(a, [300, 300], 40, 'offset-side-a');
      await a.key('Control+z');
      await sleep(500);
      expect(isWhite(await pixel(a, 300, 260)), 'kopia po cofnięciu');
      expect(isRed(await pixel(a, 300, 300)), 'oryginał po cofnięciu');
    },
  },
  {
    name: 'Odsuń: okno wymaga dodatniej odległości (przycisk nieaktywny dla 0)',
    async run(a) {
      await lineObj(a);
      await a.tool('vector-select');
      await a.click(300, 300);
      await sleep(250);
      await a.rclick(300, 300);
      await sleep(300);
      await a.clickId('obj-offset');
      await a.waitId('offset-dialog');
      await setField(a, 'offset-distance', 0);
      eq(await a.page.locator('[data-testid=offset-ok]').isDisabled(), true, 'Odsuń przy 0');
      await a.key('Escape');
    },
  },
  {
    name: 'Odsuń: pozycji nie ma w menu obiektu dla samego tekstu',
    async run(a) {
      await vecLayer(a);
      await a.tool('text');
      await a.drag([[100, 100], [400, 200]]);
      await sleep(250);
      await a.type('ABC');
      await a.key('Control+Enter');
      await sleep(400);
      await a.tool('vector-select');
      await a.click(130, 130);
      await sleep(250);
      await a.rclick(130, 130);
      await sleep(300);
      eq(await a.visibleId('obj-offset'), false, 'Odsuń dla tekstu');
    },
  },
];
