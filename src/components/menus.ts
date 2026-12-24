/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/** Budowniczowie menu paska górnego: Plik, Edycja, Zaznacz, Widok, Obraz, Warstwy. */
import type { MenuEntry } from './MenuBar.tsx';
import type { RecentItem } from '../core/Recent.ts';
import type { Layer } from '../core/Layer.ts';
import { CORRECTION_DEFS, FILTER_DEFS, CorrectionType } from '../core/Corrections.ts';
import type { LayerTransformOp } from '../core/VectorObjects.ts';
import { LENGTH_UNITS, LengthUnit, UNIT_LABEL } from '../core/Units.ts';
import { SYMMETRY_LABEL, SYMMETRY_MODES, type SymmetryState } from '../core/Symmetry.ts';

// ---- file ----
/** Działania menu „Plik” (App.tsx wiąże je ze stanem zakładek). */
export interface FileMenuActions {
  newDoc: () => void;
  newFromClipboard: () => void;
  open: () => void;
  openRecent: (item: RecentItem) => void;
  clearRecent: () => void;
  save: () => void;
  saveAs: () => void;
  saveAll: () => void;
  exportAs: () => void;
  importPdn: () => void;
  importPsd: () => void;
  print: () => void;
  properties: () => void;
  close: () => void;
  closeAll: () => void;
  exit: () => void;
}

export interface FileMenuState {
  hasDoc: boolean;
  /** Liczba dokumentów z niezapisanymi zmianami */
  dirtyCount: number;
  activeDirty: boolean;
  recents: RecentItem[];
  /** Wyjście z programu ma sens tylko w aplikacji natywnej (w przeglądarce zamyka się kartę) */
  canExit: boolean;
}

const sep: MenuEntry = { sep: true };

export function buildFileMenu(state: FileMenuState, act: FileMenuActions): MenuEntry[] {
  const none = !state.hasDoc;
  const recent: MenuEntry[] = state.recents.length
    ? [
        ...state.recents.map<MenuEntry>((r, i) => ({
          label: `${i + 1}. ${r.name}`,
          testId: `menu-recent-${i}`,
          onClick: () => act.openRecent(r),
        })),
        sep,
        { label: 'Wyczyść listę', testId: 'menu-recent-clear', onClick: act.clearRecent },
      ]
    : [{ label: 'Brak ostatnio otwartych plików', disabled: true }];
  return [
    { label: 'Nowy...', testId: 'menu-new', onClick: act.newDoc, hint: 'Ctrl+N' },
    { label: 'Nowy ze schowka', testId: 'menu-new-clipboard', onClick: act.newFromClipboard },
    { label: 'Otwórz...', testId: 'menu-open', onClick: act.open, hint: 'Ctrl+O' },
    { label: 'Najnowsze', testId: 'menu-recent', submenu: recent },
    { label: 'Importuj', testId: 'menu-import', submenu: [{ label: 'Paint.NET (.pdn)...', testId: 'menu-import-pdn', onClick: act.importPdn }, { label: 'Photoshop (.psd, .psb)...', testId: 'menu-import-psd', onClick: act.importPsd }] },
    sep,
    { label: 'Zapisz', testId: 'menu-save', onClick: act.save, disabled: none, hint: 'Ctrl+S' },
    { label: 'Zapisz jako...', testId: 'menu-save-as', onClick: act.saveAs, disabled: none, hint: 'Ctrl+Shift+S' },
    { label: 'Zapisz wszystkie', testId: 'menu-save-all', onClick: act.saveAll, disabled: state.dirtyCount === 0, hint: 'Ctrl+Alt+S' },
    sep,
    { label: 'Eksportuj...', testId: 'menu-export', onClick: act.exportAs, disabled: none, hint: 'Ctrl+Shift+E' },
    { label: 'Drukuj...', testId: 'menu-print', onClick: act.print, disabled: none, hint: 'Ctrl+P' },
    { label: 'Właściwości dokumentu...', testId: 'menu-properties', onClick: act.properties, disabled: none, hint: 'Alt+Enter' },
    sep,
    { label: 'Zamknij', testId: 'menu-close', onClick: act.close, disabled: none, hint: 'Ctrl+W' },
    { label: 'Zamknij wszystkie', testId: 'menu-close-all', onClick: act.closeAll, disabled: none, hint: 'Ctrl+Alt+W' },
    sep,
    { label: state.canExit ? 'Wyjdź' : 'Wyjdź (zamknij kartę)', testId: 'menu-exit', onClick: act.exit, hint: 'Ctrl+Q' },
  ];
}

