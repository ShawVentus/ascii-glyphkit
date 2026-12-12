// Case tests for the first-person dungeon (gameplay; the renderer rules are in tests/contract).
// Each scenario runs a short deterministic script (?t= freezes after it) and reads window.__dbg().
//   npm run test:cases     or     node cases/corridor/tests/browser.mjs
import { resolve } from 'node:path';
import { makeHarness, ROOT } from '../../../tests/lib/harness.mjs';

const H = await makeHarness({ outDir: resolve(ROOT, 'cases/corridor/tests/out') });
const PAGE = 'cases/corridor/index.html';
const script = (e) => 'script=' + encodeURIComponent(JSON.stringify(e));
const state = async (name, t, q) => { const p = await H.open(name, PAGE, `t=${t}&${q}`); const d = await p.evaluate(() => window.__dbg()); await p.close(); return d; };
const { check } = H;
// yaw: 0 faces +z, PI/2 faces +x.  Cells are 3 m; the start room is around (21, 15), the pool around (21, 19.5).
const shoot = await state('shoot', 2, script([[0.3, { press: 'j' }], [0.75, { press: 'j' }], [1.2, { press: 'j' }]]));
check('bolts kill a watcher', 'bolt hit test on the wrong axis / bolts pass through targets', shoot.kills >= 1 && shoot.alive === 2, `kills ${shoot.kills}, watchers left ${shoot.alive}`);
const land = await state('land', 1.5, `spawn=21,15&yaw=${Math.PI}&${script([[0, { move: [0, 1] }]])}`);
const wet = await state('wade', 1.5, `spawn=17.5,19.5&yaw=${Math.PI / 2}&${script([[0, { move: [0, 1] }]])}`);
const dl = Math.hypot(land.x - 21, land.z - 15), dw = Math.hypot(wet.x - 17.5, wet.z - 19.5);
check('walking moves the player', 'forward vector and camera look direction disagree', dl > 4, `${dl.toFixed(2)} m in 1.5 s`);
check('wading slows and ripples', 'water is only drawn, not felt', wet.inWater && dw < dl * 0.7 && wet.ripples >= 2, `${dw.toFixed(2)} m in water vs ${dl.toFixed(2)} m dry, ${wet.ripples} ripples`);
const key = await state('key', 0.8, `spawn=9,7.8&yaw=0&${script([[0, { move: [0, 1] }]])}`);
check('walking into a key collects it', 'pickup radius or coordinates wrong', key.keys === 1, `keys ${key.keys}`);
const wall = await state('wall', 3, `spawn=21,15&yaw=${Math.PI / 2}&${script([[0, { move: [0, 1] }]])}`);
check('walls block', 'walls drawn but no collider: walking through the dungeon', wall.x < 28.5 && wall.x > 27, `stopped at x=${wall.x.toFixed(2)} (wall face at 28.5)`);
const die = await state('death', 20, `spawn=21,22.5&${script([])}`);
check('dying respawns at the start', 'hp below zero with no respawn = stuck game', die.deaths >= 1 && die.hp > 0, `deaths ${die.deaths}, hp ${die.hp}`);
const failed = H.report('corridor');
await H.close();
process.exit(failed ? 1 : 0);
