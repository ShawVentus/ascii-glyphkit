// A NaN or a missing field in a pose freezes or explodes the whole character (every glyph shell inherits it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { POSES, BASE, walkPose, lerpPose } from '../poses.js';

const keys = Object.keys(BASE).sort();
test('every pose has every field, all finite', () => {
  for (const [name, p] of Object.entries(POSES)) { assert.deepEqual(Object.keys(p).sort(), keys, name); for (const k of keys) assert.ok(Number.isFinite(p[k]), `${name}.${k}`); }
});
test('walk cycle is finite and continuous', () => {
  for (const sp of [0, 0.3, 1, 2, 5]) {
    let prev = walkPose(0, sp);
    for (let ph = 0.01; ph < 20; ph += 0.01) {
      const p = walkPose(ph, sp);
      for (const k of keys) { assert.ok(Number.isFinite(p[k])); assert.ok(Math.abs(p[k] - prev[k]) < 0.1, `${k} jumps at phase ${ph}`); }
      prev = p;
    }
  }
});
test('standing still walks in place = idle pose (no twitch at speed 0)', () => {
  const p = walkPose(1.234, 0);
  for (const k of ['lX', 'rX', 'chestRy']) assert.ok(Math.abs(p[k]) < 1e-9, k);
});
test('lerpPose hits both ends', () => {
  const a = POSES.STAND, b = POSES.LAND;
  assert.deepEqual(lerpPose(a, b, 0), a); for (const k of keys) assert.ok(Math.abs(lerpPose(a, b, 1)[k] - b[k]) < 1e-12);
});
test('hero keeps both feet roughly on the ground in every pose (hips not below knee height)', () => {
  for (const [name, p] of Object.entries(POSES)) assert.ok(p.hipsY >= 0.45 && p.hipsY <= 1.0, `${name} hipsY ${p.hipsY}`);
});
