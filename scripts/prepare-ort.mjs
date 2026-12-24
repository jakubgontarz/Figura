// Kopiuje pliki środowiska ONNX Runtime Web z node_modules do public/ort/
// oraz usuwa z node_modules/onnxruntime-web/dist zbędne warianty, aby oszczędzać miejsce na dysku.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'node_modules', 'onnxruntime-web', 'dist');
const dst = path.join(root, 'public', 'ort');

const FILES = [
  'ort.webgpu.min.mjs',
  'ort-wasm-simd-threaded.asyncify.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
];

if (!fs.existsSync(src)) {
  console.warn('[prepare-ort] Brak node_modules/onnxruntime-web (uruchom npm install). Narzędzie Zaznaczenie AI nie będzie działać.');
  process.exit(0);
}

// 1. Odśwież public/ort/
fs.rmSync(dst, { recursive: true, force: true });
fs.mkdirSync(dst, { recursive: true });

let total = 0;
for (const f of FILES) {
  const from = path.join(src, f);
  if (!fs.existsSync(from)) {
    console.warn(`[prepare-ort] Brak pliku ${f} w ${src}: sprawdź nazwy plików dla zainstalowanej wersji onnxruntime-web.`);
    continue;
  }
  fs.copyFileSync(from, path.join(dst, f));
  total += fs.statSync(from).size;
}
console.log(`[prepare-ort] Skopiowano ${(total / 1048576).toFixed(1)} MB do public/ort/`);

// 2. Usuń niepotrzebne pliki binarne/skrypty z node_modules/onnxruntime-web/dist
// (zostawiamy tylko pliki z FILES oraz definicje typów .d.ts dla TypeScripta)
let freed = 0;
for (const entry of fs.readdirSync(src)) {
  if (FILES.includes(entry) || entry.endsWith('.d.ts')) continue;
  const fullPath = path.join(src, entry);
  const stat = fs.statSync(fullPath);
  if (stat.isFile()) {
    freed += stat.size;
    fs.rmSync(fullPath, { force: true });
  }
}
if (freed > 0) {
  console.log(`[prepare-ort] Oczyszczono ${(freed / 1048576).toFixed(1)} MB zbędnych plików z node_modules`);
}
