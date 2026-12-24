/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { isTauri } from '../../platform/index.ts';
import { parseModelConfigText, requiredFiles } from './modelConfig.ts';
import type { ModelConfig } from './types.ts';

/**
 * ŹRÓDŁA modeli. Reszta kodu nie wie, skąd pochodzą pliki: folder użytkownika (Tauri), wskazany w przeglądarce
 * (IndexedDB) albo katalog `public/models/` (tylko dev i testy). Program tylko CZYTA pliki modelu: niczego nie
 * konwertuje ani nie przepisuje. Błędny model to wpis z błędem, nie wyjątek.
 */

export interface ModelEntry {
  id: string;
  /** Nazwa podfolderu modelu w źródle. */
  dir: string;
  config: ModelConfig;
  files: { name: string; size: number }[];
  source: ModelSource['kind'];
}
export interface ModelError {
  id: string;
  error: string;
}
export const isModelError = (x: ModelEntry | ModelError): x is ModelError => 'error' in x;

export interface ModelSource {
  readonly kind: 'tauri-folder' | 'browser-picked';
  /** Czy źródło jest dostępne w tym środowisku. */
  available(): boolean;
  /** Skanuje podfoldery, czyta model.json, sprawdza obecność plików wskazanych w config. */
  list(): Promise<(ModelEntry | ModelError)[]>;
  /** Wczytuje plik modelu w całości (ArrayBuffer) z raportem postępu 0..1. */
  readFile(entry: ModelEntry, name: string, onProgress?: (frac: number) => void): Promise<ArrayBuffer>;
  /** Otwiera folder modeli w eksploratorze (jeśli źródło to potrafi). */
  openFolder?(): Promise<void>;
  /** Opis miejsca (do pokazania użytkownikowi), np. ścieżka folderu. */
  describe?(): Promise<string>;
}

/** Plik wskaźnika Git LFS ma ok. 130 bajtów: prawdziwy model ma co najmniej kilkaset kilobajtów. */
const MIN_MODEL_BYTES = 64 * 1024;

/**
 * Składa wpis modelu z zawartości jego podfolderu (czysta funkcja: testowalna bez dysku).
 * `configText` = zawartość model.json, `files` = nazwa pliku -> rozmiar w bajtach.
 */
export function buildEntry(dir: string, configText: string | null, files: Map<string, number>, source: ModelSource['kind']): ModelEntry | ModelError {
  if (configText === null) return { id: dir, error: 'brak pliku model.json w folderze modelu' };
  let config: ModelConfig;
  try {
    config = parseModelConfigText(configText, dir);
  } catch (e) {
    return { id: dir, error: (e as Error).message };
  }
  const missing: string[] = [];
  const tooSmall: string[] = [];
  const need = requiredFiles(config);
  const have = (n: string) => files.has(n);
  // koder: plik główny albo zapasowy
  if (!have(config.encoder.file) && !(config.encoder.fallbackFile && have(config.encoder.fallbackFile))) missing.push(config.encoder.file);
  if (!have(config.decoder.file)) missing.push(config.decoder.file);
  for (const n of need) {
    const sz = files.get(n);
    if (sz !== undefined && sz < MIN_MODEL_BYTES) tooSmall.push(`${n} (${sz} B)`);
  }
  if (missing.length) return { id: config.id, error: `brak pliku ${missing.join(', ')}` };
  if (tooSmall.length) return { id: config.id, error: `plik za mały: ${tooSmall.join(', ')}. Wygląda na wskaźnik Git LFS albo przerwane pobieranie: pobierz plik jeszcze raz` };
  const list = [...files.entries()].map(([name, size]) => ({ name, size }));
  return { id: config.id, dir, config, files: list, source };
}

// --------------------------------------------------------------------------------------------------------------
// Tauri: folder użytkownika
// --------------------------------------------------------------------------------------------------------------

type AnyRec = Record<string, any>;
const T = (): AnyRec | null => (typeof window !== 'undefined' ? ((window as any).__TAURI__ as AnyRec | undefined) ?? null : null);

const joinPath = (a: string, b: string): string => (a.endsWith('\\') || a.endsWith('/') ? a + b : a + (a.includes('\\') ? '\\' : '/') + b);

/**
 * Folder `models` w katalogu danych aplikacji (Windows: `%APPDATA%\<identyfikator aplikacji>\models`) albo folder wskazany
 * przez użytkownika w Ustawieniach. Wymaga uprawnień `fs:allow-read-dir`, `fs:allow-exists`, `fs:allow-mkdir`,
 * `fs:allow-read-file`, `fs:allow-stat` (patrz capabilities/default.json).
 */
