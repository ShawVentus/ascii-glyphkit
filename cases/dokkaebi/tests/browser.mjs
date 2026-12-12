// Case tests for the courtyard game: gameplay + this game's look. (Renderer rules are in tests/contract.)
// Each check runs the real game in headless Chrome, frozen at a time of a deterministic script (?t=) or live with
// real key presses, then measures pixels and the game's debug state. Every check names the pitfall it guards.
// Scenario positions come from the world config, so the same suite runs on any world of this game:
//   WORLD=<name> npm run test:case -- [group ...]      Style reference: npm run style:ref
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { WORLDS } from '../config/index.js';
import { makeWorld } from '../world.js';
import { makeHarness, ROOT } from '../../../tests/lib/harness.mjs';
import { compareFingerprint } from '../../../tests/lib/fingerprint.mjs';

const WORLD = process.env.WORLD || Object.keys(WORLDS)[0];
const C = WORLDS[WORLD]; if (!C) { console.error(`unknown WORLD ${WORLD}; have ${Object.keys(WORLDS)}`); process.exit(2); }
const W = makeWorld(C);
const args = process.argv.slice(2), WRITE_REF = args.includes('--write-ref');
const only = args.filter((a) => !a.startsWith('--'));
const REF_FILE = resolve(ROOT, 'cases/dokkaebi/tests/style-reference.json');
const PAGE = 'cases/dokkaebi/index.html';
const H = await makeHarness({ outDir: resolve(ROOT, 'cases/dokkaebi/tests/out'), prefix: `world=${WORLD}&` });
const { errors } = H;
const open = (name, query, size) => H.open(name, PAGE, query, size);
const shot = (name, query, size) => H.shot(name, PAGE, query, size);
// state only (no pixels): run a script to time t and read the debug state
async function state(name, t, query) { const p = await open(name, `t=${t}&${query}`); const d = await p.evaluate(() => window.__dbg()); await p.close(); return d; }
const script = (entries) => 'script=' + encodeURIComponent(JSON.stringify(entries));

// ---- scenario positions from the config (yaw=0 => script move [right, forward] = [+x, -z]) ----
const free = (x, z) => !W.inBuilding(x, z, 0.6) && W.waterMask(x, z) < -0.2;
const near = (x, z, r) => [[0, r], [0, -r], [r, 0], [-r, 0], [r, r], [-r, -r]].map(([a, b]) => [x + a, z + b]).find(([a, b]) => free(a, b));
const yawFor = (dx, dz) => Math.atan2(-dx, -dz); // camera yaw whose "forward" is (dx, dz)
const P = {};
{ const [cx, cz, , d] = C.houses[0]; P.house = { x: cx, z: cz + d / 2 + 1.4, wall: cz + d / 2 }; }
{ const [cx, cz, rx] = C.ponds[0]; P.pond = { x: cx - rx * 0.6, z: cz }; }
{ const s = C.paths.find((p) => p.seg).seg, [sx, sz] = C.spawn;                    // land run: along the first path segment
  const dx = s[2] - s[0], dz = s[3] - s[1], L = Math.hypot(dx, dz), t = Math.min(Math.max(((sx - s[0]) * dx + (sz - s[1]) * dz) / (L * L), 0.05), 0.85);
  P.land = { x: s[0] + dx * t, z: s[1] + dz * t, yaw: yawFor(dx / L, dz / L) }; }
{ const L = C.lanterns.find((l) => !l[2]); P.lantern = L && near(L[0], L[1], 1.3); }
P.wisp = C.wisps[0];
{ // a quiet grass spot near the spawn: the same "test card" in every world for the style fingerprint
  const ok = (x, z) => W.grassDensity(x, z) > 0.7 && W.waterMask(x, z) < -0.8 && !W.inBuilding(x, z, 4) && [[2, 0], [-2, 0], [0, 2], [0, -2], [0, 0]].every(([a, b]) => !W.pathMask(x + a, z + b));
  outer: for (let r = 0; r < 40; r += 1) for (let a = 0; a < 16; a++) { const x = C.spawn[0] + r * Math.cos(a * Math.PI / 8), z = C.spawn[1] + r * Math.sin(a * Math.PI / 8); if (ok(x, z)) { P.grass = [+x.toFixed(2), +z.toFixed(2)]; break outer; } }
}
{ // a strip of open land at the +x edge of the map, for the bounds check
  const bx = C.bounds.x[1];
  for (let z = C.spawn[1]; Math.abs(z - C.spawn[1]) < 60; z = z > C.spawn[1] ? 2 * C.spawn[1] - z : 2 * C.spawn[1] - z + 1) {
    if (z < C.bounds.z[0] + 2 || z > C.bounds.z[1] - 2) continue;
    let clear = true; for (let x = bx - 8; x <= bx; x += 0.25) if (!free(x, z)) clear = false;
    if (clear) { P.edge = [bx - 6, z]; break; }
  }
}
{ const [ex, ez] = C.enemies[0]; P.enemy = near(ex, ez, 1.6); P.home = [ex, ez];
  // escape route for the respawn check: a straight 18 m line of open, in-bounds land away from other enemies
  const inB = (x, z) => x > C.bounds.x[0] + 1 && x < C.bounds.x[1] - 1 && z > C.bounds.z[0] + 1 && z < C.bounds.z[1] - 1;
  P.escapeOk = (x, z) => inB(x, z) && !W.inBuilding(x, z, 0.8) && !C.enemies.slice(1).some(([hx, hz]) => Math.hypot(hx - x, hz - z) < 6);
}

