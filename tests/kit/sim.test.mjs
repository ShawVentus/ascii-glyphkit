// Pitfall: the beam skill never fired. `st >= 0.25 && st - dt < 0.25` was false on every step
// because st is a sum of float dt's. crossed() must fire exactly once for any threshold / step size.
import test from 'node:test';
import assert from 'node:assert/strict';
import { crossed, makeScript } from '../../glyphkit/sim.js';

test('crossed() fires exactly once for many thresholds and step sizes', () => {
  for (const dt of [1 / 60, 1 / 30, 1 / 144, 1 / 50]) {
    const xs = [0.1, 0.12, 0.2, 0.25, 0.3, 0.5, 1.0, 1.25];   // round numbers are the ones that hit the edge
    for (let x = 0.01; x < 2; x += 0.0137) xs.push(x);
    for (const x of xs) {
      let st = 0, fired = 0;
      for (let i = 0; i < 400; i++) { st += dt; if (crossed(st, dt, x)) fired++; }
      assert.equal(fired, 1, `dt=${dt} x=${x}`);
    }
  }
});

test('the naive check really does miss (documents the bug)', () => {
  const dt = 1 / 60; let st = 0, fired = 0;
  for (let i = 0; i < 60; i++) { st += dt; if (st >= 0.25 && st - dt < 0.25) fired++; }
  assert.equal(fired, 0);
});

test('scripted presses fire exactly once, even with float time drift', () => {
  const entries = [[0, { move: [0, 1] }], [3.0, { press: 'j' }], [3.45, { press: 'j' }], [4.3, { press: ' ' }], [5.6, { press: 'k' }], [8.4, { press: 'l' }]];
  const s = makeScript(entries);
  const seen = []; let t = 0;
  for (let i = 0; i < 600; i++) { const inp = s.step(t); seen.push(...inp.press.map((p) => [p, t])); t += 1 / 60; }
  assert.deepEqual(seen.map((x) => x[0]), ['j', 'j', ' ', 'k', 'l']);
  for (const [p, at] of seen) { const want = entries.find((e) => e[1].press === p && Math.abs(e[0] - at) < 0.02); assert.ok(want, `${p} at ${at}`); }
});
test('seeded rng repeats exactly (screenshots must be reproducible)', async () => {
  const { makeRng } = await import('../../glyphkit/sim.js');
  const a = makeRng(5), b = makeRng(5), c = makeRng(6);
  const A = Array.from({ length: 50 }, a), B = Array.from({ length: 50 }, b), Cc = Array.from({ length: 50 }, c);
  assert.deepEqual(A, B); assert.notDeepEqual(A, Cc);
  assert.ok(A.every((v) => v >= 0 && v < 1));
});
test('script entries out of time order still fire at their time (sorted copy, input untouched)', async () => {
  const { makeScript } = await import('../../glyphkit/sim.js');
  const entries = [[1.0, { press: 'k' }], [0.5, { press: 'j' }]];
  const s = makeScript(entries);
  assert.deepEqual(s.step(0.5).press, ['j']);
  assert.deepEqual(s.step(1.0).press, ['k']);
  assert.equal(entries[0][0], 1.0, 'caller array not mutated');
});
test('extra script fields are held state (twin-stick aim / fire without press-string hacks)', async () => {
  const { makeScript } = await import('../../glyphkit/sim.js');
  const s = makeScript([[0, { move: [1, 0], aim: 1.57, fire: 1 }], [1, { fire: 0 }], [2, { aim: 0 }]]);
  let i = s.step(0); assert.equal(i.aim, 1.57); assert.equal(i.fire, 1); assert.deepEqual(i.move, [1, 0]); assert.deepEqual(i.press, []);
  i = s.step(0.5); assert.equal(i.fire, 1, 'held between entries');
  i = s.step(1); assert.equal(i.fire, 0); assert.equal(i.aim, 1.57);
  i = s.step(2); assert.equal(i.aim, 0); assert.deepEqual(i.move, [1, 0]);
});
test('keyboard move keys are configurable', async () => {
  const { keyboard } = await import('../../glyphkit/sim.js');
  const L = {}; const target = { addEventListener: (n, f) => { L[n] = f; } };
  const kb = keyboard(target, { move: { up: ['w'], down: ['s'], left: ['a'], right: ['d'] } });
  L.keydown({ key: 'ArrowUp', preventDefault() {} });
  assert.deepEqual(kb.read().move, [0, 0], 'arrows no longer move');
  L.keydown({ key: 'w', preventDefault() {} });
  assert.deepEqual(kb.read().move, [0, 1]);
});
