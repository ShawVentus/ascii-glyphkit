// Pitfall: JS gameplay masks and GLSL render masks drifting apart (grass drawn on paths, walking on water
// that renders as grass...). Both are generated from the same constants in world.js; these tests check
// the JS side behaves and that every constant made it into the GLSL string.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PONDS, HOUSES, LANTERNS, RIVER, waterMask, pathMask, inBuilding, grassDensity, WORLD_GLSL } from '../world.js';

test('no grass on water, paths or houses', () => {
  for (let x = -55; x < 55; x += 0.7) for (let z = -45; z < 32; z += 0.7) {
    const g = grassDensity(x, z);
    if (waterMask(x, z) > 0 || pathMask(x, z) > 0 || inBuilding(x, z) > 0) assert.equal(g, 0, `${x},${z}`);
    assert.ok(g >= 0 && g <= 1);
  }
});
test('pond centres are water, house centres are buildings, lanterns stand on dry ground', () => {
  for (const [cx, cz] of PONDS) assert.ok(waterMask(cx, cz) > 0.9);
  for (const [cx, cz] of HOUSES) assert.equal(inBuilding(cx, cz), 1);
  for (const [x, z] of LANTERNS) { assert.ok(waterMask(x, z) < 0); assert.equal(inBuilding(x, z, 0.3), 0); }
});
test('houses do not overlap each other or the water', () => {
  for (let i = 0; i < HOUSES.length; i++) {
    const [cx, cz, w, d] = HOUSES[i];
    for (const [px, pz] of [[cx - w / 2, cz - d / 2], [cx + w / 2, cz + d / 2], [cx, cz]]) assert.ok(waterMask(px, pz) < 0, `house ${i}`);
    for (let j = i + 1; j < HOUSES.length; j++) {
      const [bx, bz, bw, bd] = HOUSES[j];
      assert.ok(Math.abs(cx - bx) > (w + bw) / 2 || Math.abs(cz - bz) > (d + bd) / 2, `houses ${i},${j} overlap`);
    }
  }
});
test('every constant is present in the GLSL masks', () => {
  for (const [cx, cz] of PONDS) assert.ok(WORLD_GLSL.includes(cx.toFixed(3)) && WORLD_GLSL.includes(cz.toFixed(3)));
  for (const [cx, cz] of HOUSES) assert.ok(WORLD_GLSL.includes(cx.toFixed(3)) && WORLD_GLSL.includes(cz.toFixed(3)));
  assert.ok(WORLD_GLSL.includes(RIVER.z0.toFixed(3)));
});
test('JS water mask starts negative like the GLSL one (pitfall found by these tests: JS started at 0)', () => {
  assert.ok(waterMask(3, -14) < -1, 'far from water must be clearly negative');
  assert.ok(WORLD_GLSL.includes('float m = -9.0;'));
});
