// Renderer contract: the rules that make the look, checked (1) on the glyphkit test card, independent of any game,
// and (2) on EVERY case in cases/*/case.json — so a new game of any genre is held to the same rules automatically.
//   npm run test:contract            all            npm run test:contract -- card     only the test card
//   npm run test:contract -- corridor               one case          --write-ref     rewrite per-case style refs
//   npm run test:contract -- covers | weather       every ground-cover / weather preset on the test card
import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { makeHarness, ROOT } from '../lib/harness.mjs';
import { compareFingerprint, styleFamily } from '../lib/fingerprint.mjs';
import { COVER_PRESETS, WEATHER_PRESETS } from '../../glyphkit/presets.js';

const args = process.argv.slice(2), WRITE_REF = args.includes('--write-ref'), only = args.filter((a) => !a.startsWith('--'));
const CASES = readdirSync(resolve(ROOT, 'cases')).filter((d) => existsSync(resolve(ROOT, 'cases', d, 'case.json')))
  .map((d) => ({ id: d, ...JSON.parse(readFileSync(resolve(ROOT, 'cases', d, 'case.json'), 'utf8')) }));
const H = await makeHarness({ outDir: resolve(ROOT, 'tests/contract/out') });
const { check, errors } = H;
const pct = (v) => (v * 100).toFixed(2) + '%';
const CARD = 'tests/contract/card.html';
const want = (id) => !only.length || only.includes(id);

// bounding boxes of lit pixels, split into left/right halves of the frame
async function boxes(png) {
  return H.browser.contexts()[0].pages()[0].evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
    const bb = [[1e9, 1e9, -1, -1], [1e9, 1e9, -1, -1]];
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const i = (y * c.width + x) * 4; if (d[i] + d[i + 1] + d[i + 2] < 120) continue;
      const b = bb[x < c.width / 2 ? 0 : 1]; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
    }
    return bb.map(([x0, y0, x1, y1]) => (x1 < 0 ? null : { w: x1 - x0 + 1, h: y1 - y0 + 1 }));
  }, png.toString('base64'));
}

// share of pixels that differ between two frames (same size)
async function diff(a, b) {
  return H.browser.contexts()[0].pages()[0].evaluate(async ([A, B]) => {
    const px = async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; };
    const x = await px(A), y = await px(B); let n = 0;
    for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 30) n++;
    return n / (x.length / 4);
  }, [a.png.toString('base64'), b.png.toString('base64')]);
}
async function cardAudit(q) { const p = await H.open('audit', CARD, q); const a = await p.evaluate(() => window.__audit()); await p.close(); return a; }

// ================= (1) test card: one rule per scene =================
if (want('card')) {
  for (const cam of ['third', 'top', 'side', 'first', 'roll']) {
    const r = await H.shot(`card-full-${cam}`, CARD, `scene=full&cam=${cam}`);
    const p = await H.open('audit', CARD, `scene=full&cam=${cam}`); const audit = await p.evaluate(() => window.__audit()); await p.close();
    check(`card: renders from the ${cam} camera`, 'the renderer assumed one camera (third person, no roll)', r.s.lit > 0.05 && r.s.edge > 0.05 && audit.length === 0, `lit ${pct(r.s.lit)}, edges ${pct(r.s.edge)}, non-glyph meshes ${audit.length}`);
  }
  const ratios = [];
  for (const cam of ['third', 'top', 'side', 'roll']) { const r = await H.shot(`card-upright-${cam}`, CARD, `scene=upright&cam=${cam}`); const b = (await boxes(r.png)).filter(Boolean)[0]; ratios.push(b ? b.h / b.w : 0); }
  check('glyphs stay upright on screen', 'billboards built in world space tip over in top-down / rolled views and read as smears', ratios.every((q) => q > 1.6), `h/w of a tall glyph: ${ratios.map((q) => q.toFixed(2)).join(', ')} (third, top, side, roll)`);
  const dep = await H.shot('card-depth', CARD, 'scene=depth');
  const [near, far] = await boxes(dep.png);
  const k = near && far ? near.h / far.h : 0;
  check('near glyphs big, far glyphs small', 'screen-space ASCII filters give every cell the same size: flat, no depth', k > 3 && k < 5.2, `5 m vs 20 m glyph height x${k.toFixed(2)} (expect ~4)`);
  // same frames with the bloom pass switched off (?bloom=0): only glow from bloom differs
  const lit1 = await H.shot('card-bloom-body', CARD, 'scene=bloom&ring=0'), lit0 = await H.shot('card-bloom-body-nobloom', CARD, 'scene=bloom&ring=0&bloom=0');
  const em1 = await H.shot('card-bloom-ring', CARD, 'scene=bloom'), em0 = await H.shot('card-bloom-ring-nobloom', CARD, 'scene=bloom&bloom=0');
  const gl = (a, b) => a.s.lum / Math.max(b.s.lum, 1e-6) - 1;
  check('lit glyphs never bloom', 'a strong light pushed body glyphs past the bloom threshold: the figure turned into a white blob', gl(lit1, lit0) < 0.02 && lit1.s.blown < 0.004, `body under a 30x light: bloom adds ${pct(gl(lit1, lit0))}, near-white ${pct(lit1.s.blown)}`);
  check('emissive glyphs do bloom', 'bloom threshold too high (or emissive clamped): lamps and skills look flat', gl(em1, em0) - gl(lit1, lit0) > 0.08, `emissive ring: bloom adds ${pct(gl(em1, em0))}`);
  const s1 = await H.shot('card-shadow', CARD, 'scene=shadow&cam=top');
  const s0 = await H.shot('card-shadow-off', CARD, 'scene=shadow&cam=top&noshadow=1');
  check('shadows darken what is under a caster', 'shadow map silently all-lit (wrong matrix / layers) looks fine at a glance', s1.s.lum < s0.s.lum * 0.93, `mean ${pct(s1.s.lum)} with vs ${pct(s0.s.lum)} without shadows`);
  const cu = await H.shot('card-cull', CARD, 'scene=cull');
  check('glyphs at the lens are culled', 'camera inside a prop: a wall of giant letters fills the screen', cu.s.lit < 0.03,   // the sphere is the only thing in view: any lit pixel is a too-close glyph
    `camera 0.5 m from a glyph sphere: lit ${pct(cu.s.lit)}`);
}

