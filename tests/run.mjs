#!/usr/bin/env node
/**
 * Uruchamianie testów Figury.
 *   node tests/run.mjs                    wszystkie testy, przeglądarka ukryta
 *   node tests/run.mjs --headed           z widocznym oknem
 *   node tests/run.mjs --filter pędzel    tylko testy, w których nazwie (lub grupie) jest dany tekst
 *   node tests/run.mjs --suite 03         tylko pliki grupy zaczynające się od 03
 *   node tests/run.mjs --url http://127.0.0.1:3111/Figura/   adres już działającego programu
 *   node tests/run.mjs --cdp http://127.0.0.1:9222           podłączenie do działającego okna Tauri/WebView2 (patrz DOKUMENTACJA.md)
 *   --chrome <ścieżka>  własna przeglądarka Chromium/Chrome/Edge (albo zmienna FIGURA_CHROME)
 *   --bail  przerwij po pierwszym błędzie,  --keep  nie kasuj zrzutów z poprzednich uruchomień
 */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { App, Fail } from './lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const val = (n) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : null;
};

const PORT = 3111;
const url = val('url') || `http://127.0.0.1:${PORT}/Figura/`;
const outDir = path.join(here, 'out');
if (!flag('keep')) fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const C = process.stdout.isTTY ? { g: '\x1b[32m', r: '\x1b[31m', y: '\x1b[33m', d: '\x1b[2m', b: '\x1b[1m', x: '\x1b[0m' } : { g: '', r: '', y: '', d: '', b: '', x: '' };

async function reachable(u) {
  try {
    const r = await fetch(u);
    return r.ok;
  } catch {
    return false;
  }
}

let server = null;
async function ensureServer() {
  if (val('cdp') || (await reachable(url))) return;
  console.log(`${C.d}Uruchamiam serwer programu (vite) na porcie ${PORT}…${C.x}`);
  const root = path.resolve(here, '..');
  server = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], { cwd: root, stdio: 'ignore', shell: process.platform === 'win32' });
  for (let i = 0; i < 120; i++) {
    if (await reachable(url)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Serwer programu nie wystartował w 60 s');
}

const suiteFilter = val('suite');
const textFilter = (val('filter') || '').toLowerCase();
const files = fs.readdirSync(path.join(here, 'suites')).filter((f) => f.endsWith('.mjs')).sort().filter((f) => !suiteFilter || f.startsWith(suiteFilter));

const results = [];
let browser;
try {
  await ensureServer();
  browser = val('cdp') ? await chromium.connectOverCDP(val('cdp')) : await chromium.launch({ headless: !flag('headed'), executablePath: val('chrome') || process.env.FIGURA_CHROME || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const t0 = Date.now();
  outer: for (const f of files) {
    const mod = await import(pathToFileURL(path.join(here, 'suites', f)).href);
    const tests = mod.tests.filter((t) => !textFilter || `${mod.suite} ${t.name}`.toLowerCase().includes(textFilter));
    if (!tests.length) continue;
    console.log(`\n${C.b}${mod.suite}${C.x}`);
    for (const t of tests) {
      const start = Date.now();
      let app = null;
      let err = null;
      try {
        app = await App.open(browser, url);
        await Promise.race([
          t.run(app),
          new Promise((_, rej) => setTimeout(() => rej(new Fail('przekroczono limit czasu testu (60 s)')), 60000)),
        ]);
        app.assertNoErrors();
      } catch (e) {
        err = e;
        if (app) {
          const file = path.join(outDir, `${f.replace('.mjs', '')}-${t.name.replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 60)}.png`);
          await app.page.screenshot({ path: file }).catch(() => {});
        }
      }
      if (app) await app.close().catch(() => {});
      const ms = Date.now() - start;
      results.push({ suite: mod.suite, name: t.name, ok: !err, ms, msg: err ? String(err.message || err).split('\n')[0] : '' });
      if (err) console.log(`  ${C.r}✘${C.x} ${t.name} ${C.d}(${ms} ms)${C.x}\n      ${C.r}${results.at(-1).msg}${C.x}`);
      else console.log(`  ${C.g}✔${C.x} ${t.name} ${C.d}(${ms} ms)${C.x}`);
      if (err && flag('bail')) break outer;
    }
  }
  const bad = results.filter((r) => !r.ok);
  console.log(`\n${C.b}Podsumowanie:${C.x} ${results.length - bad.length} z ${results.length} testów przeszło, ${bad.length} nie przeszło (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  if (bad.length) {
    console.log(`${C.r}Nieudane:${C.x}`);
    for (const b of bad) console.log(`  - [${b.suite}] ${b.name}: ${b.msg}`);
    console.log(`${C.d}Zrzuty ekranu nieudanych testów: ${outDir}${C.x}`);
  }
  fs.writeFileSync(path.join(outDir, 'wyniki.json'), JSON.stringify(results, null, 2));
  process.exitCode = bad.length ? 1 : 0;
} catch (e) {
  console.error(`${C.r}Błąd uruchamiania testów:${C.x}`, e.message);
  process.exitCode = 2;
} finally {
  await browser?.close().catch(() => {});
  server?.kill();
}
