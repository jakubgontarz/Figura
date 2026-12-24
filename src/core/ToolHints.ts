/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { type ToolType } from './types.ts';
import { toolKeyLabel } from './ToolKeys.ts';

/**
 * Krótkie podpowiedzi do narzędzi, wyświetlane w wolnym miejscu paska statusu.
 * Każda podaje, co robi narzędzie i jakich klawiszy lub przycisków myszy można w nim użyć (Shift, Alt, Ctrl, PPM, Enter, Esc).
 * Tekst jednej linii (pasek ucina nadmiar i pokazuje całość w dymku), więc najważniejsze rzeczy są na początku.
 */
const BRUSH_ADJUST = 'Alt+przeciąganie – rozmiar i twardość';
const BRUSH_ADJUST_SIZE = 'Alt+przeciąganie – rozmiar';
const BRUSH_DLG = 'F5 – ustawienia pędzla (kształt, nacisk pisaka)';

const HINTS: Record<ToolType, { name: string; text: string }> = {
  brush: {
    name: 'Pędzel',
    text: `Przeciągnij, aby malować. Shift+klik – linia prosta, ${BRUSH_ADJUST}, Ctrl+Alt+przeciąganie – odstępy i krycie, Ctrl – pipeta, PPM – kolor dodatkowy, ${BRUSH_DLG}`,
  },
  eraser: {
    name: 'Gumka',
    text: `Przeciągnij, aby wymazywać. Shift+klik – linia prosta, ${BRUSH_ADJUST}, Ctrl+Alt+przeciąganie – odstępy i krycie, [ ] – rozmiar, ${BRUSH_DLG}`,
  },
  'correction-brush': {
    name: 'Pędzel korekcyjny',
    text: `Maluj, aby miejscowo rozjaśniać, rozmywać lub zmieniać nasycenie (rodzaj i intensywność na pasku opcji). ${BRUSH_ADJUST}`,
  },
  'color-replace': {
    name: 'Zmiana koloru',
    text: `Maluj po obrazie, aby zamienić próbkowany kolor (albo kolor dodatkowy) na kolor główny. Tolerancja na pasku opcji. ${BRUSH_ADJUST}`,
  },
  stamp: {
    name: 'Pieczątka',
    text: `Ctrl+klik – wskaż punkt źródłowy, potem maluj, aby powielać obraz. ${BRUSH_ADJUST}`,
  },
  deform: {
    name: 'Deformacja',
    text: `Przeciągaj po obrazie, aby go przesuwać, zwiększać, zmniejszać lub obracać (rodzaj działania na pasku opcji). ${BRUSH_ADJUST}`,
  },
  patch: {
    name: 'Łatka',
    text: `Zamaluj obiekt do usunięcia – po puszczeniu przycisku miejsce zostanie wypełnione treścią z otoczenia (zakres poszerzenia i jakość na pasku opcji). Esc w trakcie liczenia – anuluj. ${BRUSH_ADJUST_SIZE}`,
  },
  pipette: {
    name: 'Pipeta',
    text: 'Kliknij lub przeciągnij po obrazie, aby pobrać kolor główny. PPM – kolor dodatkowy. W innych narzędziach działa to samo pod Ctrl',
  },
  'select-rect': {
    name: 'Zaznaczenie kształtem',
    text: 'Przeciągnij, aby zaznaczyć wybrany kształt (prostokąt, elipsa, gwiazda… – lista na pasku opcji). Shift – kwadrat/koło (proporcje 1:1). Ctrl – dodaj do zaznaczenia, Alt – odejmij, Ctrl+Alt – część wspólna',
  },
  'select-lasso': {
    name: 'Zaznaczanie odręczne',
    text: 'Przeciągnij, aby obrysować obszar. Tryb punkt po punkcie: Enter – zatwierdź, Backspace – cofnij punkt, Esc – anuluj. Ctrl dodaje, Alt odejmuje',
  },
  'magic-wand': {
    name: 'Magiczna różdżka',
    text: 'Kliknij kolor, aby zaznaczyć podobne piksele (tolerancja na pasku opcji). Ctrl – dodaj, Alt – odejmij, Ctrl+Alt – część wspólna',
  },
  'ai-select': {
    name: 'Zaznaczenie AI',
    text: 'Klik – obiekt, przeciągnięcie – ramka wokół obiektu (tryb Pędzel: maluj po obiekcie). Alt – punkt „tu nie”, Ctrl – dodaj kolejny obiekt, Shift – odejmij obiekt, Tab – inny wariant, Enter – zatwierdź, Esc – anuluj',
  },
  'transform-selection': {
    name: 'Przekształć zaznaczenie',
    text: 'Przeciągaj uchwyty ramki, aby zmienić obrys zaznaczenia (bez ruszania pikseli). Shift – proporcje lub krok, Alt – od środka. Enter zatwierdza, Esc anuluje',
  },
  'transform-content': {
    name: 'Przekształć zawartość',
    text: 'Przeciągaj uchwyty, aby przesunąć, skalować lub obrócić piksele zaznaczenia lub warstwy. Shift – proporcje lub krok, Alt – od środka. Enter zatwierdza, Esc anuluje',
  },
  bucket: {
    name: 'Wypełnienie',
    text: 'Kliknij obszar, aby go wypełnić kolorem głównym (PPM – dodatkowym). Tolerancja na pasku opcji. Enter zatwierdza podgląd, Esc anuluje',
  },
  gradient: {
    name: 'Gradient',
    text: 'Przeciągnij od początku do końca gradientu (PPM – od koloru dodatkowego). Enter zatwierdza podgląd, Esc anuluje',
  },
  shapes: {
    name: 'Kształty',
    text: 'Przeciągnij, aby narysować kształt. Shift – proporcje (np. kwadrat, koło), Alt – od środka. Enter zatwierdza, Esc anuluje',
  },
  line: {
    name: 'Linia prosta',
    text: 'Przeciągnij, aby narysować linię. Shift – kąty co 45°. Enter zatwierdza, Esc anuluje',
  },
  bezier: {
    name: 'Krzywa',
    text: 'Klik – dodaj punkt, przeciągnięcie – wygnij krzywą. Enter – zakończ, Backspace – usuń punkt, Ctrl+Backspace – usuń całą krzywą, Esc – anuluj',
  },
  text: {
    name: 'Tekst',
    text: 'Kliknij lub przeciągnij ramkę i pisz. Enter – nowa linia, Ctrl+Enter – zatwierdź, Esc – anuluj. Ctrl+B / I / U – styl',
  },
  'vector-select': {
    name: 'Manipulacja',
    text: 'Kliknij obiekt wektorowy, aby go zaznaczyć i przesuwać; uchwyty zmieniają kształt. Ctrl – dodaj do zaznaczenia, Alt – odejmij. Delete usuwa, Esc odznacza',
  },
  pen: {
    name: 'Pisak',
    text: 'Przeciągnij, aby narysować swobodną krzywą wektorową. Enter zatwierdza, Esc anuluje',
  },
  'smart-object': {
    name: 'Obiekt inteligentny',
    text: 'Kliknij lub przeciągnij (Shift – proporcje płótna), aby wstawić obraz. Dwuklik na obiekcie otwiera jego dokument w zakładce',
  },
  guides: {
    name: 'Prowadnice',
    text: 'Kliknij, aby wstawić prowadnicę. Przeciągnij ją, aby przesunąć; wyciągnięcie poza obraz lub Delete usuwa. Prowadnice można też wyciągnąć z linijek',
  },
  pan: {
    name: 'Nawigacja',
    text: 'Przeciągnij, aby przesuwać widok. W każdym narzędziu to samo robi przytrzymana spacja',
  },
  zoom: {
    name: 'Lupa',
    text: 'Klik lub rozciągnięcie ramki – przybliż. Shift+klik lub PPM – oddal. Ctrl+0 – rozmiar rzeczywisty, Ctrl+9 – dopasuj do okna',
  },
};