// ================= (1b) ground-cover presets: each renders, shows, stays sane, moves if it should =================
if (want('covers')) {
  const base = await H.shot('cover-none', CARD, 'scene=cover&preset=none'), baseLater = await H.shot('cover-none-later', CARD, 'scene=cover&preset=none&t=1.7');
  const still = await diff(base, baseLater);   // the ground lattice itself animates (water, shimmer): covers are judged against it
  for (const name of Object.keys(COVER_PRESETS)) {
    const before = errors.length, o = COVER_PRESETS[name];
    const a = await H.shot(`cover-${name}`, CARD, `scene=cover&preset=${name}`), audit = await cardAudit(`scene=cover&preset=${name}`);
    check(`cover ${name}: renders clean`, 'a preset naming a missing charset / a shader branch that does not compile = black or empty layer', errors.length === before && audit.length === 0, errors.slice(before).join(' | ') || 'no errors, all glyph materials');
    check(`cover ${name}: visible and sane`, 'cover density 0 everywhere (wrong density mode) or blown to a white sheet', a.s.lit > base.s.lit + 0.02 && a.s.lum < 0.4 && a.s.blown < 0.02,
      `lit ${pct(a.s.lit)} (ground alone ${pct(base.s.lit)}), mean ${pct(a.s.lum)}, near-white ${pct(a.s.blown)}`);
    const b = await H.shot(`cover-${name}-later`, CARD, `scene=cover&preset=${name}&t=1.7`), d = await diff(a, b);
    if (o.motion === 'static' && !o.twinkle) check(`cover ${name}: static stays still`, 'a static cover (stones, bones) swaying like grass', d < still + 0.002, `${pct(d)} pixels change between t=1 and t=1.7 (ground alone ${pct(still)})`);
    else check(`cover ${name}: moves (${o.motion}${o.twinkle ? ' + glints' : ''})`, 'cover motion dead: wind / drift / pulse frozen', d > still + 0.004, `${pct(d)} pixels change between t=1 and t=1.7 (ground alone ${pct(still)})`);
  }
}

// ================= (1c) weather presets: each renders, strength 0 hides it, strength 1 shows it, it moves =================
if (want('weather')) {
  const none = await H.shot('weather-none', CARD, 'scene=weather&preset=none');
  for (const name of Object.keys(WEATHER_PRESETS)) {
    const before = errors.length;
    const on = await H.shot(`weather-${name}`, CARD, `scene=weather&preset=${name}`), audit = await cardAudit(`scene=weather&preset=${name}`);
    const off = await H.shot(`weather-${name}-off`, CARD, `scene=weather&preset=${name}&strength=0`);
    const later = await H.shot(`weather-${name}-later`, CARD, `scene=weather&preset=${name}&t=1.5`);
    const dOff = await diff(off, none), dOn = await diff(on, none), dT = await diff(on, later);
    check(`weather ${name}: renders clean`, 'GLSL error / unknown charset in a weather preset', errors.length === before && audit.length === 0, errors.slice(before).join(' | ') || 'no errors, all glyph materials');
    check(`weather ${name}: strength follows setWeather`, 'weather strength ignored: rain/snow can never be faded in or out', dOff < 0.001 && dOn > 0.01,
      `strength 0 changes ${pct(dOff)} of pixels, strength 1 changes ${pct(dOn)}`);
    check(`weather ${name}: sane and moving`, 'weather blown to a white sheet or frozen in the air', on.s.lum < 0.35 && on.s.blown < 0.02 && dT > 0.005, `mean ${pct(on.s.lum)}, near-white ${pct(on.s.blown)}, ${pct(dT)} pixels change in 0.5 s`);
  }
}

