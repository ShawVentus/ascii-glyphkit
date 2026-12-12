// Case tests for the side-view platformer (gameplay; the renderer rules are in tests/contract).
//   npm run test:cases     or     node cases/sidescroll/tests/browser.mjs
import { resolve } from 'node:path';
import { makeHarness, ROOT } from '../../../tests/lib/harness.mjs';

const H = await makeHarness({ outDir: resolve(ROOT, 'cases/sidescroll/tests/out') });
const PAGE = 'cases/sidescroll/index.html';
const script = (e) => 'script=' + encodeURIComponent(JSON.stringify(e));
const state = async (name, t, q) => { const p = await H.open(name, PAGE, `t=${t}&${q}`); const d = await p.evaluate(() => window.__dbg()); await p.close(); return d; };
const { check } = H;
// first platform spans x 6..10 at y 1.6; spikes at x 15.8; river x 26.9..32.1; goal at x 58
const jump = await state('jump', 1.8, `spawn=4.5&${script([[0, { move: [1, 0] }], [0.3, { press: ' ' }], [0.95, { move: [0, 0] }]])}`);
check('a jump lands on a platform', 'one-way platform test uses the new y (falls through) or no landing at all', jump.ground && Math.abs(jump.y - 1.6) < 1e-6 && jump.x > 6 && jump.x < 10, `x ${jump.x.toFixed(2)}, y ${jump.y.toFixed(2)}, grounded ${jump.ground}`);
const coin = await state('coin', 1.4, `spawn=27.5&${script([[0, { move: [1, 0] }]])}`);
check('touching a coin collects it', 'pickup radius measured from the feet, not the body', coin.coins === 1, `coins ${coin.coins}`);
const land = await state('land-run', 1.0, `spawn=0&${script([[0, { move: [1, 0] }]])}`);
const wet = await state('river-run', 1.0, `spawn=27.5&${script([[0, { move: [1, 0] }]])}`);
check('the river slows and ripples', 'water is only drawn, not felt', wet.inWater && wet.x - 27.5 < (land.x - 0) * 0.7 && wet.ripples >= 1, `${(wet.x - 27.5).toFixed(2)} m in the river vs ${land.x.toFixed(2)} m on land, ${wet.ripples} ripples`);
const slash = await state('slash', 2.6, `spawn=14.2&${script([[0, { move: [-0.2, 0] }], [0.05, { move: [0, 0] }], [1.3, { press: 'j' }], [1.7, { press: 'j' }], [2.1, { press: 'j' }]])}`);
check('a slash kills a crawler', 'slash reach checked on the wrong side of the hero', slash.kills >= 1, `kills ${slash.kills}`);
// wait past the end of the crawler's patrol (x 13.2), then hop left onto it as it turns back (no slash pressed)
const stomp = await state('stomp', 3.0, `spawn=14.3&${script([[1.3, { move: [-1, 0] }], [1.3, { press: ' ' }], [1.65, { move: [0, 0] }]])}`);
check('landing on a crawler stomps it', 'contact always hurts the hero, even from above', stomp.kills >= 1 && stomp.hp === 3, `kills ${stomp.kills}, hp ${stomp.hp}`);
const spike = await state('spike', 1.0, `spawn=14.6&${script([[0, { move: [1, 0] }]])}`);
check('spikes hurt', 'hazards drawn but harmless', spike.hp < 3 || spike.deaths > 0, `hp ${spike.hp}`);
const goal = await state('goal', 1.0, `spawn=56.5&${script([[0, { move: [1, 0] }]])}`);
check('reaching the gate wins', 'no end state: the level just stops', goal.won, `won ${goal.won} at x ${goal.x.toFixed(2)}`);
const failed = H.report('sidescroll');
await H.close();
process.exit(failed ? 1 : 0);
