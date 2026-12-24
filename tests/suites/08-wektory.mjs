import { expect, eq, isWhite, isRed, sleep } from '../lib.mjs';

export const suite = '08 · Obiekty wektorowe (kształty, linie, zaznaczanie, maski)';

async function vecLayer(a) {
  await a.menu('Warstwy', 'Dodaj warstwę wektorową');
  await sleep(300);
}
async function shape(a, kind, [x0, y0, x1, y1], { fill = true, mods = [], commit = true } = {}) {
  await a.tool('shapes');
  if (kind) await a.pickOption('Kształt:', kind);
  if (fill) await a.pickOption('Wypełnienie:', 'kolor główny');
  await a.drag([[x0, y0], [x1, y1]], { mods });
  await sleep(250);
  if (commit) {
    await a.key('Enter');
    await sleep(300);
  }
}
async function pixel(a, x, y) {
  await a.tool('pan');
  return (await a.snap()).at(x, y);
}
async function selectAt(a, x, y) {
  await a.tool('vector-select');
  await a.click(x, y);
  await sleep(300);
}
const objMenu = (a, item) => a.menuItemState('Warstwy', item);

export const tests = [
  {
    name: 'Warstwy > Dodaj warstwę wektorową dodaje warstwę „Wektor 1”',
    async run(a) {
      await vecLayer(a);
      eq((await a.layerNames())[0], 'Wektor 1', 'nazwa nowej warstwy');
      eq((await a.layerNames()).length, 3, 'liczba warstw');
    },
  },
  {
    name: 'Prostokąt (bez wypełnienia): obrys czerwony, środek pusty',
    async run(a) {
      await vecLayer(a);
      await shape(a, null, [100, 100, 300, 220], { fill: false });
      expect(isRed(await pixel(a, 100, 160)), 'brak obrysu na lewej krawędzi');
      expect(isWhite(await pixel(a, 200, 160)), 'środek powinien być pusty');
    },
  },
  {
    name: 'Prostokąt z wypełnieniem kolorem głównym: środek czerwony',
    async run(a) {
      await vecLayer(a);
      await shape(a, null, [100, 100, 300, 220]);
      expect(isRed(await pixel(a, 200, 160)), 'środek niewypełniony');
      expect(isWhite(await pixel(a, 50, 160)), 'kolor poza kształtem');
    },
  },
  {
    name: 'Esc anuluje kształt, który nie został zatwierdzony',
    async run(a) {
      await vecLayer(a);
      await shape(a, null, [100, 100, 300, 220], { commit: false });
      await a.key('Escape');
      await sleep(300);
      expect(isWhite(await pixel(a, 200, 160)), 'kształt został mimo Esc');
    },
  },
  {
    name: 'Elipsa: środek wypełniony, róg ramki pusty',
    async run(a) {
      await vecLayer(a);
      await shape(a, 'Elipsa / Koło', [100, 100, 300, 220]);
      expect(isRed(await pixel(a, 200, 160)), 'środek elipsy');
      expect(isWhite(await pixel(a, 106, 106)), 'róg ramki nie powinien być wypełniony');
    },
  },
  {
    name: 'Trójkąt: dolny róg wypełniony, górny lewy róg ramki pusty',
    async run(a) {
      await vecLayer(a);
      await shape(a, 'Trójkąt', [100, 100, 300, 220]);
      expect(isRed(await pixel(a, 110, 212)), 'dolny lewy róg trójkąta');
      expect(isWhite(await pixel(a, 106, 106)), 'górny lewy róg ramki');
    },
  },
  {
    name: 'Romb: środek wypełniony, róg ramki pusty',
    async run(a) {
      await vecLayer(a);
      await shape(a, 'Romb', [100, 100, 300, 220]);
      expect(isRed(await pixel(a, 200, 160)), 'środek');
      expect(isWhite(await pixel(a, 108, 108)), 'róg ramki');
    },
  },
  {
    name: 'Gwiazda: środek wypełniony',
    async run(a) {
      await vecLayer(a);
      await shape(a, 'Gwiazda', [100, 100, 300, 300]);
      expect(isRed(await pixel(a, 200, 200)), 'środek gwiazdy');
      expect(isWhite(await pixel(a, 104, 104)), 'róg ramki');
    },
  },
  {
    name: 'Serce, Strzałka, Wielokąt, Zaokrąglony prostokąt: każdy rysuje coś w środku',
    async run(a) {
      await vecLayer(a);
      const kinds = ['Serce', 'Strzałka', 'Wielokąt', 'Zaokrąglony prostokąt'];
      for (let i = 0; i < kinds.length; i++) {
        const x = 40 + i * 190;
        await shape(a, kinds[i], [x, 200, x + 160, 360]);
      }
      await a.tool('pan');
      const s = await a.snap();
      for (let i = 0; i < kinds.length; i++) {
        const st = await s.stats([40 + i * 190, 200, 200 + i * 190, 360], [255, 255, 255], 40);
        expect(st.n > 1500, `${kinds[i]}: za mało zamalowanych pikseli (${st.n})`);
      }
    },
  },
  {
    name: 'Shift przy kształcie wymusza proporcje (kwadrat)',
    async run(a) {
      await vecLayer(a);
      await shape(a, 'Prostokąt', [100, 100, 300, 160], { mods: ['Shift'] });
      await a.tool('pan');
      const st = await (await a.snap()).stats([0, 0, 800, 600], [255, 255, 255], 40);
      const w = st.box[2] - st.box[0], h = st.box[3] - st.box[1];
      expect(Math.abs(w - h) <= 4, `szerokość ${w}, wysokość ${h}`);
    },
  },
  {
    name: 'Cofnij (Ctrl+Z) usuwa narysowany kształt, Ponów (Ctrl+Y) przywraca',
    async run(a) {
      await vecLayer(a);
      await shape(a, null, [100, 100, 300, 220]);
      await a.key('Control+z');
      await sleep(400);
      expect(isWhite(await pixel(a, 200, 160)), 'kształt po cofnięciu');
      await a.key('Control+y');
      await sleep(400);
      expect(isRed(await pixel(a, 200, 160)), 'kształt po ponowieniu');
    },
  },
  {
    name: 'Linia prosta: czerwony piksel na linii, biały obok',
    async run(a) {
      await vecLayer(a);
      await a.tool('line');
      await a.drag([[100, 300], [500, 300]]);
      await a.key('Enter');
      await sleep(300);
      expect(isRed(await pixel(a, 300, 300)), 'brak linii');
      expect(isWhite(await pixel(a, 300, 330)), 'kolor poza linią');
    },
  },
  {
    name: 'Linia z Shift przyciąga kąt do 45° (przekątna)',
    async run(a) {
      await vecLayer(a);
      await a.tool('line');
      await a.drag([[100, 100], [320, 150]], { mods: ['Shift'] });
      await a.key('Enter');
      await sleep(300);
      await a.tool('pan');
      const st = await (await a.snap()).stats([0, 0, 800, 600], [255, 255, 255], 40);
      const w = st.box[2] - st.box[0], h = st.box[3] - st.box[1];
      expect(Math.abs(w - h) <= 8 || h <= 8 || w <= 8, `ramka linii ${w} × ${h} nie jest 0°/45°/90°`);
    },
  },
  {
    name: 'Obrys: zwiększenie grubości pogrubia linię',
    async run(a) {
      await vecLayer(a);
      await a.tool('line');
      const field = a.page.locator('label', { hasText: 'Grubość:' }).first().locator('xpath=..').locator('input').first();
      await a.setScrub(field, 20);
      await a.drag([[100, 300], [500, 300]]);
      await a.key('Enter');
      await sleep(300);
      expect(isRed(await pixel(a, 300, 308)), 'linia o grubości 20 px powinna sięgać 8 px od osi');
    },
  },
  {
    name: 'Zaznaczanie wektorowe: kliknięcie w kształt aktywuje „Usuń zaznaczone obiekty”',
    async run(a) {
      await vecLayer(a);
      await shape(a, null, [100, 100, 300, 220]);
      await a.tool('pan');
      const before = await a.page.getByText('Warstwy', { exact: true }).first().isVisible();
      expect(before, 'menu Warstwy niedostępne');
      await selectAt(a, 200, 160);
      eq((await objMenu(a, 'Usuń zaznaczone obiekty')).enabled, true, 'Usuń zaznaczone obiekty');
    },
  },
  {
    name: 'Usuń zaznaczone obiekty kasuje kształt, ale zostawia warstwę',
    async run(a) {
      await vecLayer(a);
      await shape(a, null, [100, 100, 300, 220]);
      await selectAt(a, 200, 160);
      await a.menu('Warstwy', 'Usuń zaznaczone obiekty');
      await sleep(300);
      expect(isWhite(await pixel(a, 200, 160)), 'kształt nadal widoczny');
      eq((await a.layerNames()).length, 3, 'warstwa powinna zostać');
    },
  },
  {
    name: 'Duplikuj zaznaczone obiekty tworzy kopię (więcej pikseli na płótnie lub przesunięta kopia)',
    async run(a) {
      await vecLayer(a);
      await shape(a, null, [100, 100, 200, 160]);
      await a.tool('pan');
      const st0 = await (await a.snap()).stats([0, 0, 800, 600], [255, 255, 255], 40);
      await selectAt(a, 150, 130);
      await a.menu('Warstwy', 'Duplikuj zaznaczone obiekty');
      await sleep(400);
      await a.key('Escape');
      await a.tool('vector-select');
      await a.tool('pan');
      const st1 = await (await a.snap()).stats([0, 0, 800, 600], [255, 255, 255], 40);
      expect(st1.n >= st0.n, `liczba pikseli nie wzrosła (${st0.n} → ${st1.n})`);
    },
  },
  {
    name: 'Przeciągnięcie zaznaczonego obiektu przesuwa go',
    async run(a) {
      await vecLayer(a);
      await shape(a, null, [100, 100, 200, 160]);
      await selectAt(a, 150, 130);
      await a.drag([[150, 130], [450, 330]]);
      await sleep(300);
      expect(isWhite(await pixel(a, 150, 130)), 'obiekt nadal w starym miejscu');
      expect(isRed(await pixel(a, 450, 330)), 'obiekt nie pojawił się w nowym miejscu');
    },
  },
  {
    name: 'Zmiana wypełnienia zaznaczonego obiektu na „brak” zostawia sam obrys',
    async run(a) {
      await vecLayer(a);
      await shape(a, null, [100, 100, 300, 220]);
      await selectAt(a, 200, 160);
      await a.pickOption('Wypełnienie:', 'tylko obrys');
      await sleep(300);
      expect(isWhite(await pixel(a, 200, 160)), 'środek nadal wypełniony');
    },
  },
  {
    name: 'Przekształć na warstwę rastrową zachowuje wygląd i zmienia liczniki w Właściwościach',
    async run(a) {
      await vecLayer(a);
      await shape(a, null, [100, 100, 300, 220]);
      await a.menu('Warstwy', 'Przekształć na warstwę rastrową');
      await sleep(400);
      expect(isRed(await pixel(a, 200, 160)), 'kształt zniknął po rasteryzacji');
      await a.menu('Plik', 'Właściwości dokumentu...');
      await a.waitId('docprops-dialog');
      const t = await a.page.locator('[data-testid=docprops-dialog]').innerText();
      expect(/3 \(3 rastr\.\)/.test(t), 'po rasteryzacji powinny być 3 warstwy rastrowe');
      await a.key('Escape');
    },
  },
  {
    name: 'Maska wektorowa: pozycja menu aktywna tylko na warstwie wektorowej',
    async run(a) {
      eq((await a.menuItemState('Warstwy', 'Dodaj maskę wektorową')).enabled, false, 'na warstwie rastrowej');
      await vecLayer(a);
      eq((await a.menuItemState('Warstwy', 'Dodaj maskę wektorową')).enabled, true, 'na warstwie wektorowej');
    },
  },
  {
    name: 'Dodaj maskę wektorową uaktywnia „Usuń maskę”, a usunięcie ją wyłącza',
    async run(a) {
      await vecLayer(a);
      await a.menu('Warstwy', 'Dodaj maskę wektorową');
      await sleep(300);
      eq((await a.menuItemState('Warstwy', 'Usuń maskę')).enabled, true, 'po dodaniu maski');
      await a.menu('Warstwy', 'Usuń maskę');
      await sleep(300);
      eq((await a.menuItemState('Warstwy', 'Usuń maskę')).enabled, false, 'po usunięciu maski');
    },
  },
  {
    name: 'Dodaj grupę dodaje warstwę grupy',
    async run(a) {
      await a.menu('Warstwy', 'Dodaj grupę');
      await sleep(300);
      eq((await a.layerNames()).length, 3, 'liczba warstw po dodaniu grupy');
    },
  },
  {
    name: 'Odbicie warstwy wektorowej w poziomie odbija zawartość względem jej środka',
    async run(a) {
      await vecLayer(a);
      await shape(a, null, [100, 100, 200, 160]);
      await shape(a, null, [300, 100, 320, 160]);
      await a.menu('Warstwy', 'Odbij w poziomie');
      await sleep(400);
      expect(isRed(await pixel(a, 270, 130)), 'duży kształt powinien przejść na prawą stronę (220–320)');
      expect(isRed(await pixel(a, 110, 130)), 'mały kształt powinien przejść na lewą stronę (100–120)');
      expect(isWhite(await pixel(a, 160, 130)), 'środek między kształtami powinien być pusty');
    },
  },
  {
    name: 'Linia 1 px: w trybie Wektory przy zoomie ≥200% leży na środku piksela dokumentu (jak w trybie Piksele)',
    async run(a) {
      await vecLayer(a);
      await a.tool('line');
      await aaOff(a);
      const field = a.page.locator('label', { hasText: 'Grubość:' }).first().locator('xpath=..').locator('input').first();
      await a.setScrub(field, 1);
      await a.drag([[300, 300], [500, 300]]);
      await a.key('Enter');
      await sleep(300);
      await a.tool('pan');
      await a.clickId('status-render-vectors');
      await sleep(300);
      await a.key('Control+0');
      for (let i = 0; i < 6; i++) {
        await a.key('Control+=');
        const z = parseInt((await a.page.locator('[data-testid=status-zoom-actual]').innerText()).trim());
        if (z >= 200) break;
      }
      await sleep(900);
      const Z = parseInt((await a.page.locator('[data-testid=status-zoom-actual]').innerText()).trim()) / 100;
      const measure = async () => {
        const vr = await a.page.locator('[data-testid=viewport-root]').boundingBox();
        await a.page.mouse.move(vr.x + 12, vr.y + 12);
        await sleep(150);
        const b = await a.docBox();
        const sy = b.y + 300 * Z;
        const buf = await a.page.screenshot({ clip: { x: b.x + 400 * Z - 2, y: sy - 30, width: 4, height: 60 } });
        const rows = await a.aux.evaluate(async (b64) => {
          const img = new Image();
          img.src = 'data:image/png;base64,' + b64;
          await img.decode();
          const c = document.createElement('canvas');
          c.width = img.width; c.height = img.height;
          const x = c.getContext('2d');
          x.drawImage(img, 0, 0);
          const d = x.getImageData(2, 0, 1, img.height).data;
          const r = [];
          for (let i = 0; i < img.height; i++) if (d[i * 4] > 180 && d[i * 4 + 1] < 100 && d[i * 4 + 2] < 100) r.push(i);
          return r;
        }, buf.toString('base64'));
        return { rows, sy: 30 };
      };
      const cen = (m) => (m.rows[0] + m.rows[m.rows.length - 1] + 1) / 2;
      const mv = await measure();
      await a.clickId('status-render-pixels');
      await sleep(900);
      const mp = await measure();
      expect(mv.rows.length > 0 && mp.rows.length > 0, 'brak linii na zrzucie');
      expect(Math.abs(cen(mv) - cen(mp)) <= 0.75, `środek linii: Wektory ${cen(mv)} px, Piksele ${cen(mp)} px ekranu (zoom ${Z})`);
    },
  },
  {
    name: 'Z wygładzaniem: linia 3 px z węzłami na y=300 leży symetrycznie względem węzła (bez przesunięcia o pół piksela)',
    async run(a) {
      await vecLayer(a);
      await a.tool('line');
      const sw = a.page.getByRole('switch', { name: 'Wygładzanie' }).first();
      if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
      await setWidth(a, 3);
      await dragF(a, [[200, 300], [400, 300]]);
      await a.key('Enter');
      await sleep(300);
      await a.tool('pan');
      const v = await a.snap();
      const up = await v.at(300, 298);
      const down = await v.at(300, 301);
      expect(isRed(await v.at(300, 299)) && isRed(await v.at(300, 300)), 'wiersze 299 i 300 powinny być pełne');
      expect(up.every((c, i) => Math.abs(c - down[i]) <= 3), `krawędzie niesymetryczne: ${up} vs ${down}`);
    },
  },
  ...hardEdgeTests(),
];