// trees etc. are placed by the seeded RNG in the page: ask the page once, so routes can avoid them
{ const pg = await open('obstacles', 't=0'); P.obst = await pg.evaluate(() => window.__obstacles()); await pg.close(); }
const clearOfProps = (x, z) => P.obst.trees.every(([tx, tz, r]) => Math.hypot(tx - x, tz - z) > r + 0.6) && P.obst.lanterns.every(([lx, lz]) => Math.hypot(lx - x, lz - z) > 0.8)
  && P.obst.graves.every(([gx, gz]) => Math.hypot(gx - x, gz - z) > 0.8);
const escapeFrom = (x0, z0, len = 16) => {
  for (let a = 0; a < 32; a++) {
    const dx = Math.cos(a * Math.PI / 16), dz = Math.sin(a * Math.PI / 16); let good = true;
    for (let s = 0.5; s <= len && good; s += 0.2) { const x = x0 + dx * s, z = z0 + dz * s; if (!P.escapeOk(x, z) || !clearOfProps(x, z)) good = false; }
    if (good) return [dx, dz];
  }
  return null;
};
const { check, results } = H;
const pct = (v) => (v * 100).toFixed(2) + '%';
const groups = [];
const group = (id, fn) => groups.push({ id, fn });
const finite = (o) => JSON.stringify(o, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? '__BAD__' : v)).indexOf('__BAD__') < 0;
let villageShot = null;

