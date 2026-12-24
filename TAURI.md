# Figura w Tauri (Windows)

Kod programu jest **jeden, uniwersalny**. W czasie działania sprawdza, czy działa w Tauri (`window.\_\_TAURI\_\_`), i wtedy:

|Funkcja|Przeglądarka|Tauri|
|-|-|-|
|Otwórz / Zapisz / Zapisz jako / Eksportuj|File System Access API (Chrome, Edge); w innych przeglądarkach pobieranie pliku|natywne okna Windows (`dialog`) i zapis przez `fs` w wybranej ścieżce|
|Lista „Najnowsze”|uchwyty plików w IndexedDB|ścieżki plików|
|Ustawienia, presety efektów, presety stylów, presety i bieżący pędzel, presety i bieżący gradient, pamięć eksportu/druku, lista najnowszych|`localStorage`|plik `figura-state.json` w folderze konfiguracji aplikacji (`%APPDATA%\\<identyfikator aplikacji>\\`)|
|Pozycja, rozmiar i stan okna (zmaksymalizowane)|nie dotyczy|zapamiętywane w `figura-state.json` i przywracane przy starcie|
|Zmiana rozmiaru okna za krawędzie i narożniki|nie dotyczy|własne, niewidoczne uchwyty (4 px na krawędziach, 10 px w narożnikach), znikają przy maksymalizacji|
|Przyciski okna (minimalizuj, maksymalizuj/przywróć, zamknij)|minimalizuj nic nie robi, maksymalizuj = pełny ekran, zamknij = zamyka dokument|natywne okno: minimalizuj, maksymalizuj/przywróć, zamknij program; pasek tytułu przeciąga okno, dwuklik maksymalizuje|
|Zamknięcie okna (X, Alt+F4, Ctrl+Q)|`beforeunload` (przeglądarkowe ostrzeżenie)|własne pytanie „Zapisać zmiany?” (Zapisz / Nie zapisuj / Anuluj)|
|Drukowanie|systemowe okno drukowania przeglądarki|okno drukowania WebView2|
|Przeciąganie plików z Eksploratora na okno|zdarzenie `drop` (te same okna i reguły)|zdarzenie `drop` WebView2; wymaga `dragDropEnabled: false` w konfiguracji okna (rozdział 9)|
|Lista zainstalowanych aplikacji i odinstalowanie|nie dotyczy|wpis w `HKCU\\...\\Uninstall\\Figura` robiony automatycznie przy pierwszym uruchomieniu; „Odinstaluj” uruchamia `figura.exe --uninstall` (rozdział 10)|
|Pierwsze uruchomienie|nie dotyczy|ekran powitalny z pytaniem o skojarzenie plików `.ryc` (rozdział 8)|
|Skojarzenie `.ryc` i miniaturki w Eksploratorze|nie dotyczy|wpisy w rejestrze użytkownika + biblioteka DLL miniaturek wkompilowana w exe, bez instalatora (rozdział 8)|
|Otwieranie pliku podwójnym kliknięciem|nie dotyczy|argument uruchomienia (`launch_files`) i, gdy program już działa, wtyczka single-instance (rozdział 8)|

Do projektu **nie trzeba dodawać żadnych pakietów npm Tauri**: program korzysta z globalnego obiektu `window.\_\_TAURI\_\_`.

## 1\. Konfiguracja `src-tauri/tauri.conf.json`

```json
{
  "$schema": "https://schema.tauri.app/config/2",
  "productName": "Figura",
  "version": "0.1.0",
  "identifier": "pl.figura.app",
  "build": {
    "beforeDevCommand": "npm run dev",
    "devUrl": "http://localhost:3000",
    "beforeBuildCommand": "npm run build",
    "frontendDist": "../dist"
  },
  "app": {
    "withGlobalTauri": true,
    "windows": [
      {
        "label": "main",
        "title": "Figura",
        "width": 1500,
        "height": 900,
        "minWidth": 900,
        "minHeight": 600,
        "decorations": false,
        "resizable": true,
        "shadow": true,
        "visible": false,
        "dragDropEnabled": false
      }
    ],
    "security": {
      "csp": null
    }
  },
  "bundle": {
    "active": true,
    "targets": "all",
    "icon": [
      "icons/32x32.png",
      "icons/128x128.png",
      "icons/128x128@2x.png",
      "icons/icon.icns",
      "icons/icon.ico"
    ]
  }
}

```

