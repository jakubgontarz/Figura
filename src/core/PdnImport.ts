/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SKBlendMode } from './types.ts';

/**
 * Import plików Paint.NET (.pdn). Format nie ma publicznej specyfikacji; poniższy opis wynika z analizy plików
 * (zgodnie z tym, co robi też biblioteka pypdn):
 *  1. `PDN3` + 3 bajty (little endian) długości nagłówka XML + XML `<pdnImage width height layers ...>` (zawiera miniaturkę PNG),
 *  2. dwa bajty (`00 01`), a potem strumień .NET `BinaryFormatter` (protokół NRBF, MS-NRBF) z drzewem obiektów
 *     `PaintDotNet.Document` → `LayerList` → `BitmapLayer` (właściwości warstwy: nazwa, widoczność, krycie 0..255,
 *     tryb mieszania; powierzchnia o wymiarach warstwy i `MemoryBlock` z długością danych),
 *  3. po znaczniku końca strumienia (`MessageEnd`, 0x0B) dane pikseli każdego `MemoryBlock` (w kolejności ich wystąpienia):
 *     bajt formatu (0 = gzip), rozmiar kawałka (u32 big endian, zwykle 262144) i kawałki: numer (u32 BE), długość (u32 BE),
 *     dane gzip. Piksele to BGRA, wiersz po wierszu (od góry).
 * Funkcje poniżej czytają tylko to, czego potrzebujemy; nieznane klasy i pola są pomijane.
 */

export interface PdnLayer {
  name: string;
  visible: boolean;
  /** 0..1 */
  opacity: number;
  /** nazwa trybu mieszania z Paint.NET, np. "Normal", "Multiply" */
  blendName: string;
  isBackground: boolean;
  width: number;
  height: number;
  /** piksele RGBA, kolor niezależny od alfy (nieprzemnożony) */
  rgba: Uint8ClampedArray;
}
export interface PdnDocument {
  width: number;
  height: number;
  layers: PdnLayer[];
}

// ---------------------------------------------------------------------------------------------
// Czytnik NRBF (tylko to, co zapisuje BinaryFormatter dla klas, tablic i napisów)
// ---------------------------------------------------------------------------------------------

class Ref {
  constructor(public id: number) {}
}
class NullRun {
  constructor(public n: number) {}
}
interface Obj {
  id: number;
  cls: string;
  members: string[];
  types: { bt: number; prim?: number }[];
  m: Record<string, any>;
  /** miejsce w strumieniu: kolejność pojawiania się */
  order: number;
}
interface ClassInfo {
  cls: string;
  members: string[];
  types: { bt: number; prim?: number }[];
}

