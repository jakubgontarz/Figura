import { expect, isWhite, isRed, near, sleep } from '../lib.mjs';

export const suite = '03 · Symetria rysowania (pędzel i gumka)';

const BOX = [0, 0, 800, 600];
// dokument 800 × 600, środek (400, 300)
const MODE = {
  off: 'Wyłączona',
  vertical: 'Pionowa oś (lustro lewo–prawo)',
  horizontal: 'Pozioma oś (lustro góra–dół)',
  both: 'Obie osie (4 ćwiartki)',
  radial: 'Promieniowa (mandala)',
  kaleidoscope: 'Kalejdoskop (obrót + lustro)',
};
async function setMode(a, m) {
  await a.menu('Edycja', 'Symetria rysowania', MODE[m]);
}
/** Zrzut bez nakładki osi symetrii (ta pokazuje się tylko przy pędzlu i gumce, więc przełączamy na narzędzie Nawigacja). */
async function clean(a) {
  await a.tool('pan');
  await sleep(200);
  return a.snap();
}
async function stroke(a, p0 = [200, 100], p1 = [260, 100]) {
  await a.tool('brush');
  await a.drag([p0, p1], { steps: 12 });
}
/** Liczy rozłączne skupiska zamalowanych pikseli w siatce 8×6 (po 100 px): proste zliczanie kopii. */
async function cells(s) {
  const out = [];
  for (let gy = 0; gy < 6; gy++) for (let gx = 0; gx < 8; gx++) {
    const st = await s.stats([gx * 100, gy * 100, gx * 100 + 100, gy * 100 + 100], [255, 255, 255], 60);
    if (st.n > 40) out.push(`${gx},${gy}`);
  }
  return out;
}