* `withGlobalTauri: true` udostępnia `window.\_\_TAURI\_\_` (program z niego korzysta).
* `decorations: false` wyłącza systemowy pasek tytułu. Program ma własny z trzema przyciskami, a przeciąganie okna za pasek (`data-tauri-drag-region`) i dwuklik (maksymalizacja) działają same.
* `resizable: true` jest wymagane do zmiany rozmiaru. Uchwyty na krawędziach rysuje program (komponent `WindowResizeHandles`), więc nie zależą od ramki systemu.
* `shadow: true` daje oknu bez ramki cień i cienką obwódkę w Windows 11.
* `visible: false` jest **ważne**: okno ukrywa się na czas startu, a program pokazuje je dopiero po przywróceniu zapisanej pozycji i rozmiaru. Dzięki temu nie widać skoku z domyślnego miejsca. Program zawsze wywołuje `show()`, także po błędzie, ale jeśli w `capabilities` zabraknie `core:window:allow-show`, okno nie pokaże się wcale. Gdyby tak było, na próbę usuń `"visible": false` z konfiguracji.
* `width`, `height` i `center` w konfiguracji wyznaczają tylko pierwsze uruchomienie. Później liczy się zapisany stan.
* Adres `devUrl` musi zgadzać się z portem serwera Vite (`npm run dev`).
* `vite.config.ts` sam przełącza `base` na `./`, gdy buduje go Tauri (zmienna `TAURI\_ENV\_PLATFORM`), więc ścieżki do plików działają w aplikacji.

## 2\. Wtyczki (`src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`)

```
cargo add tauri-plugin-dialog tauri-plugin-fs tauri-plugin-persisted-scope tauri-plugin-clipboard-manager
```

```rust
#\[cfg\_attr(mobile, tauri::mobile\_entry\_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri\_plugin\_dialog::init())
        .plugin(tauri\_plugin\_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .run(tauri::generate\_context!())
        .expect("błąd uruchomienia Figury");
}
```

## 3\. Uprawnienia `src-tauri/capabilities/default.json`

```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "default",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "core:window:allow-minimize",
    "core:window:allow-toggle-maximize",
    "core:window:allow-is-maximized",
    "core:window:allow-start-dragging",
    "core:window:allow-destroy",
    "core:window:allow-show",
    "core:window:allow-set-focus",
    "core:window:allow-center",
    "core:window:allow-maximize",
    "core:window:allow-set-size",
    "core:window:allow-set-position",
    "core:window:allow-outer-size",
    "core:window:allow-outer-position",
    "core:window:allow-is-minimized",
    "core:window:allow-is-fullscreen",
    "core:window:allow-available-monitors",
    "core:window:allow-start-resize-dragging",
    "core:window:allow-close",
    "dialog:allow-open",
    "dialog:allow-save",
    "clipboard-manager:allow-read-image",
    "clipboard-manager:allow-write-image",
    "fs:allow-read-file",
    "fs:allow-write-file",
    "fs:allow-stat",
    "fs:allow-mkdir",
    "fs:allow-read-text-file",
    "fs:allow-write-text-file",
    {
      "identifier": "fs:scope",
      "allow": [{ "path": "$APPCONFIG" }, { "path": "$APPCONFIG/**" }, { "path": "**" }]
    }
  ]
}
```

**Zakres `fs` musi być stały (`{ "path": "**" }`).** Okna „Otwórz” i „Zapisz” z wtyczki `dialog` dopisują wybrany plik do
zakresu `fs` tylko do końca bieżącej sesji, a `tauri-plugin-persisted-scope` nie zawsze go odtwarza po restarcie. Skutek:
plik z listy „Najnowsze” i obraz z dysku w obiekcie inteligentnym (odwołanie do pliku) nie otwierają się po ponownym
uruchomieniu programu, choć w tej samej sesji działały. Stały zakres usuwa problem u źródła: program czyta i zapisuje
dokładnie te pliki, które sam zapamiętał, bez okna wyboru.

Program to lokalna aplikacja bez wczytywania obcych stron (frontend jest własny), więc szeroki zakres jest rozsądny. Jeśli
wolisz węższy, wpisz katalogi i dyski, z których korzystasz, np. `{ "path": "$HOME/**" }`, `{ "path": "D:/**" }`
(osobny wpis dla każdego dysku). Wtedy pliki spoza nich będą się otwierały z listy „Najnowsze” tylko do końca sesji.