// ---- edit ----
/** Działania menu „Edycja” (App.tsx wiąże je z silnikiem aktywnej zakładki). */
export interface EditMenuActions {
  undo: () => void;
  redo: () => void;
  goToHistory: (index: number) => void;
  cut: () => void;
  copy: () => void;
  copyMerged: () => void;
  paste: () => void;
  pasteNewRaster: () => void;
  pasteNewVector: () => void;
  clear: () => void;
  fillPrimary: () => void;
  fillSecondary: () => void;
  toggleSnap: () => void;
  setSymmetry: (patch: Partial<SymmetryState>) => void;
  openSettings: () => void;
  openBrush: () => void;
  openGradient: () => void;
}

export interface EditMenuState {
  canUndo: boolean;
  canRedo: boolean;
  /** Nazwy kroków historii (najstarszy pierwszy) i liczba kroków wykonanych */
  history: { labels: string[]; current: number };
  snap: boolean;
  symmetry: SymmetryState;
}

/** Najwięcej kroków historii widocznych w podmenu (okno wokół bieżącego kroku) */
const HISTORY_WINDOW = 24;

/** Menu „Edycja”. `state` = null oznacza brak dokumentu: wszystko poza Ustawieniami jest wyszarzone. */
export function buildEditMenu(state: EditMenuState | null, act: EditMenuActions): MenuEntry[] {
  const none = !state;
  let historySub: MenuEntry[] = [{ label: 'Brak kroków', disabled: true }];
  if (state) {
    const { labels, current } = state.history;
    const total = labels.length;
    const start = Math.max(0, Math.min(current - Math.floor(HISTORY_WINDOW / 2), total - HISTORY_WINDOW));
    const end = Math.min(total, start + HISTORY_WINDOW);
    const rows: MenuEntry[] = [];
    if (start > 0) rows.push({ label: `… ${start} wcześniejszych kroków (panel Historia)`, disabled: true });
    else rows.push({ label: 'Początek historii', checked: current === 0, onClick: () => act.goToHistory(0) });
    for (let i = start; i < end; i++) {
      rows.push({ label: labels[i], checked: current === i + 1, onClick: () => act.goToHistory(i + 1) });
    }
    if (end < total) rows.push({ label: `… ${total - end} dalszych kroków (panel Historia)`, disabled: true });
    if (total > 0) historySub = rows;
  }
  return [
    { label: 'Cofnij', onClick: act.undo, disabled: none || !state!.canUndo, hint: 'Ctrl+Z' },
    { label: 'Ponów', onClick: act.redo, disabled: none || !state!.canRedo, hint: 'Ctrl+Y' },
    { label: 'Historia operacji', submenu: historySub, disabled: none },
    sep,
    { label: 'Wytnij', onClick: act.cut, disabled: none, hint: 'Ctrl+X' },
    { label: 'Kopiuj', onClick: act.copy, disabled: none, hint: 'Ctrl+C' },
    { label: 'Kopiuj spłaszczone', onClick: act.copyMerged, disabled: none, hint: 'Ctrl+Shift+C' },
    { label: 'Wklej', onClick: act.paste, disabled: none, hint: 'Ctrl+V' },
    { label: 'Wklej do nowej warstwy rastrowej', onClick: act.pasteNewRaster, disabled: none },
    { label: 'Wklej do nowej warstwy wektorowej', onClick: act.pasteNewVector, disabled: none },
    sep,
    { label: 'Wyczyść', onClick: act.clear, disabled: none, hint: 'Del' },
    { label: 'Wypełnij kolorem podstawowym', onClick: act.fillPrimary, disabled: none },
    { label: 'Wypełnij kolorem dodatkowym', onClick: act.fillSecondary, disabled: none },
    sep,
    { label: 'Przyciąganie', onClick: act.toggleSnap, disabled: none, checked: !!state?.snap },
    {
      label: 'Symetria rysowania',
      testId: 'menu-symmetry',
      disabled: none,
      submenu: [
        ...SYMMETRY_MODES.map((m): MenuEntry => ({ label: SYMMETRY_LABEL[m], checked: state?.symmetry.mode === m, onClick: () => act.setSymmetry({ mode: m }) })),
        sep,
        {
          label: `Liczba powtórzeń (promieniowa, kalejdoskop): ${state?.symmetry.axes ?? 6}`,
          submenu: [2, 3, 4, 5, 6, 8, 10, 12, 16, 24].map((n): MenuEntry => ({ label: String(n), checked: state?.symmetry.axes === n, onClick: () => act.setSymmetry({ axes: n }) })),
        },
      ],
    },
    { label: 'Gradient (presety i punkty)...', testId: 'menu-gradient-settings', onClick: act.openGradient },
    { label: 'Ustawienia pędzla...', testId: 'menu-brush-settings', onClick: act.openBrush, hint: 'F5' },
    { label: 'Ustawienia...', testId: 'menu-settings', onClick: act.openSettings },
  ];
}

