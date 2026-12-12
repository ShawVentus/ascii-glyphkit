// __TITLE__ case tests: this game's own gameplay + look. (Renderer rules are checked for every case by
// tests/contract.) Add one check per pitfall you hit: drive the game with ?script= to a time ?t=, read __dbg().
//   node cases/__NAME__/tests/browser.mjs
import { resolve } from 'node:path';
import { makeHarness, ROOT } from '../../../tests/lib/harness.mjs';

const PAGE = 'cases/__NAME__/index.html';
const H = await makeHarness({ outDir: resolve(ROOT, 'cases/__NAME__/tests/out') });
const script = (e) => 'script=' + encodeURIComponent(JSON.stringify(e));
const state = async (name, t, q = '') => { const p = await H.open(name, PAGE, `t=${t}&${q}`); const d = await p.evaluate(() => window.__dbg()); await p.close(); return d; };

const demo = await H.shot('demo', PAGE, 't=2.5');
H.check('demo frame renders', 'black frame or shader error', demo.s.lit > 0.08 && H.errors.length === 0, `lit ${(demo.s.lit * 100).toFixed(1)}%`);
const walk = await state('walk', 1, script([[0, { move: [1, 0] }]]));
H.check('input moves the character', 'move vector mapped to the wrong axis', Math.abs(walk.x) > 2, `x after 1 s: ${walk.x.toFixed(2)}`);
const fire = await state('sparks', 0.5, script([[0.2, { press: 'j' }]]));
H.check('J fires sparks', 'press consumed twice / never', fire.sparks === 1, `sparks ${fire.sparks}`);
const wade = await state('wade', 1.5, `spawn=3,3&${script([[0, { move: [1, 0] }]])}`);
H.check('walking in water makes ripples', 'water drawn but not felt', wade.inWater && wade.ripples > 0, `ripples ${wade.ripples}`);

const failed = H.report('__NAME__');
await H.close();
process.exit(failed ? 1 : 0);