## 3a\. Karta graficzna w WebView2 (laptopy z dwiema kartami)

Przeglądarka i WebView2 mogą używać **różnych kart**. Na laptopie z kartą zintegrowaną (Intel/AMD) i osobną (NVIDIA/AMD)
Chrome zwykle dostaje mocniejszą, a `msedgewebview2.exe` (proces, który faktycznie rysuje w Tauri) słabszą, zintegrowaną.
Daje to wolniejsze efekty na dużych płótnach i błędy sterowników, których w przeglądarce nie ma. Żeby to sprawdzić i zmienić:

1. Windows: Ustawienia → System → Ekran → Grafika. Dodaj `figura.exe` **oraz** `msedgewebview2.exe`
   (zwykle `C:\Program Files (x86)\Microsoft\EdgeWebView\Application\<wersja>\msedgewebview2.exe`) i dla obu wybierz
   „Wysoka wydajność”.
2. Uruchom program ponownie. Nazwa używanej karty jest w Ustawieniach (Wydajność → Przyspieszenie GPU → „Wykryta karta”).



Package.json:



dopisz linikę z tauri:

"scripts": {
  "dev": "vite --port=3000 --host=0.0.0.0",
  "build": "vite build",
  "preview": "vite preview",
  "tauri": "tauri",
  "clean": "rm -rf dist server.js",
  "lint": "tsc --noEmit"
},



## 3b\. Lista czcionek systemowych (`list_system_fonts`)

Program w przeglądarce zna tylko listę typowych czcionek. W Tauri czyta **pełną** listę zainstalowanych czcionek przez własną komendę Rust (jeśli jej nie ma, działa lista typowych czcionek jak w przeglądarce).

`src-tauri/Cargo.toml`, w `[dependencies]`:

```toml
fontdb = "0.22"
```

`src-tauri/src/lib.rs` (komenda własna nie wymaga wpisu w `capabilities`):

```rust
#[tauri::command]
fn list_system_fonts() -> Vec<String> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();
    let mut names: Vec<String> = db
        .faces()
        .flat_map(|f| f.families.iter().map(|(name, _)| name.clone()))
        .collect();
    names.sort_by_key(|s| s.to_lowercase());
    names.dedup();
    names
}
```

i w `tauri::Builder` dopisz `.invoke_handler(tauri::generate_handler![list_system_fonts])` (jeśli masz już `invoke_handler`, dodaj komendę do jego listy).

Jak program korzysta z listy:

* **Start i powrót do okna.** Lista jest czytana przy starcie i za każdym razem, gdy okno odzyskuje fokus (minimum co 3 s), więc czcionka zainstalowana w trakcie pracy pojawia się sama po przełączeniu z instalatora do programu. Przycisk odświeżania przy liście czcionek w pasku opcji narzędzia Tekst robi to samo na żądanie.
* **Brakująca czcionka w otwieranym pliku.** Plik zachowuje nazwę czcionki, więc nic nie jest nadpisywane: program rysuje tekst czcionką zastępczą (sans-serif), pokazuje komunikat z nazwami brakujących czcionek, a na liście czcionek taka pozycja ma dopisek „(brak w systemie)”. Zapisanie pliku nie zmienia nazw.
* **Instalacja czcionki, gdy program działa.** Gdy zestaw czcionek się zmieni, program czyści pamięć podręczną układu tekstu i przerysowuje wszystkie teksty we wszystkich otwartych dokumentach; jeśli to była czcionka brakująca w którymś z nich, pokazuje komunikat „Czcionka X jest już dostępna”. WebView2 zwykle sam widzi nowe czcionki bez restartu; jeśli któraś mimo odświeżenia nie działa do czasu ponownego uruchomienia programu, to ograniczenie systemu.
* **Przeglądarka.** Chromium ma API Local Font Access: przycisk odświeżania przy liście czcionek prosi o zgodę i wczytuje wszystkie czcionki systemu.

## 4\. Jak działa zapamiętywanie okna