// ---- selection ----
/** Działania menu „Zaznacz” (App.tsx wiąże je z silnikiem i oknami). */
export interface SelectionMenuActions {
  selectAll: () => void;
  deselect: () => void;
  invert: () => void;
  openOffset: () => void;
  openSmooth: () => void;
  openBorder: () => void;
  saveSelection: () => void;
  loadSelection: (channelId: string) => void;
}

export interface SelectionMenuState {
  hasSelection: boolean;
  /** zapisane zaznaczenia = kanały alfa dokumentu */
  channels: { id: string; name: string }[];
}


/** Menu „Zaznacz”. `state` = null oznacza brak dokumentu: wszystkie pozycje są wyszarzone. */
export function buildSelectionMenu(state: SelectionMenuState | null, act: SelectionMenuActions): MenuEntry[] {
  const none = !state;
  const sel = !!state?.hasSelection;
  const chans = state?.channels ?? [];
  return [
    { label: 'Zaznacz wszystko', onClick: act.selectAll, disabled: none, hint: 'Ctrl+A' },
    { label: 'Odznacz', onClick: act.deselect, disabled: none || !sel, hint: 'Ctrl+D' },
    { label: 'Odwróć zaznaczenie', onClick: act.invert, disabled: none, hint: 'Ctrl+I' },
    sep,
    { label: 'Rozszerz/zmniejsz zaznaczenie...', onClick: act.openOffset, disabled: none || !sel },
    { label: 'Wygładź zaznaczenie...', onClick: act.openSmooth, disabled: none || !sel },
    { label: 'Obramowanie zaznaczenia...', onClick: act.openBorder, disabled: none || !sel },
    sep,
    { label: 'Zapisz zaznaczenie', onClick: act.saveSelection, disabled: none || !sel },
    {
      label: 'Wczytaj zaznaczenie',
      disabled: none || chans.length === 0,
      submenu: chans.map((c) => ({ label: c.name, onClick: () => act.loadSelection(c.id) })),
    },
  ];
}

// ---- view ----
/** Działania menu „Widok” (App.tsx wiąże je z widokiem aktywnej zakładki). */
export interface ViewMenuActions {
  zoomIn: () => void;
  zoomOut: () => void;
  fitWindow: () => void;
  fitSelection: () => void;
  actualSize: () => void;
  /** obrót widoku o podany kąt (stopnie, + = w prawo) */
  rotateView: (deltaDeg: number) => void;
  flipView: () => void;
  resetRotation: () => void;
  setUnit: (u: LengthUnit) => void;
  toggleGrid: () => void;
  toggleRulers: () => void;
  toggleGuides: () => void;
  toggleEffects: () => void;
}

export interface ViewMenuState {
  hasSelection: boolean;
  unit: LengthUnit;
  unitsLocked: boolean;
  gridVisible: boolean;
  rulersVisible: boolean;
  guidesVisible: boolean;
  effectsVisible: boolean;
  viewFlipped: boolean;
  viewRotated: boolean;
}


