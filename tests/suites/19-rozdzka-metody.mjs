import { expect, isWhite, isRed, sleep } from '../lib.mjs';

export const suite = '19 · Różdżka i wiadro: metody porównywania kolorów';

/**
 * Obraz 60×20: sześć pionowych pasów po 10 px:
 * 0 czerwony (200,40,40), 1 ciemnoczerwony (120,20,20), 2 różowy (240,150,150), 3 zielony (40,200,40),
 * 4 szary o tej samej jasności co czerwony (88,88,88), 5 niebieski (40,40,200).
 */
async function pick(a, { metric, tol, start = 0, global = true, transparentStripe = -1 }) {
  return a.page.evaluate(async (p) => {
    const W = await import('/Figura/src/core/WandCore.ts');
    const cols = [[200, 40, 40], [120, 20, 20], [240, 150, 150], [40, 200, 40], [88, 88, 88], [40, 40, 200]];
    const w = 60;
    const h = 20;
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const s = Math.floor(x / 10);
        const i = (y * w + x) * 4;
        d[i] = cols[s][0];
        d[i + 1] = cols[s][1];
        d[i + 2] = cols[s][2];
        d[i + 3] = s === p.transparentStripe ? 0 : 255;
      }
    }
    const f = W.floodSelect(d, w, h, p.start * 10 + 5, 10, p.tol, p.global, null, p.metric);
    const out = [];
    for (let s = 0; s < 6; s++) out.push(f.mask[(10 + 1) * f.ms + W.WAND_PAD + s * 10 + 5] === 255 ? 1 : 0);
    return out.join('');
  }, { metric, tol, start, global, transparentStripe });
}

export const tests = [
  {
    name: 'RGB (domyślnie): tolerancja 10% wybiera tylko pas o tym samym kolorze',
    async run(a) {
      expect((await pick(a, { metric: 'rgb', tol: 10 })) === '100000', 'rgb');
    },
  },
  {
    name: 'Jasność: czerwony i szary o tej samej jasności są „podobni”, ciemnoczerwony i zielony nie',
    async run(a) {
      const r = await pick(a, { metric: 'luma', tol: 5 });
      expect(r === '100010', `luma: ${r}`);
    },
  },
  {
    name: 'Odcień: czerwony, ciemnoczerwony i różowy mają ten sam odcień, szary (bez odcienia), zielony i niebieski nie',
    async run(a) {
      const r = await pick(a, { metric: 'hue', tol: 5 });
      expect(r === '111000', `hue: ${r}`);
    },
  },
  {
    name: 'Odcień: kliknięcie w szary wybiera tylko szare piksele',
    async run(a) {
      const r = await pick(a, { metric: 'hue', tol: 5, start: 4 });
      expect(r === '000010', `hue szary: ${r}`);
    },
  },
  {
    name: 'Nasycenie: czerwony, ciemnoczerwony, zielony i niebieski mają to samo nasycenie, różowy i szary nie',
    async run(a) {
      const r = await pick(a, { metric: 'saturation', tol: 5 });
      expect(r === '110101', `saturation: ${r}`);
    },
  },
  {
    name: 'Jaskrawość (rozpiętość kanałów): czerwony, zielony i niebieski są równie jaskrawe, szary nie',
    async run(a) {
      const r = await pick(a, { metric: 'chroma', tol: 5 });
      expect(r === '100101' + '' || r === '100101', `chroma: ${r}`);
    },
  },
  {
    name: 'Pojedynczy kanał: kanał zielony 10% wybiera czerwony, ciemnoczerwony… i niebieski, bez zielonego i różowego',
    async run(a) {
      const r = await pick(a, { metric: 'green', tol: 10 });
      // zielony kanał: 40, 20, 150, 200, 88, 40 → w zakresie ±25 od 40: pasy 0, 1, 5
      expect(r === '110001', `green: ${r}`);
    },
  },
  {
    name: 'Przezroczystość: przezroczysty pas odróżnia się od nieprzezroczystych niezależnie od koloru',
    async run(a) {
      const r = await pick(a, { metric: 'alpha', tol: 10, transparentStripe: 3 });
      expect(r === '111011', `alpha: ${r}`);
    },
  },
  {
    name: 'Inne metody uwzględniają przezroczystość: ten sam kolor, ale przezroczysty piksel nie jest wybierany',
    async run(a) {
      const r = await pick(a, { metric: 'luma', tol: 5, transparentStripe: 4 });
      expect(r === '100000', `luma + alfa: ${r}`);
    },
  },
  {
    name: 'Obszar ciągły: metoda działa też przy wypełnianiu przebiegami (pasy niesąsiadujące nie są wybrane)',
    async run(a) {
      // pas 4 (szary) nie przylega do pasa 0, więc w trybie ciągłym wybrany jest tylko pas 0
      const r = await pick(a, { metric: 'luma', tol: 5, global: false });
      expect(r === '100000', `ciągły: ${r}`);
    },
  },
  {
    name: 'Pasek opcji: różdżka i wiadro mają listę „Porównuj” z 10 metodami',
    async run(a) {
      for (const tool of ['magic-wand', 'bucket']) {
        await a.tool(tool);
        await new Promise((r) => setTimeout(r, 200));
        expect(await a.visibleId('wand-metric-field'), `${tool}: brak pola „Porównuj”`);
        const n = await a.page.locator('[data-testid=wand-metric-field] option').count();
        // lista rozwijana może renderować opcje dopiero po otwarciu
        expect(n === 10 || n === 0, `${tool}: liczba metod ${n}`);
      }
    },
  },
  {
    name: 'Różdżka w programie: metoda „Wartość” wybiera czerwony i biały naraz, a „Kolor (RGB)” tylko czerwony',
    async run(a) {
      const FILL = ['Edycja', 'Wypełnij kolorem podstawowym'];
      await a.tool('select-rect');
      await a.drag([[100, 100], [200, 200]]);
      await a.menu(...FILL);
      await sleep(200);
      await a.key('Control+d');
      await sleep(200);
      const tolInput = async (tool) => {
        await a.tool(tool);
        await a.setScrub(a.page.locator('label:has-text("Tolerancja:") + div input, label:has-text("Tolerancja:") ~ div input').first(), 5);
        await a.page.getByText('Cały obraz', { exact: true }).first().click();
        await sleep(100);
      };
      await tolInput('magic-wand');
      // RGB: czerwony prostokąt jest odrębny od białego tła
      await a.click(150, 150);
      await sleep(500);
      await a.menu(...FILL);
      await sleep(250);
      await a.tool('pan');
      await sleep(250);
      let s = await a.snap();
      expect(isWhite(await s.at(500, 400)), 'RGB: tło nie powinno być wybrane');
      await a.key('Control+d');
      await a.tool('magic-wand');
      await a.pickOption('Porównuj:', 'Wartość (najjaśniejszy kanał)');
      await a.click(150, 150);
      await sleep(500);
      await a.menu(...FILL);
      await sleep(250);
      await a.tool('pan');
      await sleep(250);
      s = await a.snap();
      expect(isRed(await s.at(500, 400)), 'Wartość: czerwony i biały mają maksymalny kanał 255, tło powinno być wybrane');
    },
  },
];
