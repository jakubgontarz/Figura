/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { invoke, invokeRaw, isTauri } from '../platform/index.ts';
import type { GraphicEngine } from './GraphicEngine.ts';

/**
 * Kopie zapasowe dokumentów (autozapis). Dane trafiają do `%LOCALAPPDATA%\Figura\recovery\` przez polecenia Rust
 * (src-tauri/src/recovery.rs), a zapis na dysk dzieje się poza wątkiem interfejsu. Działa tylko w aplikacji Tauri.
 *
 * Kontener `.rcv`: `FGRC1` + u32 LE długość JSON + JSON `{ project, sizes }` + kolejne obrazy PNG (długości w `sizes`).
 * W `project` obrazy zastąpiono znacznikami `@@img:N`; przy przywracaniu wracają jako `data:image/png;base64,…`,
 * a całość czyta zwykły `loadFromFigFile`.
 */

const MAGIC = Uint8Array.from([0x46, 0x47, 0x52, 0x43, 0x31]); // "FGRC1"
const IMG = /^@@img:(\d+)$/;

export interface RecoveryMeta {
  /** tytuł dokumentu */
  title: string;
  /** ścieżka oryginalnego pliku, jeśli dokument był zapisany */
  path: string | null;
  /** czas kopii (ms od 1970) */
  savedAt: number;
  width: number;
  height: number;
}
export interface RecoveryEntry extends RecoveryMeta {
  id: string;
  bytes: number;
}

export const recoverySupported = (): boolean => isTauri();

const u32 = (n: number): Uint8Array<ArrayBuffer> => {
  const b = new Uint8Array(new ArrayBuffer(4));
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
};

const canvasToPng = (c: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'));

/** Przerwa dla interfejsu między ciężkimi krokami (żeby kopia nie blokowała rysowania). */
const yieldToUi = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** Buduje kontener z migawki silnika: obrazy kodowane po jednym, kodowanie PNG robi przeglądarka poza głównym wątkiem. */
export async function buildContainer(engine: GraphicEngine): Promise<Blob> {
  const { project, images } = engine.snapshotForRecovery();
  const pngs: Blob[] = [];
  for (const make of images) {
    const canvas = make();
    pngs.push(await canvasToPng(canvas));
    canvas.width = canvas.height = 0; // zwalnia pamięć płótna od razu
    await yieldToUi();
  }
  const json = new Blob([JSON.stringify({ project, sizes: pngs.map((b) => b.size) })]);
  return new Blob([MAGIC, u32(json.size), json, ...pngs]);
}

const blobToDataUrl = (b: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

/** Odczytuje kontener i zwraca tekst pliku .ryc gotowy dla `loadFromFigFile`. */
export async function containerToProjectText(buf: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < MAGIC.length; i++) if (bytes[i] !== MAGIC[i]) throw new Error('To nie jest kopia zapasowa Figury');
  const jsonLen = new DataView(buf, MAGIC.length, 4).getUint32(0, true);
  const jsonStart = MAGIC.length + 4;
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(jsonStart, jsonStart + jsonLen))) as { project: any; sizes: number[] };
  const urls: string[] = [];
  let pos = jsonStart + jsonLen;
  for (const size of head.sizes) {
    if (pos + size > bytes.length) throw new Error('Kopia zapasowa jest ucięta');
    urls.push(await blobToDataUrl(new Blob([buf.slice(pos, pos + size)], { type: 'image/png' })));
    pos += size;
  }
  const walk = (v: any): any => {
    if (typeof v === 'string') {
      const m = IMG.exec(v);
      return m ? urls[Number(m[1])] ?? '' : v;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const o: any = {};
      for (const k of Object.keys(v)) o[k] = walk(v[k]);
      return o;
    }
    return v;
  };
  return JSON.stringify(walk(head.project));
}


export const recovery = {
  /** Zapisuje kopię dokumentu pod podanym identyfikatorem (nadpisuje poprzednią). */
  async write(id: string, meta: RecoveryMeta, container: Blob): Promise<void> {
    const idB = new Blob([id]);
    const metaB = new Blob([JSON.stringify(meta)]);
    const body = await new Blob([u32(idB.size), idB, u32(metaB.size), metaB, container]).arrayBuffer();
    await invokeRaw('recovery_write', body);
  },
  async list(): Promise<RecoveryEntry[]> {
    if (!recoverySupported()) return [];
    try {
      const l = (await invoke<RecoveryEntry[]>('recovery_list')) ?? [];
      return l.slice().sort((a, b) => a.savedAt - b.savedAt);
    } catch {
      return [];
    }
  },
  async read(id: string): Promise<ArrayBuffer> {
    return invoke<ArrayBuffer>('recovery_read', { id });
  },
  async remove(ids: string[]): Promise<void> {
    if (!recoverySupported() || !ids.length) return;
    try {
      await invoke('recovery_remove', { ids });
    } catch {
      /* brak kopii do usunięcia */
    }
  },
  async clear(): Promise<void> {
    if (!recoverySupported()) return;
    try {
      await invoke('recovery_clear');
    } catch {
      /* ignoruj */
    }
  },
};
