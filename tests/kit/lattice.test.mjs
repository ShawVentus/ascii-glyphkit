// Pitfall: glyphs scattered at random on the character looked chaotic; the reference has letters in tidy rows
// wrapping the body. uvLattice lays one glyph per cell of a UV grid sized to the glyph, every other row offset.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { uvLattice } from '../../glyphkit/lattice.js';

const geo = new THREE.CylinderGeometry(0.2, 0.3, 0.9, 28, 4, true);
const GW = 0.04, GH = 0.056;
const pts = uvLattice(geo, GW, GH);

test('no duplicate glyphs', () => {
  const keys = new Set(pts.map((p) => p.pos.map((v) => v.toFixed(3)).join()));
  assert.equal(keys.size, pts.length);
});
test('glyph count matches surface area / glyph cell (tight, no big gaps)', () => {
  const area = Math.PI * (0.2 + 0.3) * Math.hypot(0.9, 0.1);
  const expect = area / (GW * GH);
  assert.ok(pts.length > expect * 0.8 && pts.length < expect * 1.4, `${pts.length} vs ~${expect.toFixed(0)}`);
});
test('glyphs sit in rows (few distinct heights)', () => {
  const ys = new Set(pts.map((p) => p.pos[1].toFixed(3)));
  assert.ok(ys.size < pts.length / 10, `${ys.size} rows for ${pts.length} glyphs`);
});
test('normals point outwards', () => {
  for (const p of pts) assert.ok(p.pos[0] * p.nrm[0] + p.pos[2] * p.nrm[2] > 0);
});
test('box faces of different sizes all get glyph-sized cells (per-face scale)', () => {
  const box = new THREE.BoxGeometry(4, 1, 0.5);
  const p = uvLattice(box, 0.1, 0.15);
  // count glyphs on the big +z face (4 x 1 m) and the small +x face (0.5 x 1 m)
  const front = p.filter((q) => q.nrm[2] > 0.9).length, side = p.filter((q) => q.nrm[0] > 0.9).length;
  const ef = (4 * 1) / (0.1 * 0.15), es = (0.5 * 1) / (0.1 * 0.15);
  assert.ok(front > ef * 0.75 && front < ef * 1.4, `front ${front} vs ~${ef.toFixed(0)}`);
  assert.ok(side > es * 0.6 && side < es * 1.6, `side ${side} vs ~${es.toFixed(0)}`);
});