// ===== rendering =====
group('render', async () => {
  villageShot = await shot('village', 't=1&dist=13');
  check('shaders compile, page ready', 'GLSL errors only show in the console; a broken shader = black screen', errors.length === 0, errors.join(' | ') || 'no console errors');
  check('frame is not too dark', 'night scene came out nearly black; walls invisible', villageShot.s.lum > 0.045 && villageShot.s.lit > 0.12, `mean ${pct(villageShot.s.lum)}, lit pixels ${pct(villageShot.s.lit)}`);
  check('lit glyphs do not bloom', 'lights pushed body glyphs over 1.0 and the whole figure glowed', villageShot.s.blown < 0.01, `near-white ${pct(villageShot.s.blown)}`);
  check('grass field is there', 'grass must read as a field of thin teal/green strokes', villageShot.s.grass > 0.04, `grass-coloured ${pct(villageShot.s.grass)}`);
  check('frame is made of glyphs', 'a smooth shaded frame (glyphs missing or blurred) still passes brightness checks', villageShot.s.edge > 0.08, `edge density ${pct(villageShot.s.edge)}`);
});
group('font', async () => {
  const p = await open('font', 't=0.1');
  const [ok, ink] = await p.evaluate(() => [window.__fontOk(), window.__atlasInk()]); await p.close();
  const empty = Object.entries(ink).filter(([ch, n]) => ch !== ' ' && n < 20).map(([ch]) => ch);
  check('font is embedded and loaded', 'atlas was drawn with a system font: JetBrains Mono missing on the player\'s machine = different look', ok, ok ? 'GlyphFont loaded before the atlas' : 'fell back to a system font');
  check('every charset glyph has ink', 'a glyph the font lacks draws as an empty tile and silently thins a surface', empty.length === 0, empty.length ? `empty: ${empty.join(' ')}` : `${Object.keys(ink).length} glyphs ok`);
});
group('masks', async () => {
  const p = await open('masks', 't=0.1');
  const [bx, bz] = [C.bounds.x, C.bounds.z]; let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pts = Array.from({ length: 3000 }, () => [bx[0] + r() * (bx[1] - bx[0]), bz[0] + r() * (bz[1] - bz[0])]);
  for (const [cx, cz, w, d] of C.houses) for (const e of [-0.01, 0.01]) pts.push([cx + w / 2 + e, cz], [cx, cz - d / 2 - e]); // edges
  for (const [cx, cz, rx] of C.ponds) for (const e of [-0.02, 0.02]) pts.push([cx + rx + e, cz]);
  const gpu = await p.evaluate((q) => window.__probe(q), pts); await p.close();
  let bad = 0, first = '';
  pts.forEach(([x, z], i) => {
    const js = [W.waterMask(x, z), W.pathMask(x, z), W.inBuilding(x, z), W.grassDensity(x, z)], g = gpu[i];
    const edge = js[0] > -0.02 && js[0] < 0.02; // a hair from the shoreline float precision may flip the sign
    const okk = Math.abs(js[0] - g[0]) < 2e-3 && (edge || (js[1] === g[1] && js[2] === g[2] && Math.abs(js[3] - g[3]) < 2e-3));
    if (!okk) { bad++; if (!first) first = `(${x.toFixed(2)},${z.toFixed(2)}) js ${js.map((v) => v.toFixed(3))} gpu ${g.map((v) => v.toFixed(3))}`; }
  });
  check('GLSL masks = JS masks', 'water/path/house drawn by the shader but collision from JS: drift = walking on drawn water, grass in houses', bad === 0, bad ? `${bad}/${pts.length} differ, e.g. ${first}` : `${pts.length} points agree`);
});
group('lights', async () => {
  for (const [q, name] of [['light=1', 'dusk'], ['light=2', 'dark night'], ['rain=1&scene=rain', 'rain']]) {
    const r = await shot(`light-${name.replace(' ', '-')}`, `t=3.5&${q}`);
    check(`${name} preset renders`, 'other presets are rarely looked at: too dark, blown out or broken', r.s.lum > 0.03 && r.s.lit > 0.08 && r.s.blown < 0.02, `mean ${pct(r.s.lum)}, lit ${pct(r.s.lit)}, near-white ${pct(r.s.blown)}`);
  }
  check('presets: no console errors', 'shader variants only compile on first use', errors.length === 0, errors.join(' | ') || 'clean');
});
group('aspect', async () => {
  const a = await shot('portrait', 't=3.2', { w: 450, h: 800 });
  const b = await shot('ultrawide', 't=3.2', { w: 1600, h: 500 });
  const ref = await state('aspect-ref', 3.2, '');
  check('portrait and ultrawide fill the screen', 'phones/wide screens showed black bands or a stretched glyph grid', a.s.lit > 0.1 && b.s.lit > 0.1 && a.s.edge > 0.06 && b.s.edge > 0.06, `portrait lit ${pct(a.s.lit)}, ultrawide lit ${pct(b.s.lit)}`);
  check('simulation does not depend on screen size', 'camera-relative input or resize code leaking into the sim', JSON.stringify(a.dbg) === JSON.stringify(ref) && JSON.stringify(b.dbg) === JSON.stringify(ref), 'same state at 450x800, 900x600, 1600x500');
});

