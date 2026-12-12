// Shared browser harness: start the dev server, launch headless Chrome (SwiftShader WebGL), open a page at a
// frozen time, screenshot, read debug state, measure pixels. Used by the contract tests, case tests and tools.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { fingerprintIn } from './fingerprint.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
export const CHROME_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export async function startServer() {
  const port = 5290 + Math.floor(Math.random() * 200);
  const server = spawn(process.execPath, [resolve(ROOT, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: ROOT, stdio: 'ignore' });
  let dead = false; server.on('exit', () => { dead = true; });
  process.on('exit', () => server.kill());
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60 && !dead; i++) { try { if ((await fetch(base + '/')).ok) return { base, stop: () => server.kill() }; } catch { /* not up */ } await new Promise((r) => setTimeout(r, 500)); }
  throw new Error(`dev server did not start on port ${port}`);
}

export async function makeHarness({ outDir, prefix = '' } = {}) {
  const { base, stop } = await startServer();
  const browser = await chromium.launch({ executablePath: CHROME, args: CHROME_ARGS });
  const statPage = await browser.newPage();
  const errors = [];
  if (outDir) mkdirSync(outDir, { recursive: true });
  const stats = (png) => statPage.evaluate(fingerprintIn, png.toString('base64'));
  async function open(name, path, query = '', { w = 900, h = 600 } = {}) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
    await page.goto(`${base}/${path}?${prefix}${query}`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 });
    return page;
  }
  async function shot(name, path, query, size) {
    const page = await open(name, path, query, size);
    await page.waitForTimeout(150);
    const png = await page.screenshot();
    if (outDir) writeFileSync(resolve(outDir, `${name}.png`), png);
    const dbg = await page.evaluate(() => (window.__dbg ? window.__dbg() : null));
    await page.close();
    return { s: await stats(png), dbg, png };
  }
  const results = [];
  const check = (name, pitfall, ok, detail) => { results.push({ name, pitfall, ok: !!ok, detail }); };
  function report(title) {
    const w = Math.max(...results.map((r) => r.name.length));
    for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name.padEnd(w)}  ${r.detail}${r.ok ? '' : `\n      pitfall: ${r.pitfall}`}`);
    if (outDir) writeFileSync(resolve(outDir, 'report.json'), JSON.stringify({ title, results }, null, 2));
    const failed = results.filter((r) => !r.ok).length;
    console.log(`\n[${title}] ${results.length - failed}/${results.length} checks passed.${outDir ? ` Shots: ${outDir.replace(ROOT + '/', '')}/` : ''}`);
    return failed;
  }
  async function close() { await browser.close(); stop(); }
  return { base, browser, open, shot, stats, errors, results, check, report, close };
}
