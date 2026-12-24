import { expect, sleep } from '../lib.mjs';

export const suite = '14 · Test dymny: każda pozycja menu bez błędów';

// pozycje, które otwierają natywne okna systemu lub zamykają kartę: sprawdzone osobno (11-pliki)
const ITEMS = {
  Plik: ['Nowy...', 'Nowy ze schowka', 'Eksportuj...', 'Drukuj...', 'Właściwości dokumentu...'],
  Edycja: ['Cofnij', 'Historia operacji', 'Wytnij', 'Kopiuj', 'Kopiuj spłaszczone', 'Wklej', 'Wklej do nowej warstwy rastrowej', 'Wklej do nowej warstwy wektorowej', 'Wyczyść', 'Wypełnij kolorem podstawowym', 'Wypełnij kolorem dodatkowym', 'Gradient (presety i punkty)...', 'Ustawienia pędzla...', 'Ustawienia...'],
  Zaznacz: ['Zaznacz wszystko', 'Odwróć zaznaczenie'],
  Widok: ['Powiększ', 'Zmniejsz', 'Dopasuj do okna', 'Rozmiar rzeczywisty', 'Siatka', 'Linijka', 'Prowadnice', 'Pokazuj efekty'],
  Obraz: ['Przytnij do przezroczystości', 'Zmień rozmiar...', 'Rozmiar płótna...', 'Odbij w poziomie', 'Odbij w pionie', 'Obróć w prawo', 'Obróć w lewo', 'Obróć o 180°', 'Spłaszcz'],
  Warstwy: ['Dodaj warstwę rastrową', 'Dodaj warstwę wektorową', 'Dodaj grupę', 'Usuń warstwę', 'Duplikuj', 'Spłaszcz w dół', 'Spłaszcz wszystko', 'Ukryj warstwę', 'Zablokuj warstwę', 'Przekształć na warstwę wektorową', 'Odbij w poziomie', 'Odbij w pionie', 'Obróć w prawo', 'Obróć w lewo', 'Obróć o 180°', 'Tryb mieszania...', 'Krycie...', 'Przesuń w dół', 'Dodaj maskę rastrową', 'Dodaj stylizacje'],
};

async function settle(a) {
  await sleep(450);
  // zamknij ewentualne okno dialogowe / menu
  for (let i = 0; i < 3; i++) {
    const open = await a.page.locator('[role=dialog], [data-testid$=-dialog], [data-testid$=-modal]').count();
    if (!open) break;
    await a.page.keyboard.press('Escape');
    await sleep(250);
  }
  await a.page.mouse.click(5, 5);
}

export const tests = Object.entries(ITEMS).flatMap(([top, items]) =>
  items.map((item) => ({
    name: `Menu ${top} > ${item}`,
    async run(a) {
      a.page.on('dialog', (d) => d.dismiss().catch(() => {}));
      // trochę zawartości, żeby pozycje zależne od zawartości były aktywne
      await a.tool('brush');
      await a.drag([[100, 100], [300, 200]]);
      await a.tool('select-rect');
      await a.drag([[120, 110], [220, 180]]);
      await a.menu(top, item);
      await settle(a);
      const sz = await a.docSize();
      expect(sz && sz.w > 0, 'program przestał odpowiadać po wywołaniu polecenia');
    },
  })),
);
