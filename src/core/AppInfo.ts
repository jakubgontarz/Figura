/**
 * Dane okna „Informacje o programie”. Puste pola nie są wyświetlane: uzupełnij je tutaj (jedno miejsce).
 */
export const APP_INFO = {
  name: 'Figura',
  version: '1.0.0',
  year: '2026',
  description: 'Edytor grafiki rastrowej i wektorowej.',
  /** Autor (imię, nazwisko lub pseudonim). */
  author: 'Jakub Gontarz',
  /** Adres e-mail do kontaktu. */
  email: 'jakubgontarz89@gmail.com',
  /** Strona projektu, np. https://github.com/użytkownik/figura */
  github: 'https://github.com/jakubgontarz/Figura',
  /** Adres zgłaszania błędów, np. https://github.com/użytkownik/figura/issues (gdy pusty, a jest `github`, używane jest `github` + /issues). */
  issues: '',
  /** Błędy zgłasza się e-mailem (wtedy zamiast `issues` pokazywany jest adres e-mail). */
  bugsByEmail: true,
  /** Licencja programu, np. „MIT” albo „Wszelkie prawa zastrzeżone”. */
  license: 'Apache License 2.0 (SPDX: Apache-2.0)',
};

/** Biblioteki i narzędzia użyte w programie. */
export const APP_LIBRARIES: { name: string; license: string; use: string }[] = [
  { name: 'React', license: 'MIT', use: 'interfejs' },
  { name: 'Vite', license: 'MIT', use: 'budowanie projektu' },
  { name: 'Tailwind CSS', license: 'MIT', use: 'style' },
  { name: 'Tauri', license: 'MIT / Apache-2.0', use: 'aplikacja okienkowa (WebView2)' },
  { name: 'lucide-react', license: 'ISC', use: 'ikony' },
  { name: 'polygon-clipping', license: 'MIT', use: 'operacje na wielokątach' },
  { name: 'ag-psd', license: 'MIT', use: 'odczyt plików Photoshopa (.psd, .psb) przy imporcie' },
  { name: 'motion', license: 'MIT', use: 'animacje' },
  { name: 'onnxruntime-web', license: 'MIT', use: 'uruchamianie modeli „Zaznaczenia AI” (ONNX, WebGPU/WASM)' },
  { name: 'SAM 2 / MobileSAM (modele, nie wchodzą do instalatora)', license: 'Apache-2.0', use: 'opcjonalne modele „Zaznaczenia AI” wskazane przez użytkownika' },
];
