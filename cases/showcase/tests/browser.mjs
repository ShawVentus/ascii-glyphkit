// 预设展示台 tests: the showcase's own behaviour. (Renderer rules are checked for every case by tests/contract;
// each preset's look on its own is checked by test:contract covers|weather and test:fx.) One check per pitfall.
//   node cases/showcase/tests/browser.mjs
import { resolve } from 'node:path';
import { makeHarness, ROOT } from '../../../tests/lib/harness.mjs';
import { COVER_PRESETS, WEATHER_PRESETS } from '../../../glyphkit/presets.js';
import { fxCatalogue } from '../../../glyphkit/fx.js';

const PAGE = 'cases/showcase/index.html';
const H = await makeHarness({ outDir: resolve(ROOT, 'cases/showcase/tests/out') });
const { check } = H;
const pct = (v) => (v * 100).toFixed(2) + '%';
const state = async (name, q) => { const p = await H.open(name, PAGE, q); const d = await p.evaluate(() => window.__dbg()); await p.close(); return d; };

// ---- URL = state (shareable, reproducible) ----
const u = await state('url', 'cover=sand&weather=rain&fx=sparks&t=0.5');
check('query selects the presets', 'pickers ignore ?cover/?weather/?fx: a screenshot URL does not reproduce what you saw', u.cover === 'sand' && u.weather === 'rain' && u.fx === 'sparks' && u.coverLayers === 1 && u.weatherLayers === 1, JSON.stringify(u));
const none = await state('none', 'cover=none&weather=none&fx=none&t=0.5');
check('"none" builds nothing', 'none still builds a cover / weather layer (costs 10^4..10^5 glyphs for nothing)', none.coverLayers === 0 && none.weatherLayers === 0 && none.alive === 0, JSON.stringify(none));
const bad = await H.browser.newPage(); const errs = []; bad.on('pageerror', (e) => errs.push(String(e)));
await bad.goto((await (async () => { const p = await H.open('base', PAGE, 't=0.1'); const b = new URL(p.url()); await p.close(); return b.origin; })()) + '/' + PAGE + '?cover=lava&t=0.1');
await bad.waitForTimeout(1500); await bad.close();
check('unknown preset name fails loudly', 'a typo silently shows the default and the screenshot lies', errs.some((e) => /unknown cover lava/.test(e)), errs[0] || 'no error');

// ---- bursts and emitters ----
const b0 = await state('burst-before', 'fx=sparks&t=0.95'), b1 = await state('burst-after', 'fx=sparks&t=1.1');
check('bursts fire on schedule in frozen frames', 'frozen frames never fire a burst: burst presets cannot be screenshotted', b0.bursts === 0 && b0.alive === 0 && b1.bursts === 1 && b1.alive > 0, `t=0.95: ${b0.bursts} bursts / ${b0.alive} alive; t=1.1: ${b1.bursts} / ${b1.alive}`);
const dead = [];
for (const name of Object.keys(fxCatalogue())) {
  const d = await state(`fx-${name}`, `cover=none&weather=none&fx=${name}&t=1.05`);
  if (!(d.alive > 0)) dead.push(name);
}
check('every fx preset emits on the stage', 'a preset placed where it cannot spawn (splash off the water, emitter never updated) shows nothing', dead.length === 0, dead.length ? `nothing alive: ${dead.join(', ')}` : `${Object.keys(fxCatalogue()).length} presets alive at t=1.05 (bursts fire at 1.0)`);

// ---- live use: switching, clicking, orbit ----
const p = await H.open('live', PAGE, 'cover=none&weather=none&fx=fire', { w: 1000, h: 650 });
const e0 = H.errors.length;
for (const n of Object.keys(COVER_PRESETS)) await p.evaluate((v) => window.__choose('cover', v), n);
for (const n of Object.keys(WEATHER_PRESETS)) await p.evaluate((v) => window.__choose('weather', v), n);
for (const n of Object.keys(fxCatalogue())) await p.evaluate((v) => window.__choose('fx', v), n);
await p.evaluate(() => { window.__choose('cover', 'grass'); window.__choose('cover', 'snow'); window.__choose('cover', 'grass'); });
await p.waitForTimeout(400);
const L = await p.evaluate(() => ({ ...window.__dbg(), url: location.search }));
check('every preset can be picked live', 'switching presets throws (a preset that only works at load time)', H.errors.length === e0, H.errors.slice(e0).join(' | ') || `${Object.keys(COVER_PRESETS).length} covers, ${Object.keys(WEATHER_PRESETS).length} weathers, ${Object.keys(fxCatalogue()).length} fx`);
check('covers are built once and reused', 'every pick builds a new 10^4..10^5-glyph layer: memory and draw calls grow with each click', L.coverLayers === Object.keys(COVER_PRESETS).length && L.weatherLayers === Object.keys(WEATHER_PRESETS).length, `${L.coverLayers} cover layers, ${L.weatherLayers} weather layers after picking each (and grass twice)`);
check('the URL follows the pickers', 'the address bar keeps the load-time presets: sharing the link shows something else', /cover=grass/.test(L.url) && /fx=poison/.test(L.url), L.url);
// one visible cover at a time: pick snow, screenshot; pick none, screenshot; the snow frame must differ a lot
await p.evaluate(() => { window.__choose('weather', 'none'); window.__choose('fx', 'none'); window.__choose('cover', 'snow'); });
await p.waitForTimeout(300); const sSnow = await H.stats(await p.screenshot());
await p.evaluate(() => window.__choose('cover', 'none'));
await p.waitForTimeout(300); const sNone = await H.stats(await p.screenshot());
check('picking "none" hides the previous cover', 'the old layer stays visible under the new pick: covers pile up', sSnow.lit > sNone.lit * 1.5, `lit ${pct(sSnow.lit)} with snow, ${pct(sNone.lit)} after none`);
// click (no drag) on a burst preset fires; Space toggles an emitter; drag orbits and does not fire
await p.evaluate(() => window.__choose('fx', 'sparkle'));
await p.keyboard.press('KeyA');   // auto-fire off, so only the click counts
const A = await p.evaluate(() => window.__dbg().auto);
const k0 = (await p.evaluate(() => window.__dbg())).bursts;
await p.mouse.click(300, 400); await p.waitForTimeout(250);
const k1 = (await p.evaluate(() => window.__dbg())).bursts;
await p.mouse.move(300, 400); await p.mouse.down(); await p.mouse.move(450, 410, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(250);
const k2 = await p.evaluate(() => window.__dbg());
check('click fires, drag orbits without firing', 'the orbit drag also fires a burst on release (or a click does nothing)', A === false && k1 === k0 + 1 && k2.bursts === k1 && Math.abs(k2.yaw - L.yaw) > 0.5, `auto ${A}; bursts ${k0} -> ${k1} after click, ${k2.bursts} after drag; yaw ${L.yaw} -> ${k2.yaw}`);
await p.evaluate(() => window.__choose('fx', 'fire'));
await p.keyboard.press('Space'); await p.waitForTimeout(150);
const off = await p.evaluate(() => window.__dbg());
check('Space toggles an emitter', 'emitters cannot be stopped (or Space fires nothing)', off.kind === 'emitter' && off.emitterOn === false, `fire emitter on=${off.emitterOn}`);
await p.close();

const failed = H.report('showcase');
await H.close();
process.exit(failed ? 1 : 0);