// ================= (2) every case =================
for (const C of CASES) {
  if (!want(C.id) && !(only.length === 0)) continue;
  const tag = (s) => `${C.id}: ${s}`;
  const before = errors.length;
  const wide = await H.shot(`${C.id}-wide`, C.page, C.shots.wide), hero = await H.shot(`${C.id}-hero`, C.page, C.shots.hero);
  check(tag('loads without errors'), 'GLSL errors only show in the console; a broken shader = black screen', errors.length === before, errors.slice(before).join(' | ') || 'clean');
  const p = await H.open(`${C.id}-probe`, C.page, C.shots.wide);
  const [audit, fontOk, ink, parity, info, ms] = await p.evaluate(([cx, cz, r]) => [window.__audit(), window.__fontOk(), window.__atlasInk(), window.__parity(cx, cz, r, 2500), window.__info(), window.__bench(200)], C.area);
  await p.close();
  check(tag('every visible mesh is glyphs'), 'one ordinary material slipped in (a debug cube, a sky mesh): smooth shading breaks the look', audit.length === 0, audit.length ? audit.slice(0, 3).join('; ') : 'all colour comes from glyph materials');
  const empty = Object.entries(ink).filter(([ch, n]) => ch !== ' ' && n < 20).map(([ch]) => ch);
  check(tag('embedded font, every glyph inked'), 'atlas drawn with a system font / a glyph missing from the font', fontOk && empty.length === 0, fontOk ? (empty.length ? `empty: ${empty.join(' ')}` : `${Object.keys(ink).length} glyphs`) : 'fell back to a system font');
  check(tag('GLSL fields = JS fields'), 'water/path/solid drawn by the shader but gameplay reads JS: drift = walking on drawn water', parity.bad === 0, parity.bad ? `${parity.bad}/${parity.n} differ, e.g. ${parity.first}` : `${parity.n} points agree`);
  check(tag('performance budget'), 'one mesh per glyph/prop, or a heavy sim step', info.calls < 800 && info.instances < 400000 && ms < 4, `${info.calls} draw calls, ${info.instances} glyphs, ${ms.toFixed(2)} ms/step`);
  const again = await H.shot(`${C.id}-hero-again`, C.page, C.shots.hero);
  check(tag('deterministic frame'), 'Math.random / wall-clock time in the sim: screenshots and tests flake', JSON.stringify(again.dbg) === JSON.stringify(hero.dbg) && Math.abs(again.s.lum - hero.s.lum) < 1e-9, 'same state and same pixels at the same t');
  const por = await H.shot(`${C.id}-portrait`, C.page, C.shots.wide, { w: 450, h: 800 });
  check(tag('portrait screen fills'), 'resize ignored: black bands or stretched glyphs on phones', por.s.lit > 0.08 && por.s.edge > 0.05, `lit ${pct(por.s.lit)}`);
  for (const [k, shot] of [['wide', wide], ['hero', hero]]) {
    const f = styleFamily(shot.s);
    check(tag(`style family (${k})`), 'the frame no longer reads as the glyph style (too bright, smooth, washed out or blown)', f.ok, f.detail);
  }
  const refFile = resolve(ROOT, 'cases', C.id, 'style-reference.json');
  if (WRITE_REF) writeFileSync(refFile, JSON.stringify({ wide: wide.s, hero: hero.s }, null, 2));
  else if (existsSync(refFile)) {
    const ref = JSON.parse(readFileSync(refFile, 'utf8'));
    for (const k of ['wide', 'hero']) { const r = compareFingerprint(({ wide, hero })[k].s, ref[k]); check(tag(`no drift from its reference (${k})`), 'a change drifted this game\'s look: brightness, glyph density or palette', r.ok, r.detail); }
  }
}
const failed = H.report('renderer contract');
await H.close();
process.exit(failed ? 1 : 0);
