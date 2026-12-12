// 字符竞技场 case tests: this game's own gameplay + look. (Renderer rules are checked for every case by
// tests/contract.) One check per pitfall: drive the game with ?script= to a time ?t=, read __dbg().
//   node cases/arena/tests/browser.mjs
// Twin-stick in scripts: held fields {aim: <rad>} (0 = up the screen / -z, PI/2 = right / +x) and {fire: 1|0}.
import { resolve } from 'node:path';
import { makeHarness, ROOT } from '../../../tests/lib/harness.mjs';

const PAGE = 'cases/arena/index.html';
const H = await makeHarness({ outDir: resolve(ROOT, 'cases/arena/tests/out') });
const script = (e) => 'script=' + encodeURIComponent(JSON.stringify(e));
const state = async (name, t, q = '') => { const p = await H.open(name, PAGE, `t=${t}&${q}`); const d = await p.evaluate(() => window.__dbg()); await p.close(); return d; };
const { check } = H;
const FIRE = (aim, t = 0) => [[t, { aim, fire: 1 }]];

// ---- look ----
const demo = await H.shot('demo', PAGE, 't=9.25');
check('demo frame renders', 'black frame or shader error', demo.s.lit > 0.08 && H.errors.length === 0, `lit ${(demo.s.lit * 100).toFixed(1)}%`);
const calm = await H.shot('demo-noblast', PAGE, 't=8.9');
check('barrel blast blooms in the demo', 'explosion drawn with lit (non-emissive) glyphs: no glow, reads flat', demo.s.bright > calm.s.bright * 1.3 && demo.dbg.barrelsBlown === 1, `bright px ${(calm.s.bright * 100).toFixed(2)}% -> ${(demo.s.bright * 100).toFixed(2)}%`);

// ---- movement ----
const walk = await state('walk', 1, `noenemies=1&${script([[0, { move: [1, 0] }]])}`);
check('D moves right (+x)', 'move vector mapped to the wrong axis for a top-down camera', walk.x > 4 && Math.abs(walk.z - 2) < 0.01, `x ${walk.x.toFixed(2)} after 1 s`);
const up = await state('walk-up', 1, `noenemies=1&${script([[0, { move: [0, 1] }]])}`);
check('W moves up the screen (-z)', 'forward flipped: W walks toward the camera', up.z < -2, `z ${up.z.toFixed(2)} after 1 s`);
const wet = await state('wade', 1, `noenemies=1&spawn=-10.3,5&${script([[0, { move: [1, 0] }]])}`);
check('pools slow you and ripple', 'water only drawn, not felt', wet.inWater && wet.x + 10.3 < (walk.x - 0) * 0.75 && wet.ripples >= 3, `${(wet.x + 10.3).toFixed(2)} m in water vs ${walk.x.toFixed(2)} m dry, ${wet.ripples} ripples`);
const pil = await state('pillar', 2, `noenemies=1&spawn=5,8&${script([[0, { move: [0, 1] }]])}`);
check('pillars block', 'pillar drawn (fields solid) but no collider', pil.z > 6 && pil.z < 6.3, `stopped at z=${pil.z.toFixed(2)} (pillar face 5.7 + body 0.4)`);
const crateBlock = await state('crate-block', 2, `noenemies=1&spawn=-2,-5&${script([[0, { move: [0, 1] }]])}`);
check('crates block until broken', 'props drawn but walked through', crateBlock.z > -7.2 && crateBlock.z < -6.8, `stopped at z=${crateBlock.z.toFixed(2)} (crate edge -7.0)`);
const wall = await state('wall', 6, `noenemies=1&spawn=8,-3&${script([[0, { move: [1, 0] }]])}`);
check('outer wall blocks', 'arena wall has no collider: walk out of the map', wall.x < 17.3 && wall.x > 16.8, `stopped at x=${wall.x.toFixed(2)}`);

// ---- shooting, enemies, score ----
const shoot = await state('shoot', 2, script(FIRE(0)));
check('aim up + fire kills the north mites', 'bullets miss (aim angle convention or hit radius wrong)', shoot.kills >= 2 && shoot.score >= 20, `kills ${shoot.kills}, score ${shoot.score}, shots ${shoot.shots}`);
const stop = await state('cease', 2, script([...FIRE(0), [0.5, { fire: 0 }]]));
check('fire:0 releases the trigger', 'trigger latched on: script cannot stop firing', stop.shots <= 5 && stop.shots >= 3, `shots ${stop.shots} in 0.5 s at 0.13 s/shot`);
const wallShot = await state('wall-shot', 2, `noenemies=1&spawn=0,10&${script(FIRE(Math.PI))}`);
check('bullets stop at the wall', 'bullets fly through walls / live for ever', wallShot.bullets <= 2 && wallShot.shots > 10, `${wallShot.bullets} bullets alive after ${wallShot.shots} shots`);
const idle = await state('idle', 25);
check('enemies chase, bite and you respawn', 'enemies harmless or hp<=0 with no respawn', idle.deaths >= 1 && idle.hp > 0, `deaths ${idle.deaths}, hp ${idle.hp}`);
const waves = await state('waves', 25, script(FIRE(0)));
check('the gates keep spawning', 'spawner stuck: arena empties and the game ends silently', waves.alive >= 4, `${waves.alive} enemies alive at 25 s`);

// ---- destructibles ----
const crate = await state('crate', 2, `noenemies=1&spawn=-2,-5&${script(FIRE(0))}`);
check('crates splinter after 3 hits (+5)', 'hit counted but crate never removed', crate.cratesBroken >= 1 && crate.crates <= 11 && crate.score >= 5, `broken ${crate.cratesBroken}, score ${crate.score}`);
const med = await state('medkit', 3, `noenemies=1&spawn=-2,-5&${script([...FIRE(0), [1, { fire: 0 }], [1.2, { move: [0, 1] }]])}`);
check('a broken crate drops a med-kit you can take', 'pickup spawned but never collected', med.meds === 1, `meds ${med.meds}`);
const blast = await state('blast', 2, `noenemies=1&spawn=-4,-6&${script(FIRE(0))}`);
check('barrels explode and the blast breaks crates', 'barrel only drawn: no area damage', blast.barrelsBlown === 1 && blast.cratesBroken >= 2, `barrels ${blast.barrelsBlown}, crates broken ${blast.cratesBroken}`);
const blastKill = await state('blast-kill', 2.5, `spawn=-7.5,3&${script([[0, { aim: 0 }], [1.2, { fire: 1 }]])}`);
check('the blast kills enemies near the barrel', 'explosion damage ignores enemies', blastKill.barrelsBlown === 1 && blastKill.kills >= 1, `kills ${blastKill.kills}`);

// ---- live input (real key events, no script) ----
{
  const p = await H.open('live', PAGE, 'noenemies=1');
  const x0 = await p.evaluate(() => window.__dbg().x);
  await p.keyboard.down('d'); await p.waitForTimeout(700); await p.keyboard.up('d');
  await p.keyboard.down('i'); await p.keyboard.down('l'); await p.keyboard.down(' '); await p.waitForTimeout(600); await p.keyboard.up(' ');
  const d = await p.evaluate(() => window.__dbg()); await p.close();
  check('keyboard: D moves, IJKL aims, space fires', 'live input not wired (game only runs scripts)', d.x > x0 + 1 && Math.abs(d.aim - Math.PI / 4) < 0.01 && d.shots >= 2, `dx ${(d.x - x0).toFixed(2)}, aim ${d.aim.toFixed(2)}, shots ${d.shots}`);
}

const failed = H.report('arena');
await H.close();
process.exit(failed ? 1 : 0);