export const tests = [
  {
    name: 'domyślnie symetria jest wyłączona: powstaje jedno pociągnięcie',
    async run(a) {
      await stroke(a);
      const s = await clean(a);
      expect(isRed(await s.at(230, 100)), 'brak pociągnięcia');
      expect(isWhite(await s.at(570, 100)), 'pojawiło się odbicie mimo wyłączonej symetrii');
    },
  },
  {
    name: 'pionowa oś: pociągnięcie jest odbite względem x = 400',
    async run(a) {
      await setMode(a, 'vertical');
      await stroke(a);
      const s = await clean(a);
      expect(isRed(await s.at(230, 100)), 'brak oryginału');
      expect(isRed(await s.at(570, 100)), 'brak odbicia po prawej (x = 800 − 230)');
      expect(isWhite(await s.at(230, 500)), 'nieoczekiwane odbicie w pionie');
    },
  },
  {
    name: 'pozioma oś: pociągnięcie jest odbite względem y = 300',
    async run(a) {
      await setMode(a, 'horizontal');
      await stroke(a);
      const s = await clean(a);
      expect(isRed(await s.at(230, 100)), 'brak oryginału');
      expect(isRed(await s.at(230, 500)), 'brak odbicia na dole (y = 600 − 100)');
      expect(isWhite(await s.at(570, 100)), 'nieoczekiwane odbicie w poziomie');
    },
  },
  {
    name: 'obie osie: cztery kopie w czterech ćwiartkach',
    async run(a) {
      await setMode(a, 'both');
      await stroke(a);
      const s = await clean(a);
      for (const [x, y] of [[230, 100], [570, 100], [230, 500], [570, 500]]) expect(isRed(await s.at(x, y)), `brak kopii w punkcie ${x},${y}`);
    },
  },
  {
    name: 'promieniowa (domyślnie 6 osi): sześć kopii wokół środka',
    async run(a) {
      await setMode(a, 'radial');
      await stroke(a, [500, 300], [560, 300]);
      const s = await clean(a);
      expect(isRed(await s.at(530, 300)), 'brak oryginału');
      // środek pociągnięcia (530,300) leży 130 px od środka dokumentu; kopie co 60°
      for (const [x, y] of [[465, 413], [335, 413], [270, 300], [335, 187], [465, 187]]) expect(isRed(await s.at(x, y)), `brak kopii w punkcie ${x},${y}`);
    },
  },
  {
    name: 'promieniowa 4 osie: obrót o 90° (punkt (500,300) → (400,400), (300,300), (400,200))',
    async run(a) {
      await a.menu('Edycja', 'Symetria rysowania', 'Liczba powtórzeń (promieniowa, kalejdoskop): 6', '4');
      await setMode(a, 'radial');
      await stroke(a, [480, 300], [540, 300]);
      const s = await clean(a);
      expect(isRed(await s.at(510, 300)), 'brak oryginału');
      expect(isRed(await s.at(400, 410)), 'brak kopii obróconej o 90° (dół)');
      expect(isRed(await s.at(290, 300)), 'brak kopii obróconej o 180° (lewo)');
      expect(isRed(await s.at(400, 190)), 'brak kopii obróconej o 270° (góra)');
    },
  },
  {
    name: 'kalejdoskop 4 osie: 8 kopii (obroty i odbicia)',
    async run(a) {
      await a.menu('Edycja', 'Symetria rysowania', 'Liczba powtórzeń (promieniowa, kalejdoskop): 6', '4');
      await setMode(a, 'kaleidoscope');
      await stroke(a, [500, 200], [540, 230]);
      const n = (await cells(await clean(a))).length;
      expect(n >= 6, `liczba zajętych komórek ${n} (oczekiwano ok. 8)`);
    },
  },
  {
    name: 'powrót do „Wyłączona” wyłącza odbicia',
    async run(a) {
      await setMode(a, 'both');
      await setMode(a, 'off');
      await stroke(a);
      const s = await clean(a);
      expect(isWhite(await s.at(570, 100)), 'odbicie mimo wyłączenia symetrii');
    },
  },
  {
    name: 'jedno Ctrl+Z cofa pociągnięcie razem ze wszystkimi odbiciami',
    async run(a) {
      await setMode(a, 'both');
      await stroke(a);
      await a.key('Control+z');
      await sleep(250);
      const st = await (await clean(a)).stats(BOX);
      expect(st.n === 0, `po cofnięciu zostało ${st.n} px`);
    },
  },
  {
    name: 'gumka też rysuje symetrycznie',
    async run(a) {
      await a.tool('brush');
      await a.drag([[100, 100], [700, 100]], { steps: 20 });
      await setMode(a, 'vertical');
      await a.tool('eraser');
      await a.drag([[200, 100], [260, 100]], { steps: 12 });
      const s = await clean(a);
      expect(isWhite(await s.at(230, 100)), 'oryginał nie został wymazany');
      expect(isWhite(await s.at(570, 100)), 'odbicie nie zostało wymazane');
      expect(isRed(await s.at(400, 100)), 'środek linii powinien zostać');
    },
  },
  {
    name: 'symetria działa też przy linii prostej Shift + klik',
    async run(a) {
      await setMode(a, 'vertical');
      await a.tool('brush');
      await a.click(150, 150);
      await a.click(300, 250, { modifiers: ['Shift'] });
      const s = await clean(a);
      expect(isRed(await s.at(225, 200)), 'brak oryginalnej linii');
      expect(isRed(await s.at(575, 200)), 'brak odbitej linii');
    },
  },
  {
    name: 'osie symetrii są widoczne na płótnie przy pędzlu (różowa linia przerywana)',
    async run(a) {
      await setMode(a, 'vertical');
      await a.tool('brush');
      await sleep(250);
      const st = await (await a.snap()).stats([396, 0, 405, 600], [255, 255, 255], 30);
      expect(st.n > 100, `na osi x = 400 widać tylko ${st.n} px nakładki`);
      expect(st.avg[0] > 200 && st.avg[2] > 150, `kolor nakładki ${st.avg}`);
    },
  },
  {
    name: 'osie symetrii nie są pokazywane, gdy wybrane narzędzie nie rysuje (np. zaznaczenie)',
    async run(a) {
      await setMode(a, 'vertical');
      await a.tool('select-rect');
      await sleep(250);
      const st = await (await a.snap()).stats([396, 0, 405, 600], [255, 255, 255], 30);
      expect(st.n < 20, `nakładka osi widoczna przy narzędziu zaznaczenia (${st.n} px)`);
    },
  },
  {
    name: 'menu Symetria rysowania: zaznacza aktywny tryb',
    async run(a) {
      await setMode(a, 'radial');
      await a.page.getByText('Edycja', { exact: true }).first().click();
      await sleep(120);
      await a.page.locator('button', { hasText: 'Symetria rysowania' }).first().hover();
      await sleep(150);
      const item = a.page.locator('button').filter({ hasText: MODE.radial }).first();
      expect(await item.locator('span[data-checked="true"]').count() > 0, 'brak znacznika przy aktywnym trybie');
      await a.key('Escape');
    },
  },
  {
    name: 'pasek opcji: lista „Symetria” pokazuje wybrany tryb i pole „Osi” dla trybów obrotowych',
    async run(a) {
      await setMode(a, 'radial');
      await a.tool('brush');
      const t = await a.bodyText();
      expect(/Promieniowa/.test(t), 'pasek opcji nie pokazuje trybu promieniowego');
      expect(/Osi:/.test(t), 'brak pola „Osi” dla trybu promieniowego');
      await setMode(a, 'vertical');
      expect(!/Osi:/.test(await a.bodyText()), 'pole „Osi” nie powinno być widoczne dla osi pionowej');
    },
  },
  {
    name: 'pędzel z dużym rozmiarem przy symetrii nie powoduje błędów programu',
    async run(a) {
      await setMode(a, 'kaleidoscope');
      await a.tool('brush');
      for (let i = 0; i < 6; i++) await a.key(']');
      await a.drag([[100, 100], [700, 500], [100, 500]], { steps: 25 });
    },
  },
];
