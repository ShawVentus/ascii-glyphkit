// Pitfall: JS gameplay masks and GLSL render masks drifting apart (grass drawn on paths, walking on water that
// renders as grass). makeFields generates both from one description; the browser contract test compares them on
// the GPU, these check the JS side and that the GLSL carries every constant.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFields, DEFAULT_FIELDS } from '../../glyphkit/fields.js';

const F = makeFields({ water: [[0, 0, 4, 2]], river: { z0: 20, amp: 2, k: 0.1, half: 1.5 }, paths: [{ seg: [-10, -6, 10, -6], w: 0.8 }, { circle: [8, 8, 2] }], solids: [[-8, 8, 3, 2]], grass: {} });
test('no grass on water, paths or solids; density in [0,1]', () => {
  for (let x = -15; x < 15; x += 0.5) for (let z = -10; z < 25; z += 0.5) {
    const g = F.grassDensity(x, z);
    if (F.waterMask(x, z) > 0 || F.pathMask(x, z) > 0 || F.solidMask(x, z) > 0) assert.equal(g, 0, `${x},${z}`);
    assert.ok(g >= 0 && g <= 1);
  }
});
test('shapes land where described', () => {
  assert.ok(F.waterMask(0, 0) > 0.9); assert.ok(F.waterMask(0, 20) > 0.9 || F.waterMask(0, 20 + 2 * Math.sin(0)) > 0.9);
  assert.equal(F.pathMask(0, -6), 1); assert.equal(F.pathMask(8, 8), 1); assert.equal(F.solidMask(-8, 8), 1);
  assert.equal(F.solidMask(-8, 8 + 1.2), 0); assert.equal(F.solidMask(-8, 8 + 1.2, 0.5), 1);
});
test('water mask starts at -9 in JS and GLSL (pitfall: JS started at 0 = "on the shore" everywhere; no trees got placed)', () => {
  assert.ok(F.waterMask(10, -20) < -1);
  assert.ok(F.GLSL.includes('float m = -9.0;'));
});
test('every constant made it into the GLSL', () => {
  for (const v of [4, 2, 20, 0.1, 1.5, -10, -6, 0.8, 8, -8]) assert.ok(F.GLSL.includes(v.toFixed(4)), String(v));
});
test('grass:false means no grass anywhere; default fields are empty', () => {
  const N = makeFields({ grass: false });
  assert.equal(N.grassDensity(1, 1), 0); assert.equal(DEFAULT_FIELDS.grassDensity(0, 0), 0); assert.ok(DEFAULT_FIELDS.waterMask(0, 0) < 0);
  assert.ok(N.GLSL.includes('float grassDensity(vec2 p){\n  return 0.0;'));
});
test('grass is OFF unless asked for (pitfall: every game came out as a meadow); grass: {} and cover: {} opt in', () => {
  const D = makeFields({ water: [[0, 0, 4, 2]] });
  assert.equal(D.hasCover, false); assert.ok(D.GLSL.includes('float grassDensity(vec2 p){\n  return 0.0;'));
  for (const opt of [{ grass: {} }, { cover: {} }, { grass: true }]) {
    const G = makeFields({ water: [[0, 0, 4, 2]], ...opt });
    assert.equal(G.hasCover, true, JSON.stringify(opt));
    let any = 0; for (let x = 5; x < 30; x += 0.7) any += G.grassDensity(x, 9);
    assert.ok(any > 0, JSON.stringify(opt));
  }
  assert.equal(makeFields({ grass: {}, cover: false }).hasCover, false, 'cover wins over grass');
});