/** Podpowiedź do paska statusu: „Nazwa (klawisz)” oraz opis. */
export function toolHint(tool: ToolType): { title: string; text: string } | null {
  const h = HINTS[tool];
  if (!h) return null;
  const key = toolKeyLabel(tool);
  return { title: key && key !== 'brak' ? `${h.name} (${key})` : h.name, text: h.text };
}

/**
 * Podpowiedzi (atrybut title) mają się pokazywać tylko wtedy, gdy kursor wisi nad elementem. Gdy użytkownik wciska przycisk myszy
 * (przeciąga suwak, klika), przeglądarka nie powinna wyskakiwać z podpowiedzią pod kursorem, więc na czas wciśnięcia
 * atrybut title jest tymczasowo zdejmowany z elementu i jego przodków, a po puszczeniu przywracany.
 */
export function installTooltipSuppress(): void {
  let held: { el: Element; title: string }[] = [];

  const restore = () => {
    for (const { el, title } of held) {
      if (el.isConnected && !el.hasAttribute('title')) el.setAttribute('title', title);
    }
    held = [];
  };

  window.addEventListener(
    'pointerdown',
    (e) => {
      restore();
      let el = e.target instanceof Element ? e.target : null;
      while (el) {
        const t = el.getAttribute('title');
        if (t) {
          held.push({ el, title: t });
          el.removeAttribute('title');
        }
        el = el.parentElement;
      }
    },
    true
  );
  // puszczenie przycisku (także przy zablokowanym wskaźniku, gdy zdarzenie trafia do innego elementu) i utrata okna
  window.addEventListener('pointerup', restore, true);
  window.addEventListener('pointercancel', restore, true);
  window.addEventListener('blur', restore);
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement) restore();
  });
}