// ===== skills (main demo script) =====
group('skills', async () => {
  const slash = await shot('slash', 't=3.2&dist=5.5&yaw=1.0');
  check('slash arc shows', 'skill timers missed their trigger on float drift', slash.s.bright > 0.003 && slash.dbg.cuts > 0, `bright ${pct(slash.s.bright)}, grass cuts ${slash.dbg.cuts}`);
  const dash = await shot('dash', 't=4.55&dist=5.5&yaw=1.0');
  check('dash leaves afterimages', 'afterimages are snapshots taken during the dash', dash.dbg.ghosts >= 3, `${dash.dbg.ghosts} ghosts visible`);
  const wall = await shot('wall', 't=6.4&dist=5.5&yaw=1.0');
  check('glyph wall rises', 'K skill: red rain wall must be on screen', wall.dbg.wall && wall.s.red > 0.01, `red ${pct(wall.s.red)}`);
  const beam = await shot('beam', 't=8.8&dist=5.5&yaw=1.0');
  check('beam fires', 'L skill never fired (float trigger bug)', beam.dbg.beam && beam.s.pink + beam.s.blown > 0.004, `pink+white ${pct(beam.s.pink + beam.s.blown)}`);
  const sh = await shot('shadow-term', 't=1&dist=13&noshadow=2');
  check('moon shadows land on the ground', 'shadow map silently all-lit (wrong matrix / layers) looks fine at a glance', sh.s.lit > 0.05 && sh.s.lum < 0.6, `lit ${pct(sh.s.lit)}, mean ${pct(sh.s.lum)}`);
  const again = await state('slash-again', 3.2, 'dist=5.5&yaw=1.0');
  check('simulation is deterministic', 'random() in the sim makes every screenshot different', JSON.stringify(again) === JSON.stringify(slash.dbg), 'debug state identical');
});
group('water', async () => {
  const water = await shot('water', `t=2.75&${script([[0, { move: [1, 0] }], [1.4, { move: [0, 0] }], [1.6, { press: 'j' }], [2.0, { press: 'j' }]])}&spawn=${P.pond.x},${P.pond.z}&yaw=0&dist=7`);
  check('wading makes ripples', 'water interaction: steps and slashes must add ripples', water.dbg.ripples >= 2 && water.s.cyan > 0.003, `${water.dbg.ripples} ripples, blue-white ${pct(water.s.cyan)}`);
  const run = [[0, { move: [0, 1] }]];
  const land = await state('land-run', 1.5, `${script(run)}&spawn=${P.land.x},${P.land.z}&yaw=${P.land.yaw}`);
  const wet = await state('water-run', 1.5, `${script([[0, { move: [1, 0] }]])}&spawn=${P.pond.x},${P.pond.z}&yaw=0`);
  const dl = Math.hypot(land.x - P.land.x, land.z - P.land.z), dw = Math.hypot(wet.x - P.pond.x, wet.z - P.pond.z);
  check('walking moves the hero', 'input mapped to the wrong axis / blocked by an invisible collider on the path', dl > 3.1 * 1.5 * 0.85, `${dl.toFixed(2)} m in 1.5 s on the path`);
  check('water slows the hero', 'water is only drawn, not felt', wet.inWater && dw < dl * 0.7 && dw > 0.5, `${dw.toFixed(2)} m in water vs ${dl.toFixed(2)} m on land`);
});