/** Menu „Widok”. `state` = null oznacza brak dokumentu: wszystkie pozycje są wyszarzone. */
export function buildViewMenu(state: ViewMenuState | null, act: ViewMenuActions): MenuEntry[] {
  const none = !state;
  return [
    { label: 'Powiększ', onClick: act.zoomIn, disabled: none, hint: 'Ctrl++' },
    { label: 'Zmniejsz', onClick: act.zoomOut, disabled: none, hint: 'Ctrl+−' },
    { label: 'Dopasuj do okna', onClick: act.fitWindow, disabled: none, hint: 'Ctrl+9' },
    { label: 'Dopasuj do zaznaczenia', onClick: act.fitSelection, disabled: none || !state!.hasSelection },
    { label: 'Rozmiar rzeczywisty', onClick: act.actualSize, disabled: none, hint: 'Ctrl+0' },
    sep,
    {
      label: 'Obrót widoku',
      disabled: none,
      submenu: [
        { label: 'Obróć widok w prawo o 15°', onClick: () => act.rotateView(15) },
        { label: 'Obróć widok w lewo o 15°', onClick: () => act.rotateView(-15) },
        { label: 'Obróć widok w prawo o 90°', onClick: () => act.rotateView(90) },
        { label: 'Obróć widok w lewo o 90°', onClick: () => act.rotateView(-90) },
        { label: 'Odbij widok poziomo', onClick: act.flipView, checked: !!state?.viewFlipped },
        sep,
        { label: 'Zeruj obrót i odbicie widoku', onClick: act.resetRotation, disabled: !state?.viewRotated },
      ],
    },
    sep,
    {
      label: 'Jednostka',
      disabled: none,
      submenu: LENGTH_UNITS.map((u) => ({
        label: UNIT_LABEL[u],
        checked: !!state && state.unit === u,
        disabled: !!state?.unitsLocked,
        onClick: () => act.setUnit(u),
      })),
    },
    { label: 'Siatka', onClick: act.toggleGrid, disabled: none, checked: !!state?.gridVisible },
    { label: 'Linijka', onClick: act.toggleRulers, disabled: none, checked: !!state?.rulersVisible },
    { label: 'Prowadnice', onClick: act.toggleGuides, disabled: none, checked: !!state?.guidesVisible },
    sep,
    { label: 'Pokazuj efekty', onClick: act.toggleEffects, disabled: none, checked: !!state?.effectsVisible },
  ];
}

// ---- image ----
/** Działania menu „Obraz” (App.tsx wiąże je z silnikiem i oknami). */
export interface ImageMenuActions {
  cropToSelection: () => void;
  cropToTransparency: () => void;
  openResize: () => void;
  openCanvasSize: () => void;
  transform: (op: LayerTransformOp) => void;
  flatten: () => void;
}

export interface ImageMenuState {
  hasSelection: boolean;
}


/**
 * Menu „Obraz”: operacje na całym obrazie (wszystkie warstwy naraz). `state` = null oznacza brak dokumentu:
 * wszystkie pozycje są wyszarzone.
 */
export function buildImageMenu(state: ImageMenuState | null, act: ImageMenuActions): MenuEntry[] {
  const none = !state;
  return [
    { label: 'Przytnij do zaznaczenia', onClick: act.cropToSelection, disabled: none || !state!.hasSelection },
    { label: 'Przytnij do przezroczystości', onClick: act.cropToTransparency, disabled: none },
    { label: 'Zmień rozmiar...', onClick: act.openResize, disabled: none },
    { label: 'Rozmiar płótna...', onClick: act.openCanvasSize, disabled: none },
    sep,
    { label: 'Odbij w poziomie', onClick: () => act.transform('flipH'), disabled: none },
    { label: 'Odbij w pionie', onClick: () => act.transform('flipV'), disabled: none },
    sep,
    { label: 'Obróć w prawo', onClick: () => act.transform('cw'), disabled: none },
    { label: 'Obróć w lewo', onClick: () => act.transform('ccw'), disabled: none },
    { label: 'Obróć o 180°', onClick: () => act.transform('r180'), disabled: none },
    sep,
    { label: 'Spłaszcz', onClick: act.flatten, disabled: none },
  ];
}