* Po każdej zmianie położenia lub rozmiaru (z opóźnieniem 0,4 s) i tuż przed zamknięciem program zapisuje klucz `figura.window.v1`: położenie, rozmiar (w pikselach fizycznych) i znacznik „zmaksymalizowane”.
* Gdy okno jest zmaksymalizowane, zapisuje się tylko znacznik, a ostatni zwykły rozmiar i położenie zostają. Po „Przywróć w dół” w następnym uruchomieniu okno wróci do tych samych wymiarów.
* Przy starcie okno dostaje zapisany rozmiar i położenie, potem ewentualnie maksymalizację, i dopiero wtedy jest pokazywane.
* Jeśli zapisane położenie wypada poza podłączonymi monitorami (np. odłączony drugi monitor), okno jest wyśrodkowane, a rozmiar zostaje.
* Okno zminimalizowane i pełnoekranowe nie nadpisują zapisu.
* Zapis leży w tym samym pliku `figura-state.json` co ustawienia, więc kasowanie tego pliku przywraca domyślne okno.

## 5\. Budowanie

```
npm install
npm run tauri dev      # podgląd z natywnym oknem
npm run tauri build    # instalator .msi / .exe w src-tauri/target/release/bundle
npm run tauri build -- --no-bundle   # sam figura.exe (bez instalatora): src-tauri/target/release/figura.exe
```

## 6\. Znane ograniczenia i uwagi

* **Tej konfiguracji nie sprawdzałem w prawdziwym Tauri** (środowisko, w którym pracuję, nie ma Windows ani Rusta). Sprawdziłem ją na symulacji obiektu `\_\_TAURI\_\_` zgodnej z dokumentacją Tauri 2: okna wyboru plików, zapis i odczyt przez `fs`, plik stanu w folderze konfiguracji, przyciski okna, pytanie o zapis przy zamknięciu, przywracanie i zapis pozycji, rozmiaru i maksymalizacji okna, wywołania zmiany rozmiaru z uchwytów. Jeśli jakaś nazwa uprawnienia się różni w Twojej wersji Tauri, komunikat o błędzie w konsoli (`F12` w trybie dev) wskaże, której brakuje.
* Zmiana rozmiaru działa przez `startResizeDragging`. Jeśli kursor nad krawędzią nie zmienia się lub okno się nie rozciąga, sprawdź uprawnienie `core:window:allow-start-resize-dragging`.
* Przeciąganie plików z Eksploratora na okno działa (rozdział 9). `dragDropEnabled` ma zostać `false`.
* Eksport: PNG zapisuje DPI i znacznik sRGB, JPEG zapisuje DPI, WebP i BMP nie zapisują rozdzielczości. Profile ICC nie są osadzane (program pracuje w sRGB).


## Seria 5: uwagi

* **Ctrl+F**: program przechwytuje skrót i otwiera własną wyszukiwarkę narzędzi i poleceń (zamiast paska wyszukiwania WebView2). Nie wymaga zmian w Rust ani w `capabilities`.
* **Eksport / import ustawień** (Ustawienia → Eksportuj… / Importuj…): zapisuje i wczytuje całą zawartość `figura-state.json` przez okna `dialog` i `fs`. Użyte uprawnienia są te same co dla „Zapisz jako” i „Otwórz”.
* **Wyszukiwanie brakującego pliku** z listy ostatnich używa tego samego okna wyboru pliku co „Otwórz”.

## Seria 7: menu kontekstowe i rozszerzenie `.ryc`

* Natywne menu kontekstowe WebView2 jest wyłączone w `src/main.tsx` (`contextmenu` + `preventDefault`), poza polami tekstowymi (kopiuj/wklej). Nie wymaga zmian po stronie Rusta.
* Pliki projektu mają rozszerzenie `.ryc` . Skojarzenie plików robi sam program (rozdział 8), więc w `tauri.conf.json` NIE dodawaj `bundle.fileAssociations` (dotyczy tylko instalatora). Gdybyś jednak używał instalatora, ustaw `"ext": ["ryc"]`.
* Okno „Informacje” (przycisk „i” na pasku tytułu) bierze dane z `src/core/AppInfo.ts`; puste pola (autor, e-mail, GitHub, licencja) się nie wyświetlają. Linki to zwykłe `<a target="_blank">`: jeśli w Tauri nie otwierają się w przeglądarce systemowej, dodaj wtyczkę `opener` (`tauri-plugin-opener`) wraz z uprawnieniem `opener:default`.

## 8. Skojarzenie plików `.ryc` i miniaturki w Eksploratorze (bez instalatora)

Przy **pierwszym uruchomieniu** (brak pliku `figura-state.json` i brak ustawień zapisanych w widoku WebView) program pokazuje okno „Witaj w Figurze” z pytaniem, czy skojarzyć pliki `.ryc`. Odpowiedź jest zapamiętywana (klucz `figura.welcome.v1`), więc okno nie wraca; jeśli zamkniesz program, zanim odpowiesz, zapyta ponownie. Później to samo robisz w **Ustawienia → Pliki** (skojarz, odśwież, usuń).

