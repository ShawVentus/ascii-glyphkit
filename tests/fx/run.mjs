// FX presets in the browser: every preset of glyphkit/fx.js on the plinth test page (tests/fx/fx.html), frozen at a
// moment where it should read, compared with the empty stage (?fx=none).
//   node tests/fx/run.mjs                 all presets          node tests/fx/run.mjs fire smoke   some
// Checks per preset: no page errors; __audit clean (every mesh is glyphs); the frame differs from the empty stage
// in the middle of the screen (the effect is visible); glow presets add hot pixels (they bloom); presets that must
// not glow (smoke, dust, splatter, leaves, confetti, steam) add no blown-out pixels.
import { resolve } from 'node:path';
import { makeHarness, ROOT } from '../lib/harness.mjs';
import { fxCatalogue } from '../../glyphkit/fx.js';

const args = process.argv.slice(2), only = args.filter((a) => !a.startsWith('--'));
// the moment each preset reads best: bursts fire at t = 1.0, emitters have been running since t = 0
export const SHOT_T = {
  fire: 3, smoke: 1.8, sparks: 1.12, embers: 1.6, explosion: 1.15, dust: 1.12, splash: 1.18, fireflies: 3, leaves: 4,
  sparkle: 1.25, portal: 3, lightning: 1.05, zap: 1.04, heal: 1.4, shockwave: 1.12, splatter: 1.2, muzzle: 1.04,
  trail: 2.4, confetti: 1.6, steam: 3, poison: 3,
};
const CAT = fxCatalogue();
const names = Object.keys(CAT).filter((n) => !only.length || only.includes(n));
const H = await makeHarness({ outDir: resolve(ROOT, 'tests/fx/out') });
const { check, errors } = H;
const PAGE = 'tests/fx/fx.html', Q = (n, t) => `fx=${n}&t=${t}`;

// per-pixel compare against the baseline, middle region only (the effect is centred on the plinth)
async function diff(png, base) {
  return H.browser.contexts()[0].pages()[0].evaluate(async ([a, b]) => {
    const load = async (s) => { const im = new Image(); im.src = 'data:image/png;base64,' + s; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(0, 0, c.width, c.height); };
    const A = await load(a), B = await load(b), W = A.width, Hh = A.height;
    let changed = 0, hot = 0, hot0 = 0, blown = 0, blown0 = 0, n = 0;
    for (let y = Math.floor(Hh * 0.05); y < Hh * 0.9; y++) for (let x = Math.floor(W * 0.12); x < W * 0.88; x++) {
      const i = (y * W + x) * 4, d = A.data, e = B.data; n++;
      if (Math.abs(d[i] - e[i]) + Math.abs(d[i + 1] - e[i + 1]) + Math.abs(d[i + 2] - e[i + 2]) > 60) changed++;
      if (Math.max(d[i], d[i + 1], d[i + 2]) >= 250) hot++; if (Math.max(e[i], e[i + 1], e[i + 2]) >= 250) hot0++;
      if (Math.min(d[i], d[i + 1], d[i + 2]) >= 250) blown++; if (Math.min(e[i], e[i + 1], e[i + 2]) >= 250) blown0++;
    }
    return { changed: changed / n, hot: hot - hot0, blown: blown - blown0 };
  }, [png.toString('base64'), base.toString('base64')]);
}

const base = await H.shot('none', PAGE, Q('none', 2));
for (const n of names) {
  const t = SHOT_T[n] ?? 2;
  const r = await H.shot(n, PAGE, Q(n, t));
  const p = await H.open(`${n}-audit`, PAGE, Q(n, t)); const audit = await p.evaluate(() => window.__audit()); await p.close();
  const d = await diff(r.png, base.png);
  const errs = errors.filter((e) => e.startsWith(n + ':') || e.startsWith(n + '-audit:'));
  check(`${n}: renders without errors, audit clean`, 'a preset threw, or added a non-glyph mesh', errs.length === 0 && audit.length === 0, `errors ${errs.length}, audit ${audit.length}, alive ${r.dbg?.alive}`);
  check(`${n}: visible against the empty stage`, 'the effect is too small / dark / off-screen to read', d.changed > 0.0015 && r.dbg?.alive > 0, `changed ${(d.changed * 100).toFixed(2)}% of centre`);
  if (CAT[n].glow) check(`${n}: glows (adds hot pixels)`, 'a glow preset with colours <= 1 never blooms', d.hot >= 25, `+${d.hot} hot px`);
  else check(`${n}: does not blow out`, 'a matte preset (smoke, dust, ink...) with colours > 1 blooms like fire', d.blown <= 15, `+${d.blown} blown px`);
}
const failed = H.report('fx presets');
if (errors.length) console.log('page errors:', errors);
await H.close();
process.exit(failed ? 1 : 0);