// ---- layers ----
/** Działania menu „Warstwy”: te same, które wykonuje panel warstw (App.tsx wiąże je z silnikiem). */
export interface LayersMenuActions {
  addRaster: () => void;
  addVector: () => void;
  addGroup: () => void;
  remove: () => void;
  duplicate: () => void;
  flattenDown: () => void;
  flattenAll: () => void;
  toggleVisible: () => void;
  toggleLock: () => void;
  convert: () => void;
  transform: (op: LayerTransformOp) => void;
  openBlend: () => void;
  openOpacity: () => void;
  moveUp: () => void;
  moveDown: () => void;
  addRasterMask: () => void;
  addVectorMask: () => void;
  removeMask: () => void;
  maskFromSelection: () => void;
  bakeMask: () => void;
  toggleEditTarget: () => void;
  toggleMaskView: () => void;
  toggleMaskLink: () => void;
  toggleMaskEnabled: () => void;
  rasterizeMask: () => void;
  addCorrection: (type: CorrectionType) => void;
  addStyles: () => void;
  bakeEffects: () => void;
  setOnlyActive: (v: boolean) => void;
  repeatEffect: (kind: 'filter' | 'correction') => void;
}

/** Stan potrzebny do ustalenia, które pozycje są dostępne i jak się nazywają. */
export interface LayersMenuState {
  layer: Layer;
  index: number;
  layerCount: number;
  /** liczba zwykłych warstw (bez grup i korekcji w stosie): ostatniej nie można usunąć */
  plainLayerCount: number;
  hasSelection: boolean;
  maskViewOn: boolean;
  /** nazwa ostatnio użytego filtru / korekcji (null = jeszcze nie użyto) */
  lastFilter?: string | null;
  lastCorrection?: string | null;
  objectSelection: boolean;
  correctionSelected: boolean;
  canEffects: boolean;
  canStyles: boolean;
  canBakeEffects: boolean;
  onlyActive: boolean;
}


/**
 * Menu „Warstwy”. Pozycje zmieniające stan (ukryj / pokaż, zablokuj / odblokuj, edytuj maskę / warstwę…) pokazują działanie,
 * które wykona kliknięcie. `state` = null oznacza brak dokumentu: wszystko jest wyszarzone.
 */