Po „Tak” program:

1. zapisuje w rejestrze **tylko w `HKEY_CURRENT_USER\Software\Classes`** (bez administratora i bez UAC): skojarzenie `.ryc` → `Figura.Project`, ikonę typu pliku (ikona programu), polecenie `"…\figura.exe" "%1"`, wpis na liście „Otwórz za pomocą”;
2. rozpakowuje z siebie bibliotekę `figura_thumbs.dll` do `%LOCALAPPDATA%\Figura\thumbs\` i rejestruje ją jako dostawcę miniaturek (`IThumbnailProvider`) dla `.ryc`;
3. prosi Eksploratora o odświeżenie ikon (`SHChangeNotify`).

Miniaturka to zapisany w pliku podgląd obrazu (256 px); ikonkę programu w rogu miniaturki dokłada sam Windows, jak przy PDF z Acrobatem (biblioteka niczego nie dorysowuje, żeby nie było dwóch ikon). Bardzo małe podglądy są powiększane do rozmiaru miniaturki, żeby Windows miał na czym ją narysować. Podgląd program dopisuje na początku pliku przy każdym zapisie (`"preview"`). Pliki zapisane starszą wersją mają zwykłą ikonę, dopóki ich raz nie zapiszesz.

Nie ma instalatora, plików `.reg` ani `.bat`: całość robią komendy Rust, a exe zostaje jednym plikiem (biblioteka DLL jest w nim wkompilowana).

### 8a. Co dodać do projektu Tauri

W paczce są gotowe pliki: `src-tauri/build.rs`, `src-tauri/src/file_assoc.rs`, `src-tauri/src/uninstall.rs`, `src-tauri/src/recovery.rs` (rozdział 11) i folder `src-tauri/figura-thumbs/` (biblioteka). Skopiuj je do swojego `src-tauri/` (`build.rs` zastępuje dotychczasowy, który miał tylko `tauri_build::build()`), a następnie:

`src-tauri/Cargo.toml` (projekt używa edycji 2024) i `src-tauri/src/lib.rs`: gotowe, pełne wersje są w paczce w `src-tauri/out/Cargo.toml` i `src-tauri/out/lib.rs` (po sprawdzeniu zastąp nimi swoje pliki). Zmiany względem wersji bez tej funkcji:

* `Cargo.toml`: sekcja `[target.'cfg(not(any(target_os = "android", target_os = "ios")))'.dependencies]` z `tauri-plugin-single-instance = "2"` oraz `[target.'cfg(windows)'.dependencies]` z `winreg = "0.52"`.
* `lib.rs`: `mod file_assoc; mod uninstall;`, wtyczka single-instance (pierwsza, tylko komputery), 10 nowych komend w `generate_handler!`.

Pełny `lib.rs`:

```rust
mod file_assoc;
mod uninstall;

use tauri::{Emitter, Manager};

