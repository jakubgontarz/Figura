# Figura – dokumentacja programisty

Edytor grafiki rastrowej i wektorowej: React 19 + TypeScript + Vite, pakowany przez Tauri 2 (WebView2). Kod: `src/`. Pliki projektu mają rozszerzenie **`.ryc`** (JSON). Dokument powstał z przeglądu kodu; **przed dodaniem nowej funkcji znajdź w „Mapie tematów” i w indeksie plików, czy coś takiego już istnieje.** Szczegóły pakowania Tauri: `TAURI.md`.

## 1. Architektura w skrócie

* **Silnik (`core/GraphicEngine.ts`)** – jeden obiekt na dokument (zakładkę). Trzyma warstwy (`Layer`), zaznaczenie (`SelectionManager`), kanały (`ChannelModel`), prowadnice, historię cofania i schowek. Cała logika dokumentu jest tu; interfejs tylko woła metody silnika i odświeża widok przez `bumpEngineRevision` (App.tsx).
* **Piksele** leżą w kafelkach (`Tile`/`TileGrid`); warstwa wektorowa trzyma listę obiektów (`VectorObjects.ts`), a jej piksele są leniwą pochodną (`Layer.pixelGrid`).
* **Widok (`components/CanvasViewport.tsx`)** – rysuje dokument i nakładki, obsługuje mysz/klawiaturę wszystkich narzędzi i sesje edycji wektorów. Podgląd edycji: `ViewportTileRenderer` (CPU) lub `GpuCompose` (WebGL2; gdy nie umie, wraca na CPU).
* **App.tsx** – zakładki, ustawienia narzędzi, pliki, schowek, skróty globalne, dialogi.
* **platform/** – jedyna warstwa różnic przeglądarka ↔ Tauri (pliki, schowek, okno, druk, skojarzenie plików, uruchamianie z pliku).
* **src-tauri/** (Rust, tylko Windows/Tauri) – `src/file_assoc.rs` (skojarzenie `.ryc` i rejestracja miniaturek w rejestrze użytkownika), `figura-thumbs/` (biblioteka DLL dostawcy miniaturek Eksploratora, wkompilowana w exe przez `build.rs`). Opis i kod do wklejenia: `TAURI.md`, rozdział „Skojarzenie plików i miniaturki”.
* **Trwałość**: `core/Persist.ts` (localStorage w przeglądarce, plik `figura-state.json` w Tauri), `core/Settings.ts` (ustawienia), `core/Recent.ts`, `core/FavoriteFormats.ts` (ulubione formaty nowego dokumentu), `core/Palettes.ts`, `core/CorrectionPresets.ts`, `core/BrushPresets.ts` (presety i bieżący pędzel), `core/GradientPresets.ts` (presety i bieżący gradient).

## 2. Zasady (żeby nie dublować kodu)

1. **Nowa operacja na dokumencie** → metoda w `GraphicEngine`, która zapisuje wpis w historii (`pushTileAction`, `pushPropertyAction`, `saveStructureSnapshot`, `saveFullSnapshot`, `recordGuides`…). Nie zmieniaj warstw „z zewnątrz” bez historii.
2. **Ustawienia programu** → `core/Settings.ts` (`settings.get()` w rdzeniu, `useSettings()` w React). Własny `localStorage` tylko przez `persist`.
3. **Okno dialogowe** → `DialogWindow` + `useFormDialogKeys` (`core/dialogStack.ts`) + klocki z `formBits.tsx`. Nie pisz własnej obsługi Esc/Enter.
4. **Listy rozwijane / przełączniki / pola liczbowe** → `Select`, `SegSwitch`/`ToggleButton`, `ScrubField`, `SizeFields`. Dwie opcje w `Select` automatycznie stają się przełącznikiem.
5. **Jednostki** → `core/Units.ts` (przeliczenia) i `components/Units.tsx` (`useUnits`, `UnitLabel`).
6. **Dostęp do plików, schowka, okna, druku** → tylko przez `platform/index.ts`.
7. **Kolory interfejsu** → zmienne motywu `--h-RRGGBB` (`core/Theme.ts`); akcent `--h-007acc`.
8. **Ikony menu i list** → `components/icons.tsx` (`iconForLabel`, tablice `*_ICONS`); jedna ikona dla jednego działania w menu i w panelach.
9. **Skróty klawiszowe** → `core/ToolKeys.ts` (`TOOL_KEY_DEFS`, `DEFAULT_COMMAND_KEYS`, `FIXED_SHORTCUTS`, `commandKey`); menu i wyszukiwarka poleceń czytają skróty stąd.
10. **Podpowiedzi narzędzi na pasku statusu** → `core/ToolHints.ts` (`toolHint`).
11. **Geometria dokumentu przy zmianie rozmiaru/obrocie** → `core/DocTransform.ts` (nie liczyć ręcznie w osobnych miejscach).
12. **Różdżka i wiadro** → `WandCore`/`FillSolver` (czyste obliczenia, bez DOM), wołane przez `FillClient` (wątek `WandWorker`) lub bezpośrednio.
13. **Korekcje i filtry** mają jedną definicję (`CORRECTION_DEFS`/`FILTER_DEFS` w `Corrections.ts`); okno `CorrectionDialog` generuje się z opisu – nowa korekcja = nowy wpis + kompilator (`compileOne`) (+ GPU w `GpuFx`, jeśli ma działać na GPU; operacja bez pola `gpu` działa tylko na CPU, a łańcuch z nią wraca wtedy na CPU w całości; obecnie wszystkie korekcje mają wersję GPU, a bez niej zostają filtry spoza listy `GPU_SESSION_FILTERS` w `Filters.ts`).
14. **Pociągnięcia rastrowe** (pędzel, gumka, klon, deformacja, korekcja pędzlem, zamiana koloru) → `BrushEngine` (`begin/continue/endStroke`).
15. **Końcówka pędzla, dynamika (nacisk pisaka), ziarno** → `core/BrushTip.ts` (jedno miejsce dla silnika, podglądu w oknie pędzla i kursora). Nowy parametr pędzla = pole w `BrushParams` (`types.ts`) + `defaultParams`/`reviveParams` + użycie w `resolveDabs`/`TipRenderer` + wiersz w `BrushDialog`. Zwykły okrągły pędzel (`isPlainParams`) nadal idzie starą, szybką ścieżką `stampOnStrokeBuffer`.

## 3. Mapa tematów – „gdzie to już jest”

| Potrzebuję… | Szukaj w |
|---|---|
| cofnąć/ponowić, lista historii, `goToHistory` | `GraphicEngine`: `undo`, `redo`, `historyEntries`/`goToHistory` |
| dodać wpis do historii | `GraphicEngine.pushTileAction`, `pushPropertyAction`, `saveStructureSnapshot`, `recordGuides` |
| prowadnice | `GraphicEngine.addGuide/moveGuide/removeGuide/clearGuides`, linijki: `Rulers.tsx`, rysowanie: `CanvasViewport` |
| zaznaczenie (prostokąt, elipsa, lasso, różdżka, odwrócenie, rozszerzanie) | `SelectionManager`, `GraphicEngine.selectAll/deselect/invertSelection/applyMagicWand`, `SelectionOffset.ts` |
| rozmiar zaznaczenia na pasku statusu | `CanvasViewport` (efekt zapisujący do `#status-bar-size`), `StatusBar.tsx` |
| warstwy, grupy, maski | `Layer.ts`, `GraphicEngine.addLayer/addGroup/mergeLayerDown/addLayerMask…`, `LayersPanel.tsx` |
| korekcje i filtry warstwy | `Corrections.ts`, `Filters.ts`, `GraphicEngine.beginCorrectionEdit…`, `CorrectionDialog.tsx` |
| stylizacje warstw (cień, obrys…) | `Styles.ts` (CPU), `GpuStyles.ts` (GPU), `StylesDialog.tsx` |
| kanały R/G/B/alfa | `Channels.ts`, `ChannelsPanel.tsx` |
| tryby mieszania | `types.ts` (`BLEND_MODES`, `getCanvasCompositeOperation`) |
| obiekty wektorowe (linia, krzywa, kształt, tekst, obiekt inteligentny) | `VectorObjects.ts`, `VectorLayerOps.ts`, `VectorRenderer.ts`, `PenPath.ts`, `TextEngine.ts` |
| tekst: układ, kareta, zaznaczenie, formatowanie znaków | `TextEngine.ts` (`RichText`, `layoutText`, `getCaretInfo`), edycja w polu: `CanvasViewport` (`handleText*`, `insertText`…) |
| krzywe Beziera i odręczne dopasowanie | `PenPath.ts`, `CurveFit.ts` |
| obiekty inteligentne, obrazy z dysku | `SmartObjects.ts`, `DiskImages.ts`, `App.handleOpenSmartObject`, `GraphicEngine.commitVectorSmart` |
| schowek (kopiuj, wklej, wklej zewnętrzny obraz, wklej jako obiekt) | `App.handleCopy/Cut/Paste`, `GraphicEngine.copy/paste/pasteCanvas/pasteCanvasOverhang`, `VectorLayerOps.copyObjects/pasteObjects` |
| przekształcanie zawartości / perspektywa | `GraphicEngine.beginTransformContent/commitTransformContent/enterPerspective`, `Perspective.ts` |
| zapis/odczyt `.ryc`, eksport PNG/JPEG/WebP/BMP | `GraphicEngine.saveToFigFile/loadFromFigFile`, `App.saveTab`, `Export.ts`, `ExportDialog.tsx` |
| komunikat „Kompresowanie obrazu…” przy zapisie/eksporcie dużych obrazów oraz „Wczytywanie…/Importowanie…” przy otwieraniu dużych plików (obrazy, `.ryc`, `.pdn`, `.psd`), okno zapisu przed kodowaniem | `App.saveTab/handleExportFile` (`BUSY_TOAST_MS`, `BUSY_TOAST_MIN_PX`, `nextPaint`, `hideToast`), `App.withBusyToast` + `BUSY_OPEN_MIN_BYTES` (otwieranie: `openImageBytes`, `openPdnBytes`, `openPsdBytes`, `openFileData`), `platform.saveFile` z `SaveData` jako funkcją |
| największy rozmiar dokumentu (nowy dokument, rozmiar obrazu/płótna, ustawienia) | `GraphicEngine.MAX_DOC_SIDE/MAX_DOC_PIXELS/checkDocSize` – jedno źródło limitu dla `NewDocumentModal`, `SettingsDialog`, `SizeFields`, `ExportDialog` |
| druk | `PrintDialog.tsx`, `platform.printHtml` |
| ekran powitalny po kliknięciu logo (bez zamykania dokumentów) | `App.welcomeOpen/goToWelcome/setActiveTabId`, `TitleBar.onHome`, `WelcomeScreen.tsx` |
| ulubione formaty nowego dokumentu (dodawanie w oknie „Nowy dokument”, karty na ekranie powitalnym) | `FavoriteFormats.ts`, `NewDocumentModal.tsx`, `WelcomeScreen.tsx`, `App.handleCreateFromFavorite` |
| ostatnie pliki, brakujący plik | `Recent.ts`, `WelcomeScreen.tsx`, `App.answerMissing`, `AskDialogs.tsx` |
| pierwsze uruchomienie, skojarzenie plików `.ryc`, miniaturki w Eksploratorze | `Persist.firstRunState`, `FirstRunDialog.tsx`, `SettingsDialog` (strona „Pliki”), `platform.fileAssoc`, Rust: `file_assoc.rs`, `figura-thumbs/` |
| podgląd zapisany w pliku `.ryc` (dla miniaturek) | `GraphicEngine.makePreviewDataUrl/saveToFigFile`, `FiguraProjectFile.preview` (`types.ts`) |
| lista zainstalowanych aplikacji Windows, odinstalowanie programu | `platform.appInstall/onUninstallRequest`, `UninstallDialog.tsx`, `App` (efekt „Lista zainstalowanych aplikacji”), Rust: `uninstall.rs` |
| przeciąganie plików z dysku na okno (drag and drop) | `DropFiles.ts`, `App` (blok „Przeciąganie plików”: `openDropped`, `answerDropImages`, `pasteDroppedImage`), `DropOverlay.tsx`, `AskDialogs.DropImagesDialog` |
| otwieranie plików z wiersza poleceń / drugiej kopii programu | `platform.launchFiles/onOpenFilesRequest`, `App` (`openFileDataRef`), Rust: `launch_files`, `tauri-plugin-single-instance` |
| ustawienia, eksport/import ustawień, skróty | `Settings.ts`, `SettingsDialog.tsx`, `Persist.snapshot/restore`, `ToolKeys.ts` |
| motyw, kolor akcentu | `Theme.ts` |
| wyszukiwarka poleceń (Ctrl+F) | `CommandSearch.tsx`, `ToolKeys.collectMenuCommands`, `menus.ts` |
| polecenia z menu prawego przycisku (obiekty, węzeł krzywej) jako skróty i pozycje Ctrl+F | `App.tsx` `contextCommands()` / `objectCaps()`, `core/ContextCommands.ts` (dostawca poleceń węzła rejestrowany przez `CanvasViewport`) |
| menu górne | `menus.ts` (budowniczowie), `MenuBar.tsx` |
| okno Informacje | `AboutDialog.tsx`, dane w `core/AppInfo.ts` |
| paleta kolorów, próbki | `Palettes.ts`, `ColorPanel.tsx`, `ColorPicker.tsx`, `PaletteMenu.tsx` |
| okno ustawień pędzla (F5, przycisk na pasku opcji, menu Edycja), presety, eksport/import pędzli | `BrushDialog.tsx`, `BrushPresets.ts`, `App` (`brushDlgOpen`, `brushPresetId`) |
| kształt końcówki, zwężenie, kąt (stały/podążający/losowy), rozrzut, ziarno, stabilizacja | `BrushTip.ts` (`resolveDabs`, `TipRenderer`), `BrushEngine.emitDab` |
| nacisk, nachylenie i prędkość pisaka → rozmiar/przepływ/twardość/zwężenie | `CanvasViewport.brushSample` (zdarzenia `PointerEvent`), `BrushEngine` (`BrushSample`), `BrushTip.dynMul` |
| pasek opcji się nie mieści → listy z ikonami (kreskowanie, końcówki linii, narożniki, wypełnienie…) pokazują same ikony | `CompactSelectCtx` + prop `icons` (`Select.tsx`), pomiar `scrollWidth`/`clientWidth` i `ResizeObserver` w `ToolOptionsBar.tsx` |
| gradientowe wypełnienie figur i zamkniętych krzywych (4. opcja „Gradient” w polu Wypełnienie; rodzaj, kąt, odwrócenie; punkty z wybranego gradientu) | `ShapeGradient` / `FillGradientType` (`types.ts`), `buildFillGradient` + `renderStrokeFillPath` (`VectorRenderer.ts`), `FillGradientControls` (`ToolOptionsBar.tsx`), `fillGradOpts` / `fillGradient` (`App.tsx`), `FillGradientOpts` (`GradientPresets.ts`) |
| menu obiektów wektorowych (prawy przycisk myszy): kolejność, odbicia, kopie w siatce i na okręgu, wyrównanie, operacje logiczne (suma, odejmowanie, część wspólna, wykluczenie), łączenie krzywych, zamiana na krzywą, krzywe z otworami | `ObjectMenu.tsx`, `ArrayDialog.tsx`, `VectorTools.ts` (logika), `VectorLayerOps.applyPlan` / `arrangeObjects`, `App.handleObjectAction` / `runObjectTool`, `CanvasViewport.handleContextMenu` (otwieranie), `VecPath.holes` + `pathRings` / `pathWithHoles` (`PenPath.ts`) |
| wybór gradientu narzędzia (przycisk na pasku opcji, okno „Gradient”, własne punkty, presety, import/eksport `.fgrad`) | `GradientDialog.tsx`, `GradientPresets.ts`, `GradientSettings.stops` (`types.ts`), `GradientRenderer.getLut` |
| zapamiętywanie bieżącego pędzla i presetów | `BrushPresets.ts` (`saveCurrentBrush`, `loadUserBrushes`) przez `Persist` |
| tryb renderu Piksele / Wektory (obiekty wektorowe ostro, w pikselach ekranu) | przełącznik w `StatusBar` (`settings.vectorRender`), `core/VectorView.ts` (`VectorViewCache`), `ViewportTileRenderer` (`vectorModeOn`, `requestVec`, `presentVec`, podmiana w `drawLayerTiles`), `CanvasViewport.presentIdle`, `VectorLayerOps.pixelObjects` |
| obrót i odbicie widoku (nie dokumentu): pole kąta, przycisk lustra i „0°” na pasku statusu, menu Widok > Obrót widoku, Shift+Spacja+przeciąganie (Ctrl = co 15°); linijki są wtedy ukryte | `core/ViewXform.ts` (matematyka), `App.tsx` (`TabView.angle/flip`, `setViewAngle`, `fitRect` uwzględnia obrót), `CanvasViewport` (scena `view-stage`, `clientToStage`, `clientDeltaToStage`, `stageToContainer`), `StatusBar`, `menus.buildViewMenu` |
| lasso magnetyczne (trzeci tryb lasso: ścieżka dopasowana do krawędzi w obrazie lub warstwie) | `core/MagneticLasso.ts` (`MagneticField`: Sobel + Dijkstra w oknie wokół punktu zaczepienia), `GraphicEngine.getLassoSampleCanvas` (próbkowanie warstwa/obraz), `CanvasViewport` (`magAnchorAt` / `magCommit` / `magMove`, nakładka `magLive`), opcje: `ToolOptionsBar` (`magWidth`, `magContrast`, `magFreq`) |
| rysowanie z symetrią (pionowa, pozioma, obie osie, promieniowa/mandala, kalejdoskop), osie na płótnie | `core/Symmetry.ts` (stan `symmetry`, `useSymmetry`, `buildSymmetry`, `applyXf`), `BrushEngine.emitDab/symNote/symTake`, `ToolOptionsBar.SymmetryControls`, menu Edycja > „Symetria rysowania” (`menus.ts`, `App.tsx` `symState`), nakładka osi w efekcie nakładki `CanvasViewport` (przy prowadnicach) |
| blokada przezroczystości pędzla (przełącznik „Blokada przezr.” w pasku pędzla; nie dotyczy gumki ani masek): pędzel koloruje tylko istniejące piksele | `BrushSettings.lockAlpha`, `types.brushCompositeOperation` (zwykłe mieszanie → `source-atop`), `BrushEngine.bakeStrokeToLayer` (inne tryby mieszania: przywrócenie alfy sprzed pociągnięcia), 3 miejsca podglądu na żywo w `GraphicEngine`; ustawienie nie jest zapisywane między sesjami |
| ostatnio używane kolory (rząd próbek w panelu „Kolor”) | `core/RecentColors.ts` (`pushRecentColor`, `useRecentColors`), `ColorPanel.tsx` |
| Łatka (inpainting): usuwanie obiektów przez zamalowanie, klasyczny PatchMatch bez AI | `core/InpaintCore.ts` (algorytm), `InpaintWorker.ts`/`InpaintClient.ts` (wątek roboczy), `PatchTool.ts` (maska ↔ kafelki warstwy), `CanvasViewport` (blok `activeTool === 'patch'`, nakładka maski), `ToolOptionsBar` (pasek opcji) |
| szybka regulacja pędzla (Alt+przeciąganie) | `brushAdjust.ts`, `App.adjustBrushParams`, `CanvasViewport` (`handleBrushAdjustMove`) |
| przyciąganie do punktów/prowadnic | `CanvasViewport.snapDocPoint` (kursor, np. uchwyt zmiany rozmiaru), `CanvasViewport.snapMoveDelta` (przenoszony obiekt: wszystkie jego punkty) |
| przesuwanie obiektów strzałkami | `CanvasViewport.nudgeSelection` |
| jednostki px/mm/cm/cal | `Units.ts`, `components/Units.tsx`, `SizeFields.tsx` |
| czcionki | `FontCatalog.ts` (`useFontCatalog`, `isFontAvailable`) |
| zmiana rozmiaru obrazu / płótna / przycinanie | `GraphicEngine.resizeImage/resizeCanvas/cropToSelection/cropToTransparency`, `Resample.ts`, `DocTransform.ts` |
| zapisywanie okna Tauri (pozycja, rozmiar) | `platform/windowState.ts` |

## 4. Narzędzia (`ToolType` w `core/types.ts`)

Rastrowe: `brush`, `eraser`, `correction-brush`, `color-replace`, `stamp`, `deform`, `patch` (Łatka, skrót `I`), `pipette`, `bucket`, `gradient`. Zaznaczanie: `select-rect` (w interfejsie „Zaznaczenie kształtem” – kształt wybierany na pasku opcji: prostokąt, zaokrąglony prostokąt, elipsa, trójkąt, gwiazda, wielokąt, strzałka, serce, romb; prostokąt/elipsa idą ścieżką geometryczną, pozostałe przez `core/ShapeRing.ts` → wielokąt → `applySelectionKind` w `GraphicEngine`; parametry kształtu współdzielone z narzędziem Kształty), `select-lasso`, `magic-wand`, `ai-select`, `transform-selection`, `transform-content`. Wektorowe: `shapes`, `line`, `bezier`, `pen`, `text`, `smart-object`, `vector-select`. Pomocnicze: `guides`, `pan`, `zoom`. Skróty: `TOOL_KEY_DEFS`; które działają na warstwie wektorowej: `VECTOR_LAYER_TOOLS` / `VECTOR_ONLY_TOOLS` w `App.tsx`; pointer‑obsługa każdego: `CanvasViewport.handlePointerDown/Move/Up`; opcje: `ToolOptionsBar.tsx`.

## 5. Testy i narzędzia deweloperskie

`npx tsc --noEmit` (typy), `npx vite` (serwer deweloperski), `npx vite build`. Brak testów jednostkowych w repozytorium; weryfikacja przez ręczne testy i skrypty Playwright (`npm run test:e2e`, grupy w `tests/suites/`, lista w `tests/lista testów.txt`; sam algorytm Łatki bez przeglądarki: `npx tsx tests/inpaint-core.ts`).

# Indeks plików

Tabele poniżej są wygenerowane z komentarzy dokumentacyjnych w kodzie (pierwsze zdanie). Pełny opis – w komentarzu nad funkcją. Wpisy „Pozostałe” to symbole bez komentarza.

## Aplikacja i start


### `main.tsx` (37 linii)
Punkt startowy: motyw, wyłączenie natywnego menu kontekstowego, `initPersist`, przywrócenie okna, render `<App/>` i `<WindowResizeHandles/>`.


### `App.tsx` (3680 linii)
Główny komponent edytora: zakładki dokumentów (każda to osobny `GraphicEngine`), stan i ustawienia narzędzi, schowek (kopiuj/wytnij/wklej, w tym obrazy zewnętrzne), otwieranie/zapis plików `.ryc`, skróty klawiszowe globalne, widok (zoom, przesunięcie), okna dialogowe i złożenie całego interfejsu.


| Nazwa | Co robi |
|---|---|
| `VECTOR_LAYER_TOOLS` | Narzędzia dostępne na warstwie wektorowej (reszta działa na pikselach). |
| `VECTOR_ONLY_TOOLS` | Narzędzia działające wyłącznie na warstwie wektorowej. |
| `tabDirty` | Czy dokument ma zmiany od ostatniego zapisu. |
| `safeFileName` | Nazwa pliku bez znaków niedozwolonych w systemie plików. |
| `initialZoomFor` | Początkowe powiększenie dużych dokumentów, żeby mieściły się w widoku. |
| `SMART_TAB_COLOR` | Kolor akcentu zakładek obiektów inteligentnych. |
| `App` | Korzeń aplikacji: renderuje cały interfejs edytora i przechowuje jego stan. |
| `setActiveTool` | Wybiera narzędzie z uwzględnieniem rodzaju aktywnej warstwy (wektorowa ma własny zestaw narzędz |
| `setViewOf` | Ustawia widok konkretnej zakładki (także takiej, która dopiero staje się aktywna). |
| `fitRect` | Ustawia powiększenie tak, by prostokąt dokumentu (x, y, w, h) mieścił się w widoku, i wyśrodkow |
| `adjustBrushParams` | Szybka regulacja rozmiaru, twardości, odstępów i krycia aktywnego narzędzia pędzlowego (mysz i |
| `flushSmartTab` | Składa dokument obiektu inteligentnego do jednej bitmapy i zapisuje go w obiekcie dokumentu nad |
| `handleOpenSmartObject` | Otwiera zawartość obiektu inteligentnego w osobnej zakładce tuż za zakładką nadrzędną albo prze |
| `smartTabTitle` | Zwraca tytuł zakładki; zakładka obiektu inteligentnego nosi nazwę obiektu z dokumentu nadrzędne |
| `refreshDiskImages` | Ponownie wczytuje z dysku wszystkie obrazy z dysku użyte w bieżącym dokumencie (po zmianie plik |
| `leaveActiveTab` | Zatwierdza wszystko, co jest w toku w aktywnej zakładce (rysowany obiekt, przekształcenie, grad |
| `addDocumentTab` | Dodaje gotowy silnik jako nową zakładkę i ją uaktywnia. |
| `goToWelcome` | Kliknięcie logo: zatwierdza trwające operacje i pokazuje ekran powitalny (`welcomeOpen`) przy zachowanych zakładkach. W tym trybie `activeTab` jest puste, więc menu i skróty działają jak bez dokumentu i nie ruszają ukrytego dokumentu; zakładki zostają na pasku bez aktywnej. `setActiveTabId` (zakładka, nowy dokument, otwarty plik) gasi ten tryb, a zamknięcie zakładki z ekranu powitalnego go nie gasi. |
| `handleCreateFromFavorite` | Karta „Ulubione formaty” z ekranu powitalnego: sprawdza limit rozmiaru (`checkDocSize`), ustawia jednostkę formatu jako bieżącą i tworzy dokument o jego rozmiarze i dpi. |
| `openImageBytes` | Otwiera obraz rastrowy jako nowy dokument (jedna warstwa, rozmiar obrazu). Pliki od `BUSY_OPEN_MIN_BYTES` (1 MB) dostają na czas dekodowania komunikat „Wczytywanie obrazu…” (`withBusyToast`). To samo robią otwieranie `.ryc` (`openFileData`) i importy `.pdn` (`openPdnBytes`) oraz `.psd`/`.psb` (`openPsdBytes`). |
| `saveTab` | Zapisuje dokument jako .ryc. Najpierw okno „Zapisz jako” (jeśli trzeba), dopiero po jego zatwierdzeniu kodowanie (`saveToFigFileAsync`), więc duży obraz nie każe czekać na okno, a anulowanie nic nie koduje. Dokument od `BUSY_TOAST_MIN_PX` (1 Mpx) pokazuje na czas kodowania szary komunikat „Kompresowanie obrazu…”, ukrywany po zapisie (`hideToast`); błąd zastępuje go komunikatem o niepowodzeniu. Stan „zapisano” (`historyMark`, `metaRevision`) jest zapamiętywany tuż przed kodowaniem. |
| `resolveUnsaved` | Pyta o zapis zmian w podanych dokumentach i w razie zgody zapisuje je. |
| `handleExportFile` | Zapisuje plik wyeksportowany z okna „Eksportuj”. Tak samo jak `saveTab`: okno wyboru pliku przed kodowaniem (`encodeExport`), komunikat „Kompresowanie obrazu…” dla dużych obrazów. |
| `vectorSelection` | Zwraca indeks aktywnej warstwy wektorowej i zaznaczone na niej obiekty (z otwartą edycją włączn |
| `expandCanvasForPaste` | Rozszerza płótno tak, by zmieścił się obraz `iw`×`ih` (dotychczasowa zawartość wyśrodkowana). |
| `pasteExternalBlob` | Wkleja obraz spoza aplikacji jako nową zawartość wyśrodkowaną na płótnie dokumentu. |

Pozostałe: `FIG_FILTERS`, `OPEN_FILTERS`, `ZERO_PAN`, `setLengthUnit`, `bumpEngineRevision`, `scheduleLiveRefresh`, `showToast`, `hideToast` (natychmiast chowa komunikat; dla komunikatów z `BUSY_TOAST_MS`), `nextPaint` (czeka na namalowanie klatki przed ciężką pracą), `startCorrectionEdit`, `finishCorrectionEdit`, `startStylesEdit`, `finishStylesEdit`, `handleUpdateCorrectionBrushSettings`, `handleUpdateColorReplaceSettings`, `handleUpdateStampSettings`, `handleUpdateDeformSettings`, `handleUpdateSelectionSettings`, `handleUpdatePipetteSettings`, `handleUpdateGradientSettings`, `handleUpdateSmartSettings`, `handleUpdateVectorShapeSettings`, `handleUpdateTextSettings`, `handleSyncTextSettings`, `handleUpdateLineAndCurveSettings`, `setEffectsVisible`, `startRightSplit`, `handlePropertiesChange`, `setZoom`, `setPanOffset`, `viewFitWindow`, `viewFitSelection`, `viewZoomIn`, `viewZoomOut`, `viewActualSize`, `handleUpdateBrushSettings`, `reportMissingFonts`, `handleSelectTab`, `handleCloseTab`, `handleCreateNewDocument`, `handleOpenFilePicker`, `handleOpen` …

### `platform/index.ts` (527 linii)
Jedyna warstwa różnic przeglądarka/Tauri: otwieranie i zapis plików (`openFiles`, `saveFile`, `pickFileNear`), schowek systemowy, okno (`appWindow`), druk. Każdy dostęp do systemu plików/okna ma iść tędy.


| Nazwa | Co robi |
|---|---|
| `isTauri` | Czy program działa jako aplikacja Tauri. |
| `openFiles` | Okno „Otwórz”. |
| `fsErrorKind` | Rodzaj błędu odczytu pliku w Tauri: 'forbidden' = ścieżka poza zakresem `fs` (patrz TAURI.md, „ |
| `readRef` | Odczyt pliku z zapamiętanego odnośnika (lista „Najnowsze”). |
| `pickFileNear` | Tauri: gdy odczyt zapamiętanej ścieżki się nie udaje (np. |
| `canWriteInPlace` | Czy `Zapisz` może nadpisać plik bez pytania (mamy ścieżkę lub uchwyt). |
| `saveFile` | Zapisuje plik. `data` to bajty, `Blob` albo funkcja `() => Promise<Uint8Array \| Blob>` (typ `SaveData`): funkcja jest wołana dopiero po wyborze miejsca w oknie zapisu (Tauri: po `dialog.save`; przeglądarka: po `showSaveFilePicker`, który dzięki temu dostaje świeżą aktywację użytkownika), albo od razu przy zapisie w miejscu. Anulowanie okna zwraca null bez wołania funkcji. |
| `downloadBytes` | Pobranie pliku (przeglądarka bez okna zapisu). |
| `readClipboardItems` | Odczyt obrazów ze schowka systemowego. |
| `canReadClipboard` | Czy odczyt schowka jest możliwy (przeglądarka z `navigator.clipboard.read` albo Tauri z wtyczką |
| `curWin` | Bieżące okno Tauri (null w przeglądarce). |
| `invoke` | Wywołanie własnej komendy Rust (`window.__TAURI__.core.invoke`). |
| `readPaths` | Odczyt plików ze ścieżek (pliki nieczytelne są pomijane). |
| `fileAssoc` | `supported()`, `status()`, `register()`, `unregister()`: skojarzenie `.ryc` i miniaturek przez komendy Rust `file_assoc_*` (Windows + Tauri). |
| `appInstall` | `status/register/unregister/refresh` wpisu na liście zainstalowanych aplikacji, `isUninstallLaunch()` (uruchomienie z `--uninstall`), `uninstall(removeData)`; komendy Rust `app_install_*`, `app_uninstall`. |
| `onUninstallRequest` | Zdarzenie `figura-uninstall` od drugiej kopii programu (kliknięto „Odinstaluj”, gdy program działał). |
| `launchFiles` | Pliki, którymi uruchomiono program (argumenty startowe), przez komendę `launch_files`. |
| `onOpenFilesRequest` | Pliki przysłane przez drugą kopię programu (zdarzenie `figura-open-files` z wtyczki single-instance). |
| `printHtml` | Drukuje gotowy dokument HTML (w ukrytej ramce); działa w przeglądarce i w WebView2 (Tauri). |

Pozostałe: `setTimeout`, `getType`, `appWindow`

### `platform/windowState.ts` (141 linii)
Zapamiętywanie położenia, rozmiaru i stanu maksymalizacji okna Tauri.


| Nazwa | Co robi |
|---|---|
| `restoreWindowState` | Przywraca zapisany stan okna i pokazuje okno. |
| `trackWindowState` | Zapisuje stan okna przy każdej zmianie (z opóźnieniem). |
| `saveWindowStateNow` | Natychmiastowy zapis (tuż przed zamknięciem programu). |

### `core/AppInfo.ts` (34 linie)
Dane okna „Informacje” (autor, e-mail, GitHub, licencja, lista bibliotek).


| Nazwa | Co robi |
|---|---|
| `APP_INFO` | Dane okna „Informacje o programie”. |
| `APP_LIBRARIES` | Biblioteki i narzędzia użyte w programie. |

## Model dokumentu i silnik


### `core/GraphicEngine.ts` (7537 linii)
Silnik dokumentu: warstwy i grupy, historia cofania/ponawiania, schowek, zaznaczenie, kanały, sesje narzędzi (przekształcanie zawartości, wiadro, gradient, korekcje, stylizacje, perspektywa), operacje na obrazie (rozmiar, przycięcie, obrót), zatwierdzanie obiektów wektorowych oraz zapis/odczyt `.ryc` i eksport. **Każda operacja zmieniająca dokument ma przechodzić przez silnik i zapisywać się w historii.**


| Nazwa | Co robi |
|---|---|
| `drawSolidFragment` | Rysuje fragment `solid` przekształcony ramką `st` i przycięty konturem zaznaczenia `path`. |
| `EMPTY_PASS` | Pusta mapa grup „Przepuszczanie”, używana w liście renderowania bez takich grup. |
| `vectorListBytes` | Szacunek pamięci listy obiektów wektorowych w historii (obiekty inteligentne niosą dane obrazu |
| `TILE_OBJECT_BYTES` | Narzut jednego obiektu `Tile` (bez bufora pikseli); 25 tys. |
| `snapshotGuides` | Kopia prowadnic do porównania w `recordGuides` (stan sprzed gestu). |
| `recordGuides` | Zapisuje w historii zmianę prowadnic względem stanu `before` (z `snapshotGuides` na początku ge |
| `getActiveLayer` | Zwraca aktywną warstwę; niepoprawny indeks jest poprawiany na ostatnią warstwę. |
| `getHistoryBytes` | Szacunkowa pamięć zajmowana przez historię Undo/Redo (bajty). |
| `trimHistory` | Usuwa najstarsze akcje po przekroczeniu limitu liczby akcji lub pamięci. |
| `saveFullSnapshot` | Zapisuje w historii pełną kopię wszystkich warstw (akcja `layers`). |
| `saveStructureSnapshot` | Zapis historii dla operacji na STRUKTURZE warstw (dodanie, usunięcie, kolejność, grupy, scalani |
| `pushTileAction` | Dodaje akcję do historii; dla akcji kafelkowych ustala `onMask` i odrzuca kafelki niezmienione |
| `pushPropertyAction` | Dodaje do historii zmianę właściwości warstwy (krycie, tryb mieszania, widoczność, maska). |
| `syncTransformState` | Dostosowuje stan przekształcania zaznaczenia do bieżącego zaznaczenia; otwartą sesję przekształ |
| `pendingVectorObject` | Obiekt właśnie rysowany lub edytowany na płótnie (jeszcze niezatwierdzony) w jego bieżącym stan |
| `undo` | Cofa ostatnią akcję historii; zwraca false, gdy nie ma czego cofać. |
| `redo` | Ponawia cofniętą akcję; zwraca false, gdy nie ma czego ponowić albo otwarty jest element wektor |
| `copy` | Kopiuje zaznaczony fragment (lub całą warstwę) do schowka wewnętrznego i systemowego; zwraca fa |
| `copyMerged` | Kopiuje widoczny obraz (wszystkie warstwy złożone, z maskami, efektami i trybami mieszania) do |
| `fillOrClearActive` | Wypełnia aktywną warstwę kolorem (`null` = czyści do przezroczystości), w zaznaczeniu, jeśli je |
| `cut` | Wycina zaznaczony fragment (lub całą warstwę) do schowka i zapisuje akcję w historii; zapamiętu |
| `isOwnClipboardBlob` | Czy blob ze schowka systemowego to dokładnie ten obraz, który skopiowała aplikacja (wtedy wklej |
| `pasteCanvas` | Wkleja `pastedCanvas` jako pływający fragment (sesja przekształcania zawartości), nie zmieniając pikseli warstwy; fragment pływa do zatwierdzenia (Enter, zmiana narzędzia, inna operacja), dopiero wtedy trafia do warstwy i historii („Wklej”), więc przeniesienie go nie wycina pikseli spod miejsca wklejenia. Zaznaczenie po wklejeniu ma kształt skopiowanej maski (`replaceMaskRaster`), nie prostokąt opisany; prostokąt tylko gdy maska wypełnia go w całości. |
| `goToHistory` | Przechodzi do wskazanego punktu historii (0 = początek, n = po n-tym kroku) przez cofanie albo |
| `documentStats` | Zestawienie dokumentu do okna „Właściwości dokumentu”. |
| `getBaseSignature` | Sygnatura stanu wpływającego na wygląd kompozytu (piksele, widoczność, krycie, tryby, aktywna w |
| `beginChannelEdit` | Rozpoczyna edycję kanału alfa narzędziami rysującymi (pędzel, gumka, wiadro, gradient, zaznacze |
| `renderActiveIndex` | Indeks aktywnej warstwy w `renderLayers`. |
| `realLayerIndex` | Indeks rzeczywistej warstwy odpowiadającej pozycji `i` w `renderLayers`. |
| `renderIsolation` | Zakres `renderLayers` (dzieci + nagłówek) grupy z kryciem, trybem lub maską, w której leży akty |
| `renderHasAdjustments` | Czy w bieżącej liście są aktywne korekcje samodzielne (wtedy bufory grup warstw nie mają zastos |
| `renderFilterMargin` | Margines (piksele dokumentu), o jaki okno kompozycji musi być powiększone, żeby filtry działają |
| `renderHasPass` | Czy w bieżącej liście są grupy „Przepuszczanie” z kryciem lub maską, wymagające składania po ko |
| `renderPassStartAt` | Grupa zaczynająca się na pozycji `i` listy renderowania (pierwsze dziecko) albo undefined. |
| `renderPassEndAt` | Grupa domykana na pozycji `i` listy renderowania (nagłówek) albo undefined. |
| `getGroupScratch` | Bufor dokumentu (rozmiar płótna) na dzieci grupy rysowanej izolowanie. |
| `finishOpenSessions` | Zatwierdza otwarte sesje (przekształcanie, gradient, wiadro), zanim zmieni się cel edycji. |
| `removeLayerMask` | Usuwa maskę aktywnej warstwy; `apply` wpieka ją w piksele. |
| `setMaskView` | Pokazuje maskę warstwy w skali szarości na płótnie (null = powrót do zwykłego widoku). |
| `syncGroupFlags` | Przenosi do dzieci informację o ukryciu / blokadzie grupy. |
| `getGroupChildren` | Dzieci grupy (od dołu do góry). |
| `isRaster` | Zwykła warstwa rastrowa (nie grupa i nie korekcja samodzielna). |
| `addGroup` | Nowa pusta grupa nad aktywną warstwą (lub nad aktywną grupą). |
| `pixelEditBlockReason` | Powód, dla którego piksele aktywnej warstwy nie mogą być edytowane narzędziami rastrowymi (null |
| `applyActiveLayerCorrections` | Wpieka korekcje aktywnej warstwy w jej piksele, bez łączenia z warstwą poniżej. |
| `rasterizeLayerMask` | Rasteryzuje maskę wektorową aktywnej warstwy wektorowej (obiekty maski zamieniają się w jej pik |
| `checkDocSize` | Błąd, gdy wymiary wykraczają poza limity (null = dobre). Limity: `MAX_DOC_SIDE` = 16384 px na bok i `MAX_DOC_PIXELS` = 16384² (granica powierzchni płótna w Chromium/WebView2). To jedyne źródło limitu: korzystają z niego okna „Nowy dokument”, „Rozmiar obrazu/płótna”, „Eksportuj” i ustawienia domyślnego rozmiaru nowego dokumentu. Uwaga: dokument o największym rozmiarze zajmuje kilka GB RAM (bufory rozmiaru dokumentu: widok, maska zaznaczenia, bufor pociągnięcia). |
| `resizeImage` | Skaluje cały obraz (piksele, obiekty wektorowe, parametry efektów i stylów) do nowych wymiarów; |
| `resizeCanvas` | Zmienia rozmiar płótna bez skalowania zawartości. |
| `cropToSelection` | Przycina obraz do prostokąta obejmującego zaznaczenie. |
| `cropToTransparency` | Przycina obraz do prostokąta zawierającego widoczne (niecałkiem przezroczyste) piksele złożenia |
| `transformImage` | Odbicie lub obrót całego obrazu (wszystkie warstwy, maski, kanały, zaznaczenie i prowadnice); o |
| `previewLayerBlendMode` | Podgląd trybu mieszania bez wpisu w historii (okno „Tryb mieszania…”); zatwierdza go dopiero se |
| `correctionSessionSignature` | Sygnatura korekcji edytowanej właśnie warstwy (część klucza podglądu kafelkowego); '' poza sesj |
| `updateCorrectionLive` | Zmiana parametrów (i/lub włączenia podglądu) edytowanej korekcji, widoczna od razu na płótnie. |
| `canHaveStyles` | Czy warstwa może mieć stylizacje (tylko zwykłe warstwy rastrowe). |
| `beginStylesEdit` | Stylizacje warstwy do edycji w oknie (tworzy domyślny, wyłączony zestaw, jeśli warstwa jeszcze |
| `updateStylesLive` | Zmiana ustawień edytowanych stylizacji (cały zestaw), od razu widoczna na płótnie. |
| `mode` | 'single' = zwykłe kliknięcie, 'toggle' = Ctrl (dodaj / odejmij), 'range' = Shift (od osta |
| `moveCorrectionToStack` | Korekcja z listy wewnątrz warstwy -> samodzielny wpis stosu względem `targetIndex` (before = na |
| `moveAdjustmentToLayer` | Korekcja samodzielna -> lista korekcji wewnątrz warstwy `toLayerIndex` na pozycji `insertIndex` |
| `applyEffectsMode` | Co zrobi przycisk „Zastosuj efekty” dla bieżącego zaznaczenia. |
| `computeBackdropHistogram` | Histogram obrazu, który widzi korekcja samodzielna (złożenie warstw pod nią w jej kontenerze), |
| `moveCorrection` | Przenosi korekcję (także do innej warstwy). |
| `setCorrectionsExpanded` | Rozwija lub zwija listę korekcji pod warstwą (stan wyłącznie interfejsu, bez wpisu w historii). |
| `computeLayerHistogram` | Zwraca histogram pikseli warstwy po zastosowaniu korekcji leżących przed korekcją `beforeId` (b |
| `addEmptyChannel` | Nowy, pusty kanał alfa. |
| `loadChannelAsSelection` | Wczytuje kanał alfa jako zaznaczenie (zamiana albo dodanie / odjęcie / część wspólna z bieżącym |
| `releaseWandSample` | Zwalnia kopię próbki (np. |
| `wandBusy` | Czy trwa liczenie różdżki w tle. |

(+13 dalszych opisanych w komentarzach kodu)

Pozostałe: `tileUids`, `GraphicEngine`, `addGuide`, `moveGuide`, `removeGuide`, `clearGuides`, `setVectorSessionHook`, `paste`, `canUndo`, `canRedo`, `clearHistory`, `addLayerMask`, `toggleMaskEnabled`, `toggleMaskLink`, `markAllLayersDirty`, `toggleGroupExpanded`, `addLayer`, `removeActiveLayer`, `duplicateActiveLayer`, `mergeLayerDown`, `moveActiveLayerUp`, `moveActiveLayerDown`, `setLayerOpacity`, `setLayerBlendMode`, `toggleLayerVisibility`, `toggleLayerLock`, `hasCorrectionSession`, `stylesEditing`, `toggleCorrection`, `removeCorrection`, `selectedCorrection`, `duplicateChannel`, `deleteChannel`, `renameChannel`, `pushSelectionAction`, `selectAll`, `deselect`, `invertSelection`, `applySelectionShape`, `applyMagicWand` …

### `core/Layer.ts` (1452 linii)
Model warstwy: siatka pikseli, maska, korekcje, filtry, stylizacje, lista obiektów wektorowych (warstwa wektorowa), grupy (w tym „Przepuszczanie”), miniatury, widoczność „Pokazuj efekty” (`withFxShown`).


| Nazwa | Co robi |
|---|---|
| `fxView` | Widok „Pokazuj efekty”: gdy `hidden`, korekcje, filtry i stylizacje warstw nie są stosowane prz |
| `finishPassThrough` | Domyka grupę w trybie „Przepuszczanie” z krytem lub maską: kontekst `ctx` w prostokącie (x, y, |
| `grayToAlpha` | Zamienia piksele RGBA (maska w skali szarości) na kanał alfa: alfa = luminancja * alfa / 255. |
| `Layer` | Każda warstwa posiada własną siatkę kafelków (TileGrid), parametry przezroczystości (opacity) o |
| `vectorTarget` | Czy aktualnie edytowany cel (warstwa albo jej maska) składa się z obiektów wektorowych. |
| `visible` | Widoczność efektywna (uwzględnia ukrytą grupę). |
| `pixelGridPeek` | Siatka pikseli BEZ uzupełniania zaległości (do kluczy, podpisów i samego uzupełniania). |
| `markVecDirty` | Oznacza prostokąt bitmapy jako nieaktualny. |
| `ensurePixels` | Wymusza aktualność pikseli (np. |
| `maskGridPeek` | Maska BEZ uzupełniania zaległości (do kluczy, podpisów, sprawdzania „czy jest maska” i samego u |
| `touchCorrections` | Unieważnia pamięci podręczne korekcji (nowy klucz = nowy wygląd). |
| `effectiveCorrections` | Korekcje, filtry i (na końcu) stylizacje, które faktycznie działają na piksele warstwy. |
| `hasActiveStyles` | Czy warstwa ma jakąkolwiek widoczną stylizację. |
| `contentBounds` | Prostokąt (piksele dokumentu) zajmowany przez niepustą zawartość warstwy; null dla pustej. |

(+24 dalszych opisanych w komentarzach kodu)

Pozostałe: `withFxShown`, `subscribeThumbnails`, `armThumbTimer`, `vectorObjects`, `locked`, `ownLocked`, `pixelGrid`, `maskGrid`, `markMaskDirty`, `hasActiveCorrections`, `bakeCorrectionList`, `tileGrid`, `hasMask`, `clone`

### `core/TileGrid.ts` (396 linii)
Siatka kafelków pikseli warstwy/maski/kanału: odczyt, rysowanie pędzlem, wypełnianie, klonowanie, migawki do historii (`getTilesSnapshot`), kompozycja do płaskiego płótna, miniatury.


| Nazwa | Co robi |
|---|---|
| `trimUnchangedTiles` | Z dwóch migawek tych samych kafelków usuwa kafelki, które operacja nie zmieniła. |
| `snapshotBytes` | Pamięć zajmowana przez migawki (bez współdzielonych pustych buforów i bez podwójnego liczenia). |
| `TileGrid` | Odpowiednik siatki kafelków (TileGrid) dla warstwy. |
| `getTile` | Zwraca kafelek na danych współrzędnych siatki (tx, ty) |
| `getTilesIntersectingRect` | Znajduje wszystkie kafelki przecinające dany prostokąt (SKRectI / dirty rect). |
| `stampBrush` | Stempluje pędzel w punkcie (docX, docY) tylko na kafelkach, które go otaczają. |
| `fill` | Wypełnia całą siatkę kolorem |
| `clear` | Czyści całą siatkę (przezroczystość) |
| `markAllDirty` | Oznacza wszystkie kafelki jako brudne (do pełnego przerysowania) |
| `clone` | Klonuje całą siatkę kafelków (dla operacji Undo / Klonowania warstwy) |
| `drawToFlatContext` | Rysuje całą siatkę bezpośrednio na podany kontekst CanvasRenderingContext2D |
| `drawCroppedToContext` | Szybkie rysowanie tylko kafelków przecinających dany wycięty obszar (Crop Rect). |
| `compositeToFlatCanvas` | Generuje płaskie płótno ze scaloną zawartością siatki (np. |
| `drawThumbnail` | Rysuje zmniejszoną wersję całej siatki na kontekście miniatury (dw x dh) bez alokowania płaskie |

(+1 dalszych opisanych w komentarzach kodu)

Pozostałe: `DEFAULT_TILE_SIZE`

### `core/Tile.ts` (189 linii)
Pojedynczy kafelek (canvas + kontekst), znacznik zmian `isDirty` i globalny licznik zmian (`getTileEpoch`).


| Nazwa | Co robi |
|---|---|
| `getTileEpoch` | Licznik rośnie przy każdym oznaczeniu jakiegokolwiek kafelka jako zmienionego (isDirty = true). |
| `bumpTileEpoch` | Podbija licznik bez zmiany żadnego kafelka: wygląd dokumentu zmienił się „ponad” pikselami (np. |
| `Tile` | Każdy kafelek przechowuje bufor rastrowy o stałym rozmiarze (domyślnie 64x64 px). |
| `clear` | Czyści zawartość kafelka (przezroczystość) |
| `fill` | Wypełnia kafelek jednolitym kolorem (np. |
| `stampBrush` | Rysuje stempel pędzla w układzie współrzędnych dokumentu. |
| `clone` | Klonuje stan kafelka (do operacji Undo / Kopiowanie warstwy) |

Pozostałe: `canvas`, `ctx`, `isDirty`

### `core/types.ts` (479 linii)
Wspólne typy domeny (w tym `FiguraProjectFile` z polem `preview`: mały podgląd zapisywany na początku pliku .ryc, patrz `GraphicEngine.makePreviewDataUrl`) (`ToolType`, ustawienia narzędzi, obiekty wektorowe, prowadnice, formatowanie tekstu), tryby mieszania `BLEND_MODES` (12 separowalnych oraz 4 kolorystyczne: Odcień, Nasycenie, Kolor, Luminancja; w `GpuCompose` liczone shaderem `blendNonSep`, na CPU natywnie przez canvas) i konwersje kolorów.


Pozostałe: `BLEND_MODES`, `getCanvasCompositeOperation`, `skColorToRgbaString`, `skColorToHex`, `hexToSkColor`

### `core/SelectionManager.ts` (1554 linii)
Zaznaczenie: maska rastrowa + wektorowy kontur, prostokąt/elipsa/lasso, różdżka (także asynchroniczna), przekształcanie zaznaczenia, odwracanie, migawki do historii.


| Nazwa | Co robi |
|---|---|
| `maskCanvas` | Maska zaznaczenia (piksele). |
| `contourRings` | Pierścienie konturu (płaskie tablice x,y). |
| `getContourBounds` | Prostokąt opisany na konturze (null = brak). |
| `hasVectorGeometry` | Czy zaznaczenie ma opis wektorowy (geometrię), a więc ostry brzeg w dowolnej skali. |
| `vectorSelectionPath` | Kontur przekształcanego zaznaczenia jako ścieżka (wypełnienie 'evenodd', jak maska); null dla z |
| `replaceMaskRaster` | Zastępuje maskę zaznaczenia rastrem narysowanym przez `draw` (maska zostaje czysto rastrowa, be |
| `selectRect` | Zaznaczenie prostokątne (czysta geometria wektorowa, więc przekształcenia zostają dokładne, bez |
| `applyGeometricSelection` | Zastosowanie zaznaczenia geometrycznego (Prostokąt, Elipsa, Lasso) Tworzy czyste figury wektoro |
| `getVisibleContourPath` | Kontur zaznaczenia przycięty do prostokąta (układ dokumentu) z zapasem. |
| `canReuseAsyncWand` | Czy ostatni wynik z wątku roboczego nadal odpowiada bieżącemu zaznaczeniu (nic go nie zmieniło) |
| `applyWandCrop` | Zastosowanie wyniku z wątku roboczego (kontur po krawędziach pikseli + dokładna maska jako zapa |
| `applyMagicWand` | Magiczna różdżka. |

Pozostałe: `SelectionManager`, `maskCtx`, `activeMultiPoly`, `resize`, `clear`, `getSelectionBounds` (dokładny skan maski), `getSelectionBoundsFast` (z geometrii konturu, bez rasteryzacji maski; używany do rozmiaru na pasku stanu, bo skan na dużym obrazie przy każdej zmianie tolerancji różdżki zajmował setki ms), `beginTransformSelection`, `updateTransformSelection`, `flipHorizontal`, `flipVertical`, `commitTransformSelection`, `cancelTransformSelection`, `getMaskSnapshot`, `restoreMaskSnapshot`, `selectAll`, `invert`, `calculateConstrainedRect`, `snapshotWandBase`, `rebuildContoursFromMask`

### `core/SelectionOffset.ts` (105 linii)
Rozszerzanie/zmniejszanie zaznaczenia (offset krawędzi z dokładnością do ułamka piksela).


| Nazwa | Co robi |
|---|---|
| `offsetAlpha` | Przesuwa krawędź maski (kanał alfa, 0–255) o `delta` px: dodatnie rozszerza, ujemne zmniejsza. |

### `core/Channels.ts` (514 linii)
Kanały: model `ChannelModel` (kanały koloru R/G/B i kanały alfa), widoczność, macierz filtra koloru, rysowanie nakładki kanału alfa, łączenie masek.


| Nazwa | Co robi |
|---|---|
| `nextId` | Nowy, unikalny identyfikator kanału. |
| `nextName` | Domyślna nazwa nowego kanału alfa („Alfa 1”, „Alfa 2”...). |
| `editable` | Kanały koloru przyjmujące zmiany pikseli (kanał alfa jest tylko do podglądu, więc przy jego zaz |
| `selectColor` | Kliknięcie kanału koloru; `additive` (Ctrl / Shift) dodaje lub usuwa go z zaznaczenia. |
| `display` | Stan widoku do narysowania. |
| `viewSignature` | Krótki podpis stanu widoku (do kluczy pamięci podręcznej i porównań). |
| `gridContentBounds` | Prostokąt (piksele dokumentu) zajęty przez treść siatki z dokładnością do kafelka; null = siatk |
| `drawCoverage` | Rysuje pokrycie kanału (biel z przezroczystością) w prostokącie (x0, y0, w, h) układu dokumentu |
| `gridFromCoverage` | Siatka kanału z płótna z pokryciem w kanale alfa (maska zaznaczenia). |
| `combineIntoGrid` | Łączy maskę (płótno z pokryciem w kanale alfa) z istniejącą siatką kanału i zwraca NOWĄ siatkę. |
| `renderAlphaOverlay` | Nakładka kanałów alfa na płótnie widoku (urządzenie): czerwona maska nad obrazem albo podgląd w |
| `gridSignature` | Podpis zawartości siatki (suma wersji kafelków): zmienia się przy każdej edycji, więc raster na |
| `restrictSnapshotsToChannels` | Ogranicza zmianę pikseli do zaznaczonych kanałów koloru: w `after` kanały niezaznaczone dostają |

Pozostałe: `COLOR_CHANNELS`, `ChannelModel`, `touch`, `find`, `isDefaultEdit`, `setList`, `toggleColorEye`, `toggleAlphaEye`, `gridContentTiles`

### `core/DocTransform.ts` (295 linii)
Odwzorowanie geometrii przy zmianie rozmiaru obrazu/płótna i obrotach: punkty, obiekty wektorowe, korekcje, stylizacje.


| Nazwa | Co robi |
|---|---|
| `remapVectorObject` | Kopia obiektu przeliczona przez przekształcenie dokumentu, także otwory krzywych złożonych (oryginał zostaje nietknięty, bo nale |
| `remapCorrections` | Kopia listy korekcji i filtrów przeliczona przez przekształcenie dokumentu. |
| `remapStyles` | Kopia stylizacji przeliczona przez przekształcenie dokumentu: odległości, rozmiary, grubości i |

Pozostałe: `scaleGeom`, `canvasGeom`, `orthoGeom`, `mapDocPoint`, `invalidateVectorObject`

### `core/SmartObjects.ts` (92 linii)
Rejestr bitmap obiektów inteligentnych (`png` → bitmapa) i ich rysowanie.


| Nazwa | Co robi |
|---|---|
| `setSmartReadyHook` | Wołane, gdy bitmapa wczytana z pliku jest gotowa (odświeżenie warstw). |
| `smartBitmapId` | Krótki numer bitmapy (do kluczy podglądu). |
| `ensureSmartBitmap` | Dekoduje bitmapę z data URL (po wczytaniu pliku lub po cofnięciu do nieznanego stanu). |
| `drawSmartBitmap` | Rysuje bitmapę obiektu w obróconej ramce (środek, rozmiar, kąt, odbicia). |

Pozostałe: `registerSmartBitmap`, `getSmartBitmap`

### `core/DiskImages.ts` (356 linii)
„Obrazy z dysku” – obiekty inteligentne trzymające tylko odwołanie do pliku (ścieżka Tauri / uchwyt File System Access), ponowne wczytywanie.


| Nazwa | Co robi |
|---|---|
| `takeDiskPickError` | Zwraca i czyści powód ostatniej nieudanej próby wstawienia pliku z okna wyboru (anulowanie nie |
| `setDiskReadyHook` | Wołane, gdy bitmapa pliku zostanie wczytana albo jej stan się zmieni (odświeżenie warstw). |
| `diskImageVersion` | Numer wersji bitmapy: do kluczy podglądu (zmienia się po wczytaniu pliku). |
| `pickDiskImage` | Okno wyboru pliku obrazu. |
| `ensureDiskImage` | Wczytuje bitmapę odwołania (po otwarciu dokumentu albo po cofnięciu do nieznanego stanu). |
| `reconnectDiskImage` | Przywraca dostęp do pliku (wołać z gestu użytkownika, np. |
| `drawDiskBitmap` | Rysuje bitmapę w obróconej ramce (środek, rozmiar, kąt, odbicia). |

Pozostałe: `getFile`, `setReady`

### `core/Export.ts` (286 linii)
Eksport do PNG/JPEG/WebP/BMP: renderowanie źródła, skalowanie, kodowanie z DPI i metadanymi, wykrywanie DPI (`sniffDpi`), `humanBytes`.


| Nazwa | Co robi |
|---|---|
| `exportSourceRect` | Prostokąt (w pikselach dokumentu), który obejmuje eksport w danym zakresie. |
| `renderExportSource` | Obraz źródłowy eksportu w rozdzielczości dokumentu (przed skalowaniem), bez tła. |
| `renderExportCanvas` | Gotowy do zapisu obraz: wybrany zakres, skala, tło. |
| `encodeExport` | Koduje obraz w wybranym formacie i dopisuje metadane (rozdzielczość, sRGB). |
| `sniffDpi` | Odczytuje rozdzielczość zapisaną w pliku PNG (pHYs) albo JPEG (JFIF); null, gdy jej brak lub fo |

Pozostałe: `EXPORT_FORMATS`, `formatInfo`, `encodeCanvas`, `humanBytes`

## Zapis, ustawienia, motyw, jednostki

### Klawiatura w polach liczbowych i oknie „Nowy dokument”
`ScrubField` jest zawsze przystankiem Tab, a fokus wchodzi od razu w edycję wartości (`onFocus` → `startEdit`), więc Tab przechodzi z jednego suwaka na następny. Okno „Nowy dokument” używa `useFormDialogKeys` (Enter tworzy dokument, Esc zamyka); domyślne wysłanie formularza po Enterze jest wyłączone, żeby dokument nie powstał dwa razy.

### Import Paint.NET i kodowanie PNG (`core/PdnImport.ts`, `core/PngEncode.ts`, `core/PngWorker.ts`, `core/PngClient.ts`)
* **`.pdn`:** Plik > Importuj > Paint.NET (.pdn)..., a także Otwórz, przeciąganie na okno i „Otwórz za pomocą”. `parsePdn` czyta nagłówek `PDN3` + XML, strumień .NET `BinaryFormatter` (własny czytnik NRBF: `Document` → `LayerList` → `BitmapLayer` → `LayerProperties`: nazwa, widoczność, krycie 0..255, tryb mieszania) i dane pikseli (bloki gzip po `MessageEnd`, BGRA). `pdnToProjectJson` składa z tego zwykły projekt `.ryc`, który czyta `loadFromFigFile`. Dokument otwiera się jako niezapisany i bez ścieżki (zapis tworzy `.ryc`, nie nadpisuje `.pdn`). Tryby mieszania: `PDN_BLEND_TO_FIGURA` (Normal, Multiply, ColorBurn, ColorDodge, Overlay, Difference, Lighten, Darken, Screen, HardLight, SoftLight, Hue, Saturation, Color, Luminosity); tryby bez dokładnego odpowiednika dostają najbliższy: Additive → Ekran, Reflect i Glow → Rozjaśnianie koloru, Negation → Wykluczenie, Xor → Różnica. Tryb nieznany dostaje Normalny, a program wypisuje go w komunikacie. Przetestowano na jednym pliku z trzema warstwami (tryb Normalny); numeracja pozostałych trybów i niestandardowe pliki nie zostały sprawdzone.
* **PNG w `.ryc`:** `saveToFigFileAsync` (używany przy zapisie pliku) koduje warstwy w osobnym wątku (`PngWorker`) z doborem filtra dla każdego wiersza i kompresją `CompressionStream`; przeglądarkowe `toDataURL` dawało pliki 30–70% większe. Starsze pliki otwierają się bez zmian. Synchroniczny `saveToFigFile` został dla kopii wewnętrznych (obiekty inteligentne). Stan „zapisano” zapamiętywany jest przed kodowaniem, więc zmiany zrobione w jego trakcie zostają niezapisane.

### Import Photoshopa (`core/PsdImport.ts`, `core/PsdText.ts`, `core/PsdVector.ts`, `core/PsdColor.ts`)
* **`.psd` / `.psb`:** Plik > Importuj > Photoshop (.psd, .psb)..., a także Otwórz, przeciąganie na okno (`DropFiles.PROJECT_EXT`) i dialog „Projekty i obrazy”. Obsługa jak przy `.pdn`: `App.openPsdBytes` (komunikat „Importowanie…”) woła `importPsd`, wynik to zwykły tekst projektu `.ryc` czytany przez `loadFromFigFile`; dokument jest niezapisany, a po imporcie `reportMissingFonts` zgłasza brakujące czcionki tekstów. Plik czyta biblioteka **`ag-psd`** (MIT), ładowana leniwie (osobny fragment budowy, nie spowalnia startu). Struktura formatu: dokumentacja Adobe „Photoshop File Formats Specification”; biblioteka obsługuje bitmapę, skalę szarości, indeksowane, RGB i CMYK, 8/16/32 bity, kompresje RAW/RLE/ZIP, PSB.
* **Przepływ:** `importPsd` → `walk` przechodzi drzewo warstw od dołu (kolejność taka jak w `layers` projektu), każdą warstwę układa w buforze o rozmiarze dokumentu (`placeRgba`, przycięcie do płótna, 16/32 bity → 8 bitów), koduje do PNG (`encodeRgba`) i zbiera uwagi (`ctx.notes`, bez powtórzeń) pokazywane w komunikacie po imporcie. Płaski plik bez warstw wczytuje obraz złożony.
* **Tabela odpowiedników (Photoshop → Figura):**

| Photoshop | Figura |
|---|---|
| warstwa rastrowa, wypełnienie (jednolite/gradient/wzór), obiekt inteligentny | warstwa rastrowa z pikselami zapisanymi w PSD (obiekt inteligentny przestaje być edytowalny) |
| warstwa kształtu (maska wektorowa + wypełnienie + obrys) | obiekty wektorowe (`PsdVector.shapeToVectors`): prostokąt, prostokąt zaokrąglony i elipsa → figura (`VecShape`), pozostałe ścieżki → krzywa (`VecPath`) z otworami dla operacji „odejmij” / „wyklucz”; wypełnienie jednolite lub gradient (kąt odwrócony, typ liniowy / kolisty / lustrzany / diamentowy / stożkowy), obrys: grubość (pkt × dpi/72), kolor, kreskowanie, zakończenia, narożniki, położenie. Maska wektorowa kształtu nie jest dublowana jako maska rastrowa. Wzór/szum w wypełnieniu, przecięcie ścieżek, odwrócona maska i samoprzecinające się ścieżki z regułą parzysto-nieparzystą zostają jako piksele (z uwagą w komunikacie) |
| warstwa tekstowa | obiekt tekstowy (`PsdText.psdTextToVector`): czcionka (`psdFontToFamily` zgaduje rodzinę z nazwy PostScript, np. „Arial-BoldMT”, „SegoeUI-Semibold”, „MyriadPro-Regular”, i wybiera pierwszy zapis zainstalowany w komputerze), rozmiar × skala transformacji, interlinia (% względem naturalnej wysokości wiersza), tracking → odstęp znaków, wyrównanie (justowanie → `justify`), obrót, tekst punktowy ustawiony pierwszą linią bazową, tekst akapitowy w ramce. **Tekst wzdłuż ścieżki** → obiekt tekstowy ze ścieżką (`VecText.path`): krzywe Beziera z pliku (układ ramki → dokument), przesunięcie początku z zakresu tekstu, odsunięcie od ścieżki z przesunięcia linii bazowej. Gdy tekst ma wiele kolorów, kontur, wypaczenie lub jest pionowy, zostają piksele z pliku |
| grupa | grupa; `pass through` → `PassThrough`. Figura nie ma zagnieżdżonych grup: dzieci grupy zagnieżdżonej trafiają do grupy głównej, a ukrycie, krycie i maska grupy zagnieżdżonej są wliczone w dzieci (jej tryb mieszania i style są pomijane) |
| maska warstwy / grupy, maska wektorowa, maska rzeczywista | jedna maska rastrowa (iloczyn); wliczone gęstość i wtopienie (rozmycie), wyłączona maska zostaje wyłączona; maska wektorowa jest już rasteryzowana w pliku |
| maska przycinająca | piksele warstwy mnożone przez kanał alfa (z maską) warstwy bazowej; ukrycie bazy ukrywa przycięte warstwy; przycięta warstwa dopasowania staje się korekcją warstwy bazowej (jej maska i krycie są pomijane) |
| krycie / wypełnienie (Fill) | krycie × wypełnienie, ale gdy warstwa ma style, wypełnienie jest pomijane (Figura ma jedno krycie) |
| tryby mieszania | 16 trybów Figury. Dokładne: Normalny, Mnożenie, Ściemnianie koloru, Ciemniejszy, Ekran, Rozjaśnianie koloru, Jaśniejszy, Nakładka, Łagodne/Ostre światło, Różnica, Wykluczenie, Odcień, Nasycenie, Kolor, Luminancja. Przybliżone (`BLEND`): Rozpuszczanie → Normalny; Liniowe ściemnianie → Mnożenie; Ciemniejszy/Jaśniejszy kolor → Ciemniejszy/Jaśniejszy; Liniowe rozjaśnianie → Ekran; Intensywne/Liniowe/Punktowe światło i Mieszanie twarde → Ostre światło; Odejmowanie → Różnica; Dzielenie → Rozjaśnianie koloru |
| blokady, widoczność, nazwa | `locked` (blokada całości/pikseli), `visible`, `name` |
| warstwy dopasowania | warstwa korekcji z korekcjami (`adjustmentToCorrections`): Jasność/Kontrast, Poziomy, Krzywe, Ekspozycja, Barwa/Nasycenie (tylko ustawienia główne; koloryzacja → skala szarości + barwa), Balans kolorów, Czarno-białe (wagi R/G/B), Odwróć, Posteryzacja, Próg; Jaskrawość → korekcja „Jaskrawość” (+ nasycenie, jeśli ustawione); Filtr fotograficzny → temperatura/odcień; Mikser kanałów → „Mikser kanałów” (`channelMixer`, także tryb monochromatyczny); Mapa gradientu → „Mapa gradientu” (`gradientMap`; położenia punktów w skali 0..4096 przeliczane na %, krycie punktów pomijane, gradient szumowy → czarno-biały); Kolory selektywne → „Kolory selektywne” (`selectiveColor`, algorytm Figury – z uwagą o przybliżeniu). Bez odpowiednika (pomijane, z uwagą): Wyszukiwanie koloru |
| style warstwy | `LayerStyles` (`effectsToStyles`): cień, cień wewnątrz, poświata zewnętrzna/wewnętrzna, fazowanie i wytłoczenie (inner/outer/emboss/pillow), satyna, nakładka koloru, nakładka gradientu (kolor i przezroczystość łączone w przystanki), obrys. Figura ma po jednej stylizacji każdego rodzaju, więc użyto pierwszej włączonej. Pominięte: nakładka wzoru, tekstura fazowania, kontury i szum, gradient szumowy, style grup, blend-if |
| kolor, głębia | CMYK/Lab/indeksowany/szarość/bitmapa → RGB; 16 i 32 bity → 8 bitów |
| rozdzielczość, prowadnice | `dpi`, `guides` |
| nieobsługiwane | warstwy-ramki animacji, kompozycje warstw, kanały alfa (zapisane zaznaczenia), plasterki, siatki, filtry inteligentne (zostaje wynik), efekty 3D i wideo |
* **Testy:** pliki przykładowe z repozytoriów `ag-psd` i `psd-tools` (kilkadziesiąt plików: maski, grupy, style, korekcje, tryby mieszania, CMYK, 16/32 bity, tekst, tekst na ścieżce, kształty i krzywe) wczytano w prawdziwym silniku w Chromium; maski i grupy zgadzają się z obrazem złożonym Photoshopa co do piksela, dokładne tryby mieszania także. Korekcje i style sprawdzono na plikach z jedną warstwą każdego rodzaju (wynik pokrywa się z podglądem Photoshopa z dokładnością do różnic algorytmów); na prawdziwych dużych plikach użytkownika wydajność i pamięć nie były mierzone.

### Kopia zapasowa (`core/Recovery.ts`, `components/RecoveryDialog.tsx`, `App.tsx`: `runBackup`, `restoreBackups`)
Autozapis w tle tylko w Tauri (opis i uwagi w TAURI.md, rozdział 11). `GraphicEngine.snapshotForRecovery()` zwraca projekt z obrazami zastąpionymi znacznikami `@@img:N` oraz funkcje tworzące płótna na żądanie (wspólny kod z `saveToFigFile` w `buildProjectFile`); `buildContainer` koduje je po jednym i buduje kontener `FGRC1`; `containerToProjectText` odtwarza tekst `.ryc` dla `loadFromFigFile`. Ustawienia: `autosaveEnabled`, `autosaveSeconds`. Przywrócone zakładki są od razu „niezapisane” (`addDocumentTab(..., { dirty: true })`).


### `core/Persist.ts` (170 linii)
Trwała pamięć (localStorage / `figura-state.json`): `persist.get/set/remove`, eksport/import stanu (`snapshot`/`restore`).


| Nazwa | Co robi |
|---|---|
| `snapshot` | Cały zapisany stan jako obiekt klucz → tekst (to samo, co zawiera plik `figura-state.json`). |
| `restore` | Zastępuje zapisany stan podanym (import ustawień). |
| `flush` | Zapisuje oczekujące zmiany od razu (przed zamknięciem okna). |
| `initPersist` | Wczytuje stan z pliku użytkownika (Tauri). Gdy nie ma ani pliku `figura-state.json`, ani zapisanych ustawień w WebView, uznaje to za pierwsze uruchomienie i zapisuje znacznik `figura.welcome.v1 = pending`. |
| `firstRunState` | `pending()` – czy pokazać ekran powitalny pierwszego uruchomienia; `done()` – zapamiętuje odpowiedź (`figura.welcome.v1 = done`). Znacznik nie wchodzi do eksportu ustawień. |

Pozostałe: `persist`, `get`, `set`, `remove`

### `core/Settings.ts` (235 linii)
Ustawienia programu: `settings.get()` w kodzie rdzenia, `useSettings()` w React. Jedno miejsce prawdy.


| Nazwa | Co robi |
|---|---|
| `reload` | Ponowne wczytanie po `initPersist()` (w Tauri stan przychodzi z pliku, nie z localStorage). |
| `render` | Parametry renderowania dla bieżącego trybu. |
| `useSettings` | Bieżące ustawienia programu w komponencie; odświeża się po każdej zmianie. |

Pozostałe: `DEFAULT_SETTINGS`, `RENDER_MODE_LABEL`, `set`, `reset`, `settings`

### `core/FavoriteFormats.ts` (119 linii)
Ulubione formaty nowego dokumentu. Wpis: `id`, opcjonalna `name`, `width`/`height` w jednostce `unit` (nie w pikselach, żeby format wracał dokładnie taki sam), `dpi`. Zapis pod kluczem `figura.favorites.v1` (przez `Persist`, więc wchodzi też do eksportu/importu ustawień), najwyżej 24 wpisy, wczytane dane są walidowane (`sanitize`).

| Nazwa | Co robi |
|---|---|
| `favorites.list/subscribe` | Bieżąca lista (niezmienna tablica) i subskrypcja zmian. |
| `favorites.find` | Znajduje ulubiony o tych samych wymiarach, jednostce i dpi. |
| `favorites.add` | Dodaje format; ten sam format nie powtarza się (zmienia się tylko jego nazwa). |
| `favorites.remove` | Usuwa format po `id`. |
| `useFavoriteFormats` | Hook (`useSyncExternalStore`): odświeża komponent przy zmianie listy. |
| `favoriteDims` | Napis „210 × 297 mm”. |
| `favoritePx` | Wymiary w pikselach dokumentu przy dpi formatu. |

### `core/Recent.ts` (181 linii)
Lista „Najnowsze” (ścieżki w Tauri, uchwyty+IndexedDB w przeglądarce, miniatury).


| Nazwa | Co robi |
|---|---|
| `add` | Dodaje plik na początek listy (ten sam plik nie powtarza się). |
| `setThumb` | Zapisuje miniaturę wpisu dla danego pliku (po dodaniu go do listy). |
| `resolve` | Zamienia wpis listy na odnośnik do pliku; null, gdy uchwyt zniknął. |
| `queueRecentThumb` | Dodaje miniaturę do wpisu „Najnowsze” chwilę później, żeby nie blokować otwierania i zapisu. |

Pozostałe: `recents`, `subscribe`, `remove`, `clear`, `setTimeout`

### `core/Units.ts` (56 linii)
Jednostki długości (px/mm/cm/cal), przeliczenia `pxToUnit`/`unitToPx`/`fmtUnit`, presety rozmiarów i DPI.


| Nazwa | Co robi |
|---|---|
| `pxPerUnit` | Ile pikseli dokumentu mieści się w jednej jednostce (przy danej rozdzielczości). |
| `fmtUnit` | Napis z wartością w jednostce; piksele w całkowitej liczbie, gdy `intPx` (domyślnie), inaczej d |

Pozostałe: `LENGTH_UNITS`, `UNIT_LABEL`, `MM_PER_INCH`, `DEFAULT_DPI`, `PIXEL_PRESETS`, `MM_PRESETS`, `DPI_CHOICES`, `pxToUnit`, `unitToPx`

### `core/Theme.ts` (162 linii)
Motywy i kolor akcentu (zmienne CSS `--h-RRGGBB`), `applyTheme`.


| Nazwa | Co robi |
|---|---|
| `mapHex` | Kolor, jaki dany oryginalny kolor (np. |
| `applyTheme` | Nakłada motyw i akcent na całą aplikację (zmienne CSS na <html>). |

Pozostałe: `THEME_IDS`, `THEME_LABEL`, `ACCENT_PRESETS`

### `core/Symmetry.ts` (ok. 130 linii)
Rysowanie z symetrią: stan w pamięci (świadomie bez zapisu, żeby po uruchomieniu pędzel nie rysował nagle w kilku miejscach), przekształcenia i hook.


| Nazwa | Co robi |
|---|---|
| `symmetry` | Magazyn stanu `{ mode, axes }` (`get`, `set`, `subscribe`); `axes` 2–24 dla trybów promieniowego i kalejdoskopu. |
| `useSymmetry` | Hook dla interfejsu. |
| `buildSymmetry` | Lista przekształceń bez tożsamości dla trybu (pionowa/pozioma: odbicie, obie osie: 3, promieniowa: N−1 obrotów, kalejdoskop: obroty i odbicia). |
| `applyXf` / `applyXfAngle` | Obraz punktu i kierunku względem środka dokumentu (najpierw odbicie, potem obrót). |

Oś symetrii przechodzi zawsze przez środek dokumentu. Interfejs: lista „Symetria” (i „Osi”) na pasku opcji pędzla i gumki, menu Edycja > Symetria rysowania (jest też w Ctrl+F), przerywane różowe linie osi na płótnie.

### `core/RecentColors.ts` (ok. 60 linii)
Ostatnio używane kolory (do 24, najnowszy pierwszy, zapamiętywane przez `persist`, klucz `figura.colors.v1`). `ColorPanel` dopisuje kolor główny i dodatkowy, gdy przez ok. 0,9 s się nie zmieniają (przeciąganie w wybieraczu nie zaśmieca listy). Klik w próbkę ustawia kolor główny, prawy klik – dodatkowy; przezroczystość zostaje z pola docelowego.

### `core/Palettes.ts` (204 linii)
Palety próbek kolorów (wbudowane i własne), import/eksport GPL.


| Nazwa | Co robi |
|---|---|
| `create` | Nowa pusta (albo z podanymi kolorami) paleta, od razu wybrana. |
| `addColor` | Dodaje kolor na początek aktywnej palety. |
| `removeColor` | Usuwa kolor z aktywnej palety własnej (wbudowanych nie zmienia). |
| `usePalettes` | Zestaw palet i aktywna paleta (odświeża komponent przy zmianie). |

Pozostałe: `palettes`, `subscribe`, `select`, `duplicate`, `rename`, `remove`, `paletteToGpl`, `paletteFromGpl`

### `core/CorrectionPresets.ts` (68 linii)
Presety użytkownika dla korekcji i filtrów.


| Nazwa | Co robi |
|---|---|
| `hasPresetParams` | Czy dana korekcja ma jakiekolwiek parametry (np. |

Pozostałe: `loadCorrectionPresets`, `saveCorrectionPresets`, `sameParams`

### `core/ToolKeys.ts` (285 linii)
Skróty klawiszowe: definicje narzędzi (`TOOL_KEY_DEFS`), stałe skróty, zapis kombinacji, kolizje, `collectMenuCommands`.


| Nazwa | Co robi |
|---|---|
| `FIXED_SHORTCUTS` | Skróty wbudowane na stałe (nie można ich zmienić ani nadać drugi raz). |
| `comboFromEvent` | Kombinacja z naciśnięcia klawisza (`ctrl+shift+k`); null, gdy to sam modyfikator albo klawisz n |
| `comboAllowed` | Czy kombinacja jest dopuszczalnym skrótem (np. |
| `formatCombo` | Kombinacja do wyświetlenia: `ctrl+shift+k` → „Ctrl+Shift+K”. |
| `toolKey` | Obowiązujący skrót (zmieniony przez użytkownika albo domyślny); '' = brak skrótu. |
| `commandKey` | Skrót dowolnego polecenia (narzędzia albo pozycji menu), gdy nie ma domyślnego. |
| `toolForKey` | Narzędzie przypisane do kombinacji; narzędzia wektorowe tylko, gdy aktywna jest warstwa wektoro |
| `toolKeyLabel` | Tekst skrótu do podpowiedzi przycisku narzędzia (null = to nie jest narzędzie z konfigurowalnym |
| `collectMenuCommands` | Zbiera wszystkie wykonywalne pozycje menu (z podmenu) jako polecenia, którym można przypisać sk |
| `withShortcutHints` | Wstawia do pozycji menu aktualne skróty użytkownika jako podpowiedź po prawej stronie (pozycje |

Pozostałe: `TOOL_KEY_DEFS`

### `core/ToolHints.ts` (170 linii)
Krótkie podpowiedzi narzędzi na pasku statusu oraz wyłączanie natywnych podpowiedzi.


| Nazwa | Co robi |
|---|---|
| `toolHint` | Podpowiedź do paska statusu: „Nazwa (klawisz)” oraz opis. |
| `installTooltipSuppress` | Podpowiedzi (atrybut title) mają się pokazywać tylko wtedy, gdy kursor wisi nad elementem. |

### `core/FontCatalog.ts` (189 linii)
Lista czcionek systemowych i dostępność czcionek (`useFontCatalog`).


| Nazwa | Co robi |
|---|---|
| `refreshFonts` | Odczytuje listę czcionek systemowych od nowa. |
| `initFontCatalog` | Start (leniwy: wywołuje go pierwsze użycie listy czcionek, czyli pierwsze wejście w narzędzie Tekst, a nie start programu): szybka lista z pomiaru od razu, pełna (jeśli możliwa) zaraz potem; odświeżanie przy powr |
| `setFontsChangedHook` | Wywoływane po zmianie zestawu zainstalowanych czcionek (przerysowanie tekstów). |
| `isFontAvailable` | Czy czcionka jest dostępna w systemie (rodziny ogólne zawsze są). |
| `getAllFontFamilies` | Jedna lista alfabetyczna: zainstalowane czcionki + rodziny ogólne (+ aktualnie użyta, gdyby jej brakowało). Liczona raz na stan katalogu (współdzielony `Intl.Collator`, zbuforowana tablica), a `TextOptions` buduje opcje listy przez `useMemo`, więc wejście w narzędzie Tekst nie sortuje i nie tworzy tysięcy elementów od nowa. |
| `useFontCatalog` | Stan katalogu w komponencie: odświeża się po wczytaniu pełnej listy i po zmianie zestawu czcion |

Pozostałe: `setFamilies`

## Korekcje, filtry, stylizacje, próbkowanie


### `core/Corrections.ts` (ok. 1600 linii)
Definicje korekcji i filtrów (parametry, domyślne wartości, opisy kontrolek okna), kompilacja do tablic LUT (`compileCorrections`), histogram. Korekcje: Jasność/Kontrast, Barwa/Nasycenie, Odwróć, Skala szarości, Poziomy, Krzywe, Balans kolorów, Cienie/Światła, Ekspozycja, Próg, Posteryzacja, Temperatura i odcień oraz **Jaskrawość** (`vibrance`: nasycenie głównie barw przygaszonych, wartości ujemne wyszarzają równomiernie) i **Tonowanie podzielone** (`splitToning`: osobny odcień i siła dla cieni i świateł oraz balans; barwa zmienia się bez zmiany luminancji). Obie nowe mają wersję GPU (operacje 11 i 12 shadera `FS_PT` w `GpuFx`).

Trzy kolejne korekcje (też operacje CPU, kolejność na liście: Kolory selektywne i Mikser kanałów zaraz po Balansie kolorów, Mapa gradientu po Posteryzacji): **Mapa gradientu** (`gradientMap`: luminancja piksela wybiera kolor z gradientu; model punktów `GradStop` i `gradientLut` z „Nakładki gradientu”, edytor `GradientEditor` z `StylesDialog` bez suwaka krycia, presety z `GradientPresets` – wbudowane bez przezroczystości i własne; przełącznik „Odwróć gradient”), **Mikser kanałów** (`channelMixer`: każdy kanał wyjściowy = suma kanałów wejściowych −200..200 % + stała −100..100 %, tryb monochromatyczny używa wiersza „gray”) i **Kolory selektywne** (`selectiveColor`: piksel dzieli się na część bezbarwną i barwy podstawową/dopełniającą, wagi dla 9 zakresów – czerwienie, żółcie, zielenie, cyjany, błękity, magenty, biele, neutralne, czernie; zmiany farb CMYK ±100 %, tryb względny (proporcjonalny do ilości farby) lub bezwzględny). Edytory w `CorrectionDialog.tsx` (`SelectiveColorEditor`, `ChannelMixerEditor`, `GradientMapEditor`); zapis/odczyt korzysta z ogólnego `reviveCorrection` (dla mapy gradientu dodatkowo `reviveStops`).


| Nazwa | Co robi |
|---|---|
| `curveLut` | Krzywa jako tablica 256 wartości: monotoniczna interpolacja sześcienna (Fritsch-Carlson), bez p |
| `accumulateHistogram` | Dolicza do histogramu piksele z `d` (RGBA); w pełni przezroczyste są pomijane. |

Pozostałe: `defaultParams`, `CORRECTION_DEFS`, `FILTER_DEFS`, `isFilterType`, `getCorrectionDef`, `correctionName`, `newCorrectionId`, `createCorrection`, `cloneParams`, `cloneCorrections`, `correctionsEqual`, `reviveCorrections`, `compileCorrections`, `createHistogram`

### `core/Filters.ts` (1397 linii)
Filtry sąsiedztwa (rozmycia, wyostrzenie, szum, pikselizacja, winieta, płaskorzeźba…) – łańcuch `compileChain`/`runChain` z marginesami.


| Nazwa | Co robi |
|---|---|
| `MAX_FILTER_MARGIN` | Górny limit marginesu w pikselach dokumentu (okno z większym marginesem byłoby nieużyteczne). |
| `chainMargin` | Suma marginesów wszystkich włączonych filtrów listy (piksele dokumentu). |
| `runChainOnCanvas` | Cały łańcuch na płótnie `cv` w jednej sesji GPU: wgranie raz, wszystkie kroki na karcie, jeden |
| `chainGpuSupported` | Czy cały łańcuch da się wykonać w sesji GPU na oknie w x h (korekcje punktowe z wersją GPU, fil |
| `runChainInSession` | Wykonuje łańcuch w już otwartej sesji GPU (patrz gpuSessionBeginTex). |

Pozostałe: `compileChain`, `flush`, `runChain`, `gaussPremul`, `writePremul`, `warp`

### `core/Styles.ts` (1164 linii)
Stylizacje warstw (cień, poświata, obrys, nakładki…) – definicje, domyślne, presety, `applyLayerStyles` na CPU.


| Nazwa | Co robi |
|---|---|
| `STYLE_LIST` | Kolejność i nazwy na liście okna. |
| `styleOn` | Czy stylizacja `k` jest faktycznie widoczna (zaznaczona, oko włączone). |
| `stylesActive` | Czy cokolwiek z zestawu wpływa na wygląd. |
| `stylesCount` | Liczba zaznaczonych stylizacji (do plakietki na pasku warstwy). |
| `reviveStyles` | Odtwarza zestaw z danych zapisanych w pliku (brakujące pola dostają wartości domyślne). |
| `stylesMargin` | Margines (piksele dokumentu), o jaki trzeba powiększyć fragment, żeby wynik na nim był taki sam |
| `stylesSpread` | Czy stylizacje mogą rysować poza obrysem warstwy (puste kafelki obok zawartości też trzeba nary |

Pozostałe: `STYLE_BLEND_OPTIONS`, `defaultStyles`, `cloneStyles`, `stylesEqual`, `patch`, `BUILTIN_PRESETS`, `parseColor`, `boxRadii`, `gradientLut`, `applyLayerStyles`

### `core/Resample.ts` (209 linii)
Zmiana rozmiaru bitmapy RGBA (metody próbkowania) dla okna „Zmień rozmiar”.


| Nazwa | Co robi |
|---|---|
| `resampleRGBA` | Zmienia rozmiar bitmapy RGBA (kolory proste, jak w ImageData) z `sw x sh` na `dw x dh`. |

Pozostałe: `RESAMPLE_OPTIONS`

### `core/Perspective.ts` (327 linii)
Homografia i rysowanie przekształcenia perspektywicznego.


| Nazwa | Co robi |
|---|---|
| `isConvexQuad` | Czy czworokąt jest wypukły i niezdegenerowany (warunek poprawnej perspektywy). |
| `drawPerspectiveMesh` | Szybki (GPU) podgląd: obraz dzielony na siatkę trójkątów, każdy rysowany przekształceniem afini |
| `warpPerspectiveExact` | Dokładne przekształcenie piksel po pikselu (odwrotne mapowanie, interpolacja dwuliniowa na pre- |
| `warpPerspectivePreview` | Podgląd bez szwów: to samo odwrotne mapowanie piksel po pikselu co przy zatwierdzaniu, ale w ra |

Pozostałe: `pointInQuad`, `drawPerspectivePreview`

### `core/GradientRenderer.ts` (210 linii)
Rysowanie podglądu gradientu.


| Nazwa | Co robi |
|---|---|
| `renderGradientPreview` | Rysuje podgląd gradientu w oknie rastra kontekstu (kafelku). |

## Renderowanie i GPU


### `core/ViewportTileRenderer.ts` (2333 linii)
Przerywalny renderer podglądu edycji na płótnie dowolnej wielkości (kafelki widoku, nakładki narzędzi, kompozycja okna).


| Nazwa | Co robi |
|---|---|
| `setBase` | Płótno dokumentu rysowane pod podglądem (null = odsłaniamy płótno dokumentu przezroczystością). |
| `isShowing` | Czy płótno kafelków pokazuje już dokument w tym widoku (tryb bez podglądu) - pełne odświeżenie |
| `isGpuShown` | Czy ostatnia prośba została złożona na GPU (płótno dokumentu nie jest wtedy wyświetlane i nie w |
| `isOverlay` | Czy ostatnia prośba działa w trybie nakładki (zwykłe płótno dokumentu ma pozostać widoczne). |
| `clear` | Usuwa podgląd (cały obszar staje się przezroczysty) i przerywa renderowanie. |
| `request` | Nowa prośba o odświeżenie podglądu. |
| `boundsForPoints` | Linia i krzywa: prostokąt opisany na punktach + ten sam margines, którego używa renderer (grubo |
| `boundsForRotatedBox` | Obrócony prostokąt w x h wokół środka + margines `ext` (obrys, ostre naroża, wygładzanie). |
| `boundsForShape` | Figura: obrys może wystawać poza ramkę (wyrównanie na zewnątrz, miter przy ostrych narożach gwi |

Pozostałe: `ViewportTileRenderer`, `present`, `dispose`

### `core/GpuCompose.ts` (1142 linii)
Kompozytor podglądu na GPU (WebGL2): składa warstwy z efektami w jednym przebiegu (tryby 0–12 liczy `bch` osobno dla składowych, tryby kolorystyczne 13–16 `blendNonSep` na całym kolorze); zwraca null, gdy czegoś nie umie (wtedy działa ścieżka CPU).


| Nazwa | Co robi |
|---|---|
| `available` | Czy GPU nadaje się do składania (jest kontekst, nie wyłączono przełącznikiem). |
| `compose` | Składa widok. |

Pozostałe: `GpuComposer`, `dispose`

### `core/GpuFx.ts` (1211 linii)
Filtry i operacje punktowe na GPU (rozmycia, wyostrzenie, poświata, warp…) z powrotem do CPU; sesje GPU bez odczytu.


| Nazwa | Co robi |
|---|---|
| `gpuRendererName` | Nazwa karty graficznej używanej przez WebGL (pusta, gdy kontekst jeszcze nie powstał albo go ni |
| `gpuIsSoftware` | Czy WebGL działa programowo na procesorze (SwiftShader, WARP, llvmpipe): składanie na GPU byłob |
| `kitBegin` | Początek zadania: usuwa tekstury o innym rozmiarze, resztę oznacza jako wolne. |
| `gpuSessionBegin` | Rozpoczyna sesję na płótnie `cv` (wgrywa jego zawartość). |
| `gpuSessionBeginTex` | Rozpoczyna sesję na istniejącej teksturze `src` (RGBA8, proste kolory, rozmiar w x h): zawartoś |
| `gpuSessionEndTex` | Kończy sesję rozpoczętą `gpuSessionBeginTex`; zwraca teksturę z wynikiem (należy do puli sesji: |
| `gpuSessionRun` | Jeden krok własny w sesji (np. |
| `gpuSessionFail` | Oznacza bieżącą sesję jako nieudaną (kolejne kroki są pomijane, a koniec sesji zgłasza porażkę) |
| `gpuSessionEnd` | Kończy sesję: wynik trafia na płótno (nadpisuje je). |
| `gpuReplicate` | Powtórzenie skrajnych pikseli poza prostokątem `b` (jak replicateOutside na CPU). |
| `gpuPt` | Operacje punktowe (korekcje) na bieżącej teksturze sesji; zwraca false, gdy nie ma sesji. |
| `gpuGauss` | Rozmycie Gaussa jako kolejne przebiegi pudełkowe o podanych promieniach. |
| `gpuSharpen` | Wyostrzenie maską nieostrą: różnica oryginału i rozmycia Gaussa. |
| `gpuGlow` | Poświata: jasne partie (powyżej progu) rozmyte i dodane do obrazu. |

(+6 dalszych opisanych w komentarzach kodu)

Pozostałe: `GL_HEAD`, `getGl`, `kitAlloc`, `kitRelease`, `kitMaxTex`, `kitFail`, `kitSrcTex`, `kitOutTex`, `setup`, `gpuSessionActive`, `gpuSessionAbort`, `run`, `gpuSessionFailed`, `pass`

### `core/GpuStyles.ts` (739 linii)
Stylizacje warstw na GPU – odpowiednik `applyLayerStyles`.


| Nazwa | Co robi |
|---|---|
| `gpuApplyStyles` | Stylizacje na GPU; piksele `d` (RGBA, proste kolory) zapisywane w miejscu. |
| `gpuStylesInSession` | Stylizacje jako krok sesji GPU (dane zostają na karcie): czyta bieżącą teksturę sesji i zapisuj |
| `gpuStylesFit` | Czy stylizacje da się policzyć w sesji GPU dla okna o rozmiarze w x h (bez wykonywania). |

Pozostałe: `kitBegin`, `kitUpload`, `runStyles`, `kitRead`, `kitPass`, `stage`, `kitRelease`

### `core/GpuTilePool.ts` (535 linii)
Rzadka pula tekstur kafelków warstw dla kompozytora GPU (sloty, tablica stron).


| Nazwa | Co robi |
|---|---|
| `SparseSurface` | Powierzchnia rzadka: warstwa (albo maska) jako siatka kafelków, z których tylko niektóre mają s |
| `filled` | Kafelek ma coś do pokazania (slot albo kolor jednolity). |
| `flush` | Wgrywa zmienione wiersze tablicy stron na GPU. |
| `dispose` | Zwalnia wszystkie sloty i teksturę tablicy stron. |
| `TilePool` | Pula slotów. |
| `usable` | Czy pula nadaje się do użycia (jest dość jednostek tekstur na choć jeden kawałek). |
| `chunkCount` | Liczba kawałków w shaderze (stała w czasie życia puli). |
| `atlasBytes` | Tekstury w pamięci GPU (atlas); tablice stron są pomijalnie małe. |
| `bind` | Podpina tablicę stron na jednostce 0 i kawałki atlasu na jednostkach 1..n; zwraca liczbę kawałk |
| `acquire` | Zwraca slot dla kafelka `idx` powierzchni (istniejący albo nowy); -1, gdy zabrakło miejsca nawe |
| `put` | Zapisuje zawartość kafelka `idx` (RGBA8, proste kolory; `data` może być wycinkiem większego buf |
| `evict` | Wypiera najdawniej używane kafelki, które nie były dotknięte w klatce `frame` (ani przypięte). |
| `trim` | Oddaje GPU kawałki, w których nie ma żadnego slotu (po zamknięciu dużej warstwy / dokumentu). |
| `upload` | Wgrywa piksele kafelka (RGBA8, proste kolory) do slotu. |

(+1 dalszych opisanych w komentarzach kodu)

Pozostałe: `setSlot`, `clearSlot`, `chunkOf`, `release`

### `core/NavigatorPreview.ts` (337 linii)
Miniatura dokumentu dla panelu Nawigator.


| Nazwa | Co robi |
|---|---|
| `dirty` | Czy od ostatniego pełnego odświeżenia coś mogło się zmienić (tania kontrola, bez przeglądu kafe |
| `update` | Odświeża kopie warstw i składa miniaturę. |

Pozostałe: `NavigatorPreview`

## Zaznaczenie AI (`core/AiSelect/`, `components/AiSelect*.tsx`, `components/aiOverlay.ts`)

Narzędzie `ai-select` (skrót domyślny **Shift+W**, zmienny w Ustawienia → Skróty). Modele SAM (SAM 2 Tiny ONNX, MobileSAM) działają lokalnie w Web Workerze (`SamWorker.ts`, onnxruntime-web ładowany z `public/ort/`). Modeli nie ma w instalatorze ani w repozytorium: użytkownik wskazuje folder (Ustawienia → Zaznaczenie AI), w którym każdy model ma własny podfolder z `model.json`. Opis: `docs/MODELE_AI.md`.

Obsługa: klik = punkt dodatni; Alt lub prawy przycisk = punkt ujemny; przeciągnięcie (>4 px) = ramka (w trybie „Pędzel” – pociągnięcie z ≤12 punktami); Ctrl+klik = nowy obiekt dodany do zaznaczenia; Shift+klik = nowy obiekt odjęty; Enter = zatwierdź (wpis „Zaznaczenie AI” w historii); Esc = anuluj; Tab = inny wariant maski; Ctrl+Z w sesji cofa ostatni punkt. Nad obrazem widać podgląd obiektu pod kursorem (przełącznik „Podgląd”).

| Plik | Rola |
|---|---|
| `types.ts`, `modelConfig.ts` | typy; odczyt i walidacja `model.json` (komentarze dozwolone, komunikaty po polsku) |
| `preprocess.ts`, `postprocess.ts` | mapowanie dokument↔wejście modelu (squash/letterbox), tensory, logity → `WandCrop` |
| `samAdapter.ts` | adapter ONNX (SAM1/SAM2, diagnostyka nazw tensorów) |
| `samCore.ts`, `SamWorker.ts`, `SamClient.ts` | rdzeń w workerze, protokół wiadomości, klient po stronie głównej (kolejka: 1 kodowanie, 1 segmentacja, 1 podgląd) |
| `modelSources.ts`, `ModelManager.ts` | źródła modeli (folder Tauri, wybór folderu w przeglądarce → IndexedDB, ), lista i wybór modelu |
| `AiSelectSession.ts` | `AiSelectController`: sesja punktów/ramek, podgląd, zatwierdzenie przez `SelectionManager.applyWandCrop[Feathered]` i `pushSelectionAction` |
| `options.ts`, `diagnostics.ts`, `modelDownload.ts` | opcje narzędzia, ekran diagnostyki (`AiSelectDiagnostics.tsx`), opcjonalne pobranie presetu SAM 2 Tiny (wyłącznie po kliknięciu) |

Niezmienniki: osadzenie obrazu (`embedKey`) jest ważne, dopóki nie zmieni się obraz (`wandSampleKey`) lub model; po zatwierdzeniu klucz jest odnawiany bez ponownego kodowania. Model jest zwalniany 60 s po opuszczeniu narzędzia. Żadnych połączeń sieciowych poza jawnym pobraniem modelu. Testy: `npx tsx testy/ai_unit.ts`.

## Różdżka i wiadro


### `core/WandCore.ts` (463 linii)
Czyste obliczenia różdżki i wiadra (flood fill, śledzenie konturu), bez DOM.

**Metoda porównywania (`SelectionSettings.wandMetric`, lista „Porównuj:” w pasku różdżki i wiadra):** domyślne `rgb` to dotychczasowa odległość RGB z alfą (ścieżka bez zmian). Pozostałe metody (`luma`, `value`, `chroma`, `saturation`, `hue`, `red`, `green`, `blue`, `alpha`) porównują jedną wielkość, a tolerancja % oznacza ułamek jej zakresu (odcień: 100% = 180°). Metoda jest przekazywana do `floodSelect`/`bucketAlphaOfFlood` (także w wątku roboczym: `WandJob.metric`, `BucketJob.metric`) i wchodzi do kluczy pamięci podręcznej wyniku, więc zmiana metody przelicza obszar. Wygładzanie krawędzi wiadra działa dla każdej metody.


| Nazwa | Co robi |
|---|---|
| `ringToPathString` | Napis SVG jednego pierścienia (M ... |
| `ringsToPathString` | Napis SVG ścieżki z pierścieni (każdy: M ... |
| `WAND_PAD` | Margines (w pikselach) po bokach maski różdżki; wielokrotność 4, żeby kolumna x leżała na grani |
| `traceCells` | Śledzenie pętli po sklasyfikowanych komórkach. |
| `floodSelect` | Wybór pikseli o kolorze zbliżonym do koloru piksela startowego. |
| `makeMetricDist` | Odległość piksela od piksela startowego (0..1) w metodzie innej niż RGB: jasność, wartość, jaskrawość (rozpiętość kanałów), nasycenie, odcień (kołowy; szare bez odcienia), kanał R/G/B, przezroczystość. Poza `alpha` liczy się większa z odległości metody i różnicy alfy. |
| `cropOfFlood` | Dokładna (piksel w piksel) maska obszaru różdżki w prostokącie opisanym; null gdy nic nie wybra |
| `pixelGeomOfCrop` | Kontur obszaru różdżki jako wielokąty biegnące dokładnie po krawędziach pikseli (jak suma wielu |
| `bucketAlphaOfFlood` | Maska alfa wiadra z farbą w prostokącie opisanym na obszarze. |

### `core/WandWorker.ts` (61 linii)
Wątek roboczy różdżki/wiadra.


Pozostałe: `postMessage`

### `core/FillSolver.ts` (123 linii)
Obliczenia różdżki/wiadra na zapamiętanej kopii pikseli (w wątku lub głównym).


Pozostałe: `FillSolver`, `setSample`, `setSelection`, `hasSample`, `release`, `wand`, `bucket`

### `core/FillClient.ts` (138 linii)
Klient wątku roboczego różdżki/wiadra (kolejkowanie zadań).


| Nazwa | Co robi |
|---|---|
| `FillClient` | Klient wątku roboczego różdżki i wiadra. |
| `threaded` | Czy obliczenia idą w osobnym wątku (false = w głównym) |
| `setSample` | Przekazuje piksele próbki (bufor jest przenoszony do wątku, więc `data` po wywołaniu jest pusta |

Pozostałe: `hasSample`, `hasSelection`, `setSelection`, `release`, `nextId`, `wand`, `bucket`

## Pędzle i narzędzia rastrowe


### `core/BrushEngine.ts` (ok. 2900 linii)
Silnik pociągnięć rastrowych: pędzel/gumka oraz pędzel korekcyjny, zamiana koloru, pieczątka (klon) i deformacja – `begin/continue/endStroke`, maskowanie zaznaczeniem. Pędzel/gumka przyjmują opcjonalną próbkę wskaźnika (`BrushSample`: nacisk, nachylenie, czas); gdy `BrushSettings.params` coś zmienia (`isPlainParams` = fałsz), każda odbitka przechodzi przez `emitDab` → `resolveDabs` + `TipRenderer`, a stabilizacja działa jako „lina” na próbkach. **Symetria** (tylko pędzel i gumka): `beginStroke` pobiera przekształcenia z `symmetry` (`buildSymmetry`), a `emitDab` rysuje każdą odbitkę także w obrazach względem środka dokumentu – rozmiar i losowe odchylenia są te same, kąt końcówki jest odbity i obrócony tak jak punkt (`applyXfAngle`). Obszar odbić zbiera `symNote` i dolicza do obszaru zmienionego `symTake`, dzięki czemu podgląd, wypiekanie i historia obejmują wszystkie odbicia. Pieczątki bitmapowe są tylko obracane/przesuwane (bitmapa nie jest odbijana). Bufor pociągnięcia przechowuje pełny kolor, a krycie całości (alfa koloru) nakłada się przy wypiekaniu, więc „przepływ” (krycie odbitki) i „krycie” (alfa koloru) są niezależne.


| Nazwa | Co robi |
|---|---|
| `BrushEngine` | Zoptymalizowany silnik pędzla z obsługą maskowania zaznaczenia. |
| `emitDab` | Jedna odbitka w kroku pociągnięcia: zwykły pędzel stempluje po staremu, zaawansowany liczy dynamikę (nacisk, prędkość, kierunek, droga) i rysuje przez `TipRenderer`. |
| `dabPad` | Margines obszaru zmienionego wokół odbitki (kształt, rozrzut). |
| `symNote` / `symTake` / `symReset` | Zbierają obszar zajęty przez odbicia symetrii i zwracają go (przycięty do płótna) do połączenia z obszarem zmienionym. |
| `snapStrokeColor` | Przywraca dokładny kolor pędzla w buforze pociągnięcia na wskazanym obszarze, nie ruszając kana |

Pozostałe: `ensureBufferSize`, `beginStroke`, `continueStroke`, `stampOnStrokeBuffer`, `endStroke`, `beginCorrectionStroke`, `continueCorrectionStroke`, `applyCorrectionDab`, `endCorrectionStroke`, `beginColorReplaceStroke`, `continueColorReplaceStroke`, `applyColorReplaceDab`, `endColorReplaceStroke`, `beginStampStroke`, `continueStampStroke`, `stampCloneDab`, `endStampStroke`, `beginDeformStroke`, `continueDeformStroke`, `applyDeformDab`, `endDeformStroke`

### `core/BrushTip.ts` (616 linii)
Końcówka pędzla i dynamika: wspólne dla `BrushEngine`, okna pędzla i kursora. Nie zależy od warstw ani kafelków (czysty canvas 2D).


| Nazwa | Co robi |
|---|---|
| `defaultParams` / `reviveParams` / `cloneParams` | Parametry domyślne; bezpieczne odtworzenie z dowolnego obiektu (przycinanie zakresów, brakujące pola) – używane przy wczytaniu presetów i plików. |
| `isPlainParams` | Czy parametry nie zmieniają nic względem zwykłego okrągłego pędzla (wtedy stara szybka ścieżka). |
| `resolveDabs` | Z pozycji i danych wejściowych (`DabInput`: nacisk, nachylenie, prędkość, kierunek, droga) robi listę odbitek (`DabSpec`): rozmiar, twardość, zwężenie, kąt, krycie, rozrzut, liczba. |
| `stepFor` / `sizeFactor` | Odstęp między odbitkami z uwzględnieniem dynamicznego rozmiaru. |
| `TipRenderer` | Rysuje odbitkę: okrąg (`paintSoftDisc`), kształty wektorowe (twarde) lub bitmapy z SDF/proceduralne (miękkie, włosie, kreda, rozprysk; bufor 96 pozycji), ziarno jako wzór związany z dokumentem (`destination-in`). | Ziarno: wzór jest przeskalowany do docelowej skali raz i zbuforowany (`grainPattern`), a przy odbitce przesuwany tylko całkowitą translacją – bez skalowania i próbkowania wzoru przy każdej odbitce.
| `usesColorJitter` / `jitterColor` | Odchylenie koloru odbitki: osobne źródło i zakres „od–do” dla każdego składnika: `dynHue` (−180..180°), `dynSat`, `dynLight` (−100..100 %), każdy jako `DynMap` (źródło: nacisk, prędkość, nachylenie, zanikanie, losowo); odchylenie = od + (do − od) · źródło. Starszy zapis (`colorSrc` + symetryczne `colorHue/Sat/Light`) jest przeliczany w `reviveParams` (`reviveColorDyn`) na od = −wartość, do = +wartość. `resolveDabs` zapisuje w odbitce odchylenie (`dh`, `ds`, `dl`, skwantowane, żeby bufor bitmap końcówek się nie rozrastał), a `TipRenderer.draw` przesuwa kolor pędzla w HSL. Silnik pomija wtedy `snapStrokeColor` (przywracanie jednego koloru pędzla w buforze pociągnięcia), inaczej kolory odbitek byłyby zrównywane. Losowo: niezależnie dla każdego składnika. Okno pędzla: sekcja „Odchylenie koloru”. |
| `paintSoftDisc` | Miękka tarcza (ta sama co w zwykłym pędzlu). |
| `tipOutlinePath` | Obrys końcówki na kursorze (kształt, zwężenie, kąt; przy kącie podążającym obraca się z kierunkiem ruchu kursora, `CanvasViewport.hoverDirRef`, także bez pociągnięcia; ten sam kierunek startuje pierwszą odbitkę przez `BrushSample.dir`). |
| `DabWalker` / `renderSampleStroke` | Kładzenie odbitek wzdłuż łamanej – podgląd w oknie pędzla i miniatury presetów (nie używane do prawdziwego rysowania). |

Pozostałe: `BRUSH_SHAPES`, `DYN_SOURCES`, `shapeReach`, `mulberry32`, `shapePath`

### `core/BrushPresets.ts` (148 linii)
Presety pędzli: wbudowane (`BUILTIN_BRUSHES`: ołówek, węgiel, kreda, marker, kaligrafia, pędzel płaski i olejny, akwarela, spray, rozpryski…), własne (`figura.brushPresets.v1`), bieżący pędzel (`figura.brush.v1`, wraca po restarcie) oraz eksport/import pliku `.fbrush` (JSON: `{format:'figura-brushes', version:1, brushes:[…]}`). Zapis przez `Persist`, czyli w Tauri do `figura-state.json` w folderze użytkownika, w przeglądarce do `localStorage`; presety wchodzą też do eksportu ustawień programu.


| Nazwa | Co robi |
|---|---|
| `revivePreset` | Odtwarza preset z dowolnego obiektu (waliduje i przycina). |
| `loadUserBrushes` / `saveUserBrushes` | Odczyt i zapis własnych presetów. |
| `loadCurrentBrush` / `saveCurrentBrush` | Bieżący pędzel (zapis z opóźnieniem 300 ms). |
| `brushesToFile` / `brushesFromFile` | Eksport i import pliku z pędzlami (nowe identyfikatory przy imporcie). |
| `sameAsPreset` | Czy ustawienia pędzla są takie jak w presecie (znacznik `*`). |

### `components/BrushDialog.tsx` (391 linii)
Okno „Ustawienia pędzla” (F5): lista presetów z miniaturami, zapis/usuwanie/import/eksport, pole próbne (mysz lub pisak, pokazuje nacisk), końcówka, przepływ i stabilizacja, rozrzut i faktura, tabela dynamiki (źródło + zakres od–do dla rozmiaru, przepływu, twardości, zwężenia). Okno nie jest modalne: zmiany działają od razu.

### `core/GradientPresets.ts` (137 linii)
Presety gradientów narzędzia Gradient: wbudowane (`BUILTIN_GRADIENTS`: czarno-biały, przezroczyste, tęcza, zachód słońca, ocean, ogień, neon, złoto, miedź, chrom…), własne (`figura.gradientPresets.v1`), bieżący wybór (`figura.gradient.v1`, wraca po restarcie) i plik `.fgrad` (JSON: `{format:'figura-gradients', version:1, gradients:[{name, stops}]}`). Punkty mają ten sam model (`GradStop`) co „Nakładka gradientu” w stylach warstwy. Zapis przez `Persist`.


| Nazwa | Co robi |
|---|---|
| `reviveStops` / `revivePreset` | Bezpieczne odtworzenie punktów i presetu z dowolnego obiektu (kolor `#rrggbb`, zakresy 0–100, maks. 32 punkty, min. 2). |
| `loadUserGradients` / `saveUserGradients` | Własne presety. |
| `loadCurrentGradient` / `saveCurrentGradient` | Bieżący gradient: `stops` null = kolor główny → dodatkowy (`COLORS_GRADIENT_ID`). |
| `gradientsToFile` / `gradientsFromFile` | Eksport i import pliku. |
| `gradientCss` | Pasek gradientu w CSS (miniatury, przycisk na pasku opcji). |

### `components/GradientDialog.tsx` (225 linii)
Okno „Gradient” (przycisk na pasku opcji narzędzia Gradient, menu Edycja): lista presetów z paskami podglądu, zapis/nadpisanie/usuwanie, import i eksport oraz ten sam edytor punktów (`GradientEditor` wyeksportowany ze `StylesDialog.tsx`) co w efekcie „Nakładka gradientu”. Okno nie jest modalne. Własny gradient trafia do `GradientSettings.stops`; renderer (`GradientRenderer.getLut`) buduje z niego tablicę 1024 kolorów, a krycie koloru głównego działa jako ogólne krycie. Kształt, powtarzanie, odwrócenie i tryb mieszania z paska opcji działają tak samo jak dla dwóch kolorów, a zatwierdzenie (`bakeGradient`) używa tego samego renderera co podgląd.

### `core/InpaintCore.ts` (ok. 480 linii)
Łatka (inpainting) bez modeli AI: wieloskalowy PatchMatch z głosowaniem łat (styl Wexlera). Czyste obliczenia, bez DOM.

**Przebieg `inpaintRGBA(data, w, h, mask, opts)`:** (1) obraz RGBA jest zamieniany na RGBA przemnożone (alfa to czwarta składowa, więc krawędź obiektu i przezroczyste tło wypełniają się poprawnie; w pełni przezroczysty wycinek zostaje przezroczysty); (2) piramida obrazów co 2× (zatrzymuje się, gdy dziura jest nie większa niż łata albo obraz za mały); (3) najgrubszy poziom: wypełnienie dyfuzją „od brzegu” (obieranie cebuli + wygładzanie) i losowe dopasowania; (4) na każdym poziomie powtarzane: PatchMatch (propagacja z sąsiadów + losowe szukanie w malejącym promieniu; źródłem mogą być tylko łaty w całości leżące w znanej części obrazu) i głosowanie (piksel dziury = średnia ważona pikseli z dopasowanych łat, waga `exp(-d/średnia)`); (5) wynik jest powiększany i startuje kolejny poziom; (6) na poziomie 0 zmieniają się wyłącznie piksele dziury. Zwraca `null`, gdy nie ma skąd brać treści (cały wycinek w masce) albo przerwano przez `onProgress` (zwrócenie `true`).

| Nazwa | Co robi |
|---|---|
| `inpaintRGBA` | Główna funkcja: wypełnia dziurę w obrazie RGBA; opcje: `patchRadius` (domyślnie 3, łata 7×7), `effort` (mnożnik iteracji: 0,5 szybko / 1 standard / 2 dokładnie), `seed`, `onProgress`. |
| `planInpaintCrop` | Wybiera wycinek kontekstu wokół dziury (margines ok. 0,9 większego boku dziury, 48–320 px, przycięty do płótna), żeby nie liczyć na całym obrazie. |
| `distanceToMask` | Dokładna odległość euklidesowa każdego piksela od maski (do poszerzania i miękkiego brzegu). |
| `growMask` | Poszerza maskę o n pikseli (okrągłe sąsiedztwo, dokładna euklidesowa transformata odległości). |

### `core/InpaintWorker.ts` / `core/InpaintClient.ts`
Wątek roboczy Łatki i jego klient (jak `WandWorker`/`FillClient`): zadania (`InpaintJob`: wycinek RGBA + maska dziury) są liczone po kolei, w trakcie wysyłany jest postęp, `cancel(id)` przerywa. Gdy `Worker` nie może powstać, to samo liczy się w głównym wątku (`setTimeout`). `inpaintClient` to wspólny egzemplarz.

### `core/PatchTool.ts` (ok. 200 linii)
Połączenie narzędzia Łatka z warstwą. Pociągnięcie pędzlem (`PatchStroke`: punkty dokumentu + średnica) tylko zbiera maskę; po puszczeniu przycisku `applyPatch(layer, stroke, settings, selection, onProgress)`: rasteryzuje maskę (`rasterizePatchStroke`, próg krycia 50%), poszerza ją o `PatchSettings.grow`, ogranicza do zaznaczenia (miękkie brzegi zaznaczenia mieszają wynik z oryginałem), czyta wycinek z kafelków, wysyła do `inpaintClient` i po zakończeniu zapisuje wynik w kafelkach. Zwraca `PatchRun` (`cancel`, `result` z `EndStrokeResult` – stany „przed”/„po” kafelków – do `engine.pushTileAction`, więc Cofnij/Ponów działają jak w innych narzędziach pędzlowych).

**Obsługa w `CanvasViewport`:** `patchStrokeRef` (maska w trakcie malowania i liczenia), `patchRunRef` (trwające liczenie, postęp), `patchRev` (wymusza odrysowanie nakładki). Maska jest rysowana na nakładce (czerwona; w trakcie liczenia pomarańczowa z podpisem „Łatka… NN%”). W trakcie liczenia nowe pociągnięcia Łatki są odrzucane (komunikat), a Esc anuluje liczenie lub niezatwierdzone pociągnięcie. Narzędzie działa tylko na pikselach warstwy rastrowej: na masce, w trybie podglądu maski, na warstwie wektorowej, grupie i zablokowanej warstwie nie robi nic (komunikat). Ustawienia (`PatchSettings` w `types.ts`): `size`, `hardness` (miękkość brzegu: pas o szerokości (100−twardość)% · rozmiar/2, max 64 px, wokół maski jest też wypełniany, ale wynik zanika w oryginał krzywą smoothstep, więc nie ma widocznego szwu; 100 = ostry brzeg), `grow` (poszerzenie maski, px), `quality` (`fast`/`normal`/`high`); stan w `App.patchSettings`. Alt+przeciąganie zmienia rozmiar i twardość (`brushAdjust.axesFor`: dla `patch` brak osi odstępów i krycia).

### `core/brushAdjust.ts` (99 linii)
Szybka regulacja rozmiaru/twardości/odstępów/krycia pędzla z myszy+klawiatury (Alt/Ctrl+Alt+przeciąganie).


| Nazwa | Co robi |
|---|---|
| `supportsOpacity` | Krycie (alfa koloru głównego) działa we wszystkich narzędziach pędzlowych, choć nazywa się różn |
| `paramLabel` | Nazwa parametru w danym narzędziu: tak jak na jego pasku opcji (Intensywność, Krycie) lub w pan |
| `pctFromDrag` | dy rośnie w dół ekranu, więc ruch w górę = więcej. |
| `axesFor` | Dostępne osie danej warstwy w danym narzędziu: [poziomo, pionowo]. |
| `stepSize` | Kolejny krok rozmiaru dla klawiszy [ ] (około 10%, minimum 1 px). |
| `dragBounds` | Dopuszczalny zakres przesunięcia myszy (w pikselach, w osi danego parametru) przy zadanej warto |

Pozostałe: `isBrushAdjustTool`, `clampSize`, `clampPct`, `clampSpacing`, `sizeFromDrag`, `spacingFromDrag`, `alphaToPct`, `pctToAlpha`, `formatParam`

### `core/pointerLockDelta.ts` (77 linii)
Poprawne przesunięcie myszy przy blokadzie wskaźnika (Pointer Lock).


| Nazwa | Co robi |
|---|---|
| `PointerLockDelta` | Przesunięcie myszy podczas przeciągania z zablokowanym wskaźnikiem (Pointer Lock). |
| `request` | Prosi o zablokowanie wskaźnika na elemencie; od tej chwili czeka na jego przejęcie. |
| `next` | Przesunięcie [dx, dy] w pikselach ekranu, jakie wnosi to zdarzenie. |

## Wektory i tekst


### `core/VectorTools.ts` (902 linii)
Operacje na zaznaczonych obiektach wektorowych bez interfejsu. Każda dostaje obiekty od najniższego do najwyższego w warstwie i zwraca plan zmiany `ToolPlan {remove, add, replace, place}`, który `VectorLayerOps.applyPlan` stosuje jako jedną akcję historii.

| Nazwa | Co robi |
|---|---|
| `booleanOp` | Operacje logiczne na kształtach i krzywych zamkniętych (`union`, `intersect`, `xor`, `minus-front`, `minus-back`) przez `polygon-clipping`. Krzywe są spłaszczane (`flattenRing` zapamiętuje, z którego segmentu i zakresu t pochodzi każdy odcinek), a wynik jest odtwarzany jako krzywe: kolejne odcinki z jednego Beziera scala `ringToCurveNodes` w fragment oryginalnej krzywej (de Casteljau, `subBez`, poprawka punktu przecięcia `refineT`), węzły powstają tylko w narożnikach i w oryginalnych węzłach. Elipsa po sumie, odjęciu czy części wspólnej zostaje więc elipsą (łukiem), a nie łamaną. Wynik: krzywe zamknięte (jedna na rozłączny obszar) z otworami (`holes`) i wyglądem wskazanego obiektu: suma/część wspólna/wyklucz – najwyższego, „wytnij górnym z dolnego” – dolnego, „wytnij dolnym z górnego” – górnego. Tekst, linie i obiekty inteligentne zostają nietknięte. |
| `shapeToNodes` / `convertToCurves` / `shapeToPathSettings` | Kształt jako krzywa zamknięta (wielokąty dokładnie, elipsa i zaokrąglony prostokąt krzywymi z KAPPA, serce podzielone na 4 węzły) wraz z odpowiednikiem ustawień (`primary`/`stroke-and-fill` → `primary`/`secondary`). |
| `joinPaths` / `canJoin` / `closePaths` | Łączy krzywe i linie otwarte stykające się końcami (tolerancja 2 px, odwracanie kierunku w razie potrzeby, łańcuch ze zbiegiem końców staje się zamknięty); wygląd najwyższego obiektu łańcucha. Dwie rozłączne łączy odcinkiem. `closePaths` zamyka krzywe otwarte. |
| `splitAtIntersections` | „Podziel w przecięciach”: linie, krzywe i kształty (każdy z każdym wśród zaznaczonych) są dzielone w miejscach przecięcia (odcinki spłaszczone z zapamiętanym segmentem i t, położenie dokładne przez `refineT`, fragmenty wycinane z oryginalnych Béziera przez `extractPiece`). Części zajmują w kolejności miejsce obiektu, z którego powstały (`ToolPlan.place`, obsługa w `VectorLayerOps.applyPlan`). Krzywa otwarta rozpada się na części, kształt/krzywa zamknięta przecięta w ≥2 miejscach – na otwarte łuki; bez przecięć lub z otworami – bez zmian. |
| `releaseCompound` | Krzywa z otworami → osobne krzywe zamknięte. |
| `flipInPlace` / `mirrorCopies` / `mirrorObject` | Odbicie w miejscu (względem środka wspólnej ramki) i kopie lustrzane przylegające do lewej, prawej, górnej, dolnej krawędzi albo trzy kopie (symetria w obu osiach); używa `transformVectorObject`. |
| `gridCopies` | Kopie w siatce kolumny × wiersze; odległość jako „odstęp” (przerwa między krawędziami) albo „krok”; wartości ujemne = w lewo / w górę; limit `MAX_COPIES`. |
| `circleCopies` / `rotateObject` | Kopie na okręgu lub łuku (liczba, łuk, promień i kierunek środka okręgu względem zaznaczenia, obracanie kopii). |
| `alignObjects` / `distributeObjects` | Wyrównanie do wspólnej ramki (jeden obiekt: do płótna) i równe odstępy po środkach. |
| `isAreaObject`, `objectPolygon`, `groupBounds` | Pomocnicze: czy obiekt jest obszarem, jego wielokąt z otworami, wspólna ramka. |

Otwory: pole `VecPath.holes` (zamknięte pętle wewnątrz krzywej). `pathRings` układa pętle do wypełnienia regułą niezerową (otwory biegną przeciwnie do zewnętrznej), `pathWithHoles` daje `Path2D` do wypełnienia i trafiania; `renderVectorPath(…, holes)` rysuje wypełnienie i obrys także otworów. W edycji krzywej (narzędzie Krzywa) otwory nie mają własnych węzłów, ale poruszają się razem z krzywą (przesuwanie, obrót, skalowanie ramki i pola liczbowe: `penHolesRef` w `CanvasViewport`); „Rozdziel krzywą z otworami” zamienia je z powrotem w osobne krzywe. Przekształcenia obiektu (`translateVectorObject`, `scaleVectorObject`, `transformVectorObject`) obejmują otwory.

### `components/ObjectMenu.tsx` (226 linii)
Menu obiektów wektorowych, otwierane prawym przyciskiem myszy na zaznaczonym lub wskazanym obiekcie (obsługuje `CanvasViewport.handleContextMenu`; prawy przycisk na węźle krzywej Beziera otwiera menu rodzaju węzła). Sekcje pokazują się zależnie od zaznaczenia (`ObjectMenuCaps`): kolejność, odbicie i kopia lustrzana, powielanie, wyrównanie (jeden obiekt: do płótna; trzy i więcej: także rozmieszczenie), kształty (od dwóch), krzywe, usuwanie. Akcje wykonuje `App.handleObjectAction`.

### `components/ArrayDialog.tsx` (149 linii)
Okno „Powiel” (odległości i promień w jednostce z paska stanu przez `LengthField`, wartości trzymane w pikselach): kopie w siatce (kolumny, wiersze, odstęp lub krok w poziomie i w pionie) albo na okręgu (liczba, łuk, promień, kierunek środka, obracanie kopii). Ostatnie ustawienia zapamiętuje `persist` (klucz `array-dialog`).

### `core/VectorObjects.ts` (670 linii)
Model obiektów wektorowych (linia, krzywa, kształt, tekst, obiekt inteligentny): klonowanie, rysowanie, granice, test trafienia, przesuwanie/skalowanie/przekształcanie, klucze równości.


| Nazwa | Co robi |
|---|---|
| `reviveVectorObjects` | Dane z pliku .ryc: uzupełnia brakujące pola i odrzuca obiekty uszkodzone. |
| `drawVectorObject` | Rysuje obiekt na przezroczystym kontekście (tryb mieszania stosuje wołający). |
| `compositeVectorObject` | `cpu` = bufor programowy (willReadFrequently): gdy wynik trafia do kafelków warstwy (CPU), bufo |
| `invalidateVectorObject` | Unieważnia zapamiętane ramki i rastry obiektu po zmianie go w miejscu. |
| `vectorObjectBounds` | Zachowawczy prostokąt (piksele dokumentu), poza którym obiekt niczego nie rysuje (zapamiętany p |
| `hitTestVectorObject` | Czy punkt dokumentu trafia w obiekt (linie i krzywe: w pobliżu osi; kształty i tekst: wewnątrz |
| `translateVectorObject` | Przesuwa obiekt o wektor (w miejscu) i zwraca go. |
| `vectorObjectTightBounds` | Dokładny prostokąt widocznego rysunku obiektu (do ramki zaznaczenia i zaznaczania obszarem), w |
| `vectorObjectLiveKey` | Tani odpowiednik `vectorObjectKey` do porównań klatka po klatce w trakcie edycji na żywo: długi |
| `pathRings` / `pathWithHoles` (w `PenPath.ts`) | Pętle krzywej zamkniętej z otworami do wypełnienia i trafiania (patrz `VectorTools`). |
| `scaleVectorObject` | Kopia obiektu przeskalowana o S (wszystkie wymiary w pikselach: współrzędne, grubości, promieni |
| `transformVectorObject` | Przekształca obiekt (w miejscu) tym samym odbiciem lub obrotem, który `map` stosuje do punktów |

Pozostałe: `newVectorId`, `cloneVectorObject`, `cloneVectorObjects`, `vectorObjectBlend`, `vectorRichText`, `vectorObjectMeta`, `unionBounds`, `boundsIntersect`, `vectorObjectLabel`, `vectorObjectsEqual`

### `core/VectorLayerOps.ts` (1111 linii)
Operacje na warstwie wektorowej: zaznaczenie obiektów, edycja (Manipulacja, tryb live/sprite), zatwierdzanie, kopiuj/wklej/duplikuj/usuń, kolejność.


| Nazwa | Co robi |
|---|---|
| `VectorLayerOps` | Warstwy wektorowe: dodawanie, edycja, kolejność i przenoszenie obiektów. |
| `selectedObjects` / `arrangeObjects` / `applyPlan` | Menu obiektów: zaznaczone obiekty (kopie), kolejność (na wierzch, na spód, o jeden) i zastosowanie planu z `VectorTools` jako jednej akcji historii (usuń/podmień/wstaw, zaznaczenie wyniku). |
| `targetLayer` | Warstwa, do której trafia nowy obiekt (aktywna warstwa wektorowa), albo null. |
| `editingInfo` | Id obiektu aktualnie edytowanego (wyjętego z listy) i jego warstwy. |
| `flushMask` | Uzupełnia zaległy fragment maski wektorowej z jej obiektów (woła `Layer.maskGrid` przy pierwszy |
| `flushPixels` | Uzupełnia piksele warstwy w „brudnym” prostokącie z listy obiektów (woła `Layer.pixelGrid` przy |
| `selectedIds` | Zaznaczone id obiektów danej warstwy (tylko istniejące). |
| `settle` | Domyka otwartą edycję (zatwierdza przez sesję widoku; gdy to się nie uda, anuluje), żeby operac |
| `commitObject` | Dodaje obiekt na szczyt warstwy (albo, przy trwającej edycji, odkłada go na dawne miejsce). |
| `pendingLift` | Edycja obiektu na wierzchu, której piksele nadal zawierają obiekt (nakładka podglądu nie powinn |
| `sessionDiffers` | Czy stan sesji widoku różni się od obiektu, od którego zaczęła się edycja (te same reguły co `u |
| `liveVersion` | Licznik zmian podglądu na żywo (klucz odświeżania kompozycji w widoku). |
| `peekLiveDirty` | Obszar zmian edycji „na żywo”, którego płótno dokumentu jeszcze nie pokazuje (null = nic do odś |
| `gpuLive` | Podział stosu "pod / edytowany / nad" dla trwającej edycji obiektu leżącego pod innymi obiektam |
| `selectionTightBounds` | Ramka widocznego rysunku zaznaczonych obiektów (do nakładki na płótnie). |

(+18 dalszych opisanych w komentarzach kodu)

Pozostałe: `isVector`, `editing`, `getSelection`, `setSelection`, `clearSelection`, `beginEdit`, `liveEditing`, `clearLiveDirty`, `cancelEdit`, `deleteObjects`, `copyObjects`, `cutObjects`, `hasClipboard`, `beginGroupMove`, `endGroupMove`, `cancelGroupMove`, `setObjectVisible`, `renameObject`

### `core/VectorRenderer.ts` (1380 linii)

**Gradient wypełnienia figur i zamkniętych krzywych** (`fillMode: 'gradient'`, dla warstw rastrowych i wektorowych): `ShapeGradient {type: ten sam zestaw co narzędzie Gradient (linear, radial, reflected, diamond, conic, spiral-left, spiral-right), angle, reverse, stops}` jest zapisany w obiekcie (`fillGradient`, kopiowany w `cloneGradient`). Punkty pochodzą z aktualnie wybranego gradientu narzędzia Gradient (lub z kolorów głównego i dodatkowego, gdy nie wybrano własnego), rodzaj/kąt/odwrócenie ustawia się na pasku opcji. `buildFillGradient` tworzy natywny gradient canvasa (liniowy, kolisty, lustrzany, stożkowy; diamentowy i spirale – `buildPixelFillGradient`, wzorek liczony piksel po pikselu w obwiedni) względem obwiedni kształtu (`gradBounds`), więc obrót i odbicie figury obracają gradient. Gdy obrys dzieli pokrycie z wypełnieniem (AA), używany jest bufor pikseli (`gradBuf`), by zachować podział pokrycia.
Rasteryzacja obiektów wektorowych (linie, ścieżki, kształty, znaczniki, obrys izometryczny) do Canvas 2D.


| Nazwa | Co robi |
|---|---|
| `unmarkWindowedContext` | Cofa oznaczenie (kontekst współdzielony między rysowaniem okienkowym i pełnym, np. |
| `computeIsoCrop` | Przecina naturalny prostokąt figury (układ dokumentu) z oknem rastra, z wyrównaniem do siatki p |
| `renderVectorLine` | Rysuje linię prostą z opcjami stylu, kreskowania, wygładzania i markerów |
| `renderVectorPath` | Rysuje krzywą wielowęzłową (węzły z opcjonalnymi uchwytami, patrz PenPath) z opcjami i markeram |
| `shapeSnapPoints` | Charakterystyczne punkty kształtu we współrzędnych lokalnych (środek w (0, 0), bez obrotu i odb |

Pozostałe: `getCtxWindow`, `markWindowedContext`, `blitIsoStroke`, `tracePenPath`, `renderVectorShape`, `renderStrokeFillPath`

### `core/VectorSprites.ts` (339 linii)
Pamięć podręczna rastrów obiektów (sprite'y) i składanie obiektów w obszarze.


| Nazwa | Co robi |
|---|---|
| `spritesFor` | Sprite'y obiektu do narysowania w oknie `clip`: cały sprite (z pamięci) albo wyrównane kafelki |
| `compositeObjectsRegion` | Nakłada obiekty (od dołu do góry, każdy z własnym trybem mieszania) na kontekst `acc` obejmując |

Pozostałe: `drawVectorObject`, `evict`, `drawAt`, `blendOp`

### `core/VectorStackCache.ts` (203 linii)
Podział stosu obiektów „pod / edytowane / nad” na czas edycji, bufory kawałkami.


| Nazwa | Co robi |
|---|---|
| `STACK_CHUNK` | Bok kawałka stosu (piksele dokumentu); kawałki są wyrównane do tej siatki. |
| `compose` | Składa stos w prostokącie dokumentu (x0, y0, w, h) na `ctx` (czysty kontekst tego rozmiaru). |
| `hasBelow` | Czy pod najniższym edytowanym obiektem leży cokolwiek. |
| `belowPlain` | Czy wszystkie obiekty „dołu” mają zwykły tryb mieszania. |

Pozostałe: `CpuStack`, `segmentCount`, `segmentInfo`

### `core/SnapGeometry.ts`
Geometria przyciągania do obiektów wektorowych (logika bez interfejsu). `snapCandidates(obiekt, kursor, tol, czyBok)` zwraca punkty (`corner`, `mid`, `center`) i najbliższy punkt na boku obrysu (`edge`); `canvasSnapPoints` – narożniki i środki boków obszaru rysowania; `shapeLocalModel` – obrys kształtu zgodny z `shapeSnapPoints` (elipsa jako wielokąt, serce jako krzywa, zaokrąglony prostokąt z łukami). Środki boków krzywych Beziera są pomijane (leżałyby poza krzywą). Do przenoszenia: `objectSnapPoints(obiekt)` (wszystkie punkty obiektu), `frameSnapPoints`, `lineSnapPoints`, `pathSnapPoints` (te same punkty dla sesji edycji) i `SnapIndex` (indeks siatkowy punktów docelowych; `snapCandidates` korzysta z tych samych funkcji).

### `core/VectorView.ts` i tryb wektorowy (przełącznik Piksele / Wektory na pasku statusu)
Tryb wektorowy dotyczy tylko wyświetlania w widoku (eksport, miniatury i historia nadal działają na pikselach płótna). Włączony (`settings.vectorRender === 'vectors'`) i gdy jest widoczna warstwa wektorowa z obiektami (`ViewportTileRenderer.vectorModeOn`), płótno kafelków zawsze pokazuje cały widok składany w pikselach ekranu, a warstwy wektorowe są rysowane z obiektów, nie z pikseli warstwy.

- `VectorViewCache` (`core/VectorView.ts`): pamięć jednostek 256 x 256 w przestrzeni „dokument × zoom” (nie zależy od przesunięcia, więc pan niczego nie unieważnia). Jednostki rysowane leniwie z obiektów przeskalowanych `scaleVectorObject(o, zoom)` przez `compositeObjectsRegion` (te same sprite'y co składanie warstwy). Zmiana zawartości warstwy lub zoomu zrzuca jej jednostki; limit 480 jednostek (najdawniej używane wypadają). Podpis zawartości = `vectorObjectLiveKey` obiektów, liczony raz na klatkę (`resetMemo`).
- `VectorLayerOps.pixelObjects(layer)`: obiekty odpowiadające pikselom warstwy (bez obiektu uniesionego do podglądu nakładki), więc sesje edycji, przesuwanie i edycja „na żywo” działają bez zmian.
- `ViewportTileRenderer`: `request()` w trybie wektorowym przechodzi do `requestVec` (bez GPU, nakładki, pamięci podglądu, sprite'ów i `docMode`; kafelki zawsze w pikselach ekranu). Jednostki ekranu mają znacznik „do odrysowania” (`vmStale`): zmiana widoku zaznacza wszystkie (stara zawartość jest przeskalowana `transformExistingContent`, odrysowanie opóźnione o `refineDelayMs`), zmiana podglądu tylko jego obszar i ślad poprzedniego; najpierw odrysowywane są zadania z podglądem, potem reszta od środka. `drawLayerTiles` podmienia warstwę wektorową na `VectorViewCache.draw` (wyjątek: źródło `mask`/`maskbase`, oraz aktywna z maską w źródle `base`). Nieaktywna warstwa wektorowa z maską lub korekcjami jest w `composeWindowRaw` składana ostro na buforze okna: obiekty w pikselach ekranu → maska (`destination-in`; maska wektorowa = podkład `maskBase` ze źródła `maskbase` + obiekty maski z `VectorViewCache` pod kluczem `id#m`, więc jej krawędzie też są ostre; maska rastrowa jest skalowana) → `applyCorrectionsToCanvas` z `FxContext.scale = zoom`. Okno jest powiększane o `engine.renderVectorFilterMargin` (zasięg filtrów takich warstw), inaczej na styku zadań pojawiają się szwy. Ostrość dotyczy kształtu, a efekty (rozmycie, cień) są z natury miękkie. Grupy warstw (bufory w pikselach płótna) są w tym trybie wyłączone. `presentVec` obsługuje stan bez sesji; w trakcie pociągnięcia pędzla (`brushEngine.isDrawing`) zmieniony fragment jest pokazywany z płótna dokumentu (żywy bufor), a po pociągnięciu (`armLiveTimer`) odrysowywany ostro.
- `CanvasViewport.presentIdle`: w trybie wektorowym wywołuje `tr.presentVec` i chowa płótno dokumentu; zmiana przełącznika odświeża widok (`cfgUi.vectorRender` w zależnościach `redraw`).
- GPU w trybie wektorowym (`ViewportTileRenderer.tryGpuVec`, wołane na początku `request` przed `requestVec`): `GpuComposer.compose(view, preview, null, host)` składa całość na karcie graficznej w oknie w pikselach EKRANU (s = zoom także dla zoom ≥ 1; wyświetlanie 1:1, `uKind` 2). Warstwy rastrowe są próbkowane z siatki pikseli płótna (przy s ≥ 2 bez wygładzania, jak w ścieżce procesorowej), a warstwy wektorowe z gotowych jednostek `VectorViewCache` (`gridFor` zwraca `VecGrid` o kształcie `TileGrid`, wgrywany jak zwykła warstwa przez `syncGrid`, próbkowany 1:1 w `passSampleVec`). Maski rastrowe, korekcje i filtry (okno ma promień razy zoom), tryby mieszania i podgląd narzędzia na warstwie rastrowej działają jak w trybie Piksele. `gridFor` dorysowuje brakujące jednostki w budżecie 3 ms; gdy czegoś brakuje albo warstwa wektorowa jest aktywna z podglądem lub edycją, ma widok szarości lub maskę wektorową, kompozytor zwraca null i obraz składa ścieżka procesorowa (`requestVec`, stopniowo), po czym kolejna prośba trafia już na GPU. Wynik GPU i CPU jest identyczny (test: różnica ≤ 1/255). GPU programowe (SwiftShader) jest wyłączone jak w trybie Piksele (do testów: `?softgpu`). Zoom unieważnia jednostki (jeden poziom na warstwę), więc pierwsza klatka po zmianie powiększenia zawsze idzie ścieżką procesorową.
- Zoom w trybie wektorowym (`vmDeferZoom`, na początku `request`): gdy zmienia się powiększenie, a rozmiar widoku nie, nic nie jest rysowane. Ostatnia gotowa klatka jest tylko przesuwana i skalowana transformacją CSS elementu płótna kafelków (robi to kompozytor przeglądarki), a każda kolejna prośba z nowym zoomem restartuje licznik (`max(90 ms, refineDelayMs)`). Po ustaniu zmian licznik wywołuje zwykłe `request`: stara zawartość jest raz przeskalowana na nowy widok (`transformExistingContent`), CSS jest zdejmowany w tym samym zadaniu i zaczyna się ostry render (GPU lub procesor, stopniowo). Dopóki obraz jest przeskalowaną starą klatką lub kafelki się dorysowują (`vmBackdrop`, `onBackdrop`, sprzątane w `flushIdle`), `CanvasViewport` chowa płótno kafelków (przybliżona stara klatka dawała 1‑px ramkę i podwójne rysowanie) i pokazuje samo płótno dokumentu `cv` (piksele, gorsza jakość, ale pełne i bez szwów). Tryb Piksele ma to od zawsze: `present()` wypełnia każdą zmianę widoku obrazem z płótna dokumentu, a małe dokumenty przy zoomie < 2 skaluje samo CSS. Pan bez zmiany zoomu nie jest odraczany. Podkład działa także w sesji edycji obiektu (kształt, linia, krzywa): `CanvasViewport.redraw` po `tr.request` ustawia widoczność płótna dokumentu na `isOverlay() || (vectorModeOn() && vmBackdrop)`, wcześniej chowało je zawsze poza nakładką i w trakcie edycji przy oddalaniu widać było szachownicę.
- Duży zoom (`VectorView.ts`, `drawWindowed`): obiekt, którego ramka w pikselach ekranu przekracza `SPRITE_AREA_MAX` (2 jednostki), nie jest rasteryzowany w całości do sprite'a (`VectorSprites`), tylko rysowany okienkowo w każdej jednostce (`markWindowedContext` + `drawVectorObject`, tryb mieszania nakładany przy kopiowaniu do jednostki). Wcześniej obiekt 100 px przy 2000% (4 Mpx) albo duży obiekt przy 300% był rasteryzowany cały, choć widać jego fragment (przy > 8 Mpx dochodził bufor do 640 MB i cięcie na kafelki), co dawało zacięcia rzędu 0,5 s przy zmianie zoomu i przeciąganiu. Małe obiekty zostają w sprite'ach (jeden sprite obsługuje wiele jednostek i kolejne klatki). Różnica obrazu względem rasteryzacji całości: pojedyncze piksele krawędzi (≤ 31/255).
- Maska wektorowa warstwy wektorowej jest w trybie wektorowym ostra we wszystkich przypadkach (`drawMaskInto`): warstwa nieaktywna, aktywna z maską i edycja maski (podkład `maskBase` ze źródła `maskbase` + obiekty `VectorLayerOps.maskPixelObjects` z `VectorViewCache` pod kluczem `id#m`). Kompozytor GPU oddaje takie warstwy ścieżce procesorowej.
- Pozostałe ograniczenia: efekty o promieniu w pikselach (rozmycia, cienie) są liczone w pikselach ekranu z promieniem pomnożonym przez zoom (`FxContext.scale`), więc wyglądają tak samo jak w trybie Piksele (zmierzone: rozmycie Gaussa r=8 przy 195% daje identyczny pas przejścia w obu trybach); inne „żywe” narzędzia rastrowe poza pędzlem pokazują się w trybie wektorowym po zatwierdzeniu.

### `core/MagneticLasso.ts` (ok. 240 linii)
Lasso magnetyczne bez modeli AI (metoda „inteligentnych nożyczek”). `MagneticField(src, punkt, {width, contrast, radius})` wycina z płótna próbki okno ±`radius` px wokół punktu zaczepienia, liczy siłę krawędzi (Sobel po 4 kanałach: RGB z premultiplikacją i alfa, skala wg kontrastu) i raz uruchamia Dijkstrę (kopiec binarny, koszt piksela `0,03 + (1 − krawędź)²`, ukos × √2; odległości w `Float64Array`, bo przy Float32 liczba relaksacji rośnie lawinowo). Ruch myszy tylko odczytuje ścieżkę wstecz: `pathTo(x, y)` (lekko wygładzona, pusta poza oknem), `snap(x, y)` (przyciąga do najsilniejszej krawędzi w promieniu `width`), `contains`. `indexAtLength` wskazuje punkt ścieżki w danej odległości. Pole dla promienia 150 liczy się ok. 50 ms.

Obsługa w `CanvasViewport` (tryb `lassoMode === 'magnetic'`): pierwsze kliknięcie pobiera próbkę (`engine.getLassoSampleCanvas(sampleSource)`) i zakłada punkt zaczepienia; kolejne kliknięcia zatwierdzają bieżącą ścieżkę (`magCommit`) i zakładają następny punkt; kliknięcie w pierwszy punkt lub Enter kończy (Esc porzuca). Gdy kursor odejdzie daleko od punktu (> 0,8 promienia) albo poza okno, lasso samo zatwierdza początek ścieżki (`magMove`). Backspace cofa do poprzedniego punktu zaczepienia (`magAnchorsRef`). Ustawienia (`SelectionSettings`): `magWidth` (1–40 px), `magContrast` (1–100 %), `magFreq` (0–100 %; wyższa = mniejsze okno, więc punkty zakładane gęściej).

### `core/PenPath.ts` (461 linii)
Geometria krzywej Beziera (narzędzie Krzywa): węzły, tryby, segmenty, wstawianie/usuwanie węzłów, najbliższy punkt.


| Nazwa | Co robi |
|---|---|
| `penAllPoints` | Wszystkie punkty (węzły i uchwyty) - do wyznaczania obszaru krzywej. |
| `penContentKey` | Klucz zawartości krzywej (bez stanu edycji) - do porównywania podglądu. |
| `penShapeKey` | Klucz czystego przesunięcia: współrzędne względem pierwszego węzła. |
| `penEndTangents` | Kierunki styczne na końcach otwartej krzywej (od wnętrza krzywej na zewnątrz). |
| `tracePenPath` | Dodaje do kontekstu 2D ścieżkę krzywej; końce otwartej krzywej mogą być skrócone (markery). |
| `penModeAvailable` | Które rodzaje węzła mają sens dla danego węzła (końce otwartej krzywej mają tylko jedną stronę) |
| `setNodeMode` | Zmienia rodzaj węzła. |
| `moveHandle` | Przesuwa uchwyt; w węźle gładkim z obu stron drugi uchwyt obraca się, zachowując swoją długość. |
| `moveNodeBy` | Przesuwa węzeł wraz z jego uchwytami. |
| `setSmoothFromDrag` | Nowy węzeł nadaje obu uchwytom kierunek przeciągania (gładki przebieg): hout w miejscu kursora, |
| `normalizeOpenEnds` | Końce otwartej krzywej nie mają uchwytów od strony, po której nie ma odcinka. |
| `nearestOnPath` | Najbliższy punkt na krzywej (w jednostkach dokumentu). Odcinek prosty (oba uchwyty na węzłach) liczy punkt liniowo (`bezierPoint`), więc punkt najbliższy i parametr t zgadzają się z rysowaną linią. |
| `insertNodeAt` | Wstawia węzeł w punkcie krzywej (podział de Casteljau), nie zmieniając kształtu krzywej. |
| `penCurveBounds` | Prostokąt opisany na samej krzywej (próbkowane odcinki, bez uchwytów). |

(+1 dalszych opisanych w komentarzach kodu)

Pozostałe: `PEN_MODES`, `penNodeMode`, `cloneNodes`, `moveAllBy`, `removeNode`

### `core/CurveFit.ts` (218 linii)
Dopasowanie krzywych Beziera do odręcznie narysowanych punktów (Schneider).


| Nazwa | Co robi |
|---|---|
| `fitFreehand` | Zamienia ścieżkę punktów (pędzel odręczny) na węzły krzywej Beziera. |

Pozostałe: `fitCubic`

### `core/TextEngine.ts` (1079 linii)
Tekst sformatowany: `RichText`, układ linii, kareta, zaznaczenie, słowa, rysowanie maski tekstu, `renderVectorText`.


| Nazwa | Co robi |
|---|---|
| `styleArray` | Tablica stylów dla każdego znaku (referencje do obiektów run-ów). |
| `charStyle` | Styl znaku na pozycji `index` (null gdy poza tekstem). |
| `styleForInsert` | Styl, który odziedziczy znak wpisany w `pos` (znak przed kursorem). |
| `styleForRange` | Styl wyświetlany w pasku opcji dla zakresu (pierwszy zaznaczony znak lub znak przed kursorem). |
| `lineEndCaretIndex` | Indeks kursora na końcu wiersza (dla zawiniętych wierszy – przed końcowymi spacjami). |
| `wordBoundsAt` | Granice słowa wokół `index` (do zaznaczania dwuklikiem). |
| `getTextInset` | Wewnętrzny margines tekstu wewnątrz obszaru edycji (margines jest zawsze 0). |
| `clearTextCaches` | Po zmianie zestawu czcionek w systemie: zapomina zmierzone układy i rastry tekstu. |

Pozostałe: `pickCharStyle`, `RichText`, `length`, `plainText`, `clone`, `restore`, `normalize`, `insert`, `delete`, `applyStyle`, `layoutText`, `findLineForIndex`, `getCaretInfo`, `hitTestIndex`, `getSelectionRects`, `prevWordIndex`, `nextWordIndex`, `getTextInnerWidth`, `getTextLayoutOptions`, `drawTextMask`, `renderVectorText`

## Płótno, linijki, nawigator

### Obrót i odbicie widoku (`core/ViewXform.ts`)
Cały widok (płótno dokumentu, kafelki, kanały, nakładki) leży w jednej „scenie” (`data-testid="view-stage"`): prostokącie osiowym o środku w środku widoku. Przy obróconym/odbitym widoku scena ma rozmiar prostokąta opisanego na widoku obróconym o −kąt (`stageSize`) i jest obracana przez CSS (`rotate(kąt) scaleX(±1)` wokół środka). Dzięki temu cały dotychczasowy kod rysujący i liczący w układzie sceny (`docToScreen`, `containerSize`, renderer kafelków, nakładki) działa bez zmian; `containerSize` oznacza teraz rozmiar sceny, a `rawSize` rozmiar rzeczywistego widoku. Przy kącie 0 i bez odbicia scena = widok (`inset: 0`, brak transformacji), więc nic się nie zmienia.
Przeliczane są tylko wskaźnik myszy (`clientToStage`, `clientDeltaToStage`: ekran → scena, odwrotność Odbicie·Obrót) i punkty wychodzące na zwykły DOM (`stageToContainer`: menu węzła krzywej, ukryte pole tekstu). `getDocPoint` przy obrocie liczy z punktu sceny, nie z `getBoundingClientRect` płótna (po obrocie byłby to prostokąt opisany). `panOffset` jest w układzie sceny, więc przesuwanie myszą/kółkiem zamienia wektor ekranowy na sceniczny. Efekty zależne od kierunku (kąt końcówki „podążaj”, symetria, gradient) liczą się w układzie dokumentu, więc obrót ich nie dotyczy. `fitRect` (Dopasuj do okna/zaznaczenia) liczy prostokąt po obrocie; Nawigator dostaje rozmiar sceny (przybliżenie: prostokąt opisany).
Elementy w przestrzeni ekranu (plusik kursora, lupa pipety z kodem HEX, podpisy szybkiej regulacji pędzla, odznaki trybu zaznaczenia, kotwica pieczątki) przy obróconym/odbitym widoku trafiają na osobną, nieobracaną warstwę `view-hud` (`hudCanvasRef`, `hCtx`, `toHud`: pozycja kursora w scenie → `stageToContainer`); wycinek pikseli w lupie jest obracany jak widok. Obrys końcówki pędzla zostaje na scenie (obraca się z widokiem). Pole kąta na pasku statusu to `ScrubField` (przeciąganie + wpisywanie, −180..180°).

Ograniczenia: linijki są ukryte przy obróconym widoku; kursory CSS uchwytów (strzałki zmiany rozmiaru) nie obracają się; obrócona scena jest próbkowana przez przeglądarkę (miękki obraz zamiast ostrych pikseli, chyba że zoom ≥ progu „pikselowanie”). Kąt i odbicie są zapamiętywane per zakładka, nie zapisują się w pliku.


### `components/CanvasViewport.tsx` (8633 linii)
Widok płótna: rysowanie dokumentu i nakładek, obsługa wskaźnika/klawiatury dla WSZYSTKICH narzędzi, sesje edycji obiektów wektorowych (linia, krzywa, kształt, tekst, obiekt inteligentny), edycja tekstu w polu, prowadnice, przyciąganie. Odświeżenia samego zaznaczenia z różdżki liczonej w tle (`engine.onAsyncUpdate(true)`) nie wchodzą do klucza treści (`selectionOnlyBumpsRef`), więc przesuwanie uchwytu i suwaka tolerancji nie składa całego dokumentu od nowa (koszt rósł z rozmiarem płótna).


| Nazwa | Co robi |
|---|---|
| `getRotateCursorUrl` | Zwraca CSS kursora obrotu (dwie strzałki na łuku) obróconego o kąt zaokrąglony do 5 stopni; wyn |
| `BIG_DOC_PIXELS` | Liczba pikseli dokumentu, od której jest on zawsze wyświetlany przez płótno kafelków wielkości |
| `sessionKeyShape` | Zwraca klucz zawartości sesji kształtu; zawartość obiektu inteligentnego jest w nim skrócona do |
| `pendingVectorObject` | Rysowany / edytowany obiekt w jego bieżącym stanie (tak jak zostałby zatwierdzony) albo null, g |
| `presentIdle` | Poza sesją podglądu przy dużym powiększeniu (piksele jako duże bloki) dokument wyświetla płótno |
| `liveSessionObject` | Obiekt wektorowy zbudowany z bieżącej sesji edycji (null, gdy sesja nic jeszcze nie rysuje). |
| `updateTransformInteraction` | Aktualizuje transformację zaznaczenia (przesunięcie, obrót, skalowanie, punkt obrotu lub narożn |
| `updateVectorHandleInteraction` | Aktualizuje sesję linii, kształtu lub tekstu podczas przeciągania uchwytu. |
| `updateInitialDrawingDrag` | Aktualizuje sesję nowo rysowanej linii, kształtu, obiektu inteligentnego lub ramki tekstu podcz |
| `setPen` | Zapisuje sesję krzywej w referencji (dla procedur obsługi zdarzeń) i w stanie komponentu. |
| `hitTestPen` | Zwraca element krzywej pod kursorem (mx, my w pikselach ekranu, docPt w pikselach dokumentu) al |
| `penToggleClosed` | Przełącza zamknięcie całej krzywej (przycisk na pasku opcji). |
| `penPointerUp` | Kończy przeciąganie. |
| `handleContextMenu` | Prawy przycisk: na węźle krzywej Beziera otwiera menu rodzaju węzła, na obiekcie (zaznaczonym, wskazanym albo w otwartej sesji kształtu/krzywej/linii) – menu obiektów (`onObjectMenu`); obiekt jeszcze niezaznaczony zostaje przy tym zaznaczony. Obiekt otwarty do edycji zostaje otwarty (prawy przycisk go nie odznacza), a świeżo narysowany (`openMenuForSession`) trafia do warstwy i jest od razu ponownie zaznaczony. |
| `deleteSelectedVectorObjects` | Delete: usuwa zaznaczone obiekty w każdym narzędziu (poza edycją tekstu i narzędziem Krzywa); świeżo narysowany obiekt w sesji jest odrzucany. W narzędziu Krzywa Delete usuwa całą krzywą, a Backspace zaznaczony węzeł. |
| `sessionBodyHit` | Czy prawy przycisk trafił w ciało edytowanego obiektu (ramka węzłów krzywej z uchwytami, tuż przy linii), nie tylko w uchwyty – dzięki temu menu otwiera się też na linii i krzywej złożonej. |
| `lassoEnd` | Kończy sesję lassa punkt po punkcie i czyści jej stan (w tym `lassoStrokesRef`: początki kolejnych kliknięć i pociągnięć, wg których Backspace cofa całą ostatnią akcję, a nie pojedynczy punkt). |
| `vectorSessionHit` | Czy kliknięcie trafia w uchwyty lub ramkę otwartej sesji wektorowej (wtedy obsługuje je zwykła |
| `notifyVecSelection` | Powiadamia panel warstw o zmianie zaznaczenia obiektów wektorowych. |
| `nudgeSelection` | Strzałki przesuwają zaznaczenie, przekształcaną zawartość i edytowany obiekt (linię, kształt, k |
| `startMoveOnOpen` | Naciśnięcie na niezaznaczony obiekt otwiera go do edycji i od razu zaczyna przeciąganie (ruch m |
| `vectorToolPointerDown` | Manipulacja (wybór i edycja obiektu) i Pisak (rysowanie odręczne). |
| `snapDocPoint` | Przyciąganie kursora (geometria w `core/SnapGeometry.ts`): narożniki i wierzchołki (znacznik: kwadrat), środki boków obiektów i obszaru rysowania (trójkąt), środek obiektu (krzyżyk), dowolny punkt na boku obiektu oraz prowadnice i krawędzie płótna (kółko). Znaczniki rysuje blok „znacznik przyciągnięcia” (`snapMarkRef.kind`). (pasek statusu |
| `snapMoveDelta` | Przyciąganie **przenoszonego** obiektu (kształt, tekst, obiekt inteligentny, linia, cała krzywa, grupa zaznaczonych): wszystkie jego punkty (narożniki, środki boków, środek) są porównywane z punktami reszty rysunku i płótna (`SnapIndex` budowany raz na przeciągnięcie, czyszczony w `handlePointerDown`), tak jak kursor z uchwytu zmiany rozmiaru; wygrywa najbliższa para, znacznik przyciągania pokazuje punkt docelowy. Bez trafienia obwiednia i punkty przyciągają się do prowadnic. Shift (zablokowana oś) wyłącza przyciąganie do punktów. `VectorLayerOps.groupMoveTo(dx, dy, exact)` nie zaokrągla przesunięcia przy przyciąganiu. |

Pozostałe: `CHECKER_COLORS`, `GRID_STRENGTH`, `ANTS_SPEED`, `TEXT_CHAR_KEYS`, `lx`, `ly`, `rotateCursorCache`, `normAngle`, `span`, `drawCursorShape`, `CanvasViewport`, `rnd`, `bumpText`, `setTextSelection`, `resetTextModel`, `setActiveVectorHandleSynced`, `setTransformActiveHandleSynced`, `setDragStartPointSynced`, `setLassoPts`, `setIsDrawingSynced`, `getCorrectionSubAction`, `getDeformSubAction`, `isDrawingTool`, `commitActiveVectorSession`, `cancelActiveVectorSession`, `textSelRange`, `snapshotText`, `pushTextHistory`, `undoText`, `redoText`, `insertText`, `deleteBackward`, `deleteForward`, `moveTextCaret`, `moveTextVertical`, `applyCharStylePatch`, `toggleCharStyle`, `getTextLocalPoint`, `textIndexAtDocPoint`, `createDefaultTextSession` …

### `components/Rulers.tsx` (166 linii)
Linijki i przeciąganie prowadnic.


| Nazwa | Co robi |
|---|---|
| `RULER_SIZE` | Grubość linijki (px CSS). |
| `RulerBar` | Cienka linijka na krawędzi obszaru rysowania: podziałka w wybranej jednostce, znacznik kursora, |

Pozostałe: `col`

### `components/NavigatorPanel.tsx` (298 linii)
Panel Nawigator (podgląd + zoom + przesuwanie widoku).


| Nazwa | Co robi |
|---|---|
| `NavigatorPanel` | Panel „Nawigator”: miniatura całego dokumentu z ramką aktualnie widocznego fragmentu. |

Pozostałe: `rx`, `ry`, `rw`, `rh`, `docPoint`, `moveViewTo`, `onPointerDown`, `onPointerMove`, `endDrag`, `setZoomKeepCenter`, `fit`

## Menu, paski, ekran powitalny


### `components/menus.ts` (422 linii)
Budowniczowie menu paska górnego (Plik, Edycja, Zaznacz, Widok, Obraz, Warstwy).


| Nazwa | Co robi |
|---|---|
| `buildEditMenu` | Menu „Edycja”. |
| `buildSelectionMenu` | Menu „Zaznacz”. |
| `buildViewMenu` | Menu „Widok”. |
| `buildImageMenu` | Menu „Obraz”: operacje na całym obrazie (wszystkie warstwy naraz). |
| `buildLayersMenu` | Menu „Warstwy”. |

Pozostałe: `buildFileMenu`

### `components/MenuBar.tsx` (286 linii)
Pasek menu i rozwijane listy.


Pozostałe: `open`, `MenuBar`

### `components/CommandSearch.tsx` (111 linii)
Wyszukiwarka poleceń i narzędzi (Ctrl+F).


| Nazwa | Co robi |
|---|---|
| `CommandSearch` | Okno wyszukiwania narzędzi i poleceń (Ctrl+F): wpisujemy fragment nazwy, Enter albo klik urucha |

Pozostałe: `go`, `onKeyDown`

### `components/TitleBar.tsx` (213 linii)
Pasek tytułu: ikona programu (z `onHome` jest przyciskiem prowadzącym do ekranu powitalnego), zakładki, „Informacje”, przyciski okna; `WindowResizeHandles` – uchwyty zmiany rozmiaru okna Tauri.


Pozostałe: `TitleBar`, `WindowResizeHandles`

### `components/StatusBar.tsx` (176 linii)
Pasek statusu: podpowiedzi, rozmiar zaznaczenia/obiektu, jednostki, przełączniki, pozycja kursora.


Pozostałe: `StatusBar`, `seg`, `toggle`, `action`

### `components/WelcomeScreen.tsx` (180 linii)
Ekran powitalny. Od góry: przyciski „Nowy dokument” i „Otwórz”, **Ulubione formaty** (karty z podglądem pustej kartki w proporcjach formatu; podpis to nazwa albo wymiary, pod spodem wymiary i dpi; kliknięcie tworzy od razu nowy dokument, „×” usuwa z ulubionych; sekcja znika, gdy lista jest pusta), potem lista ostatnich plików. Całość przewija się razem. Górny odstęp nad przyciskami jest duży (przyciski w pionowym środku okna), a gdy są jednocześnie ulubione i ostatnie dokumenty, zmniejsza się do 24–56 px, żeby listy mieściły się wyżej. Dane ulubionych dostaje przez propsy `favorites`, `onCreateFavorite`, `onRemoveFavorite` (z `App`).


| Nazwa | Co robi |
|---|---|
| `WelcomeScreen` | Tło programu bez otwartych dokumentów: skróty do Nowy / Otwórz, ostatnie dokumenty z podglądem |

### `components/ToolOptionsBar.tsx` (1530 linii)
Pasek opcji aktywnego narzędzia (wszystkie narzędzia).

**Zaznaczono kilka obiektów wektorowych** (narzędzie zaznaczania obiektów, `vector-select`): obok trybu zaznaczania pasek pokazuje `MultiVectorOptions`: pola dostępne dla każdego z zaznaczonych obiektów (`core/MultiVector.ts`: `commonFields`). Dwie figury dają wszystkie opcje figur (kształt, wypełnienie, gradient / tekstura, obrys, narożnik, wyrównanie, wygładzanie, mieszanie); figury z liniami tylko pola wspólne (grubość, wygładzanie, mieszanie); same linie i krzywe także kreskowanie, znaczniki i grot. Wartość jest pokazana, gdy jest taka sama we wszystkich obiektach (`commonValue`), a inaczej pole jest puste (`mixed` w `ScrubField` / `LengthField`, pusta lista, wyłączony przełącznik). Zmiana pola trafia do wszystkich zaznaczonych: `App.applyMulti` → `VectorLayerOps.updateObjectSettings` (jedna akcja historii; kolejne zmiany z tym samym kluczem w ciągu 2,5 s łączą się w jedną, `GraphicEngine.mergeVectorHistory`, więc przeciąganie suwaka czy wybieranie koloru nie zaśmieca historii). Zmiana koloru głównego / dodatkowego w panelu kolorów ustawia kolor obrysu i wypełnienia (oraz kolory wzoru tekstury) we wszystkich zaznaczonych obiektach, tak jak dla pojedynczego otwartego obiektu; sam panel kolorów nie zmienia się po zaznaczeniu obiektów. Gradient i tekstura z paska trafiają tylko do obiektów, które mają takie wypełnienie. Teksty i obiekty inteligentne obsługują tylko pola, które mają (mieszanie, wygładzanie, kolory).


Pozostałe: `ToolOptionsBar`

### `components/Toolbox.tsx` (269 linii)
Przybornik narzędzi po lewej.


Pozostałe: `Toolbox`

## Panele boczne


### `components/LayersPanel.tsx` (1307 linii)
Panel warstw: drzewo, grupy, maski, lista korekcji i stylizacji, przeciąganie, menu kontekstowe.


Pozostałe: `LayersPanel`, `setCorrOnlyActive`, `handleStartRename`, `handleFinishRename`, `handleDragStart`, `canAcceptInto`, `placeFromEvent`, `handleDragOver`, `handleDrop`, `handleDragEnd`, `openCorrMenu`, `corrPlaceFromEvent`, `tabStrip`

### `components/ChannelsPanel.tsx` (371 linii)
Panel kanałów.


| Nazwa | Co robi |
|---|---|
| `ChannelsPanel` | Panel „Kanały”: kompozyt RGB, kanały koloru (R, G, B) i kanały alfa (zapisane zaznaczenia). |

Pozostałe: `setCanvas`, `changed`, `clickComposite`, `clickColor`, `modeFromEvent`, `clickAlpha`, `onSave`, `onLoad`, `onNew`, `onDup`, `onDel`, `commitRename`, `rowCls`, `eyeBtn`

### `components/HistoryPanel.tsx` (50 linii)
Panel historii.


| Nazwa | Co robi |
|---|---|
| `HistoryPanel` | Zakładka „Historia”: lista kroków cofania i ponawiania; kliknięcie kroku przenosi dokument do t |

Pozostałe: `row`

### `components/ColorPanel.tsx` (169 linii)
Panel koloru (kolor główny/dodatkowy, próbki).


Pozostałe: `ColorPanel`, `swapColors`

### `components/ColorPicker.tsx` (523 linii)
Wybór koloru (HSV, suwaki, próbki) i `ColorSwatchButton`.


| Nazwa | Co robi |
|---|---|
| `isColorPopoverOpen` | Czy otwarty jest mały panel koloru (okna dialogowe nie powinny wtedy reagować na Esc / Enter). |
| `ColorSwatchButton` | Próbka koloru, która po kliknięciu otwiera mały panel z tym samym wybierakiem co główny panel k |

Pozostałe: `applyHsv`, `handleSvPointer`, `handleHuePointer`, `handleAlphaPointer`, `addColorToPalette`, `openPanel`

### `components/PaletteMenu.tsx` (223 linii)
Menu palet próbek.


| Nazwa | Co robi |
|---|---|
| `PaletteMenu` | Przycisk palety w panelu kolorów: lista zapisanych palet (wybór, dodanie, zmiana nazwy, usunięc |

Pozostałe: `close`, `submitEdit`, `doImport`, `doExport`

### `components/PropertiesPanel.tsx` (320 linii)
Panel właściwości zaznaczonego obiektu wektorowego.


Pozostałe: `go`, `name`, `PropertiesPanel`

### `components/TextOptions.tsx` (284 linii)
Opcje tekstu (czcionka, rozmiar, styl, wyrównanie…).


Pozostałe: `TextOptions`, `missing`

## Okna dialogowe


### `components/DialogWindow.tsx` (114 linii)
Wspólna powłoka okien dialogowych (przeciąganie, modalność, stos okien).


| Nazwa | Co robi |
|---|---|
| `DialogWindow` | Wspólna powłoka wszystkich okien dialogowych (korekcje, filtry, stylizacje, „Nowy”, „Zmień rozm |

Pozostałe: `onTitleDown`, `onTitleMove`, `onTitleUp`

### `core/dialogStack.ts` (101 linii)
Stos okien dialogowych: kolejność, własność klawiszy (`dialogOwnsKey`), `useFormDialogKeys` (Esc/Enter).


| Nazwa | Co robi |
|---|---|
| `useDialogLayer` | Numer okna w stosie (rośnie ku wierzchowi); odświeża komponent przy zmianie kolejności. |
| `useFormDialogKeys` | Klawisze okna z formularzem: Esc anuluje, Enter zatwierdza (poza przyciskami i listami). Piąty parametr `active`: komponent zamontowany na stałe (np. `NewDocumentModal`) musi przekazać `isOpen`, bo inaczej ukryte okno przechwytuje Enter/Esc w fazie przechwytywania i płótno nie zatwierdza ani nie anuluje swoich sesji (gradient, lasso, obiekt wektorowy). |

Pozostałe: `dialogStack`, `open`, `close`, `raise`, `indexOf`, `top`, `subscribe`, `useSyncExternalStore`, `dialogOwnsKey`, `useEffect`

### `components/AskDialogs.tsx` (245 linii)
Pytania Tak/Nie: niezapisane zmiany, brakujący plik, dopasowanie wklejanego obrazu.


| Nazwa | Co robi |
|---|---|
| `UnsavedDialog` | Standardowe pytanie „Zapisać zmiany?” (Zapisz / Nie zapisuj / Anuluj). |
| `MissingFileDialog` | Plik z listy ostatnich nie istnieje na dysku: usuń wpis z listy, wyszukaj plik albo nic nie rób |
| `DropImagesDialog` | Obraz(y) upuszczone na dokument: dodaj do aktywnej warstwy (tylko jeden obraz) / jako nowe warstwy / otwórz jako nowe dokumenty. |
| `PasteFitDialog` | Pytanie przy wklejaniu obrazu większego od płótna: wkleić bez zmian czy rozszerzyć płótno. |

### `components/FirstRunDialog.tsx` (~90 linii)
Ekran powitalny pierwszego uruchomienia (Tauri + Windows): informuje, że to pierwsze uruchomienie, i pyta, czy skojarzyć pliki `.ryc` z programem (przyciski „Skojarz pliki” / „Nie teraz”). „Skojarz” woła `fileAssoc.register()` (komenda Rust `file_assoc_register`: wpisy w `HKCU`, rozpakowanie biblioteki miniaturek, odświeżenie ikon w Eksploratorze); błąd jest pokazany w oknie. Odpowiedź zapamiętuje `App.finishFirstRun` przez `firstRunState.done()`, więc okno nie wraca. Styl: `DialogWindow`, `btnPrimary`/`btnGhost`, klawisze `useFormDialogKeys` (Enter = skojarz, Esc = nie teraz).

### `core/DropFiles.ts` (~80 linii)
Upuszczanie plików z dysku na okno (logika bez interfejsu): `dragHasFiles` (czy przeciągany jest plik, a nie np. wiersz panelu warstw), `collectDropItems` (zbiera pliki i, w Chromium, uchwyty systemu plików; wołać synchronicznie w `drop`), `groupDropItems` (projekty `.ryc`, obrazy png/jpg/webp/bmp/gif/avif, reszta), `baseNameOf`. Obsługa jest w `App` (jeden zestaw nasłuchów `dragenter/over/leave/drop` na `window`): `.ryc` otwiera się od razu w nowych zakładkach (`openFileData`), obrazy dają `DropImagesDialog` (do aktywnej warstwy = jak wklejenie, `pasteDroppedImage`; nowa warstwa = `engine.importImage(img, nazwa, true)`; nowy dokument = `openImageBytes`), a bez otwartego dokumentu obrazy od razu otwierają się jako dokumenty. Przy otwartym oknie dialogowym (`dialogStack.top()`) upuszczanie jest wyłączone. Dawna obsługa `drop` w `CanvasViewport` została usunięta.

### `components/DropOverlay.tsx` (~30 linii)
Nakładka na całe okno widoczna podczas przeciągania plików (`pointer-events-none`, więc upuszczenie trafia do okna).

### `components/UninstallDialog.tsx` (~75 linii)
Okno „Odinstaluj Figurę” (Tauri + Windows): lista tego, co zostanie usunięte, pole „Usuń też ustawienia i dane programu” (domyślnie zaznaczone), przyciski „Odinstaluj” / „Anuluj”. Otwierane z `--uninstall` (przycisk w ustawieniach Windows; wtedy anulowanie zamyka program) oraz z Ustawienia → Pliki → „Odinstaluj Figurę…”. „Odinstaluj” woła `appInstall.uninstall`, po czym program się zamyka.

### `components/AboutDialog.tsx` (58 linii)
Okno „Informacje o programie”.


| Nazwa | Co robi |
|---|---|
| `AboutDialog` | Okno „Informacje o programie”: wersja, autor, kontakt, zgłaszanie błędów, licencje. |

### `components/CorrectionDialog.tsx` (634 linii)
Okno korekcji/filtru generowane z opisu (`CORRECTION_DEFS`): suwaki, krzywe, poziomy.


| Nazwa | Co robi |
|---|---|
| `CorrectionDialog` | Pływające okno edycji korekcji. |

Pozostałe: `CheckRow`, `set`, `autoLevels`, `setPoints`, `toCurve`, `hitIndex`, `onPointerDown`, `onPointerMove`, `onPointerUp`, `removeAt`, `update`

### `components/CorrectionPresetsBar.tsx` (150 linii)
Pasek presetów w oknie korekcji.


Pozostałe: `commit`, `onSelect`, `finishNaming`, `onSave`, `onDelete`

### `components/StylesDialog.tsx` (785 linii)
Okno stylizacji warstwy.


Pozostałe: `posFromEvent`, `colorAt`, `setGlobalAngle`, `setGlobalAlt`, `save`, `del`, `StylesDialog`, `push`, `set`

### `components/ExportDialog.tsx` (292 linii)
Okno eksportu.


Pozostałe: `ExportDialog`, `opts`, `computeSize`, `doExport`

### `components/PrintDialog.tsx` (317 linii)
Okno drukowania.


Pozostałe: `PrintDialog`, `actualW`, `actualH`, `drawPreview`, `doPrint`

### `components/NewDocumentModal.tsx` (379 linii)
Okno „Nowy dokument”. Największy rozmiar bierze z `GraphicEngine.MAX_DOC_SIDE` (suwaki i komunikat o zbyt dużym obrazie używają też `checkDocSize`, więc limit powierzchni jest sprawdzany razem z bokiem). Nad przyciskami „Anuluj/Utwórz” jest wiersz **Dodaj do ulubionych**: opcjonalna nazwa formatu + przycisk, który zapamiętuje bieżący rozmiar (w wybranej jednostce), jednostkę i dpi w `FavoriteFormats`. Gdy taki format już jest w ulubionych, przycisk zmienia się w „Usuń z ulubionych” (pole nazwy pokazuje wtedy zapisaną nazwę). Enter w polu nazwy dodaje do ulubionych i nie tworzy dokumentu (`skipCreateRef` pomija jedno wywołanie `create` zlecone przez `useFormDialogKeys`).


Pozostałe: `NewDocumentModal`, `num`, `switchUnit`, `applyPreset`, `onWidthChange`, `onHeightChange`, `handleSubmit`

### `components/CanvasSizeDialog.tsx` (169 linii)
Okno „Rozmiar płótna”.


| Nazwa | Co robi |
|---|---|
| `CanvasSizeDialog` | Okno „Obraz > Rozmiar płótna”: nowe wymiary płótna bez skalowania zawartości; kotwica określa, |

Pozostałe: `submit`

### `components/ImageResizeDialog.tsx` (145 linii)
Okno „Rozmiar obrazu”.


| Nazwa | Co robi |
|---|---|
| `ImageResizeDialog` | Okno „Obraz > Zmień rozmiar”: nowe wymiary (procent oraz px, mm, cm, cale), blokada proporcji, |

Pozostałe: `submit`

### `components/DocPropsDialog.tsx` (120 linii)
Okno właściwości dokumentu.


Pozostałe: `DocPropsDialog`, `cmW`, `cmH`, `mp`, `mem`

### `components/LayerPropsDialog.tsx` (183 linii)
Okno właściwości warstwy.


| Nazwa | Co robi |
|---|---|
| `LayerPropsDialog` | Małe okno z menu Warstwy: tryb mieszania (lista) albo krycie (suwak). |

Pozostałe: `nameOf`, `pick`

### `components/SelectionOffsetDialog.tsx` (117 linii)
Okno „Rozszerz / zmniejsz zaznaczenie”.


| Nazwa | Co robi |
|---|---|
| `SelectionOffsetDialog` | Okno „Zaznacz > Rozszerz/zmniejsz”: przesuwa krawędź zaznaczenia o podaną długość, z opcjonalny |
| `SelectionSmoothDialog` | Okno „Zaznacz > Wygładź”: promień wygładzania (jednostka z paska statusu). Silnik: `smoothSelection` — rozmycie gaussowskie maski (sigma = promień) i próg w połowie krycia; zaokrągla narożniki, usuwa ząbki, wysepki i dziury mniejsze niż promień. |
| `SelectionBorderDialog` | Okno „Zaznacz > Obramowanie”: szerokość pasa i wtopienie krawędzi. Silnik: `borderSelection` — pas = rozszerzenie o szerokość/2 minus zmniejszenie o szerokość/2 (`borderAlpha` w `SelectionOffset.ts`). Obie operacje dzielą szkielet `transformSelectionMask` i są jedną akcją cofania; pozycje menu są automatycznie w wyszukiwarce (Ctrl+F) i w skrótach. |

Pozostałe: `submit`, `seg`, `unitSeg`

### `components/SettingsDialog.tsx` (820 linii)
Okno ustawień programu, skrótów klawiszowych, eksport/import ustawień. Suwaki domyślnej szerokości i wysokości nowego dokumentu sięgają `GraphicEngine.MAX_DOC_SIDE`. Strona „Pliki” (tylko Tauri w Windows, komponent `FileAssocPage`): stan skojarzenia `.ryc` i miniaturek, przyciski „Skojarz pliki .ryc / Odśwież skojarzenie / Skojarz z tą kopią” i „Usuń skojarzenie”.


| Nazwa | Co robi |
|---|---|
| `SettingsDialog` | Edycja > Ustawienia…: wszystkie zmiany działają od razu i są zapamiętywane między sesjami. |

Pozostałe: `conflict`, `write`, `assign`, `match`, `row`, `heading`, `exportSettings`, `importSettings`, `mb`

## Wspólne klocki interfejsu


### `components/Select.tsx` (290 linii)
Własna lista rozsuwana zamiast `<select>` (ikony, kółko myszy; dwie opcje zamieniane na przełącznik). Długie listy (powyżej `SIZER_MAX` = 40 pozycji, np. czcionki) nie rysują niewidocznych etykiet wszystkich pozycji do ustalania szerokości (zmuszały przeglądarkę do wczytania i zmierzenia każdej czcionki przy każdym wejściu w narzędzie Tekst) i układają tylko widoczne pozycje (`content-visibility`); szerokość takiej listy ustala jej klasa.
Tryb kompaktowy: `CompactSelectCtx` (kontekst) sprawia, że zamknięta lista z ikonami pokazuje samą ikonę, a nazwa trafia do podpowiedzi (lista bez ikon może podać `compactLabels` – krótkie nazwy, np. „1.0x” dla rozmiaru grotu); włącza go `ToolOptionsBar`, gdy pasek jest szerszy niż okno.


Pozostałe: `Select`, `close`, `pick`, `openList`, `onKeyDown`

### `components/ScrubField.tsx` (362 linii)
Pole liczbowe z suwakiem „przeciągnij, żeby zmienić”.


| Nazwa | Co robi |
|---|---|
| `ScrubField` | Pole liczbowe działające jak suwak: przeciągnięcie po polu w lewo / w prawo zmienia wartość, kl |

Pozostałe: `fmt`, `toT`, `fromT`, `emit`, `begin`, `startEdit`, `onPointerDown`, `onPointerMove`, `endDrag`, `commitText`

### `components/SizeFields.tsx` (119 linii)
Pola szerokość/wysokość z jednostkami i proporcjami.


| Nazwa | Co robi |
|---|---|
| `SizeFields` | Wspólne pola rozmiaru okien „Zmień rozmiar” i „Rozmiar płótna”: u góry dwa pola procentowe (sze |

Pozostałe: `base`, `cur`, `pctToPx`, `pxToPct`, `unitToPxField`, `pxToUnitField`, `apply`, `sign`, `field`

### `components/Switches.tsx` (103 linii)
`SegSwitch` (przełącznik segmentowy) i `ToggleButton`.


| Nazwa | Co robi |
|---|---|
| `SegSwitch` | Przełącznik lewy / prawy zamiast listy rozsuwanej z dwiema opcjami (jak wybór jednostki na pask |

Pozostałe: `btn`

### `components/formBits.tsx` (39 linii)
Klocki formularzy: `FormRow`, `Seg`, `SectionTitle`, style przycisków.


| Nazwa | Co robi |
|---|---|
| `FormRow` | Wiersz formularza: podpis po lewej, kontrolka po prawej. |
| `Seg` | Grupa przycisków wyboru jednej opcji (to samo co `SegSwitch`, z opcjami opisanymi przez `id`). |
| `CHECKER_STYLE` | Szachownica pod podglądem z przezroczystością. |

Pozostałe: `SectionTitle`, `btnGhost`, `btnPrimary`

### `components/Units.tsx` (81 linii)
Kontekst jednostek (`useUnits`) i `UnitLabel`.


| Nazwa | Co robi |
|---|---|
| `UnitLabel` | Etykieta jednostki obok pola długości. |

Pozostałe: `UnitsContext`, `useUnits`, `fmt`

### `components/icons.tsx` (233 linii)
Mapowania ikon lucide dla menu i list rozwijanych (`iconForLabel`, `SHAPE_ICONS`…).


| Nazwa | Co robi |
|---|---|
| `MenuIcon` | Ikona pozycji (14 px) w stałej kolumnie, żeby nazwy w całej liście zaczynały się w tym samym mi |
| `FILL_ICONS` | Wypełnienie: tylko obrys / kolor główny / kolor dodatkowy (także „Brak”, „Główny”, „Dodatkowy” |
| `STROKE_ALIGN_ICONS` | Obrys względem krawędzi kształtu |
| `GRADIENT_ICONS` | Kształty gradientu jako miniatury z CSS |

Pozostałe: `iconForLabel`, `SHAPE_ICONS`, `JOIN_ICONS`, `DASH_ICONS`, `f`, `START_MARKER_ICONS`, `END_MARKER_ICONS`, `SELECTION_MODE_ICONS`, `SELECTION_SIZE_ICONS`, `CORRECTION_BRUSH_ICONS`, `DEFORM_ICONS`, `STAMP_SOURCE_ICONS`

# Rust (`src-tauri/`, tylko Tauri w Windows)

Folder `src-tauri/` w tej paczce zawiera tylko pliki dodane dla skojarzenia plików i miniaturek; resztę (`tauri.conf.json`, `capabilities`, `icons`, `lib.rs`) każdy tworzy według `TAURI.md`.

### `src-tauri/src/file_assoc.rs`
Komendy Tauri: `file_assoc_status` (stan: skojarzone / miniaturki / „przestarzałe”, gdy wpis wskazuje inną kopię exe), `file_assoc_register`, `file_assoc_unregister`, `launch_files` (pliki `.ryc` z argumentów uruchomienia) oraz `files_from_args` (używane też przez wtyczkę single-instance). Rejestr: tylko `HKEY_CURRENT_USER\Software\Classes` (bez administratora): `.ryc` → ProgID `Figura.Project` (ikona, polecenie `"figura.exe" "%1"`), `OpenWithProgids`, `Applications\<exe>`, dostawca miniaturek (`CLSID\{6C0A6F55-9D2B-4E5B-A5F1-2B7E5C1D8F31}` + `ShellEx\{E357FCCD-A995-4576-B01F-234630154E96}`). Bibliotekę miniaturek rozpakowuje do `%LOCALAPPDATA%\Figura\thumbs\figura_thumbs_<skrót>.dll` (stare wersje usuwa). Poza Windows komendy zwracają pusty stan / błąd.

### `src-tauri/src/uninstall.rs`
Wpis na liście zainstalowanych aplikacji i odinstalowanie. Komendy: `app_install_status`, `app_install_register` (klucz `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Figura`: nazwa, wersja z pakietu, ikona, `UninstallString` = `"exe" --uninstall`, data dodania, rozmiar, `NoModify`/`NoRepair`), `app_install_unregister`, `app_install_refresh` (poprawia istniejący wpis po przeniesieniu/aktualizacji, nigdy nie tworzy nowego), `is_uninstall_launch`, `app_uninstall(remove_data)` (usuwa skojarzenie i wpis, uruchamia ukryte `cmd`, które po zamknięciu programu kasuje exe, `%LOCALAPPDATA%\Figura` oraz opcjonalnie ustawienia i dane WebView2, po czym `app.exit`). Rejestrację przy pierwszym uruchomieniu wywołuje `App` automatycznie, bez pytania. Testy: data instalacji, rozpoznanie `--uninstall`.

### `src-tauri/build.rs`
Buduje `figura-thumbs` (osobne `cargo build --release` z własnym katalogiem wyjściowym, statyczne CRT) i podaje ścieżkę w `FIGURA_THUMBS_DLL`; `file_assoc.rs` wkompilowuje plik przez `include_bytes!`. Poza Windows (albo z `FIGURA_SKIP_THUMBS_BUILD=1`) powstaje pusty plik zastępczy i program działa bez miniaturek.

### `src-tauri/figura-thumbs/` (biblioteka `figura_thumbs.dll`)
* `src/image.rs` – logika niezależna od systemu, z testami (`cargo test` w tym folderze): znajdowanie `"preview"` na początku pliku (`find_preview_b64`), base64, dekodowanie PNG, skalowanie (uśrednianie przy zmniejszaniu, dwuliniowe przy powiększaniu, na kolorach premultiplikowanych), powiększanie małych podglądów do rozmiaru miniaturki (`resize_nearest` poniżej 64 px, żeby piksele zostały ostre; Windows sam dokłada ikonkę programu), konwersja do BGRA premultiplikowanego (`build_thumbnail`).
* `src/com.rs` – COM tylko dla Windows: `IThumbnailProvider` + `IInitializeWithStream`, fabryka klas, eksporty `DllGetClassObject` i `DllCanUnloadNow`. Czyta najwyżej 4 MB od początku pliku, panika nigdy nie wychodzi do Eksploratora, brak podglądu (stary plik) = błąd, więc Eksplorator pokazuje zwykłą ikonę.
* `examples/thumb.rs` – `cargo run --example thumb -- plik.ryc wynik.png [rozmiar]` robi tę samą miniaturę na dowolnym systemie (do podglądu bez Windows).

**Format pliku a miniaturki.** Podgląd musi pozostać kluczem `preview` zapisanym zaraz po `format` i `version` (`saveToFigFile`), bo biblioteka czyta tylko początek pliku i szuka tekstu `"preview": "data:image/png;base64,`. Zmiana kolejności kluczy albo formatowania JSON-a (inne wcięcia niż `JSON.stringify(…, null, 2)` rozpoznaje też wersja zwarta) zepsuje miniaturki. Obiekty inteligentne zapisują się bez podglądu (`saveToFigFile(false)`).

## Tekst: kursor poza widokiem (przewijanie)
Ukryte pole tekstowe (`data-figura-text-editor`) stoi przy kursorze tekstu i jest przycięte do widocznego obszaru, a natywne przewinięcie kontenera jest cofane (`onScroll` -> 0). Wcześniej przeglądarka przewijała kontener do pola umieszczonego poza widokiem: płótna się przesuwały bez ponownego renderu (szachownica, kursor i zoom względem kursora w złym miejscu). Teraz efekt w `CanvasViewport` przesuwa widok (`onUpdatePan`) tak, by kursor tekstu był widoczny z marginesem 40 px, więc obraz jest dorysowywany normalnie.

## Tekst w trybie wektorowym: spójny render kafelków
Podgląd tekstu (bez klucza) w trybie wektorowym jest rysowany w jednej porcji dla wszystkich zadań nakładających się na podgląd (`run`: `atomicPv`, bez przerwań budżetem klatki i `isInputPending`), a nie rozłożony na kilka klatek - wcześniej obok siebie widać było kafelki z różnych stanów tekstu (skoki po każdej literze po zoomie / przesunięciu). Przesunięcie okna podglądu jest zaokrąglane do pełnego piksela (`Math.round(ox*s)`), żeby błąd zmiennoprzecinkowy nie przestawiał glifów o piksel między kafelkami.

## Tekst: ostry podgląd w trybie wektorowym i przesuwanie widoku za kursorem
- Podgląd pisanego tekstu w trybie wektorowym (`customPreview` w `CanvasViewport`) rysuje obiekt tekstowy w skali ekranu (`scaleVectorObject` + `drawVectorObject`, jak obiekty na warstwie), więc jest ostry także wtedy, gdy tekst jest na wierzchu. Wcześniej był bitmapą w rozdzielczości dokumentu powiększaną do okna (rozmycie). Kształty, linie i krzywe rysowały się już w skali ekranu.
- `TextEngine.renderVectorText`: zaokrąglenie środka tekstu do piksela dokumentu liczone bezwzględnie (`round(center) - ox`), a nie względem okna kafelka (jego `ox` jest ułamkowy); to przestawiało litery o piksel między kafelkami (skoki liter przy pisaniu).
- Automatyczne przesunięcie widoku do kursora reaguje tylko na zmianę tekstu i położenia kursora w tekście, nie na przenoszenie, obrót i zmianę rozmiaru ramki (wcześniej ramka „uciekała" przy każdym ruchu myszy).

## Pola długości w innych jednostkach niż piksele
`LengthField` (`components/Units.tsx`) przy jednostce mm / cm / cal pracuje w tej jednostce: przeciąganie, kółko myszy i tor suwaka zmieniają wartość o krok jednostki (1 mm, 0,1 cm, 0,1 cala; z Shift 10 razy drobniej), a nie o piksel przeliczony na jednostkę. Do dokumentu wartość wraca w pikselach bez zaokrąglania (obiekty wektorowe mogą leżeć między pikselami). Wpisana liczba (`ScrubField.commitText` z własnym `parse`) nie jest zaokrąglana do kroku. W pikselach pola działają jak dotąd. Kwadrat wyboru punktu odniesienia w panelu „Właściwości" ma stałą szerokość (3 kolumny po 14 px, `shrink-0`), niezależnie od szerokości pól współrzędnych.

Panel „Właściwości": etykiety X/Y mają węższą kolumnę (`Row.labelWidth`), żeby jednostka mieściła się w wąskim panelu. Przycisk „Otwórz krzywą" w stanie włączonym ma zawsze jasny tekst (`!text-white`), także w jasnych motywach.

## Pędzle pieczątkowe
Okno „Ustawienia pędzla” ma nad przyciskiem „Zapisz jako…” przełącznik **Parametryczne / Pieczątki** (`BrushParams.kind`). Pieczątki to nowy rodzaj końcówki w tych samych parametrach pędzla (`BrushParams.stamp: StampRef`), więc rozmiar, odstęp, kąt (stały/podążający/losowy), zwężenie, rozrzut, odbitek na krok, ziarno, dynamika (nacisk, prędkość…) i zapis presetów działają jak dla pędzli parametrycznych. Nie dotyczą ich: kształt i twardość.
- **Źródło**: przycisk „Wczytaj z pliku .ryc…” (`core/StampLibrary.ts`, `importStampsFromRyc`) czyta plik (JSON): każda niepusta warstwa rastrowa staje się osobną pieczątką (przycięta do zawartości, najdłuższy bok ≤ 384 px, do 64 sztuk, kolejność jak w pliku). Pomijane są grupy, korekcje, warstwy wektorowe (nie mają zapisanej bitmapy) i puste.
- **Wybór pieczątki** (`StampRef.mode`): *Numer* (zawsze wybrana, numer w oknie lub kliknięcie miniatury), *Po kolei* (kolejne po każdej odbitce, licznik `BrushEngine.dabCount` biegnie przez całą sesję, więc kolejne kliknięcia dają kolejne pieczątki) i *Losowo* (`resolveDabs` → `DabSpec.stamp`).
- **Kolor** (`StampRef.color`): oryginalny; kolor pędzla z kształtem z przezroczystości; kolor pędzla z ciemnych miejsc (szare, nieprzezroczyste bitmapy). Odchylenie koloru działa tylko z kolorem pędzla. Rozmiar pędzla = dłuższy bok pieczątki.
- **Przechowywanie**: bitmapy leżą w bibliotece zestawów (`figura.stampSets.v1` w `persist`: plik stanu w Tauri, localStorage w przeglądarce), a pędzel i preset zawierają tylko odwołanie (`setId`), dzięki czemu presety i bieżący pędzel pozostają małe. Biblioteka jest czyszczona z zestawów nieużywanych przez zapisane pędzle i bieżący pędzel (`pruneStampSets`, przy otwarciu okna i zmianie listy). Eksport `.fbrush` (wersja 2) dołącza używane zestawy (`stampSets`), import je rejestruje. Gdy zestaw nie mieści się w localStorage, działa do końca sesji (komunikat w oknie).
- **Rysowanie**: `TipRenderer.paintStamp` (bitmapa obracana, ze zwężeniem, `imageSmoothingQuality: high`; wersje kolorowe w pamięci podręcznej), ziarno działa jak przy pędzlach parametrycznych; obrys kursora to prostokąt; `paramsReach` powiększa margines odbitki dla obróconych pieczątek. Brak zestawu w bibliotece = pędzel rysuje się jak parametryczny.

### Pieczątki: „Oryginalne kolory”

`BrushEngine.colorVaries()` zwraca też `true` dla pieczątek w trybie koloru `original`, więc silnik nie wywołuje wtedy `snapStrokeColor`. Wcześniej ta funkcja nadpisywała kolor bufora pociągnięcia kolorem pędzla (source-atop), przez co „oryginalne kolory” wyglądały jak tryb „kolor pędzla z alfy”.

## Wypełnienie teksturami

Trzy miejsca używają jednej biblioteki tekstur (`core/Textures.ts`):

- **Wiadro (F)**: przełącznik „Wypełnienie: Kolor / Tekstura”. Maska wypełnienia jest przepuszczana przez wzór (`source-in`), kotwica wzoru to początek dokumentu, więc sąsiednie wypełnienia łączą się bez szwu. Tekstura jest częścią klucza podglądu (`GraphicEngine.bucketTexture`, ustawiane przez `CanvasViewport` z propa `bucketTexture`).
- **Stylizacje warstwy**: nowy styl „Nakładka tekstury” (`patternOverlay`: tryb mieszania, krycie, tekstura, kolor wzoru i tła, skala, kąt, wyrównanie do warstwy lub dokumentu). Liczony na procesorze (`Styles.ts`, próbkowanie pikseli kafelka); `GpuStyles` przy tym stylu zwraca `false` i łańcuch przechodzi na procesor.
- **Kształty i zamknięte krzywe**: nowa opcja wypełnienia „Tekstura” (`fillMode: 'texture'`, `fillTexture`). `VectorRenderer` używa tego samego toru co gradient (`fillPaint`); kotwicą wzoru jest lewy górny róg obwiedni kształtu, więc wzór obraca się i przesuwa razem z obiektem. `scaleVectorObject` skaluje też skalę tekstury, więc przy zoomie wektorowym wzór pozostaje spójny z kształtem.

Wzory wbudowane (16: kreskowania, linie, kratka, kropki, szachownica, kółeczka, romby, zygzak, fale, cegły, trójkąty, plusy) są rysowane programowo w kafelku dowolnej wielkości, w kolorze głównym na tle dodatkowym (opcja „Tło”). Tekstury z plików graficznych zachowują własne kolory; są zmniejszane do 256 px na dłuższym boku.

**Zapis**: tekstury użytkownika trafiają do `persist` (klucz `figura.textures.v1`): pamięć przeglądarki w wersji web, plik stanu użytkownika w Tauri. Plik `.ryc` osadza użyte tekstury (`textures`), a przy wczytaniu brakujące są dodawane na czas sesji. Biblioteka jest dekodowana przy starcie (`initTextures`), dzięki czemu renderery pobierają bitmapy synchronicznie.

Interfejs: `components/TexturePicker.tsx` (wybór wzoru, wczytywanie z pliku, usuwanie własnych tekstur, skala, kąt, tło).

**Usuwanie tekstury z biblioteki**: `Textures.removeTexture` nie kasuje bitmapy, tylko ukrywa teksturę (`hidden`, `transient`): znika z listy wyboru i z zapisu w pamięci programu, ale obiekty, które jej używają, nadal ją rysują, a plik `.ryc` nadal ją osadza. Dzięki temu nie ma obiektów z „osieroconą” teksturą. Ponieważ tekstury są osadzone w pliku, nie trzeba ich wskazywać ręcznie po otwarciu pliku na innym komputerze (jak przy obiekcie inteligentnym, który odwołuje się do pliku na dysku).

**Pasek opcji a zaznaczony obiekt**: po kliknięciu figury lub krzywej `App.adoptObjectFill` przepisuje z jej ustawień na pasek opcji gradient (rodzaj, kąt, odwrócenie, punkty, nazwa wybranego gradientu z listy albo „Własny”) i teksturę (wzór, skala, kąt, tło oraz kolory wzoru zapisane w obiekcie, `FillTexOpts.fg` / `bgc`). Kolory wzoru wracają do koloru głównego i dodatkowego dopiero po ich zmianie przez użytkownika. Efekty przepisujące kolory i gradient/teksturę do ustawień narzędzi są rozdzielone, żeby otwarcie obiektu nie nadpisywało jego kolorów obrysu i wypełnienia.

### Podpis rastra obiektu a pole `id` tekstury

`VectorSprites.rasterSig` pomija w podpisie sprite'a pole `id` obiektu. Pomijało je jednak na każdym poziomie, więc `fillTexture.id` (wybór wzoru) nie wchodził do podpisu: po zmianie tekstury w trybie „Piksele” wracał sprite starej tekstury. Teraz `id` jest pomijane tylko na poziomie samego obiektu (`this === o`). Przy dodawaniu nowych pól ustawień obiektów trzeba pamiętać, że nazwy `id`, `name`, `visible` i `blendMode` mogą być ignorowane przez ten podpis.

### Stały rozstaw wzoru przy zoomie wektorowym

Kafelek tekstury ma całkowity rozmiar (zaokrąglony), ale wzorek i próbkowanie stylizacji skalują go do dokładnego okresu `Textures.textureExactSize` (rozmiar bazowy × skala × zoom). Dzięki temu liczba powtórzeń wzoru na kształcie jest stała przy każdym powiększeniu w trybie „Wektory” i taka sama jak w trybie „Piksele”; zaokrąglenie wpływa tylko na ostrość kafelka.

## Tekst wzdłuż ścieżki

- **Tworzenie:** zaznacz jeden tekst i jedną linię, krzywą lub kształt → prawy przycisk → „Tekst wzdłuż ścieżki”. Ścieżka zostaje wchłonięta przez obiekt tekstowy (`VecText.path`: węzły z uchwytami, `closed`, `offset`, `gap`). Domyślnie litery są rozłożone równomiernie na całej ścieżce (wyrównanie „Równomiernie”).
- **Edycja treści:** klik w taki tekst otwiera zwykłą edycję tekstu z kursorem i zaznaczeniem na krzywej oraz pełnym paskiem opcji tekstu (czcionka, rozmiar, B/I/U, indeksy, wyrównanie – w tym „równomiernie”, odstępy, kolory). Do paska doszły tylko dwa pola: „Przesunięcie” (początek tekstu wzdłuż ścieżki) i „Od ścieżki” (odstęp linii bazowej). Ścieżka i jej uchwyty są wtedy ukryte; Enter wstawia spację (tekst jest jedną linią).
- **Edycja ścieżki:** klik w krawędź lub uchwyt ramki (albo jej przesunięcie) wychodzi z edycji treści – tak jak przy zwykłym tekście – i włącza **standardowy edytor krzywej** (te same uchwyty, kursory, ramka i menu węzła pod prawym przyciskiem: ostry / wygładzony / usuń). Menu prawego przycisku dla tekstu na ścieżce: „Zamknij krzywą” (gdy ścieżka otwarta), „Odwróć strony” (odwraca kierunek ścieżki – tekst biegnie od drugiego końca, po drugiej stronie krzywej) i „Zwolnij tekst ze ścieżki”. Przeciągnięcie niezaznaczonego tekstu na ścieżce od razu otwiera edytor krzywej i przesuwa całość. Chwycenie krawędzi lub uchwytu ramki od razu (jednym ruchem, bez wcześniejszego kliknięcia) przesuwa / skaluje / obraca krzywą. Pod uchwytami rysowana jest cienka linia poglądowa wzdłuż ścieżki (czarno-biała, widoczna na każdym tle; tylko podczas edycji, nie jest częścią obiektu). Przeciąganie węzłów i uchwytów aktualizuje tekst na żywo, dwuklik na ścieżce dodaje węzeł. Dwuklik na tekście (lub klik poza ramką, na literach) wraca do edycji treści z kursorem; klik poza obiektem zatwierdza. Podwójny klik wykrywany jest własnym licznikiem (`PointerEvent.detail` bywa 0). „Zwolnij tekst ze ścieżki” jest w menu prawego przycisku.
- Suwaki „Przesunięcie” i „Od ścieżki” mają ten sam zakres (±500 px), więc taki sam skok przy przeciąganiu (także z Shift).
- **Spójność trybów:** układ liter (`core/TextOnPath.ts`, `placePathGlyphs`) liczony jest w jednostkach dokumentu, a kopie przeskalowane (`docSrc`) skalują gotowe położenia liter – tryby Piksele i Wektory dają to samo położenie niezależnie od zoomu. Rysowanie: `renderPathText` (każda litera obrócona o kąt stycznej, obrys i wypełnienie przez `renderTextRaster`).
- Przesuwanie, skalowanie, obroty/odbicia i zmiana rozmiaru dokumentu przekształcają węzły ścieżki, `offset` i `gap`. Zapisywane w .ryc razem z obiektem.
- Ograniczenia: tekst wielowierszowy jest układany w jednej linii (znaki nowej linii pomijane); bez kerningu par liter; litery wykraczające poza koniec otwartej ścieżki są ukrywane (na ścieżce zamkniętej zawijają się).

## Polecenia z menu kontekstowych (skróty i Ctrl+F)

Wszystkie pozycje menu prawego przycisku są zwykłymi poleceniami: widać je w Ustawieniach (skróty klawiszowe, grupy „Obiekty” i „Węzeł krzywej”) i w wyszukiwarce Ctrl+F.
* **Obiekty** (kolejność, odbicie, kopia lustrzana, powielanie, wyrównanie, rozmieszczenie, operacje na kształtach, połącz / podziel / zamknij krzywą, zamiana na krzywą, tekst wzdłuż ścieżki, odwrócenie i zwolnienie tekstu, rozdzielenie krzywej z otworami, usuń obiekt) – dostępność liczona tą samą funkcją `objectCaps()` co menu, więc bez pasującego zaznaczenia pozycja jest wyszarzona, a skrót nic nie robi.
* **Węzeł krzywej** (Ostry, Wygładzony przed / po / z obu stron, Otwórz krzywą tutaj, Usuń węzeł) – działają na zaznaczonym węźle edytowanej krzywej (także krzywej tekstu na ścieżce); bez zaznaczonego węzła są wyszarzone.
* Skróty i dostępność poleceń sprawdzane są w chwili naciśnięcia klawisza (`liveCommandsRef`), a nie ze stanu z ostatniego renderu.

## Rysowanie z symetrią

Pędzel i gumka potrafią rysować jednocześnie w odbiciach względem **środka dokumentu** (`core/Symmetry.ts`). Tryby: pionowa oś (lustro lewo–prawo), pozioma oś, obie osie (4 ćwiartki), promieniowa (mandala: N obrotów, 2–24) i kalejdoskop (N obrotów z odbiciem). Włączanie: lista „Symetria” na pasku opcji pędzla/gumki albo menu Edycja > Symetria rysowania (także w Ctrl+F; skrót można nadać w Ustawieniach, bo to zwykła pozycja menu). Osie pokazuje przerywana różowa nakładka na płótnie (tylko przy pędzlu i gumce).

* Stan jest tylko w pamięci i nie jest zapisywany: po ponownym uruchomieniu symetria jest wyłączona.
* Działa z całą dynamiką pędzla (rozmiar, kąt, rozrzut, ziarno, pieczątki), z maską zaznaczenia, linią prostą z Shift i jednym wpisem w historii.
* Ograniczenia: nie dotyczy pędzla korekcyjnego, zmiany koloru, klonowania i deformacji; odbicie bitmapowej pieczątki nie jest odwracane (tylko obracane); w trybach obrotowych odbitka, której oryginał leży całkowicie poza płótnem, nie jest rysowana, nawet gdy jej obraz wpadałby na płótno (dotyczy tylko płócien innych niż kwadrat).

## Ostatnio używane kolory

Pod wybierakiem w panelu „Kolor” jest rząd do 24 ostatnich kolorów (`core/RecentColors.ts`, `ColorPanel.tsx`). Lista przeżywa restart programu (`persist`, klucz `figura.colors.v1`), „Wyczyść” opróżnia ją.

### Filtry „Górnoprzepustowy” i „Mediana”

Oba w `Filters.ts` (`highPass`, `median`), parametry w `Corrections.ts`, długości (promienie) skalują się przy zmianie rozmiaru dokumentu (`LENGTH_PARAMS` w `DocTransform.ts`). Mają wersje GPU (patrz niżej) i działają w sesji GPU razem z resztą łańcucha; nie rozszerzają zawartości poza jej obrys.

- **Górnoprzepustowy** (`highPass`: promień 0,1–100 px, opcja „Wynik w odcieniach szarości”): wynik = 128 + piksel − rozmyty piksel w każdym kanale. Jednolite obszary stają się szare (128), zostają krawędzie i drobne detale. Rozmycie jest liczone na danych premultiplied i dzielone przez rozmytą alfę, więc obrys obiektu na przezroczystej warstwie nie daje ciemnej obwódki (a granica obiekt/przezroczystość sama nie jest „krawędzią”). Typowe użycie: wyostrzanie przez dodanie warstwy z tym filtrem w trybie mieszania Nakładka lub Miękkie światło.
- **Mediana** (`median`: promień 1–30 px): każdy kanał koloru piksela zastępuje mediana z okrągłego sąsiedztwa, liczona przesuwanymi histogramami (algorytm Huanga, koszt na piksel liniowy względem promienia). Mediana liczona jest także dla alfy (cienkie linie i plamki znikają również na przezroczystej warstwie, rogi kształtów się zaokrąglają), a kolor tylko z pikseli widocznych. Usuwa szum typu „sól i pieprz” bez rozmywania krawędzi. Poprawność sprawdzona względem naiwnej implementacji (0 różnic na losowych danych z przezroczystością).
- Testy: pakiet 10 (`Górnoprzepustowy: …`, `Mediana: …`).

### Wersje GPU korekcji i filtrów (zgodność z CPU)

Cały łańcuch warstwy liczy się na karcie graficznej tylko wtedy, gdy **każdy** jego krok ma wersję GPU (`chainGpuSupported`); jeden krok bez niej przenosi całą warstwę na CPU. Dlatego wszystkie korekcje mają teraz opis `gpu` w `Corrections.ts` (wcześniej brakowało go Jaskrawości, Tonowaniu podzielonemu oraz Mapie gradientu, Mikserowi kanałów i Kolorom selektywnym), a filtry Górnoprzepustowy, Mediana, Szum, Ziarno filmowe i Pikselizacja są na liście `GPU_SESSION_FILTERS`.

- **Operacje punktowe** (shader `FS_PT` w `GpuFx.ts`, `gpuPt`): 8 Mikser kanałów, 9 Mapa gradientu (tablica kolorów 256 w teksturze LUT), 10 Kolory selektywne, 11 Jaskrawość, 12 Tonowanie podzielone. Tablica parametrów `uP` ma 40 pozycji.
- **Górnoprzepustowy** (`gpuHighPass`): to samo rozmycie pudełkowe co wyostrzanie, potem 128 + oryginał − rozmycie.
- **Szum, Ziarno filmowe, Pikselizacja – środek komórki** (`gpuFx2`, rodzaje 6, 7, 8): szum liczony tym samym skrótem 32-bitowym od współrzędnych dokumentu co na CPU (`hash32`), więc wzór jest identyczny na GPU i CPU i nie zmienia się między podglądem a eksportem.
- **Pikselizacja – średnia** (`gpuPixelateAvg`): dwa przebiegi sum (poziomy i pionowy) po komórkach wyrównanych do (0, 0) dokumentu i przebieg kończący. Limit: komórka do ok. 400 px po przeskalowaniu (`GPU_PIXELATE_MAX_REACH`), większe liczy CPU.
- **Mediana** (`gpuMedian`): mediana każdego kanału znajdowana bisekcją wartości (8 kroków po oknie). Koszt rośnie z kwadratem promienia, więc na GPU działa do **5 px** po przeskalowaniu (`GPU_MEDIAN_MAX`); większe promienie liczy CPU (algorytm Huanga).
- Funkcja `filterGpuOk` w `Filters.ts` uwzględnia te limity (zależą od parametrów i powiększenia widoku).
- Testy zgodności: `tests/suites/17-gpu-zgodnosc.mjs` liczy każdy efekt na CPU (przełącznik testowy `gpuTestForceOff`) i w sesji GPU na tym samym obrazie (także z przezroczystością i przesuniętym oknem dokumentu) i porównuje piksele (tolerancja ±3, mediana i pikselizacja środkowa 0). Gdy przeglądarka nie ma WebGL2, testy przechodzą bez porównania. Nie sprawdzają szybkości, a w testach używany jest programowy WebGL (SwiftShader).

## Powtórz ostatni filtr / ostatnią korekcję

Polecenia „Powtórz ostatni filtr” i „Powtórz ostatnią korekcję” dodają do aktywnej warstwy (lub stosu, zależnie od „tylko aktywna warstwa”) ten sam efekt z identycznymi parametrami, **bez otwierania okna**, jako jedną akcję historii. Pamięć ostatniego efektu (`lastEffects` w `App.tsx`: typ + kopia parametrów, osobno dla filtrów i korekcji) uzupełnia się po zatwierdzeniu (OK) dodawania lub edycji efektu w `finishCorrectionEdit`; przy ponownym uruchomieniu programu jest pusta (polecenia są wtedy nieaktywne). Dostępne: pierwsza pozycja podmenu Warstwy > Dodaj filtr / Dodaj korekcję (z nazwą efektu w nawiasie), pierwsza pozycja list w panelu warstw (`repeat-filter`, `repeat-correction`) i wyszukiwarka poleceń (Ctrl+F). Domyślne skróty (`DEFAULT_COMMAND_KEYS`, zmienialne w Ustawieniach): **Ctrl+Shift+F** (filtr) i **Ctrl+Shift+M** (korekcja). Testy: `tests/suites/16-powtorz-efekt.mjs`.

## Skróty wypełniania (Alt+Backspace, Ctrl+Backspace)

Domyślne skróty poleceń Edycja > „Wypełnij kolorem podstawowym” (**Alt+Backspace**) i „Wypełnij kolorem dodatkowym” (**Ctrl+Backspace**). Wypełniają zaznaczenie, a bez zaznaczenia całą aktywną warstwę (jak w menu), z jednym wpisem w historii (cofanie). Są zwykłymi, konfigurowalnymi skrótami poleceń z menu: widać je w menu Edycja i na liście Ustawienia > Skróty klawiszowe, można je zmienić lub usunąć, a „Przywróć domyślne skróty” wraca do nich. Domyślne skróty poleceń menu są w `DEFAULT_COMMAND_KEYS` (`core/ToolKeys.ts`; kluczem jest identyfikator „Menu/Pozycja”). W polu tekstowym Ctrl/Alt+Backspace nadal kasuje słowo i nie uruchamia wypełnienia.

## Zaokrąglanie, ścinanie i odsuwanie krzywych

Polecenia znane z programów CAD (FILLET, CHAMFER, OFFSET) dla obiektów wektorowych. Wartości wpisuje się w jednostkach programu (px, mm, cm, cal); w oknie można je przełączyć.

**Zaokrąglij… / Zetnij… (węzeł).** Podczas edycji krzywej (narzędzie Krzywa) kliknij prawym przyciskiem myszy **ostry węzeł** (bez uchwytów), który ma sąsiedni odcinek z obu stron. W menu węzła pojawiają się pozycje „Zaokrąglij…” i „Zetnij…”. W małym oknie podajesz promień (zaokrąglenie) albo odległość ścięcia, a po zatwierdzeniu węzeł jest usuwany i na jego miejscu powstają dwa węzły na sąsiednich odcinkach:
- zaokrąglenie: łuk o podanym promieniu, styczny do obu odcinków (przybliżony krzywą Beziera), punkty styku leżą w odległości `promień / tan(kąt/2)` od węzła;
- ścięcie: prosty odcinek, którego końce leżą w podanej odległości od węzła (mierzonej wzdłuż odcinków).
Działa także, gdy sąsiednie odcinki są krzywe. Jeśli wartość jest za duża dla długości odcinków, okno pokazuje największą dopuszczalną i zostaje otwarte. Nie dotyczy węzłów gładkich ani końców krzywej otwartej. Te same polecenia są w ustawieniach skrótów (grupa poleceń węzła).

**Odsuń… (krzywa, linia, kształt).** Zaznacz obiekt, kliknij go prawym przyciskiem i wybierz „Odsuń…” (sekcja „Krzywe” menu obiektu). Podajesz odległość i stronę: dla obiektów zamkniętych „Na zewnątrz” / „Do wewnątrz”, dla otwartych „Lewa” / „Prawa” strona (patrząc od pierwszego do ostatniego węzła), albo „Obie”. Powstaje nowy obiekt (sam obrys, bez wypełnienia); oryginał zostaje. Proste odcinki są odsuwane dokładnie, a narożniki łączone ostrym przecięciem (zewnętrzne do granicy 6 × odległość, potem ścięte) lub przycięciem (wewnętrzne). Odcinki krzywe są przybliżane kilkoma krzywymi Beziera na łuk (błąd rzędu 0,02 px przy kole). Ograniczenia: przy odległości większej od krzywizny lub od krótkich odcinków wewnętrzne narożniki krzywych mogą utworzyć niewielką pętlę; otwory krzywych złożonych są pomijane; tekst nie jest odsuwany.

Kod: `src/core/PathEdit.ts` (geometria), `OffsetDialog.tsx`, `CornerDialog.tsx`, menu węzła w `CanvasViewport.tsx`, menu obiektu w `ObjectMenu.tsx`. Testy: pakiet 15.

## Testy automatyczne (E2E)

Folder `tests/` zawiera skrypt, który uruchamia program w prawdziwej przeglądarce (Chromium, sterowanej przez Playwright), klika w niego jak użytkownik i po każdym teście wypisuje ✔ lub ✘. Testy są „czarną skrzynką”: sprawdzają to, co widać (piksele płótna, teksty, stan menu), a nie kod.

**Przygotowanie (raz):** `npm install`, potem `npx playwright install chromium`.

**Uruchomienie:** `npm run test:e2e` (lub `node tests/run.mjs`). Skrypt sam uruchamia serwer Vite na porcie 3111, jeśli nie działa. Całość (410 testów) trwa ok. 19 minut; pojedynczy pakiet 1–4 minuty.

| Opcja | Działanie |
|---|---|
| `--headed` | pokazuje okno przeglądarki (domyślnie działa ukryte) |
| `--suite 08` | tylko jeden pakiet |
| `--filter tekst` | tylko testy, których nazwa zawiera podany tekst |
| `--bail` | zatrzymanie po pierwszym błędzie |
| `--keep` | zostawia przeglądarkę otwartą po zakończeniu |
| `--url adres` | testuje inny adres niż domyślny serwer Vite |
| `--chrome ścieżka` lub `FIGURA_CHROME` | użycie konkretnego pliku Chrome/Chromium |
| `--cdp adres` | podłączenie do działającego programu Tauri (WebView2); eksperymentalne, nietestowane |

Dla `--cdp` uruchom program z `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`.

Wynik: lista testów w konsoli, podsumowanie, plik `tests/out/wyniki.json` i zrzuty ekranu nieudanych testów w `tests/out/`. Kod wyjścia: 0 = wszystko przeszło, 1 = są błędy testów, 2 = błąd uruchomienia. Każdy test dodatkowo pada, gdy w trakcie wystąpi błąd JavaScript w konsoli.

**Pakiety** (`tests/suites/`): 01 start i okno, 02 pędzel, 03 symetria, 04 zaznaczenia, 05 wypełnienia, 06 warstwy, 07 obraz/widok/schowek/właściwości, 08 obiekty wektorowe, 09 tekst, 10 korekcje i filtry, 11 pliki i okna dialogowe, 12 ustawienia i skróty, 13 pozostałe narzędzia, 14 test dymny wszystkich pozycji menu, 15 zaokrąglanie, ścinanie i odsuwanie krzywych.

**Dodawanie testu:** w pliku pakietu dopisz do tablicy `tests` obiekt `{ name: 'opis', async run(a) { ... } }`. Obiekt `a` (`tests/lib.mjs`) ma m.in. `tool`, `drag`, `click`, `menu('Warstwy','Duplikuj')`, `snap()` (zrzut płótna: `at(x,y)`, `stats(...)`), `layerNames()`, `docSize()`. Test nie przechodzi, gdy rzuci wyjątek lub `expect(false, 'opis')`.

**Ograniczenia:** testy działają na wersji webowej w Chromium. Natywne okna Tauri (wybór pliku, zapis na dysk, okno systemowe) i moduł AI nie są objęte. Po dodaniu nowej funkcji dopisz test, a po zmianie wyglądu menu popraw nazwy w testach.

## Pomysły na dalszy rozwój (wg trudności wdrożenia)

Lista powstała z przeglądu kodu: pozycje oznaczone ✔ zostały już wdrożone, resztę sprawdzono w kodzie i nie ma jej w programie. Przed rozpoczęciem pracy znajdź odpowiednie miejsce w „Mapie tematów”.

### Łatwe (od kilku godzin do dnia)

| Pomysł | Po co | Gdzie to wpiąć |
|---|---|---|
| ✔ Symetria rysowania | Rysowanie twarzy, ornamentów, mandali | `Symmetry.ts`, `BrushEngine.emitDab` |
| ✔ Ostatnie kolory | Powrót do użytego koloru bez szukania w wybieraczu | `RecentColors.ts`, `ColorPanel` |
| ✔ Korekcje „Mapa gradientu”, „Mikser kanałów”, „Kolory selektywne” (także import z PSD) | Pełny zestaw podstawowych korekcji w stylu Photoshopa | `Corrections.ts`, `CorrectionDialog.tsx`, `PsdImport.ts` |
| ✔ Korekcje „Jaskrawość” i „Tonowanie podzielone” | Szybkie ocieplenie świateł i ochłodzenie cieni, delikatniejsze nasycenie | `Corrections.ts` |
| Skróty wypełnienia: Alt+Backspace (kolor główny) i Ctrl+Backspace (dodatkowy) | Wypełnienie warstwy lub zaznaczenia jednym klawiszem; polecenia `fillPrimary` / `fillSecondary` już są w menu, brakuje tylko skrótów w `FIXED_SHORTCUTS` i obsłudze klawiatury w `App` | `ToolKeys.ts`, `App.tsx` |
| „Powtórz ostatni filtr/korekcję” | Szybkie ponowienie z tymi samymi ustawieniami | `GraphicEngine.beginCorrectionEdit…`, `menus.ts` |
| Filtry: maska wyostrzająca, obraz olejny | Retusz i stylizacja | `Filters.ts` |
| Zaznaczenie: Wygładź, Obramowanie, Piórkowanie jako polecenia menu | Dopracowanie krawędzi zaznaczenia (rozszerzanie już jest) | `SelectionOffset.ts`, `menus.ts` |

### Średnie (kilka dni)

| Pomysł | Po co | Gdzie to wpiąć |
|---|---|---|
| Blokada przezroczystości warstwy (alpha lock) | Malowanie tylko po istniejących pikselach bez wychodzenia poza kształt | pole w `Layer`, zapis w `.ryc`, tryb `source-atop` w `BrushEngine.bakeStrokeToLayer`, ikona w `LayersPanel` |
| Obrót widoku (R + przeciąganie) i odbicie widoku | Rysowanie pod wygodnym kątem, kontrola proporcji lustrem | `CanvasViewport` (przekształcenie widoku i odwzorowanie współrzędnych myszy), `ViewportTileRenderer` |
| Maska przycinająca („przytnij do warstwy poniżej”) | Cieniowanie i kolorowanie bez wychodzenia poza kształt | `Layer`, kompozycja w `GpuCompose` i `ViewportTileRenderer`, eksport |
| Zaznaczenie według zakresu kolorów (z podglądem maski) | Wycinanie nieba, trawy, skóry | `WandCore`, `SelectionManager` |
| Szybki kształt: przytrzymanie na końcu pociągnięcia prostuje je do linii/elipsy | Szybkie, czyste kształty bez zmiany narzędzia | `CanvasViewport` (kończenie pociągnięcia), `CurveFit.ts` |
| Pływający obraz referencyjny (nie jest częścią dokumentu) | Rysowanie z wzoru bez przełączania zakładek | nowy panel, `DropFiles.ts` |
| Siatki perspektywy (1–3 punkty zbiegu) z przyciąganiem pędzla do linii | Rysowanie wnętrz i architektury | `SnapGeometry.ts`, nakładka w `CanvasViewport` |
| Rysowanie kafelkowe (tiling): podgląd zawinięcia krawędzi | Tekstury i wzory powtarzalne | `ViewportTileRenderer`, `BrushEngine` (zawijanie odbitek) |
| Koło szybkich narzędzi i kolorów pod klawiszem/prawym przyciskiem | Szybkość na tablecie bez klawiatury | `CanvasViewport`, `ToolKeys.ts` |
| „Usuń tło” jednym kliknięciem | Maska z modelu AI już istnieje (`AiSelectSession`); wystarczy polecenie zamieniające wynik na maskę warstwy | `AiSelect/`, `GraphicEngine.maskFromSelection` |
| Makra (nagrywanie i odtwarzanie serii poleceń) | Powtarzalne operacje na wielu plikach | `ContextCommands.ts`, `ToolKeys.collectMenuCommands` |

### Trudne (tygodnie)

| Pomysł | Po co | Uwagi |
|---|---|---|
| Pędzel mieszający (mixer brush): kolory mieszają się z płótnem jak farba | Malarskie rozmycia kolorów | rozbudowa `BrushEngine` o bufor „mokrej farby” i próbkowanie podłoża |
| Nagrywanie timelapse z historii | Film z procesu rysowania | odtwarzanie wpisów historii (`historyEntries/goToHistory`) i eksport klatek |
| Animacja poklatkowa z kalką (onion skin) | Proste animacje | model czasu w `GraphicEngine`, nowy panel i format zapisu |
| Zniekształcanie siatką (liquify) | Retusz kształtów | nowe narzędzie obok `deform`, najlepiej na GPU (`GpuFx`) |
| Wypełnianie treścią i usuwanie obiektów (inpainting) modelem AI | Retusz | infrastruktura ONNX z „Zaznaczenia AI” jest gotowa, potrzebny model i okno |
| Zarządzanie kolorem (profile ICC, CMYK, podgląd próbny) | Praca pod druk | konwersje w `Export.ts` i `PrintDialog`; duży koszt testowy |


### Zaznaczenie kształtem
Narzędzie `select-rect` (skrót S) zastąpiło osobne zaznaczenie eliptyczne (usunięte z `ToolType`, skrótów i wyszukiwarki). Lista kształtów jest ta sama co w narzędziu Kształty; `ShapeRing.ts` odtwarza geometrię z `createShapePath`. Testy: suite 04 (gwiazda, trójkąt, Shift 1:1, brak starych narzędzi w Ctrl+F).

### Poprawki widoku i paneli (grudzień)
- Pieczątka: `BrushEngine.beginStampStroke` zeruje `isEraser` (po gumce podgląd pociągnięcia pieczątki czyścił obraz).
- Pasek statusu: suwak obrotu widoku ma 56 px; strzałki podmenu w menu to ikona `ChevronRight` (lucide).
- Tryb Wektory, zoom/pan: Podczas zoomu/pan w trybie Wektory (`vmBackdrop`) płótno kafelków z przybliżoną starą klatką jest ukryte, a widać tylko płótno dokumentu; pełny render wektorowy pojawia się naraz po jego zakończeniu (bez maski – maska dawała 1‑px ramkę). Test: suite 07.
- Panel kolorów: „Ostatnio używane” w siatce 8 kolumn, prostokąty 2:1 jak próbnik. Paski zakładek paneli bocznych (`right-tabstrip`, `layers-tabstrip`) leżą poza obszarem przewijania (`right-scroll`, `layers-scroll`): suwak zaczyna się pod etykietami.

### Wyrównanie wektorów do pikseli
- Węzły, uchwyty, końce linii i ramki kształtów mogą stać w **dowolnym punkcie piksela** (narzędzia wektorowe nie zaokrąglają już współrzędnych; `vnd` w `CanvasViewport` zamiast `rnd`). Uchwyty są rysowane dokładnie na węzłach.
- **Wygładzanie włączone:** obrys leży dokładnie na węzłach (bez dawnego przesunięcia o 0,5 px dla nieparzystej grubości, które przesuwało linię względem uchwytu); w trybie Wektory obiekt jest po prostu skalowany.
- **Wygładzanie wyłączone:** renderer przyciąga obrys do pikseli najbliższych węzłom (`snapCoord`, `snapPoint`, `snapNodes`, `snapShapeBox`): siatka środków pikseli dla obrysu środkowego o nieparzystej grubości, siatka granic pikseli dla parzystej grubości oraz dla wyrównania „do wewnątrz” / „do zewnątrz”. Linie, krzywe otwarte i zamknięte (z dziurami) oraz ramki kształtów w osi (obrócone nie są przyciągane). Parzysta grubość rośnie więc od środka piksela na obie strony symetrycznie względem przyciągniętej krawędzi.
- Tryb Wektory (`scaleVectorObject`): obiekt bez wygładzania jest najpierw przyciągany w pikselach dokumentu (`snapObjectToDocPixels`), potem skalowany, a kopia dostaje `noSnap`. Dzięki temu oba tryby rysują w tym samym miejscu.
- Testy: suite 08 („Bez wygładzania: linia/prostokąt/krzywa…”).

## Filtry i stylizacje w trybie Wektory przy dużym zoomie

- Filtry/stylizacje działające na całość okna wymagają okna kompozycji powiększonego o margines (zasięg efektu × zoom).
  Wcześniej **każde** małe zadanie renderu (kafel ~128 px ekranu) składało własne okno z marginesem do 1500 px z każdej strony,
  więc przy dużym zoomie wielokrotnie liczono te same, ogromne bufory.
- Teraz (`ViewportTileRenderer.composeWindow`): gdy porcja ma więcej niż jedno zadanie, okno z marginesem jest składane **raz**
  dla prostokąta obejmującego wszystkie zadania (`shareRect`/`shared`), a zadania wycinają z niego swoje części.
  Przy nowej porcji lub `invalidateBase()` bufor jest odrzucany. Limit wspólnego okna: `SHARED_WINDOW_MAX_PX` (16 Mpx),
  powyżej zadania liczą własne okna.
- Maksymalny margines w pikselach ekranu: `MAX_WINDOW_MARGIN_PX` = 512 (było 1500). Efekt: pomiar (rozmycie r=60, zoom 300%)
  pierwszy krok ~24 s → ~6,5 s w środowisku bez GPU.

## Edytowany obiekt wektorowy podczas zoomu i przesuwania (tryb Wektory)

Obiekty zatwierdzone (także edytowane „na żywo”, `VectorLayerOps.beginEdit`) podczas zoomu/przesuwania przechodzą przez zwykły podkład:
przez chwilę widać piksele (płótno dokumentu), potem ostry render. Nowy obiekt w pierwszej edycji po wstawieniu istnieje tylko jako
niepusty podgląd (`TilePreview`), więc nie ma go w pikselach dokumentu. Żeby zachowywał się tak samo, gdy `requestVec` włącza podkład,
`ViewportTileRenderer.showDocPreview` składa fragment pod podglądem tą samą logiką co tryb Piksele (`composeWindowRaw` w rozdzielczości dokumentu, s = 1, z `vm` chwilowo wyłączonym): warstwy dokumentu i podgląd w swoim miejscu kolejności warstw. Wynik trafia na `docPreviewCanvas` (`data-testid="doc-preview-canvas"`, nad płótnem dokumentu, pod kafelkami), więc obiekt jest tak samo pikselowy jak reszta i poprawnie przykryty wyższymi warstwami. `setBackdrop(false)` chowa je i wraca ostry render kafelków. Test: 07 „nowy obiekt w pierwszej edycji w zoomie…”.

## Edycja obiektu leżącego na wierzchu warstwy

Obiekt na wierzchu zostaje w pikselach warstwy, dopóki sesja nie różni się od oryginału, i dopiero wtedy jest „unoszony” (`VectorLayerOps.lift`),
a rysuje go nakładka podglądu. Zmiany (`CanvasViewport`, blok sesji podglądu):
* **Pusty tekst** (skasowana ostatnia litera albo cała treść zaznaczona i skasowana) też liczy się jako zmiana i unosi obiekt. Wcześniej
  `liveSessionObject()` zwracał wtedy `null`, unoszenie nie następowało, a pusty podgląd nic nie odświeżał, więc litera wisiała na płótnie.
* **Tryb Wektory:** `VectorLayerOps.beginEdit` ustawia `live = true` także dla obiektu na wierzchu (gdy włączone jest `vectorRender === 'vectors'`),
  więc edycja idzie dokładnie tą samą drogą co obiekt leżący niżej: obiekt zostaje na liście obiektów warstwy, a zoom i przesuwanie nie
  rysują go drugi raz nakładką podglądu. (Wcześniejsze „unoszenie od razu” dawało ostry podgląd w kafelkach podczas zoomu.)
Testy: 09 „Tekst na wierzchu warstwy…” (4 warianty).

## Suwaki przewijania (nakładkowe)

Natywne suwaki są ukryte w całej aplikacji (`index.css`: `scrollbar-width: none`, `::-webkit-scrollbar { display: none }`), dzięki czemu
WebView2 w Tauri nie rysuje szerokich suwaków zwężających zawartość paneli. Suwaki rysuje `src/core/OverlayScrollbars.ts`
(`installOverlayScrollbars`, wołane w `main.tsx`): cienkie (2 px), rozszerzające się po najechaniu (11 px), bez wpływu na układ.
* Obejmują każdy element z `overflow: auto/scroll`, który ma co przewijać (panele, dialogi, listy, pola tekstowe), w obu osiach.
* Każdy suwak leży w jednej warstwie `position: fixed` (`.ovsb-layer`) i jest dopasowywany do prostokąta elementu; suwak elementu
  zasłoniętego (np. panelu pod oknem dialogowym) jest ukrywany (`elementFromPoint`), a suwak elementu zagnieżdżonego jest przycinany
  (`clip-path`) do widocznego prostokąta wszystkich przewijanych/przycinających przodków (`visibleClip`), więc chowa się za granicą panelu rodzica.
* Atrybut `data-scrollbar-outset="N"` na przewijanym elemencie wysuwa jego suwak w wolny margines poza elementem (maks. N px, nie poza widoczny
  obszar przodków i okna). Przycięcie przodków jest przy tym poszerzane o N px (opakowania paneli mają szerokość samego obszaru). Wartość 8 = padding kolumny (`p-2` w `App.tsx`), więc suwak leży 1 px od krawędzi okna. Używają go przewijane obszary prawych paneli (`right-scroll`: Kolor / Właściwości / Nawigator, `layers-scroll`:
  Warstwy / Kanały / Historia), które mają wolny margines kolumny po prawej. Pozostałe elementy mają suwak w swoich granicach.
* Obsługa: przeciąganie uchwytu, klik w tor (strona w górę/dół), kółko myszy nad suwakiem. Kolor z `--h-dddddd` (zależny od motywu).
* Wyłączenie dla elementu: klasa `scrollbar-none` albo atrybut `data-no-overlay-scrollbar`.

## Tab: chowanie pasków i paneli

Klawisz **Tab** w głównym oknie chowa i przywraca jednocześnie panele po prawej, pasek narzędzi i pasek opcji narzędzia (`uiHidden` w `App.tsx`;
elementy dostają `display: none`, więc ich stan zostaje). Tab działa jak zwykle (przeskakiwanie między polami), gdy otwarte jest okno dodatkowe
(`[role="dialog"]`: efekty, import, nowy, ustawienia… oraz wyszukiwarka poleceń), gdy trwa edycja tekstu na płótnie lub sesja AI (te obsługują Tab
same) albo gdy fokus jest w otwartej liście rozwijanej. Test: 07 „Tab chowa i przywraca…”.
Suwaki: zmiany w drzewie DOM (np. zamknięcie okna) odświeżają suwaki natychmiast, bez opóźnienia skanu, więc suwak nie zostaje na ułamek sekundy po zamknięciu okna.

## Narzędzia zaznaczenia na warstwie wektorowej

Zaznaczenie kształtem, Zaznaczanie odręczne, Magiczna różdżka, Zaznaczenie AI i Przekształć zaznaczenie są dostępne także na warstwie wektorowej
(pasek narzędzi `Toolbox`, lista `VECTOR_LAYER_TOOLS` w `App.tsx`). Działają identycznie jak na rastrowej i patrzą na piksele płótna (również w trybie Wektory);
zaznaczenie nie przycina obiektów wektorowych. Schowek: gdy nie ma zaznaczonego obiektu wektorowego (ani obiektu w edycji), a istnieje zaznaczenie
pikseli, **Kopiuj** kopiuje obraz rastrowy (piksele warstwy w zaznaczeniu), a **Wytnij** tylko kopiuje i niczego nie usuwa. Zaznaczone obiekty
wektorowe nadal kopiują się i wycinają jako obiekty. Test: 04 „Warstwa wektorowa: narzędzia zaznaczenia…”.
