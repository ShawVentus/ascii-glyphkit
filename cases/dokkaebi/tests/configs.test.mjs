// Every world config (cases/dokkaebi/config/*.js) must describe a playable world. A new game adds a config file;
// these checks catch layouts that render fine but break gameplay (spawn in a wall, lantern in a pond...).
import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLDS } from '../config/index.js';
import { makeWorld } from '../world.js';

import { NSW } from '../../../glyphkit/limits.js';
const NLAN = NSW;
for (const [name, C] of Object.entries(WORLDS)) {
  const W = makeWorld(C);
  const inBounds = (x, z) => x > C.bounds.x[0] && x < C.bounds.x[1] && z > C.bounds.z[0] && z < C.bounds.z[1];
  test(`${name}: required fields`, () => {
    for (const k of ['name', 'title', 'bounds', 'houses', 'lanterns', 'paths', 'spawn', 'enemies', 'wisps', 'grass', 'lightPresets', 'camera']) assert.ok(C[k] !== undefined, k);
    assert.equal(C.lightPresets.length, 3);
    for (const p of C.lightPresets) for (const k of ['moon', 'amb', 'dir']) assert.ok(p[k].length === 3 && p[k].every(Number.isFinite), k);
    for (const c of [C.grass.colorA, C.grass.colorB]) assert.ok(c.every((v) => v >= 0 && v <= 1));
  });
  test(`${name}: lanterns fit the shader slots and stand on dry open ground`, () => {
    assert.ok(C.lanterns.length <= NLAN - 1, `${C.lanterns.length} lanterns, max ${NLAN - 1} (last slot = windows)`);
    for (const [x, z] of C.lanterns) { assert.ok(W.waterMask(x, z) < 0, `lantern ${x},${z} in water`); assert.equal(W.inBuilding(x, z, 0.3), 0); assert.ok(inBounds(x, z)); }
  });
  test(`${name}: houses are on land and do not overlap`, () => {
    C.houses.forEach(([cx, cz, w, d], i) => {
      for (const [px, pz] of [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx - w / 2, cz + d / 2], [cx + w / 2, cz + d / 2], [cx, cz]]) assert.ok(W.waterMask(px, pz) < 0, `house ${i} touches water`);
      C.houses.forEach(([bx, bz, bw, bd], j) => { if (j > i) assert.ok(Math.abs(cx - bx) > (w + bw) / 2 || Math.abs(cz - bz) > (d + bd) / 2, `houses ${i},${j} overlap`); });
    });
  });
  test(`${name}: spawn, enemies and wisps are reachable`, () => {
    const [sx, sz] = C.spawn;
    assert.equal(W.inBuilding(sx, sz, 0.5), 0, 'spawn inside a house'); assert.ok(inBounds(sx, sz));
    for (const [x, z] of C.enemies) { assert.equal(W.inBuilding(x, z, 0.4), 0, `enemy ${x},${z}`); assert.ok(inBounds(x, z)); }
    for (const [x, z] of C.wisps) { assert.equal(W.inBuilding(x, z, 0.4), 0, `wisp ${x},${z}`); assert.ok(inBounds(x, z)); }
  });
  test(`${name}: there is grass, water and path to look at`, () => {
    let grass = 0, water = 0, path = 0, n = 0;
    for (let x = C.bounds.x[0]; x < C.bounds.x[1]; x += 1) for (let z = C.bounds.z[0]; z < C.bounds.z[1]; z += 1) {
      n++; if (W.grassDensity(x, z) > 0.3) grass++; if (W.waterMask(x, z) > 0) water++; if (W.pathMask(x, z) > 0) path++;
    }
    assert.ok(grass / n > 0.3, `grass ${(grass / n * 100).toFixed(1)}%`); assert.ok(water > 20, 'no water'); assert.ok(path > 20, 'no path');
  });
}