#[tauri::command]
fn list_system_fonts() -> Vec<String> {
    let mut db = fontdb::Database::new();
    db.load_system_fonts();
    let mut names: Vec<String> = db
        .faces()
        .flat_map(|f| f.families.iter().map(|(name, _)| name.clone()))
        .collect();
    names.sort_by_key(|s| s.to_lowercase());
    names.dedup();
    names
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // single-instance MUSI być pierwszą wtyczką. Kolejny plik .ryc kliknięty w Eksploratorze trafia do działającego okna,
    // a „Odinstaluj” z ustawień Windows (--uninstall) pokazuje okno odinstalowania w działającej kopii.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
        let uninstall = uninstall::args_request_uninstall(argv.iter().cloned());
        let files = file_assoc::files_from_args(argv.into_iter().skip(1));
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
        if !files.is_empty() {
            let _ = app.emit("figura-open-files", files);
        }
        if uninstall {
            let _ = app.emit("figura-uninstall", ());
        }
    }));

    builder
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            list_system_fonts,
            file_assoc::file_assoc_status,
            file_assoc::file_assoc_register,
            file_assoc::file_assoc_unregister,
            file_assoc::launch_files,
            uninstall::app_install_status,
            uninstall::app_install_register,
            uninstall::app_install_unregister,
            uninstall::app_install_refresh,
            uninstall::is_uninstall_launch,
            uninstall::app_uninstall
        ])
        .run(tauri::generate_context!())
        .expect("błąd uruchomienia Figury");
}
```

`capabilities/default.json`: **bez zmian**. Własne komendy nie wymagają wpisów, a nasłuch zdarzenia `figura-open-files` mieści się w `core:default`. Odczyt plików przekazanych w argumentach używa tych samych uprawnień `fs` (stały zakres `**`, rozdział 3).

`tauri.conf.json`: bez zmian (`withGlobalTauri: true` jest już ustawione).

### 8b. Jak to sprawdzić

1. `npm run tauri build -- --no-bundle` (pierwsze budowanie jest dłuższe: `build.rs` buduje jeszcze bibliotekę miniaturek). Do szybkich prób `FIGURA_SKIP_THUMBS_BUILD=1` pomija DLL (skojarzenie działa, miniaturek nie ma).
2. Żeby zobaczyć ekran powitalny jeszcze raz: zamknij program i usuń `%APPDATA%\pl.figura.app\figura-state.json` oraz folder `%LOCALAPPDATA%\pl.figura.app` (dane WebView2; identyfikator jak w `tauri.conf.json`).
3. Po „Skojarz pliki” zapisz dowolny dokument jako `.ryc`, otwórz folder w Eksploratorze (widok „Duże ikony”) i odśwież F5.
4. Sprawdzenie rejestru: `reg query HKCU\Software\Classes\.ryc /s`.
5. Test samej biblioteki bez Windows: w `src-tauri/figura-thumbs` `cargo test`, a `cargo run --example thumb -- plik.ryc wynik.png` zapisuje miniaturę do obejrzenia.

### 8c. Znane ograniczenia

* **Część Windows nie była uruchomiona.** Logika obrazu (szukanie podglądu, base64, PNG, skalowanie, powiększanie małych podglądów) ma testy i działa, a wynik wygląda poprawnie (przykład w `examples/thumb.rs`). Natomiast `src/com.rs` (COM), `src/file_assoc.rs` (rejestr) i `build.rs` powstały bez Windowsa i Rusta dla Windows: sprawdziłem je tylko ze źródłami crate `windows` 0.58 i `winreg`. Jeśli kompilator zgłosi błąd w tych plikach (najczęściej drobna różnica w sygnaturze po aktualizacji wersji crate), dopasowanie zwykle zajmuje jedną linię.
* **Wersja `windows`**: `figura-thumbs/Cargo.toml` przypina `0.58`. Przy nowszej wersji zmieniają się sygnatury `IInitializeWithStream::Initialize` (`Ref<IStream>` zamiast `Option<&IStream>`).
* **Wybór użytkownika w Windows ma pierwszeństwo.** Jeśli ktoś wcześniej ręcznie wybrał inny program dla `.ryc` („Otwórz za pomocą → Zawsze”), Windows trzyma ten wybór w `UserChoice` i nie da się go zmienić z programu. Rozwiązanie: Ustawienia Windows → Aplikacje → Aplikacje domyślne → wybierz Figurę dla `.ryc`.
* **Przeniesienie exe.** Skojarzenie wskazuje ścieżkę pliku, z którego je utworzono. Po przeniesieniu programu Ustawienia → Pliki pokażą „Skojarzono z inną kopią”: kliknij „Skojarz z tą kopią”. Usunięcie exe bez „Usuń skojarzenie” zostawia wpisy w rejestrze (nieszkodliwe, ale „Otwórz” przestanie działać).
* **Odświeżanie miniaturek.** Eksplorator trzyma pamięć podręczną miniatur. Po pierwszym skojarzeniu albo po aktualizacji programu nowe miniaturki mogą pojawić się dopiero po F5 lub ponownym uruchomieniu Eksploratora. Biblioteka ma nazwę ze skrótem zawartości i stare wersje są usuwane przy kolejnym skojarzeniu (zablokowany plik zostaje do następnego razu).
* **Biblioteka DLL w `%LOCALAPPDATA%`.** To jedyny plik, który program zapisuje poza folderem ustawień. Program antywirusowy może go zgłosić jako nowy, niepodpisany plik; w razie problemu „Usuń skojarzenie” sprząta wpisy i folder.
* **Systemy inne niż Windows**: komendy zwracają pusty stan, a Ustawienia nie pokazują strony „Pliki”.

## 9. Przeciąganie plików na okno (drag and drop)

Program przyjmuje pliki upuszczone w dowolnym miejscu okna (też na pasek zakładek, panele i ekran powitalny), a nie tylko na płótno:

* **Start z pliku.** Gdy program uruchomiono z plikiem (`.ryc`, `.pdn`, `.psd`, `.psb` albo obraz z „Otwórz za pomocą”; lista rozszerzeń `OPEN_EXT` w `file_assoc.rs` – po dodaniu importu Photoshopa dopisz tam `psd` i `psb`), ustawienie „pusty program / dokument domyślny” jest pomijane: dokument startowy nie powstaje (jeśli plik się otworzył, usuwany jest nietknięty `tab_1`). Do czasu sprawdzenia argumentów (`launchPending` w `App`) widać samo tło, a płótno w `CanvasViewport` jest ukryte do pierwszego pomiaru widoku, więc nie błyska przesunięte.
* **Pliki `.ryc`** otwierają się od razu, każdy w nowej zakładce.
* **Obrazy** (PNG, JPG, WebP, BMP, GIF, AVIF) wywołują okno z wyborem: *Dodaj do aktywnej warstwy* (obraz wyśrodkowany, jako zawartość do przesunięcia i przekształcenia, jak po wklejeniu; na warstwie wektorowej jako obiekt inteligentny; tylko dla jednego obrazu), *Dodaj jako nową warstwę* (wyśrodkowana, nad pozostałymi) albo *Otwórz jako nowy dokument*. Gdy nie ma otwartego dokumentu, obrazy od razu otwierają się jako dokumenty.
* Inne pliki są pomijane z komunikatem. Podczas przeciągania nad programem widać nakładkę „Upuść pliki, aby je otworzyć”. Przy otwartym oknie dialogowym upuszczanie jest wyłączone.

Wymagania i uwagi:

* W `tauri.conf.json` musi być `"dragDropEnabled": false` (tak jest w rozdziale 1). Wtedy WebView2 przekazuje pliki zwykłym zdarzeniem HTML `drop`, a przeciąganie wierszy w panelu warstw dalej działa. Ustawienie `true` przechwytuje przeciąganie po stronie Tauri (z pełnymi ścieżkami), ale psuje przeciąganie wewnątrz programu, więc go nie używamy.
* **Konsekwencja: brak ścieżki pliku.** Zdarzenie `drop` podaje nazwę i zawartość, ale nie ścieżkę. Projekt `.ryc` otwarty przez przeciągnięcie jest więc „bez miejsca na dysku”: pierwsze „Zapisz” pokaże okno „Zapisz jako”, a otwarcie tego samego pliku drugi raz tworzy drugą zakładkę. Pliki otwarte z menu, listy „Najnowsze” albo podwójnym kliknięciem (rozdział 8) mają ścieżkę i zapisują się w miejscu. W przeglądarce Chromium program dostaje uchwyt pliku i zapis w miejscu działa także po przeciągnięciu.
* Nie wymaga zmian w Rust ani w `capabilities`.

## 10. Lista zainstalowanych aplikacji i odinstalowanie (bez instalatora)

**Rejestracja jest automatyczna.** Przy pierwszym uruchomieniu (tym samym, które pokazuje okno powitalne) program sam, bez pytania, dodaje wpis `HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Uninstall\Figura`. Dzięki temu Figura widnieje w Ustawienia → Aplikacje → Zainstalowane aplikacje (i w starym „Programy i funkcje”) z nazwą, wersją, ikoną, datą dodania i przyciskiem „Odinstaluj”. Okno powitalne informuje o tym jednym zdaniem. Bez administratora, tylko dla bieżącego użytkownika.

Przy każdym kolejnym starcie program tylko **poprawia** istniejący wpis, gdy exe zostało przeniesione albo zmieniła się wersja (`app_install_refresh`). Nigdy nie dodaje wpisu na nowo, więc jeśli użytkownik usunął go w Ustawienia → Pliki → „Usuń z listy”, wpis nie wraca.

**Odinstalowanie.** „Odinstaluj” w ustawieniach Windows uruchamia `figura.exe --uninstall` (gdy program już działa, kolejna kopia przekazuje to działającej przez zdarzenie `figura-uninstall`). Program pokazuje okno „Odinstaluj Figurę” z polem „Usuń też ustawienia i dane programu” (domyślnie zaznaczone); „Anuluj” zamyka program, jeśli uruchomiono go tylko po to. To samo okno otwiera Ustawienia → Pliki → „Odinstaluj Figurę…”. Po „Odinstaluj” komenda `app_uninstall`:

1. usuwa skojarzenie `.ryc`, dostawcę miniaturek i wpis z listy zainstalowanych aplikacji (rejestr);
2. uruchamia ukryte polecenie `cmd`, które po zakończeniu programu (kilka sekund zwłoki, dwa podejścia) kasuje `figura.exe`, `%LOCALAPPDATA%\Figura` (biblioteka miniaturek) i, jeśli pole jest zaznaczone, folder ustawień `%APPDATA%\<identyfikator>` oraz dane WebView2 `%LOCALAPPDATA%\<identyfikator>`;
3. kończy działanie programu.

Działającego exe nie da się skasować z jego własnego procesu, dlatego kasowanie robi osobne polecenie po zamknięciu programu. Pliki `.ryc` i wyeksportowane obrazy nie są ruszane. Folder, w którym leżało exe, zostaje (kasowany jest tylko plik exe).

**Ograniczenia:**
* Gdy ktoś skasuje exe ręcznie, wpis w „Zainstalowane aplikacje” zostaje, a „Odinstaluj” nie zadziała (Windows nie czyści takich wpisów sam). Wpis można usunąć w rejestrze (`HKCU\...\Uninstall\Figura`) albo uruchomić Figurę z nowego miejsca (poprawi wpis) i odinstalować.
* Eksplorator może jeszcze chwilę trzymać bibliotekę miniaturek: wtedy w `%LOCALAPPDATA%\Figura\thumbs` zostanie jeden mały plik DLL do ręcznego usunięcia.
* Ścieżki zawierające `%` nie są kasowane przez polecenie sprzątające (cmd nie umie ich bezpiecznie zacytować); rejestr jest czyszczony zawsze.
* Część Windows nie była uruchomiona: `src/uninstall.rs` (poza obliczaniem daty i rozpoznaniem `--uninstall`, które mają testy) powstał bez Windowsa, tak jak `file_assoc.rs` (rozdział 8c).

## 11. Kopie zapasowe niezapisanych dokumentów (autozapis)

Nowy plik `src-tauri/src/recovery.rs` i trzy zmiany w `lib.rs`: `mod recovery;` oraz pięć poleceń w `generate_handler!` (`recovery::recovery_write`, `recovery_list`, `recovery_read`, `recovery_remove`, `recovery_clear`). Nie trzeba nowych wtyczek, zależności ani uprawnień w `capabilities`.

* **Gdzie:** `%LOCALAPPDATA%\Figura\recovery\`. Ten katalog jest częścią `%LOCALAPPDATA%\Figura`, który odinstalowanie zawsze kasuje (`uninstall.rs`), więc nic więcej nie trzeba dopisywać.
* **Jak:** co `autosaveSeconds` (domyślnie 60 s; Ustawienia → Historia i pamięć) interfejs sprawdza wszystkie zakładki. Kopię dostaje tylko dokument, który ma niezapisane zmiany i zmienił się od poprzedniej kopii (porównanie `historyMark()` i `metaRevision`). Podczas rysowania (wciśnięty przycisk myszy) kopia czeka. Warstwy są kodowane do PNG po jednej przez `canvas.toBlob` (kodowanie poza głównym wątkiem), a plik pisze polecenie Rust `async` (osobny wątek, zapis atomowy: plik tymczasowy + zmiana nazwy).
* **Kiedy znika:** po zapisie dokumentu, po jego zamknięciu (także przy zamykaniu wszystkich) i przy zamknięciu programu. Zostaje tylko po awarii albo zabiciu procesu.
* **Przywracanie:** przy następnym starcie okno „Przywracanie dokumentów” (`RecoveryDialog`) lista wszystkie kopie. „Przywróć wszystkie” otwiera je w nowych zakładkach jako niezapisane (bez ścieżki, więc zapis pyta o miejsce i nie nadpisuje oryginału); „Odrzuć” kasuje kopie.
* **Ograniczenia:** tylko w programie Tauri (w przeglądarce nic nie robi). Kopia jest pełna (nie przyrostowa), więc bardzo duże dokumenty zapisują się dłużej; wydłuż odstęp albo wyłącz funkcję w ustawieniach. Rust nie był kompilowany w tym środowisku (jak reszta kodu Windows).

