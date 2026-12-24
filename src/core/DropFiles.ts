/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Pliki upuszczane na okno programu (przeciąganie z Eksploratora): zebranie z `DataTransfer` i podział na projekty (.ryc),
 * obrazy i resztę. Sama logika bez interfejsu; okno wyboru i otwieranie robi `App`.
 */

/** Plik upuszczony na okno. `handle` (tylko Chromium) pozwala potem zapisać projekt w tym samym pliku. */
export interface DropItem {
  file: File;
  handle?: Promise<any>;
}

export interface DropGroups {
  /** Pliki projektu Figura (.ryc): otwierane od razu w nowych zakładkach */
  projects: DropItem[];
  /** Obrazy rastrowe: o sposobie wstawienia decyduje użytkownik */
  images: DropItem[];
  /** Pozostałe (nieobsługiwane) */
  other: DropItem[];
}

const IMAGE_EXT = /\.(png|jpe?g|webp|bmp|gif|avif)$/i;
/** Projekt Figury albo plik Paint.NET / Photoshopa (.pdn, .psd, .psb, importowane do nowego dokumentu). */
const PROJECT_EXT = /\.(ryc|pdn|psd|psb)$/i;

export const isProjectFile = (f: File): boolean => PROJECT_EXT.test(f.name);
export const isImageFile = (f: File): boolean => IMAGE_EXT.test(f.name) || (/^image\//.test(f.type) && !/svg/.test(f.type));

/** Czy przeciągany jest plik z dysku (a nie np. wiersz panelu warstw, który niesie tylko tekst). */
export function dragHasFiles(dt: DataTransfer | null | undefined): boolean {
  return !!dt && Array.from(dt.types ?? []).includes('Files');
}

/**
 * Zbiera upuszczone pliki. MUSI być wywołane synchronicznie w obsłudze `drop` (po niej `DataTransfer` jest już pusty).
 * W Chromium dla każdego pliku prosi też o uchwyt systemu plików (zapis „w miejscu” bez okna „Zapisz jako”).
 */
export function collectDropItems(dt: DataTransfer): DropItem[] {
  const out: DropItem[] = [];
  const items = Array.from(dt.items ?? []).filter((i) => i.kind === 'file');
  if (items.length) {
    for (const it of items) {
      const file = it.getAsFile();
      if (!file) continue;
      let handle: Promise<any> | undefined;
      try {
        const get = (it as any).getAsFileSystemHandle;
        if (typeof get === 'function') handle = Promise.resolve(get.call(it)).catch(() => null);
      } catch {
        /* brak uchwytu: otwieramy z samych bajtów */
      }
      out.push({ file, handle });
    }
    return out;
  }
  return Array.from(dt.files ?? []).map((file) => ({ file }));
}

export function groupDropItems(items: DropItem[]): DropGroups {
  const g: DropGroups = { projects: [], images: [], other: [] };
  for (const it of items) (isProjectFile(it.file) ? g.projects : isImageFile(it.file) ? g.images : g.other).push(it);
  return g;
}

/** Nazwa pliku bez rozszerzenia. */
export const baseNameOf = (name: string): string => name.replace(/\.[^/.]+$/, '');
