// Opens every dist-single/<case>.html straight from disk (file://, no server): must render with no errors,
// make no network requests (everything inlined, incl. the font) and use the embedded font.
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
const dir = new URL('../dist-single/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.html'));
if (!files.length) { console.error('no dist-single/*.html: run npm run build:single first'); process.exit(2); }
mkdirSync(new URL('../tests/contract/out/', import.meta.url), { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
for (const f of files) {
  const p = await b.newPage({ viewport: { width: 900, height: 600 } });
  const errs = [], net = [];
  p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('request', (r) => { const u = r.url(); if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) net.push(u); });
  await p.goto(new URL(f, dir).href + '?t=2');
  let font = false;
  try { await p.waitForFunction(() => window.__ready === true, null, { timeout: 120000 }); font = await p.evaluate(() => window.__fontOk()); } catch (e) { errs.push('not ready: ' + e.message.split('\n')[0]); }
  await p.screenshot({ path: new URL(`../tests/contract/out/single-${f.replace('.html', '')}.png`, import.meta.url).pathname });
  const ok = !errs.length && !net.length && font;
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${f}: ${errs.length ? 'errors: ' + errs.join(' | ') : 'no errors'}; ${net.length ? 'network: ' + net.join(', ') : 'no network'}; font ${font ? 'embedded' : 'MISSING'}`);
  await p.close();
}
await b.close();
process.exit(bad ? 1 : 0);