// ───────── Bez wygładzania obrys przyciąga się do pikseli najbliższych węzłom (węzły stoją w dowolnym punkcie piksela) ─────────
async function aaOff(a) {
  const sw = a.page.getByRole('switch', { name: 'Wygładzanie' }).first();
  if ((await sw.getAttribute('aria-checked')) === 'true') {
    await sw.click();
    await sleep(100);
  }
  expect((await sw.getAttribute('aria-checked')) === 'false', 'nie udało się wyłączyć wygładzania');
}
async function dragF(a, pts) {
  const b = await a.docBox();
  const S = (p) => [b.x + p[0] * b.scale, b.y + p[1] * b.scale];
  const first = S(pts[0]);
  await a.page.mouse.move(first[0], first[1]);
  await a.page.mouse.down();
  for (const p of pts.slice(1)) {
    const q = S(p);
    await a.page.mouse.move(q[0], q[1], { steps: 6 });
  }
  await a.page.mouse.up();
  await sleep(250);
}
async function setWidth(a, w, label = 'Grubość:') {
  const field = a.page.locator('label', { hasText: label }).first().locator('xpath=..').locator('input').first();
  await a.setScrub(field, w);
}
/** Zwraca listę kolumn/wierszy (pikseli dokumentu) wzdłuż odcinka, w których piksel jest czerwony. */
async function redAlong(a, axis, fixed, from, to) {
  await a.tool('pan');
  const v = await a.snap();
  const out = [];
  for (let t = from; t <= to; t++) if (isRed(await (axis === 'x' ? v.at(t, fixed) : v.at(fixed, t)))) out.push(t);
  return out;
}
function hardEdgeTests() {
  const tests = [];
  // linia pozioma w różnych miejscach piksela: [grubość, y początku, oczekiwane wiersze]
  const lineCases = [
    [1, 300.3, [300]], [1, 300.7, [300]],
    [2, 300.3, [299, 300]], [2, 300.7, [300, 301]],
    [3, 300.3, [299, 300, 301]], [3, 300.7, [299, 300, 301]],
    [4, 300.3, [298, 299, 300, 301]], [4, 300.7, [299, 300, 301, 302]],
  ];
  for (const [w, y, rows] of lineCases) {
    tests.push({
      name: `Bez wygładzania: linia ${w} px ze środkiem w y=${y} zajmuje wiersze ${rows.join(', ')}`,
      async run(a) {
        await vecLayer(a);
        await a.tool('line');
        await aaOff(a);
        await setWidth(a, w);
        await dragF(a, [[200.3, y], [400.3, y]]);
        await a.key('Enter');
        await sleep(300);
        const got = await redAlong(a, 'y', 300, 292, 308);
        eq(JSON.stringify(got), JSON.stringify(rows), `wiersze linii ${w} px dla y=${y}`);
      },
    });
  }
  // zamknięty prostokąt (tylko obrys) z wyrównaniem; ramka przeciągnięta od (200.3,200.3) do (300.6,260.6)
  const rectCases = [
    ['Do środka', 1, [200], [300]],
    ['Do środka', 2, [199, 200], [300, 301]],
    ['Do wewnątrz', 2, [200, 201], [299, 300]],
    ['Do wewnątrz', 3, [200, 201, 202], [298, 299, 300]],
    ['Do zewnątrz', 2, [198, 199], [301, 302]],
    ['Do zewnątrz', 1, [199], [301]],
  ];
  for (const [align, w, left, right] of rectCases) {
    tests.push({
      name: `Bez wygładzania: prostokąt, obrys ${w} px „${align}”: lewa krawędź w kolumnach ${left.join(', ')}, prawa w ${right.join(', ')}`,
      async run(a) {
        await vecLayer(a);
        await a.tool('shapes');
        await a.pickOption('Kształt:', 'Prostokąt');
        await a.pickOption('Wypełnienie:', 'tylko obrys');
        await a.pickOption('Wyrównanie:', align);
        await aaOff(a);
        await setWidth(a, w, 'Obrys:');
        await dragF(a, [[200.3, 200.3], [300.6, 260.6]]);
        await a.key('Enter');
        await sleep(300);
        const cols = await redAlong(a, 'x', 230, 190, 310);
        eq(JSON.stringify(cols), JSON.stringify([...left, ...right]), `kolumny obrysu (${align}, ${w})`);
      },
    });
  }
  tests.push({
    name: 'Bez wygładzania: krzywa otwarta 1 px z węzłami w dowolnych punktach piksela rysuje się jako linia 1 px',
    async run(a) {
      await vecLayer(a);
      await a.tool('bezier');
      await aaOff(a);
      await setWidth(a, 1);
      const b = await a.docBox();
      const S = (x, y) => [b.x + x * b.scale, b.y + y * b.scale];
      for (const [x, y] of [[200.4, 300.4], [300.4, 300.4], [400.4, 300.4]]) {
        const p = S(x, y);
        await a.page.mouse.click(p[0], p[1]);
        await sleep(80);
      }
      await a.rclick(500, 500);
      await sleep(300);
      await a.key('Enter');
      await sleep(300);
      const got = await redAlong(a, 'y', 300, 294, 306);
      eq(JSON.stringify(got), JSON.stringify([300]), 'wiersze krzywej 1 px');
    },
  });
  tests.push({
    name: 'Manipulacja po „Przekształć zawartość” z warstwy rastrowej: przeciągnięcie zaznacza obiekty ramką (nie przesuwa warstwy)',
    async run(a) {
      await a.tool('transform-content');
      await sleep(300);
      await a.menu('Warstwy', 'Dodaj warstwę wektorową');
      await sleep(400);
      await a.tool('shapes');
      await a.pickOption('Wypełnienie:', 'kolor główny');
      await a.drag([[100, 100], [200, 180]]);
      await a.key('Enter');
      await sleep(300);
      await a.tool('vector-select');
      await a.drag([[50, 50], [300, 260]]);
      await sleep(300);
      await a.key('Delete');
      await sleep(400);
      const st = await (await a.snap()).stats([100, 100, 200, 180], [255, 0, 0], 60);
      expect(st.n === 100 * 80, 'ramka nie zaznaczyła obiektu: kształt nadal widoczny (pikseli czerwonych: ' + (100 * 80 - st.n) + ')');
    },
  });
  return tests;
}