export class TauriFolderSource implements ModelSource {
  readonly kind = 'tauri-folder' as const;

  /** `customDir`: dostarcza aktualną ścieżkę z ustawień ('' = domyślna). */
  constructor(private readonly customDir: () => string = () => '') {}

  available(): boolean {
    return isTauri() && !!T()?.fs;
  }

  /** Bezwzględna ścieżka folderu modeli. */
  async dir(): Promise<string> {
    const c = this.customDir().trim();
    if (c) return c;
    const t = T()!;
    const base: string = await t.path.appDataDir();
    return joinPath(base, 'models');
  }

  async describe(): Promise<string> {
    return this.dir();
  }

  private async ensureDir(): Promise<string> {
    const dir = await this.dir();
    const fs = T()!.fs;
    try {
      if (!(await fs.exists(dir))) await fs.mkdir(dir, { recursive: true });
    } catch {
      /* brak uprawnień do utworzenia: listowanie pokaże właściwy błąd */
    }
    return dir;
  }

  async list(): Promise<(ModelEntry | ModelError)[]> {
    if (!this.available()) return [];
    const fs = T()!.fs;
    const dir = await this.ensureDir();
    let entries: { name: string; isDirectory: boolean }[];
    try {
      entries = await fs.readDir(dir);
    } catch (e) {
      return [{ id: dir, error: `nie można odczytać folderu modeli (${(e as { message?: string })?.message ?? e})` }];
    }
    const out: (ModelEntry | ModelError)[] = [];
    for (const d of entries.filter((x) => x.isDirectory).sort((a, b) => a.name.localeCompare(b.name))) {
      const sub = joinPath(dir, d.name);
      let text: string | null = null;
      try {
        text = await fs.readTextFile(joinPath(sub, 'model.json'));
      } catch {
        text = null;
      }
      const files = new Map<string, number>();
      try {
        for (const f of (await fs.readDir(sub)) as { name: string; isFile: boolean }[]) {
          if (!f.isFile) continue;
          let size = 0;
          try {
            size = Number((await fs.stat(joinPath(sub, f.name))).size) || 0;
          } catch {
            /* rozmiar nieznany */
          }
          files.set(f.name, size);
        }
      } catch {
        /* pusty/nieczytelny podfolder: buildEntry zgłosi brak plików */
      }
      out.push(buildEntry(d.name, text, files, this.kind));
    }
    return out;
  }

  async readFile(entry: ModelEntry, name: string, onProgress?: (frac: number) => void): Promise<ArrayBuffer> {
    const fs = T()!.fs;
    const p = joinPath(joinPath(await this.dir(), entry.dir), name);
    onProgress?.(0);
    const data: Uint8Array = await fs.readFile(p);
    onProgress?.(1);
    // bufor może być fragmentem większego: kopiujemy tylko, gdy trzeba (do przeniesienia do wątku roboczego)
    return data.byteOffset === 0 && data.byteLength === data.buffer.byteLength ? (data.buffer as ArrayBuffer) : (data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);
  }

  async openFolder(): Promise<void> {
    const dir = await this.ensureDir();
    const inv = T()?.core?.invoke;
    if (typeof inv !== 'function') throw new Error('Brak Tauri');
    await inv('open_folder', { path: dir });
  }

  /** Zapisuje plik do podfolderu modelu (pobieranie modelu z Internetu, na prośbę użytkownika). */
  async writeFile(dirName: string, name: string, data: Uint8Array): Promise<void> {
    const fs = T()!.fs;
    const sub = joinPath(await this.ensureDir(), dirName);
    try {
      if (!(await fs.exists(sub))) await fs.mkdir(sub, { recursive: true });
    } catch {
      /* zapis niżej zgłosi błąd */
    }
    await fs.writeFile(joinPath(sub, name), data);
  }
}

// --------------------------------------------------------------------------------------------------------------
// Przeglądarka: pliki wskazane przez użytkownika, zapamiętane w IndexedDB
// --------------------------------------------------------------------------------------------------------------

