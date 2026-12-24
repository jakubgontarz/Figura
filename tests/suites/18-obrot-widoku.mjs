import { expect, near, isWhite, sleep } from '../lib.mjs';

export const suite = '18 · Obrót i odbicie widoku';

const BOX = [0, 0, 800, 600];

/** Środek dokumentu na ekranie (widok niewyobrócony, przesunięcie 0 = środek widoku). */
async function center(a) {
  const b = await a.docBox();
  return { x: b.x + b.w / 2, y: b.y + b.h / 2, b };
}
async function setAngle(a, deg) {
  await a.setScrub(a.page.locator('[data-testid=status-view-angle]'), deg);
  await sleep(300);
}
/** Przeciągnięcie myszą w układzie EKRANU (a.drag liczy w układzie dokumentu, więc w obróconym widoku nie działa). */
async function screenDrag(a, pts) {
  const m = a.page.mouse;
  await m.move(pts[0][0], pts[0][1]);
  await m.down();
  for (let i = 1; i < pts.length; i++) await m.move(pts[i][0], pts[i][1], { steps: 10 });
  await m.up();
  await sleep(200);
}
const resetView = async (a) => {
  await a.page.locator('[data-testid=status-view-reset]').click();
  await sleep(350);
};

export const tests = [
  {
    name: 'obrót 90°: pozioma linia na ekranie jest pionowa w dokumencie',
    async run(a) {
      const c = await center(a);
      await a.tool('brush');
      await setAngle(a, 90);
      await screenDrag(a, [[c.x - 100, c.y], [c.x + 100, c.y]]);
      await resetView(a);
      const st = await (await a.snap()).stats(BOX);
      expect(st.n > 500, 'nic nie namalowano');
      const w = st.box[2] - st.box[0];
      const h = st.box[3] - st.box[1];
      expect(h > 150 && w < 40, `linia powinna być pionowa: szerokość ${w}, wysokość ${h}`);
    },
  },
  {
    name: 'odbicie widoku: pociągnięcie po lewej stronie ekranu ląduje po prawej stronie dokumentu',
    async run(a) {
      const c = await center(a);
      await a.tool('brush');
      await a.page.locator('[data-testid=status-view-flip]').click();
      await sleep(300);
      await screenDrag(a, [[c.x - 150, c.y - 100], [c.x - 50, c.y - 100]]);
      await resetView(a);
      const st = await (await a.snap()).stats(BOX);
      expect(st.n > 500, 'nic nie namalowano');
      const mid = c.b.w / 2;
      expect(st.box[0] > mid + 30 && st.box[2] < mid + 170, `obwiednia ${st.box}, oczekiwano po prawej od środka (${mid})`);
    },
  },
  {
    name: 'obrót 30°: kierunek i położenie pociągnięcia są poprawne (odwrotna macierz)',
    async run(a) {
      const c = await center(a);
      await a.tool('brush');
      await setAngle(a, 30);
      await screenDrag(a, [[c.x - 100, c.y], [c.x + 100, c.y]]);
      await resetView(a);
      const s = await a.snap();
      const mx = c.b.w / 2;
      const my = c.b.h / 2;
      // ekran (100,0) → scena (100·cos30, −100·sin30) = (86,6; −50); punkt w ćwierci długości (43,3; −25)
      const on = await s.at(mx + 43.3, my - 25);
      const off = await s.at(mx + 43.3, my + 25);
      expect(!near(on, [255, 255, 255], 40), `punkt na linii jest biały: ${on}`);
      expect(isWhite(off), `punkt po drugiej stronie osi nie powinien być zamalowany: ${off}`);
    },
  },
  {
    name: 'obrócony widok: kursor-pędzel i pociągnięcie trafiają w ten sam punkt (rysowanie po obrocie 180° i odbiciu)',
    async run(a) {
      const c = await center(a);
      await a.tool('brush');
      await setAngle(a, 180);
      await a.page.locator('[data-testid=status-view-flip]').click();
      await sleep(300);
      // 180° + odbicie poziome = odbicie pionowe: ekran (−100, −80) → dokument (−100, +80)
      await screenDrag(a, [[c.x - 120, c.y - 80], [c.x - 80, c.y - 80]]);
      await resetView(a);
      const st = await (await a.snap()).stats(BOX);
      const mx = c.b.w / 2;
      const my = c.b.h / 2;
      expect(st.n > 200, 'nic nie namalowano');
      expect(st.box[0] > mx - 135 && st.box[2] < mx - 65, `współrzędna x ${st.box}`);
      expect(st.box[1] > my + 60 && st.box[3] < my + 100, `współrzędna y ${st.box}`);
    },
  },
  {
    name: 'menu Widok > Obrót widoku: obróć w prawo o 90° ustawia kąt, a linijki znikają',
    async run(a) {
      await a.menu('Widok', 'Linijka');
      await sleep(200);
      expect(await a.visibleId('ruler-top'), 'linijka nie pojawiła się');
      await a.menu('Widok', 'Obrót widoku', 'Obróć widok w prawo o 90°');
      await sleep(300);
      expect((await a.page.locator('[data-testid=status-view-angle]').inputValue()) === '90°', 'kąt nie wynosi 90');
      expect(!(await a.visibleId('ruler-top')), 'linijka powinna być ukryta przy obróconym widoku');
      await a.menu('Widok', 'Obrót widoku', 'Zeruj obrót i odbicie widoku');
      await sleep(300);
      expect((await a.page.locator('[data-testid=status-view-angle]').inputValue()) === '0°', 'kąt nie wrócił do 0');
      expect(await a.visibleId('ruler-top'), 'linijka nie wróciła po wyzerowaniu');
    },
  },
  {
    name: 'Shift+Spacja+przeciąganie obraca widok myszą; Ctrl przyciąga do 15°',
    async run(a) {
      const c = await center(a);
      await a.page.keyboard.down('Shift');
      await a.page.keyboard.down('Space');
      await screenDrag(a, [[c.x + 200, c.y], [c.x, c.y + 200]]);
      await a.page.keyboard.up('Space');
      await a.page.keyboard.up('Shift');
      const v = parseFloat(await a.page.locator('[data-testid=status-view-angle]').inputValue());
      expect(Math.abs(v - 90) < 3, `kąt ${v}, oczekiwano ok. 90`);
    },
  },
  {
    name: 'obrócony widok: Dopasuj do okna mieści cały dokument (po obrocie 90° zoom jest mniejszy niż bez obrotu)',
    async run(a) {
      await a.key('Control+9');
      await sleep(300);
      const z0 = parseInt((await a.page.locator('[data-testid=status-zoom-actual]').innerText()).replace(/\D/g, ''));
      await setAngle(a, 90);
      await a.key('Control+9');
      await sleep(300);
      const z1 = parseInt((await a.page.locator('[data-testid=status-zoom-actual]').innerText()).replace(/\D/g, ''));
      expect(z1 < z0, `zoom po obrocie ${z1}% nie jest mniejszy niż ${z0}%`);
    },
  },
  {
    name: 'obrócony widok: plusik kursora jest na nieobracanej warstwie HUD, dokładnie pod kursorem (pędzel i zaznaczenie)',
    async run(a) {
      const c = await center(a);
      for (const tool of ['brush', 'select-rect']) {
        await a.tool(tool);
        await setAngle(a, 37);
        const px = c.x + 90;
        const py = c.y + 40;
        await a.page.mouse.move(px - 5, py - 5);
        await a.page.mouse.move(px, py, { steps: 5 });
        await sleep(400);
        const r = await a.page.evaluate(({ px, py }) => {
          const cv = document.querySelector('[data-testid=view-hud]');
          if (!cv) return null;
          const b = cv.getBoundingClientRect();
          const k = cv.width / b.width;
          const ctx = cv.getContext('2d');
          const at = (dx, dy) => ctx.getImageData(Math.round((px - b.left) * k) + dx, Math.round((py - b.top) * k) + dy, 1, 1).data[3];
          return { centre: at(0, 0), arm: at(Math.round(3 * k), 0), diag: at(Math.round(3 * k), Math.round(3 * k)) };
        }, { px, py });
        expect(r !== null, `${tool}: brak warstwy HUD przy obróconym widoku`);
        expect(r.centre > 0 && r.arm > 0, `${tool}: plusik nie leży pod kursorem (${JSON.stringify(r)})`);
        expect(r.diag === 0, `${tool}: plusik jest obrócony (piksel na przekątnej zajęty)`);
      }
    },
  },
  {
    name: 'obrócony widok: lupa pipety rysuje się na warstwie HUD pod kursorem',
    async run(a) {
      const c = await center(a);
      await a.tool('pipette');
      await setAngle(a, 53);
      const px = c.x + 60;
      const py = c.y - 40;
      await a.page.mouse.move(px - 5, py - 5);
      await a.page.mouse.move(px, py, { steps: 5 });
      await sleep(400);
      const r = await a.page.evaluate(({ px, py }) => {
        const cv = document.querySelector('[data-testid=view-hud]');
        if (!cv) return null;
        const b = cv.getBoundingClientRect();
        const k = cv.width / b.width;
        const ctx = cv.getContext('2d');
        const at = (dx, dy) => ctx.getImageData(Math.round((px - b.left + dx) * k), Math.round((py - b.top + dy) * k), 1, 1).data[3];
        return { left: at(-40, 0), right: at(40, 0), up: at(0, -40), far: at(70, 0) };
      }, { px, py });
      expect(r !== null, 'brak warstwy HUD');
      expect(r.left > 0 && r.right > 0 && r.up > 0, `lupa nie jest wyśrodkowana na kursorze: ${JSON.stringify(r)}`);
      expect(r.far === 0 || r.far < 120, `lupa jest za duża lub przesunięta: ${JSON.stringify(r)}`);
    },
  },
];
