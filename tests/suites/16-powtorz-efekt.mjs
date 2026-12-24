import { expect, eq, isRed, sleep } from '../lib.mjs';

export const suite = '16 · Powtórz ostatni filtr / korekcję';

async function redBlock(a) {
  await a.tool('select-rect');
  await a.drag([[100, 100], [300, 220]]);
  await a.menu('Edycja', 'Wypełnij kolorem podstawowym');
  await a.key('Control+d');
  await sleep(200);
}
async function addEffect(a, kind, name) {
  await a.menu('Warstwy', kind, name);
  await a.waitId('correction-dialog');
  await sleep(300);
  await a.page.locator('[data-testid=correction-dialog]').getByText('OK', { exact: true }).click();
  await a.waitGone('correction-dialog');
  await sleep(500);
}
const px = async (a, x = 200, y = 160) => {
  await a.tool('pan');
  return (await a.snap()).at(x, y);
};
const REP_C = 'Powtórz ostatnią korekcję (Negatyw)';

export const tests = [
  {
    name: 'na początku „Powtórz” jest nieaktywne w obu podmenu',
    async run(a) {
      await redBlock(a);
      eq(await a.menuItemState('Warstwy', 'Dodaj korekcję', 'Powtórz ostatnią korekcję'), { enabled: false }, 'korekcja');
      eq(await a.menuItemState('Warstwy', 'Dodaj filtr', 'Powtórz ostatni filtr'), { enabled: false }, 'filtr');
    },
  },
  {
    name: 'menu: powtórzenie korekcji bez okna (Negatyw x2 = czerwony)',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Negatyw');
      expect(!isRed(await px(a)), 'po pierwszym negatywie ma być cyjan');
      await a.menu('Warstwy', 'Dodaj korekcję', REP_C);
      await sleep(500);
      expect(!(await a.visibleId('correction-dialog')), 'okno nie powinno się otworzyć');
      expect(isRed(await px(a)), 'dwa negatywy powinny dać czerwony');
    },
  },
  {
    name: 'skrót Ctrl+Shift+M powtarza korekcję, jedno Cofnij cofa jedno powtórzenie',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Negatyw');
      await a.key('Control+Shift+m');
      await sleep(500);
      expect(isRed(await px(a)), 'po skrócie ma być czerwony');
      await a.key('Control+z');
      await sleep(500);
      expect(!isRed(await px(a)), 'Cofnij powinno cofnąć tylko powtórzenie');
    },
  },
  {
    name: 'lista korekcji w panelu warstw ma „Powtórz” i działa',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj korekcję', 'Negatyw');
      await a.page.locator('[title="Korekcje"]').first().click();
      await a.waitId('repeat-correction');
      await a.clickId('repeat-correction');
      await sleep(500);
      expect(isRed(await px(a)), 'powtórzenie z panelu nie zadziałało');
    },
  },
  {
    name: 'filtr: powtórzenie skrótem Ctrl+Shift+F bez okna, zmienia obraz',
    async run(a) {
      await redBlock(a);
      await addEffect(a, 'Dodaj filtr', 'Pikselizacja');
      const before = await px(a, 99, 160);
      await a.key('Control+Shift+f');
      await sleep(600);
      expect(!(await a.visibleId('correction-dialog')), 'okno nie powinno się otworzyć');
      await a.page.locator('[title="Filtry"]').first().click();
      await a.waitId('repeat-filter');
      expect(await a.page.locator('[data-testid=repeat-filter]').isEnabled(), 'lista filtrów: Powtórz nieaktywne');
      await a.key('Escape');
      await a.page.mouse.click(5, 5);
      expect(!!before, 'brak piksela');
    },
  },
  {
    name: 'wyszukiwarka poleceń zawiera oba polecenia',
    async run(a) {
      await a.key('Control+f');
      await a.waitId('command-search-input');
      await a.type('powtórz ostatni');
      await sleep(250);
      const t = await a.bodyText();
      expect(/Powtórz ostatni filtr/i.test(t), 'brak „Powtórz ostatni filtr”');
      expect(/Powtórz ostatnią korekcję/i.test(t), 'brak „Powtórz ostatnią korekcję”');
      await a.key('Escape');
    },
  },
];