// ===== gameplay =====
group('collision', async () => {
  const d = await state('house-walk', 3, `${script([[0, { move: [0, 1] }]])}&spawn=${P.house.x},${P.house.z}&yaw=0`);
  check('houses block the hero', 'walls drawn but no collider: walking through houses', !W.inBuilding(d.x, d.z) && d.z > P.house.wall - 0.05 && d.z < P.house.z - 0.4, `stopped at z=${d.z.toFixed(2)} (wall at ${P.house.wall.toFixed(2)})`);
  if (P.edge) {
    const e = await state('edge-walk', 3, `${script([[0, { move: [1, 0] }], [0, { press: 'shift' }]])}&spawn=${P.edge[0]},${P.edge[1]}&yaw=0`);
    check('world bounds hold', 'running long enough walks off the map into the void', e.x <= C.bounds.x[1] && e.x > C.bounds.x[1] - 1.2, `stopped at x=${e.x.toFixed(2)}, edge ${C.bounds.x[1]}`);
  } else check('world bounds hold', 'no open strip at the map edge to test', false, 'no open strip found at +x edge');
});
group('interact', async () => {
  if (P.lantern) {
    const lit0 = C.lanterns.filter((l) => l[2]).length;
    const d = await state('lantern', 1.2, `${script([[0.3, { press: 'j' }]])}&spawn=${P.lantern[0]},${P.lantern[1]}&yaw=0`);
    check('slashing lights a lantern', 'lantern slots collided with window lights (slot 9) / lantern never lit', d.lit === lit0 + 1, `lit ${lit0} -> ${d.lit}`);
  }
  const w = await state('wisp', 0.6, `spawn=${P.wisp[0]},${P.wisp[1]}&${script([])}`);
  check('touching a wisp collects it', 'collectable drawn but pickup radius/coords wrong', w.wisps >= 1, `wisps ${w.wisps}`);
  const g1 = await state('grass-cut', 1, `${script([[0.2, { press: 'j' }]])}&spawn=${P.land.x},${P.land.z}`);
  const g2 = await state('grass-regrow', 10.5, `${script([[0.2, { press: 'j' }]])}&spawn=${P.land.x},${P.land.z}`);
  check('grass cuts expire after 9 s', 'cuts that never expire leave permanent bald patches (JS bookkeeping; the shader regrow curve is checked by eye)', g1.cuts >= 1 && g2.cuts === 0, `cuts ${g1.cuts} at 1 s, ${g2.cuts} at 10.5 s`);
});
group('combat', async () => {
  const [ex, ez] = P.enemy, total = C.enemies.length;
  const hurt = await state('enemy-attacks', 6, `aggro=1&spawn=${ex},${ez}&${script([])}`);
  check('enemies attack', 'enemy AI only wanders; or demos turned passive for good', hurt.hp < 10 || hurt.deaths > 0, `hero hp ${hurt.hp}`);
  const slashes = []; for (let t = 0.2; t < 3.5; t += 0.45) slashes.push([+t.toFixed(2), { press: 'j' }]);
  const away = [...slashes, [3.6, { move: [0, 1] }], [3.6, { press: 'shift' }], [7.6, { move: [0, 0] }]];
  const k = await state('kill', 3.6, `spawn=${ex},${ez}&yaw=0&${script(away)}`);
  const esc = escapeFrom(k.x, k.z);   // where the hero ended up after the fight is deterministic: plan the run from there
  const q = `spawn=${ex},${ez}&yaw=${yawFor(...(esc || [1, 0]))}&${script(away)}`;
  check('slashes kill an enemy', 'hit boxes / soft lock off: you can swing all day', k.kills >= 1 && k.alive === total - k.kills, `kills ${k.kills}, alive ${k.alive}/${total}`);
  const back = await state('respawn', 18, q);
  const far = Math.hypot(back.x - P.home[0], back.z - P.home[1]);
  // the rule: a dead enemy comes back 10 s later once the hero is > 10 m from its home. The scenario must get away first.
  check('dead enemies respawn', 'the world empties out after a few fights', far > 10 && back.alive === total, `alive ${back.alive}/${total} at 18 s, hero ${far.toFixed(1)} m from home${far > 10 ? '' : ' (escape blocked: scenario invalid)'}`);
  const long = await state('long-fight', 45, `aggro=1&spawn=${ex},${ez}&${script([])}`);
  check('hero dies and respawns', 'hp under 0 with no respawn = stuck game', long.deaths >= 1 && long.hp > 0, `deaths ${long.deaths}, hp ${long.hp}`);
  check('long run stays finite', 'NaN creeps in (normalising a zero vector) and the hero vanishes', finite(long), `t=${long.t.toFixed(1)}`);
});
group('live', async () => {
  const p = await open('live', `spawn=${P.land.x},${P.land.z}&yaw=${P.land.yaw}`);
  const a = await p.evaluate(() => window.__dbg());
  await p.keyboard.down('w'); await p.waitForTimeout(1200); await p.keyboard.up('w');
  const b = await p.evaluate(() => window.__dbg());
  await p.keyboard.press('j'); await p.waitForTimeout(250);
  const c = await p.evaluate(() => window.__dbg());
  await p.waitForTimeout(600); await p.keyboard.press(' '); await p.waitForTimeout(250);
  const d = await p.evaluate(() => window.__dbg());
  await p.close();
  check('keyboard: W moves', 'demo scripts all pass but real key events are never read', Math.hypot(b.x - a.x, b.z - a.z) > 0.5, `moved ${Math.hypot(b.x - a.x, b.z - a.z).toFixed(2)} m`);
  check('keyboard: J slashes', 'key name mismatch (KeyJ vs j)', c.cuts > b.cuts || c.state === 'slash', `state ${c.state}, cuts ${c.cuts}`);
  check('keyboard: Space dashes', "' ' key ignored, or the page scrolls instead", d.state === 'dash' || d.ghosts > 0, `state ${d.state}, ghosts ${d.ghosts}`);
});
group('perf', async () => {
  const p = await open('perf', 't=3.2');
  const info = await p.evaluate(() => window.__info());
  const ms = await p.evaluate(() => window.__bench(300));
  await p.close();
  // budget, not an ideal: ~590 today = 9 rigs x ~20 shell layers + depth proxies, drawn in the shadow AND main pass.
  // Static props are batched into one layer per material; if you add a mesh per prop this jumps into the thousands.
  check('draw calls within budget', 'one mesh per glyph or per prop kills frame rate', info.calls < 800, `${info.calls} draw calls, ${info.layers} glyph layers`);
  check('glyph count within budget', 'tiling fields too dense (or growing) = slow on laptops', info.instances < 400000, `${info.instances} glyph instances`);
  check('simulation step is cheap', 'per-step allocations or O(n^2) loops over particles', ms < 4, `${ms.toFixed(2)} ms per 1/60 s step`);
});
group('style', async () => {
  villageShot ??= await shot('village', 't=1&dist=13');
  // the hero "test card": same pose, same distance, on plain grass, so different worlds are comparable
  const card = await shot('style-hero', `t=0.45&dist=5.5&yaw=1.0&spawn=${P.grass}&${script([[0.2, { press: 'j' }]])}`);
  const fp = { village: villageShot.s, hero: card.s };
  if (WRITE_REF) { writeFileSync(REF_FILE, JSON.stringify({ world: WORLD, ...fp }, null, 2)); console.log(`wrote ${REF_FILE}`); return; }
  if (!existsSync(REF_FILE)) { check('style fingerprint', 'no reference yet', false, 'run npm run style:ref first'); return; }
  const ref = JSON.parse(readFileSync(REF_FILE, 'utf8'));
  for (const k of ['village', 'hero']) {
    const r = compareFingerprint(fp[k], ref[k]);
    check(`style matches reference (${k})`, 'a change (or a new world) drifted from the look: brightness, glyph density or palette', r.ok, r.detail);
  }
});

const want = only.length ? groups.filter((g) => only.includes(g.id)) : groups;
if (only.length && !want.length) { console.error(`no group named ${only}; have ${groups.map((g) => g.id)}`); process.exit(2); }
for (const g of want) {
  try { await g.fn(); } catch (e) { check(`${g.id}: ran`, 'the scenario itself crashed', false, String(e).split('\n')[0]); }
}
check('no page errors overall', 'a runtime exception in one scenario', errors.length === 0, errors.slice(0, 3).join(' | ') || 'clean');

const failed = H.report(`dokkaebi world ${WORLD}`);
await H.close();
process.exit(failed ? 1 : 0);