class NrbfReader {
  p: number;
  readonly dv: DataView;
  readonly objects = new Map<number, any>();
  readonly classes = new Map<number, ClassInfo>();
  rootId = 0;
  seq = 0;
  constructor(readonly b: Uint8Array, start: number) {
    this.p = start;
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  u8(): number {
    return this.b[this.p++];
  }
  i32(): number {
    const v = this.dv.getInt32(this.p, true);
    this.p += 4;
    return v;
  }
  str(): string {
    let len = 0;
    for (let shift = 0; ; shift += 7) {
      const x = this.u8();
      len |= (x & 0x7f) << shift;
      if (!(x & 0x80)) break;
    }
    const s = new TextDecoder().decode(this.b.subarray(this.p, this.p + len));
    this.p += len;
    return s;
  }
  prim(t: number): any {
    const dv = this.dv;
    switch (t) {
      case 1:
        return this.u8() !== 0;
      case 2:
        return this.u8();
      case 10:
        return (this.u8() << 24) >> 24;
      case 3: {
        // znak UTF-8 (1..4 bajty)
        const first = this.b[this.p];
        const n = first < 0x80 ? 1 : first < 0xe0 ? 2 : first < 0xf0 ? 3 : 4;
        const s = new TextDecoder().decode(this.b.subarray(this.p, this.p + n));
        this.p += n;
        return s;
      }
      case 5:
        return this.str();
      case 6: {
        const v = dv.getFloat64(this.p, true);
        this.p += 8;
        return v;
      }
      case 7: {
        const v = dv.getInt16(this.p, true);
        this.p += 2;
        return v;
      }
      case 14: {
        const v = dv.getUint16(this.p, true);
        this.p += 2;
        return v;
      }
      case 8:
        return this.i32();
      case 15: {
        const v = dv.getUint32(this.p, true);
        this.p += 4;
        return v;
      }
      case 9:
      case 12:
      case 13: {
        const v = Number(dv.getBigInt64(this.p, true));
        this.p += 8;
        return v;
      }
      case 16: {
        const v = Number(dv.getBigUint64(this.p, true));
        this.p += 8;
        return v;
      }
      case 11: {
        const v = dv.getFloat32(this.p, true);
        this.p += 4;
        return v;
      }
      case 17:
        return null;
      case 18:
        return this.str();
      default:
        throw new Error(`NRBF: nieznany typ prosty ${t}`);
    }
  }

  private classInfo(): { objectId: number; info: ClassInfo } {
    const objectId = this.i32();
    const cls = this.str();
    const n = this.i32();
    const members: string[] = [];
    for (let i = 0; i < n; i++) members.push(this.str());
    return { objectId, info: { cls, members, types: [] } };
  }
  private memberTypes(info: ClassInfo): void {
    const bts: number[] = [];
    for (let i = 0; i < info.members.length; i++) bts.push(this.u8());
    for (const bt of bts) {
      const t: { bt: number; prim?: number } = { bt };
      if (bt === 0 || bt === 7) t.prim = this.u8();
      else if (bt === 3) this.str();
      else if (bt === 4) {
        this.str();
        this.i32();
      }
      info.types.push(t);
    }
  }
  private readMembers(info: ClassInfo, obj: Obj): void {
    const n = info.members.length;
    for (let i = 0; i < n; ) {
      const t = info.types[i];
      if (t.bt === 0) {
        obj.m[info.members[i]] = this.prim(t.prim!);
        i++;
        continue;
      }
      const v = this.record();
      if (v instanceof NullRun) {
        for (let k = 0; k < v.n && i < n; k++, i++) obj.m[info.members[i]] = null;
      } else {
        obj.m[info.members[i]] = v;
        i++;
      }
    }
  }
  private makeObj(id: number, info: ClassInfo): Obj {
    const o: Obj = { id, cls: info.cls, members: info.members, types: info.types, m: {}, order: this.seq++ };
    this.objects.set(id, o);
    return o;
  }

  /** Czyta jeden rekord. Zwraca wartość (obiekt, napis, liczba, Ref, null), `NullRun` albo `undefined` po MessageEnd. */
  record(): any {
    const type = this.u8();
    switch (type) {
      case 0: {
        this.rootId = this.i32();
        this.i32();
        this.i32();
        this.i32();
        return this.record();
      }
      case 12:
        this.i32();
        this.str();
        return this.record();
      case 1: {
        const id = this.i32();
        const metaId = this.i32();
        const info = this.classes.get(metaId);
        if (!info) throw new Error('NRBF: brak metadanych klasy');
        const o = this.makeObj(id, info);
        this.readMembers(info, o);
        return o;
      }
      case 4:
      case 5: {
        const { objectId, info } = this.classInfo();
        this.memberTypes(info);
        if (type === 5) this.i32();
        this.classes.set(objectId, info);
        const o = this.makeObj(objectId, info);
        this.readMembers(info, o);
        return o;
      }
      case 6: {
        const id = this.i32();
        const s = this.str();
        this.objects.set(id, s);
        return s;
      }
      case 8: {
        const t = this.u8();
        return this.prim(t);
      }
      case 9:
        return new Ref(this.i32());
      case 10:
        return null;
      case 13:
        return new NullRun(this.u8());
      case 14:
        return new NullRun(this.i32());
      case 15: {
        const id = this.i32();
        const len = this.i32();
        const t = this.u8();
        const arr: any[] = [];
        for (let i = 0; i < len; i++) arr.push(this.prim(t));
        this.objects.set(id, arr);
        return arr;
      }
      case 16:
      case 17: {
        const id = this.i32();
        const len = this.i32();
        const arr: any[] = [];
        this.objects.set(id, arr);
        while (arr.length < len) {
          const v = this.record();
          if (v instanceof NullRun) for (let k = 0; k < v.n; k++) arr.push(null);
          else arr.push(v);
        }
        return arr;
      }
      case 7: {
        const id = this.i32();
        const arrayType = this.u8();
        const rank = this.i32();
        let total = 1;
        for (let i = 0; i < rank; i++) total *= this.i32();
        if (arrayType >= 3) for (let i = 0; i < rank; i++) this.i32();
        const bt = this.u8();
        let prim: number | undefined;
        if (bt === 0 || bt === 7) prim = this.u8();
        else if (bt === 3) this.str();
        else if (bt === 4) {
          this.str();
          this.i32();
        }
        const arr: any[] = [];
        this.objects.set(id, arr);
        while (arr.length < total) {
          if (bt === 0) arr.push(this.prim(prim!));
          else {
            const v = this.record();
            if (v instanceof NullRun) for (let k = 0; k < v.n; k++) arr.push(null);
            else arr.push(v);
          }
        }
        return arr;
      }
      case 11:
        return undefined;
      default:
        throw new Error(`NRBF: nieobsługiwany rekord ${type}`);
    }
  }

  /** Czyta cały strumień aż do MessageEnd. */
  readAll(): void {
    for (;;) {
      const startsAt = this.p;
      const t = this.b[startsAt];
      if (t === 11) {
        this.p++;
        return;
      }
      this.record();
    }
  }
  deref(v: any): any {
    return v instanceof Ref ? this.objects.get(v.id) : v;
  }
}

/** Pole klasy po nazwie; klasy bazowe zapisują pola z prefiksem (`Layer+width`), więc dopasowujemy też końcówkę. */
function field(o: Obj | undefined, name: string): any {
  if (!o || typeof o !== 'object') return undefined;
  if (name in o.m) return o.m[name];
  for (const k of Object.keys(o.m)) if (k.endsWith('+' + name)) return o.m[k];
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// Dane pikseli i pomocnicze
// ---------------------------------------------------------------------------------------------

async function gunzip(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const ENUM_NAMES = ['Normal', 'Multiply', 'Additive', 'ColorBurn', 'ColorDodge', 'Reflect', 'Glow', 'Overlay', 'Difference', 'Negation', 'Lighten', 'Darken', 'Screen', 'Xor', 'HardLight', 'SoftLight', 'Color', 'Luminosity', 'Hue', 'Saturation'];

/** Nazwa trybu z nazwy klasy `UserBlendOps+MultiplyBlendOp` (pewniejsza niż liczba) albo z numeru wyliczenia. */
function blendName(opCls: string | undefined, enumValue: number | undefined): string {
  const m = opCls ? /UserBlendOps\+(\w+)BlendOp$/.exec(opCls) : null;
  if (m) return m[1];
  if (typeof enumValue === 'number' && ENUM_NAMES[enumValue]) return ENUM_NAMES[enumValue];
  return 'Normal';
}

/** Odpowiedniki trybów mieszania Paint.NET w Figurze; brak wpisu = nieobsługiwany (warstwa dostaje tryb normalny); Additive, Reflect, Glow, Negation i Xor mapowane są na najbliższe. */
export const PDN_BLEND_TO_FIGURA: Record<string, SKBlendMode> = {
  Normal: 'SrcOver',
  Multiply: 'Multiply',
  ColorBurn: 'ColorBurn',
  ColorDodge: 'ColorDodge',
  Overlay: 'Overlay',
  Difference: 'Difference',
  Lighten: 'Lighten',
  Darken: 'Darken',
  Screen: 'Screen',
  HardLight: 'HardLight',
  SoftLight: 'SoftLight',
  Hue: 'Hue',
  Saturation: 'Saturation',
  Color: 'Color',
  Luminosity: 'Luminosity',
  // bez dokładnego odpowiednika - najbliższy tryb Figury
  Additive: 'Screen',
  Reflect: 'ColorDodge',
  Glow: 'ColorDodge',
  Negation: 'Exclusion',
  Xor: 'Difference',
};

/**
 * Wczytuje plik .pdn. Wyjątek z czytelnym komunikatem, gdy plik nie jest obsługiwany.
 */
export async function parsePdn(data: Uint8Array): Promise<PdnDocument> {
  if (data.length < 16 || data[0] !== 0x50 || data[1] !== 0x44 || data[2] !== 0x4e || data[3] !== 0x33) throw new Error('To nie jest plik Paint.NET (brak nagłówka PDN3)');
  const xmlLen = data[4] | (data[5] << 8) | (data[6] << 16);
  const nrbfStart = 7 + xmlLen + 2;
  const rd = new NrbfReader(data, nrbfStart);
  try {
    rd.readAll();
  } catch (e: any) {
    throw new Error(`Nie udało się odczytać struktury pliku .pdn (${e?.message ?? e})`);
  }
  const dataStart = rd.p;
  const doc = rd.objects.get(rd.rootId) as Obj | undefined;
  if (!doc || typeof doc !== 'object') throw new Error('Plik .pdn nie zawiera dokumentu');
  const width = Number(field(doc, 'width'));
  const height = Number(field(doc, 'height'));
  const list = rd.deref(field(doc, 'layers')) as Obj | undefined;
  const itemsRaw = rd.deref(field(list, '_items')) as any[] | undefined;
  const size = Number(field(list, '_size') ?? itemsRaw?.length ?? 0);
  if (!itemsRaw || !width || !height) throw new Error('Plik .pdn ma nieobsługiwaną budowę');
  const layerObjs = itemsRaw.slice(0, size).map((x) => rd.deref(x) as Obj).filter(Boolean);

  // bloki pikseli (MemoryBlock) w kolejności występowania w strumieniu
  const blocks: { obj: Obj; length: number }[] = [];
  for (const v of rd.objects.values()) {
    if (v && typeof v === 'object' && !Array.isArray(v) && (v as Obj).cls?.endsWith('MemoryBlock')) blocks.push({ obj: v as Obj, length: Number(field(v as Obj, 'length64')) });
  }
  blocks.sort((a, b) => a.obj.order - b.obj.order);
  const pixels = new Map<Obj, Uint8Array>();
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let pos = dataStart;
  for (const blk of blocks) {
    if (!field(blk.obj, 'deferred')) throw new Error('Ta wersja pliku .pdn zapisuje piksele w nieobsługiwany sposób');
    const format = data[pos++];
    if (format !== 0) throw new Error(`Nieobsługiwany format danych pikseli (${format})`);
    const chunkSize = view.getUint32(pos, false);
    pos += 4;
    const out = new Uint8Array(blk.length);
    const count = Math.ceil(blk.length / chunkSize);
    for (let i = 0; i < count; i++) {
      const index = view.getUint32(pos, false);
      const clen = view.getUint32(pos + 4, false);
      pos += 8;
      if (pos + clen > data.length) throw new Error('Plik .pdn jest ucięty');
      const raw = await gunzip(data.subarray(pos, pos + clen));
      pos += clen;
      out.set(raw.subarray(0, Math.min(raw.length, blk.length - index * chunkSize)), index * chunkSize);
    }
    pixels.set(blk.obj, out);
  }

  const layers: PdnLayer[] = [];
  for (const lo of layerObjs) {
    const props = rd.deref(field(lo, 'properties')) as Obj | undefined; // LayerProperties (nazwa, widoczność, krycie, tryb)
    const surface = rd.deref(field(lo, 'surface')) as Obj | undefined;
    const lw = Number(field(surface, 'width') ?? field(lo, 'width') ?? width);
    const lh = Number(field(surface, 'height') ?? field(lo, 'height') ?? height);
    const block = rd.deref(field(surface, 'scan0')) as Obj | undefined;
    const raw = block ? pixels.get(block) : undefined;
    if (!raw || raw.length < lw * lh * 4) throw new Error('Brak danych pikseli jednej z warstw');
    // pole `properties` w BitmapLayer to BitmapLayerProperties (z `blendOp`); LayerProperties jest w polu bazowym
    const bitmapProps = props;
    const baseProps = rd.deref(lo.m['Layer+properties']) as Obj | undefined;
    const lp = baseProps ?? bitmapProps;
    const op = rd.deref(field(bitmapProps, 'blendOp')) as Obj | undefined;
    const modeObj = rd.deref(field(lp, 'blendMode')) as Obj | undefined;
    const rgba = new Uint8ClampedArray(lw * lh * 4);
    for (let i = 0; i < lw * lh; i++) {
      const s = i * 4;
      rgba[s] = raw[s + 2];
      rgba[s + 1] = raw[s + 1];
      rgba[s + 2] = raw[s];
      rgba[s + 3] = raw[s + 3];
    }
    layers.push({
      name: String(field(lp, 'name') ?? `Warstwa ${layers.length + 1}`),
      visible: field(lp, 'visible') !== false,
      opacity: Math.max(0, Math.min(1, Number(field(lp, 'opacity') ?? 255) / 255)),
      blendName: blendName(op?.cls, typeof modeObj === 'object' ? Number(modeObj?.m?.['value__']) : (modeObj as any)),
      isBackground: field(lp, 'isBackground') === true,
      width: lw,
      height: lh,
      rgba,
    });
  }
  if (!layers.length) throw new Error('Plik .pdn nie zawiera warstw');
  return { width, height, layers };
}

/**
 * Zamienia wczytany dokument na tekst projektu .ryc (ten sam format, który czyta `loadFromFigFile`).
 * Zwraca też nazwy warstw, których tryb mieszania nie ma odpowiednika w Figurze (dostały tryb Normalny).
 */
export function pdnToProjectJson(doc: PdnDocument, title: string): { json: string; unsupported: string[] } {
  const unsupported: string[] = [];
  const layers = doc.layers.map((l, i) => {
    const canvas = document.createElement('canvas');
    canvas.width = doc.width;
    canvas.height = doc.height;
    const ctx = canvas.getContext('2d')!;
    // warstwy Paint.NET mają rozmiar dokumentu; ewentualną inną wielkość kładziemy w lewym górnym rogu
    ctx.putImageData(new ImageData(l.rgba as Uint8ClampedArray<ArrayBuffer>, l.width, l.height), 0, 0);
    const mode = PDN_BLEND_TO_FIGURA[l.blendName];
    if (!mode) unsupported.push(`${l.name} (${l.blendName})`);
    return {
      id: `layer_pdn_${i}`,
      name: l.name,
      visible: l.visible,
      opacity: l.opacity,
      blendMode: mode ?? 'SrcOver',
      dataUrl: canvas.toDataURL('image/png'),
    };
  });
  const json = JSON.stringify({
    format: 'FIGURA_PROJECT',
    version: '1.0',
    title: `${title}.ryc`,
    width: doc.width,
    height: doc.height,
    activeLayerIndex: layers.length - 1,
    layers,
  });
  return { json, unsupported };
}
