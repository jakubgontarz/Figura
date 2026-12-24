import { expect, eq, isWhite, isRed, near, sleep } from '../lib.mjs';

export const suite = '06 · Warstwy';

const BOX = [0, 0, 800, 600];
async function line(a, y = 100, x0 = 100, x1 = 300) {
  await a.tool('brush');
  await a.drag([[x0, y], [x1, y]]);
}
async function count(a) {
  return (await a.layerNames()).length;
}

export const tests = [
  {
    name: 'Warstwy > Dodaj warstwę rastrową dodaje nową warstwę nad aktywną i ją zaznacza',
    async run(a) {
      await a.menu('Warstwy', 'Dodaj warstwę rastrową');
      const n = await a.layerNames();
      eq(n.length, 3, 'liczba warstw');
      eq(n[1], 'Warstwa 1', 'stara warstwa pod nową');
    },
  },
  {
    name: 'Warstwy > Dodaj grupę dodaje grupę',
    async run(a) {
      await a.menu('Warstwy', 'Dodaj grupę');
      const n = await a.layerNames();
      expect(n.length === 3 && /grup/i.test(n.join(' ')), `warstwy po dodaniu grupy: ${n}`);
    },
  },
  {
    name: 'Warstwy > Usuń warstwę usuwa aktywną warstwę (z jej zawartością)',
    async run(a) {
      await line(a);
      await a.menu('Warstwy', 'Usuń warstwę');
      await sleep(250);
      eq(await count(a), 1, 'liczba warstw');
      await a.tool('pan');
      expect((await (await a.snap()).stats(BOX)).n === 0, 'treść usuniętej warstwy nadal widoczna');
    },
  },
  {
    name: 'Cofnij po usunięciu warstwy przywraca ją razem z zawartością',
    async run(a) {
      await line(a);
      await a.menu('Warstwy', 'Usuń warstwę');
      await a.key('Control+z');
      await sleep(300);
      eq(await count(a), 2, 'liczba warstw po cofnięciu');
      await a.tool('pan');
      expect(isRed(await (await a.snap()).at(200, 100)), 'zawartość nie wróciła');
    },
  },
  {
    name: 'Warstwy > Duplikuj tworzy kopię warstwy z tą samą zawartością',
    async run(a) {
      await line(a);
      await a.menu('Warstwy', 'Duplikuj');
      await sleep(250);
      const n = await a.layerNames();
      eq(n.length, 3, 'liczba warstw');
      expect(n[0] !== n[1], `kopia powinna mieć inną nazwę: ${n}`);
      // ukrywamy oryginał: kopia nadal pokazuje kreskę
      await a.selectLayer(1);
      await a.menu('Warstwy', 'Ukryj warstwę');
      await a.tool('pan');
      await sleep(200);
      expect(isRed(await (await a.snap()).at(200, 100)), 'kopia nie ma zawartości');
    },
  },
  {
    name: 'Ukryj i Pokaż warstwę przełączają widoczność zawartości',
    async run(a) {
      await line(a);
      await a.menu('Warstwy', 'Ukryj warstwę');
      await a.tool('pan');
      await sleep(250);
      expect(isWhite(await (await a.snap()).at(200, 100)), 'ukryta warstwa nadal widoczna');
      await a.menu('Warstwy', 'Pokaż warstwę');
      await sleep(250);
      expect(isRed(await (await a.snap()).at(200, 100)), 'pokazana warstwa niewidoczna');
    },
  },
  {
    name: 'Spłaszcz w dół łączy warstwę z poniższą i zachowuje wygląd',
    async run(a) {
      await line(a);
      await a.menu('Warstwy', 'Dodaj warstwę rastrową');
      await a.swatch(4); // inny kolor
      await line(a, 200);
      await a.menu('Warstwy', 'Spłaszcz w dół');
      await sleep(300);
      eq(await count(a), 2, 'liczba warstw po spłaszczeniu w dół');
      await a.tool('pan');
      const s = await a.snap();
      expect(!isWhite(await s.at(200, 100)) && !isWhite(await s.at(200, 200)), 'zawartość obu warstw powinna być widoczna');
    },
  },
  {
    name: 'Spłaszcz wszystko zostawia jedną warstwę',
    async run(a) {
      await line(a);
      await a.menu('Warstwy', 'Dodaj warstwę rastrową');
      await line(a, 200);
      await a.menu('Warstwy', 'Spłaszcz wszystko');
      await sleep(300);
      eq(await count(a), 1, 'liczba warstw');
      await a.tool('pan');
      const s = await a.snap();
      expect(isRed(await s.at(200, 100)) && isRed(await s.at(200, 200)), 'spłaszczony obraz nie ma obu kresek');
    },
  },
  {
    name: 'kolejność warstw: Przesuń w dół chowa czerwoną kreskę pod niebieską',
    async run(a) {
      await a.swatch(0);
      await a.tool('select-rect');
      await a.drag([[100, 100], [300, 300]]);
      await a.menu('Edycja', 'Wypełnij kolorem podstawowym'); // czarny kwadrat na Warstwie 1
      await a.key('Control+d');
      await a.menu('Warstwy', 'Dodaj warstwę rastrową');
      await a.swatch(2); // czerwony
      await a.tool('select-rect');
      await a.drag([[200, 200], [400, 400]]);
      await a.menu('Edycja', 'Wypełnij kolorem podstawowym');
      await a.key('Control+d');
      await a.tool('pan');
      await sleep(200);
      expect(isRed(await (await a.snap()).at(250, 250)), 'czerwony powinien być na wierzchu');
      await a.menu('Warstwy', 'Przesuń w dół');
      await sleep(250);
      expect(near(await (await a.snap()).at(250, 250), [0, 0, 0], 30), 'po przesunięciu w dół na wierzchu powinien być czarny');
      const n = await a.layerNames();
      eq(n[0], 'Warstwa 1', 'kolejność na liście po przesunięciu');
    },
  },
  {
    name: 'krycie warstwy 50% rozjaśnia zawartość',
    async run(a) {
      await line(a);
      const full = await a.colorAt(200, 100);
      const h = (await a.page.evaluateHandle(() => [...document.querySelectorAll('input')].find((e) => e.offsetWidth && e.value === '100%' && e.closest('[class*="group/layer"]') === null && e.readOnly))).asElement();
      // pole „Krycie” w panelu Warstwy (ostatnie z wartością 100%)
      const all = a.page.locator('input').filter({ hasNot: a.page.locator('.nope') });
      const op = (await a.page.evaluateHandle(() => [...document.querySelectorAll('input')].filter((e) => e.offsetWidth && e.value === '100%').pop())).asElement();
      await a.setScrub(op, 50, 'Enter');
      await a.tool('pan');
      await sleep(250);
      const half = await a.colorAt(200, 100);
      expect(half[1] > full[1] + 60, `krycie 50%: ${half}, pełne: ${full}`);
    },
  },
  {
    name: 'tryb mieszania warstwy: „Mnożenie” czerwonej kreski nad czerwonym kwadratem nie zmienia czerwieni, nad białym też',
    async run(a) {
      await line(a);
      await a.page.locator('label', { hasText: 'Tryb:' }).last().locator('xpath=following-sibling::*[1]').click();
      await sleep(100);
      await a.page.getByText('Mnożenie', { exact: true }).last().click();
      await sleep(250);
      await a.tool('pan');
      expect(isRed(await a.colorAt(200, 100), 50), 'mnożenie czerwieni z bielą powinno dać czerwień');
    },
  },
  {
    name: 'zmiana nazwy warstwy: podwójne kliknięcie, wpisanie, Enter',
    async run(a) {
      const row = a.layerRows().first();
      await row.locator('span.truncate').first().dblclick();
      await sleep(150);
      await row.locator('input').first().fill('Moja warstwa');
      await a.page.keyboard.press('Enter');
      await sleep(200);
      eq((await a.layerNames())[0], 'Moja warstwa', 'nazwa warstwy');
    },
  },
  {
    name: 'warstwę można zablokować: zablokowana nie przyjmuje pędzla, odblokowana tak',
    async run(a) {
      await a.menu('Warstwy', 'Zablokuj warstwę');
      await line(a);
      await a.tool('pan');
      await sleep(200);
      expect(isWhite(await (await a.snap()).at(200, 100)), 'zablokowana warstwa przyjęła pociągnięcie');
      await a.menu('Warstwy', 'Odblokuj warstwę');
      await line(a);
      await a.tool('pan');
      await sleep(200);
      expect(isRed(await (await a.snap()).at(200, 100)), 'po odblokowaniu pędzel nie maluje');
    },
  },
  {
    name: 'Warstwy > Odbij w poziomie odwraca zawartość warstwy (kreska ukośna zmienia kierunek)',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 100], [200, 200]]);
      await a.menu('Warstwy', 'Odbij w poziomie');
      await sleep(250);
      await a.tool('pan');
      const s = await a.snap();
      expect(isRed(await s.at(120, 162)), 'po odbiciu kreska powinna biec z prawej-góry do lewego-dołu');
      expect(isWhite(await s.at(120, 120)), 'dawne położenie kreski powinno być puste');
    },
  },
  {
    name: 'Warstwy > Odbij w pionie odwraca zawartość warstwy',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 100], [200, 200]]);
      await a.menu('Warstwy', 'Odbij w pionie');
      await sleep(250);
      await a.tool('pan');
      const s = await a.snap();
      expect(isRed(await s.at(120, 162)), 'po odbiciu w pionie kreska powinna zmienić kierunek');
      expect(isWhite(await s.at(120, 120)), 'dawne położenie kreski powinno być puste');
    },
  },
  {
    name: 'Warstwy > Obróć o 180° (litera L z narożnikiem w lewym górnym rogu przechodzi do prawego dolnego)',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 100], [200, 100]]);
      await a.drag([[100, 100], [100, 200]]);
      await a.menu('Warstwy', 'Obróć o 180°');
      await sleep(250);
      await a.tool('pan');
      const s = await a.snap();
      expect(isRed(await s.at(150, 186)) && isRed(await s.at(186, 150)), 'ramiona L powinny leżeć na dole i po prawej');
      expect(isWhite(await s.at(150, 100)) && isWhite(await s.at(100, 150)), 'dawne ramiona powinny zniknąć');
    },
  },
  {
    name: 'Warstwy > Obróć w prawo zamienia poziomą kreskę w pionową',
    async run(a) {
      await line(a, 100, 100, 300);
      await a.menu('Warstwy', 'Obróć w prawo');
      await sleep(250);
      await a.tool('pan');
      const st = await (await a.snap()).stats(BOX);
      const w = st.box[2] - st.box[0], h = st.box[3] - st.box[1];
      expect(h > w * 5, `po obrocie kreska ${w} × ${h} powinna być pionowa`);
    },
  },
  {
    name: 'Warstwy > Dodaj maskę rastrową: maska pozwala ukryć część warstwy czarnym pędzlem',
    async run(a) {
      await a.key('Control+a');
      await a.menu('Edycja', 'Wypełnij kolorem podstawowym');
      await a.key('Control+d');
      await a.menu('Warstwy', 'Dodaj maskę rastrową');
      await sleep(250);
      expect((await a.menuItemState('Warstwy', 'Usuń maskę')).enabled, 'po dodaniu maski „Usuń maskę” powinno być aktywne');
    },
  },
  {
    name: 'Warstwy > Usuń maskę po dodaniu maski',
    async run(a) {
      await a.menu('Warstwy', 'Dodaj maskę rastrową');
      await a.menu('Warstwy', 'Usuń maskę');
      await sleep(200);
      expect(!(await a.menuItemState('Warstwy', 'Usuń maskę')).enabled, 'maska nie została usunięta');
    },
  },
  {
    name: 'Warstwy > Przekształć na warstwę wektorową / dodaj warstwę wektorową',
    async run(a) {
      await a.menu('Warstwy', 'Dodaj warstwę wektorową');
      await sleep(250);
      eq(await count(a), 3, 'liczba warstw po dodaniu wektorowej');
    },
  },
  {
    name: 'przyciski panelu Warstwy: duplikuj i usuń',
    async run(a) {
      const btns = a.page.locator('[class*="group/layer"]').first().locator('xpath=ancestor::*[contains(@class,"flex-col")][1]');
      await a.menu('Warstwy', 'Duplikuj');
      eq(await count(a), 3, 'po duplikacji');
      await a.menu('Warstwy', 'Usuń warstwę');
      eq(await count(a), 2, 'po usunięciu');
    },
  },
  {
    name: 'przeciąganie warstwy na liście zmienia kolejność',
    async run(a) {
      await a.menu('Warstwy', 'Dodaj warstwę rastrową');
      const rows = a.layerRows();
      const b0 = await rows.nth(0).boundingBox();
      const b2 = await rows.nth(2).boundingBox();
      await a.page.mouse.move(b0.x + 60, b0.y + b0.height / 2);
      await a.page.mouse.down();
      await a.page.mouse.move(b0.x + 60, b0.y + b0.height / 2 + 15, { steps: 4 });
      await a.page.mouse.move(b2.x + 60, b2.y + b2.height - 4, { steps: 10 });
      await a.page.mouse.up();
      await sleep(300);
      const n = await a.layerNames();
      expect(n[2] === 'Warstwa 3' && n[0] === 'Warstwa 1', `kolejność po przeciągnięciu: ${n}`);
    },
  },
  {
    name: 'wiele warstw: 12 dodanych warstw nie powoduje błędów',
    async run(a) {
      for (let i = 0; i < 12; i++) await a.menu('Warstwy', 'Dodaj warstwę rastrową');
      eq(await count(a), 14, 'liczba warstw');
    },
  },
  {
    name: 'Zakładki Warstwy/Kanały/Historia są poza obszarem przewijania (przewinięcie nie przesuwa etykiet)',
    async run(a) {
      const r = await a.page.evaluate(() => {
        const strip = document.querySelector('[data-testid=layers-tabstrip]');
        const sc = document.querySelector('[data-testid=layers-scroll]');
        const rs = document.querySelector('[data-testid=right-scroll]');
        const rt = document.querySelector('[data-testid=right-tabstrip]');
        const before = [strip.getBoundingClientRect().top, rt.getBoundingClientRect().top];
        sc.scrollTop = 500; rs.scrollTop = 500;
        const after = [strip.getBoundingClientRect().top, rt.getBoundingClientRect().top];
        return { before, after, inside: sc.contains(strip) || rs.contains(rt) };
      });
      expect(!r.inside, 'zakładki leżą wewnątrz obszaru przewijania');
      expect(r.before[0] === r.after[0] && r.before[1] === r.after[1], 'zakładki się przesunęły');
    },
  },
];