export function buildLayersMenu(state: LayersMenuState | null, act: LayersMenuActions): MenuEntry[] {
  const none = !state;
  const L = state?.layer;
  const isGroup = !!L?.isGroup;
  const isAdj = !!L?.isAdjustment;
  const isVec = !!L?.isVector && !isGroup && !isAdj;
  const hasMask = !!L?.hasMask;
  const noun = isGroup ? 'grupę' : isAdj ? 'korekcję' : 'warstwę';
  const editingMask = !!L && L.editMask && hasMask;
  const maskRaster = !!L?.maskRaster;

  const removeLabel = state?.objectSelection
    ? 'Usuń zaznaczone obiekty'
    : state?.correctionSelected
      ? 'Usuń zaznaczony efekt'
      : editingMask
        ? 'Usuń maskę'
        : isGroup
          ? 'Usuń grupę'
          : isAdj
            ? 'Usuń korekcję'
            : 'Usuń warstwę';
  const removeDisabled =
    none ||
    (!state!.objectSelection && !state!.correctionSelected && !editingMask && !isGroup && !isAdj && state!.plainLayerCount <= 1);

  const convertLabel = isVec && editingMask && !maskRaster ? 'Przekształć maskę na rastrową' : isVec ? 'Przekształć na warstwę rastrową' : 'Przekształć na warstwę wektorową';
  const convertDisabled = none || isGroup || isAdj || (isVec && editingMask && maskRaster);

  const flattenDownDisabled = none || (state!.index <= 0 && !isGroup && !isAdj);
  const flattenAllDisabled = none || state!.layerCount < 1;

  const noContent = none || isAdj;
  const effectEntries = (defs: typeof CORRECTION_DEFS, kind: 'filter' | 'correction'): MenuEntry[] => [
    {
      label: (kind === 'filter' ? 'Powtórz ostatni filtr' : 'Powtórz ostatnią korekcję') + ((kind === 'filter' ? state?.lastFilter : state?.lastCorrection) ? ` (${kind === 'filter' ? state?.lastFilter : state?.lastCorrection})` : ''),
      onClick: () => act.repeatEffect(kind),
      disabled: !(kind === 'filter' ? state?.lastFilter : state?.lastCorrection),
    },
    sep,
    { label: 'tylko aktywna warstwa', checked: !!state?.onlyActive, keepOpen: true, onClick: () => act.setOnlyActive(!state?.onlyActive) },
    sep,
    ...defs.map((d): MenuEntry => ({ label: d.name, onClick: () => act.addCorrection(d.type) })),
  ];

  return [
    { label: 'Dodaj warstwę rastrową', onClick: act.addRaster, disabled: none },
    { label: 'Dodaj warstwę wektorową', onClick: act.addVector, disabled: none },
    { label: 'Dodaj grupę', onClick: act.addGroup, disabled: none },
    { label: removeLabel, onClick: act.remove, disabled: removeDisabled },
    { label: state?.objectSelection ? 'Duplikuj zaznaczone obiekty' : isGroup ? 'Duplikuj grupę' : 'Duplikuj', onClick: act.duplicate, disabled: none },
    { label: 'Spłaszcz w dół', onClick: act.flattenDown, disabled: flattenDownDisabled, hint: 'z efektami i maską' },
    { label: 'Spłaszcz wszystko', onClick: act.flattenAll, disabled: flattenAllDisabled },
    { label: L && !L.ownVisible ? `Pokaż ${noun}` : `Ukryj ${noun}`, onClick: act.toggleVisible, disabled: none },
    { label: L && L.ownLocked ? `Odblokuj ${noun}` : `Zablokuj ${noun}`, onClick: act.toggleLock, disabled: none },
    { label: convertLabel, onClick: act.convert, disabled: convertDisabled },
    sep,
    { label: 'Odbij w poziomie', onClick: () => act.transform('flipH'), disabled: noContent },
    { label: 'Odbij w pionie', onClick: () => act.transform('flipV'), disabled: noContent },
    sep,
    { label: 'Obróć w prawo', onClick: () => act.transform('cw'), disabled: noContent },
    { label: 'Obróć w lewo', onClick: () => act.transform('ccw'), disabled: noContent },
    { label: 'Obróć o 180°', onClick: () => act.transform('r180'), disabled: noContent },
    sep,
    { label: 'Tryb mieszania...', onClick: act.openBlend, disabled: noContent },
    { label: 'Krycie...', onClick: act.openOpacity, disabled: noContent },
    sep,
    { label: 'Przesuń w górę', onClick: act.moveUp, disabled: none || (!state!.objectSelection && state!.index >= state!.layerCount - 1) },
    { label: 'Przesuń w dół', onClick: act.moveDown, disabled: none || (!state!.objectSelection && state!.index <= 0) },
    sep,
    { label: 'Dodaj maskę rastrową', onClick: act.addRasterMask, disabled: none || isAdj || hasMask },
    { label: 'Dodaj maskę wektorową', onClick: act.addVectorMask, disabled: none || !isVec || hasMask },
    { label: 'Usuń maskę', onClick: act.removeMask, disabled: none || !hasMask },
    { label: 'Stwórz maskę z zaznaczenia', onClick: act.maskFromSelection, disabled: none || isAdj || hasMask || !state!.hasSelection },
    { label: 'Wypiecz maskę', onClick: act.bakeMask, disabled: none || !hasMask || isGroup },
    { label: editingMask ? 'Edytuj warstwę' : 'Edytuj maskę', onClick: act.toggleEditTarget, disabled: none || !hasMask },
    { label: state?.maskViewOn ? 'Pokaż warstwę' : 'Pokaż maskę', onClick: act.toggleMaskView, disabled: none || !hasMask },
    { label: L && L.maskEnabled ? 'Wyłącz maskę' : 'Włącz maskę', onClick: act.toggleMaskEnabled, disabled: none || !hasMask },
    { label: L && L.maskLinked ? 'Odblokuj maskę' : 'Zablokuj maskę', onClick: act.toggleMaskLink, disabled: none || !hasMask, hint: L && L.maskLinked ? 'rozłącza z warstwą' : 'łączy z warstwą' },
    { label: 'Rasteryzuj maskę', onClick: act.rasterizeMask, disabled: none || !isVec || !hasMask || maskRaster },
    sep,
    { label: 'Dodaj filtr', submenu: effectEntries(FILTER_DEFS, 'filter'), disabled: none },
    { label: 'Dodaj korekcję', submenu: effectEntries(CORRECTION_DEFS, 'correction'), disabled: none },
    { label: 'Dodaj stylizacje', onClick: act.addStyles, disabled: none || !state!.canStyles },
    { label: 'Wypiecz efekty', onClick: act.bakeEffects, disabled: none || !state!.canBakeEffects },
  ];
}