const IDB_NAME = 'figura-ai-models';
const IDB_STORE = 'files';

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const rq = indexedDB.open(IDB_NAME, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore(IDB_STORE);
    rq.onsuccess = () => resolve(rq.result);
    rq.onerror = () => reject(rq.error);
  });
}
const idbReq = <R,>(db: IDBDatabase, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<R>): Promise<R> =>
  new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, mode);
    const rq = fn(tx.objectStore(IDB_STORE));
    tx.oncomplete = () => resolve(rq.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

/** Klucz pliku w IndexedDB: „folder/plik”. */
const idbKey = (dir: string, name: string) => `${dir}/${name}`;

/** Pliki wybrane w przeglądarce (np. z `<input webkitdirectory>`) pogrupowane w modele po podfolderze. */
export function groupPickedFiles(files: { path: string; file: File }[]): Map<string, Map<string, File>> {
  // ścieżki: „wybrany/plik”, „wybrany/model/plik” albo samo „plik” (wybrano pojedyncze pliki)
  const byDir = new Map<string, Map<string, File>>();
  for (const { path, file } of files) {
    const parts = path.split('/').filter(Boolean);
    if (parts.length < 2) continue;
    const name = parts[parts.length - 1];
    const dir = parts[parts.length - 2];
    if (!byDir.has(dir)) byDir.set(dir, new Map());
    byDir.get(dir)!.set(name, file);
  }
  // do modeli liczą się tylko foldery z model.json
  for (const [d, m] of [...byDir]) if (!m.has('model.json')) byDir.delete(d);
  return byDir;
}

export class BrowserPickedSource implements ModelSource {
  readonly kind = 'browser-picked' as const;

  available(): boolean {
    return typeof indexedDB !== 'undefined' && !isTauri();
  }

  async list(): Promise<(ModelEntry | ModelError)[]> {
    if (!this.available()) return [];
    let db: IDBDatabase;
    let keys: IDBValidKey[];
    try {
      db = await idb();
      keys = await idbReq(db, 'readonly', (s) => s.getAllKeys());
    } catch {
      return [];
    }
    const dirs = new Map<string, Map<string, number>>();
    for (const k of keys) {
      const [dir, ...rest] = String(k).split('/');
      const name = rest.join('/');
      let blob: Blob | undefined;
      try {
        blob = await idbReq<Blob | undefined>(db, 'readonly', (s) => s.get(k) as IDBRequest<Blob | undefined>);
      } catch {
        blob = undefined;
      }
      if (!dirs.has(dir)) dirs.set(dir, new Map());
      dirs.get(dir)!.set(name, blob?.size ?? 0);
    }
    const out: (ModelEntry | ModelError)[] = [];
    for (const [dir, files] of [...dirs].sort((a, b) => a[0].localeCompare(b[0]))) {
      let text: string | null = null;
      try {
        const b = await idbReq<Blob | undefined>(db, 'readonly', (s) => s.get(idbKey(dir, 'model.json')) as IDBRequest<Blob | undefined>);
        text = b ? await b.text() : null;
      } catch {
        text = null;
      }
      out.push(buildEntry(dir, text, files, this.kind));
    }
    db.close();
    return out;
  }

  async readFile(entry: ModelEntry, name: string, onProgress?: (frac: number) => void): Promise<ArrayBuffer> {
    const db = await idb();
    try {
      const b = await idbReq<Blob | undefined>(db, 'readonly', (s) => s.get(idbKey(entry.dir, name)) as IDBRequest<Blob | undefined>);
      if (!b) throw new Error(`brak pliku ${name}`);
      onProgress?.(0);
      const buf = await b.arrayBuffer();
      onProgress?.(1);
      return buf;
    } finally {
      db.close();
    }
  }

  /** Dodaje wybrane pliki (grupowane w modele po podfolderze). Zwraca liczbę dodanych modeli. */
  async addFiles(files: { path: string; file: File }[]): Promise<number> {
    const groups = groupPickedFiles(files);
    const db = await idb();
    try {
      for (const [dir, m] of groups) {
        for (const [name, f] of m) await idbReq(db, 'readwrite', (s) => s.put(f, idbKey(dir, name)));
      }
    } finally {
      db.close();
    }
    return groups.size;
  }

  /** Zapisuje pojedynczy plik (pobieranie modelu). */
  async putFile(dir: string, name: string, data: Blob): Promise<void> {
    const db = await idb();
    try {
      await idbReq(db, 'readwrite', (s) => s.put(data, idbKey(dir, name)));
    } finally {
      db.close();
    }
  }

  async remove(dir: string): Promise<void> {
    const db = await idb();
    try {
      const keys = (await idbReq(db, 'readonly', (s) => s.getAllKeys())).filter((k) => String(k).startsWith(dir + '/'));
      for (const k of keys) await idbReq(db, 'readwrite', (s) => s.delete(k));
    } finally {
      db.close();
    }
  }

  /** Zajęte miejsce (bajty) przez modele w IndexedDB. */
  async usageBytes(): Promise<number> {
    const list = await this.list();
    return list.reduce((n, e) => n + (isModelError(e) ? 0 : e.files.reduce((a, f) => a + f.size, 0)), 0);
  }
}
