import * as THREE from 'three';
// ---- glyph lattice in UV space (rows of letters wrapping the surface) ----
// One glyph per cell of a UV grid whose cell is one glyph (gw x gh metres), odd rows shifted half a cell.
// The metres-per-UV scale is the median over triangles, taken PER GEOMETRY GROUP: a BoxGeometry has one group per
// face and faces of different sizes have different scales (pitfall: a 4x1 m wall face got glyphs 4x too wide when
// one scale was used for the whole box). Lathes/spheres have no groups -> one scale, so rows line up all round.
export function uvLattice(geo, gw, gh) {
  const groups = geo.groups && geo.groups.length ? geo.groups : [{ start: 0, count: Infinity }];
  if (groups.length > 1) return groups.flatMap((g) => latticeRange(geo, gw, gh, g.start, g.count));
  return latticeRange(geo, gw, gh, 0, Infinity);
}
function latticeRange(geo, gw, gh, start, count) {
  const pos = geo.attributes.position, uv = geo.attributes.uv, nor = geo.attributes.normal;
  const all = geo.index ? geo.index.array : [...Array(pos.count).keys()];
  const idx = Array.prototype.slice.call(all, start, Math.min(all.length, start + count));
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  const a = new THREE.Vector2(), b = new THREE.Vector2(), c = new THREE.Vector2();
  const lu = [], lv = [];
  for (let t = 0; t < idx.length; t += 3) {
    A.fromBufferAttribute(pos, idx[t]); B.fromBufferAttribute(pos, idx[t + 1]); C.fromBufferAttribute(pos, idx[t + 2]);
    a.fromBufferAttribute(uv, idx[t]); b.fromBufferAttribute(uv, idx[t + 1]); c.fromBufferAttribute(uv, idx[t + 2]);
    const e1 = B.clone().sub(A), e2 = C.clone().sub(A), d1 = b.clone().sub(a), d2 = c.clone().sub(a);
    const det = d1.x * d2.y - d2.x * d1.y;
    if (Math.abs(det) < 1e-9) continue;
    lu.push(e1.clone().multiplyScalar(d2.y).sub(e2.clone().multiplyScalar(d1.y)).divideScalar(det).length());
    lv.push(e2.clone().multiplyScalar(d1.x).sub(e1.clone().multiplyScalar(d2.x)).divideScalar(det).length());
  }
  const med = (arr) => arr.sort((x, y) => x - y)[Math.floor(arr.length / 2)] || 1;
  const du = gw * 0.95 / med(lu), dv = gh * 0.98 / med(lv);
  const out = [], seen = new Set();
  const P = new THREE.Vector3(), N = new THREE.Vector3(), NA = new THREE.Vector3(), NB = new THREE.Vector3(), NC = new THREE.Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    a.fromBufferAttribute(uv, idx[t]); b.fromBufferAttribute(uv, idx[t + 1]); c.fromBufferAttribute(uv, idx[t + 2]);
    const det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    if (Math.abs(det) < 1e-12) continue;
    const u0 = Math.min(a.x, b.x, c.x), u1 = Math.max(a.x, b.x, c.x), v0 = Math.min(a.y, b.y, c.y), v1 = Math.max(a.y, b.y, c.y);
    for (let j = Math.ceil(v0 / dv); j * dv < v1; j++) {
      const v = j * dv, shift = (j % 2) * 0.5 * du;
      for (let i = Math.ceil((u0 - shift) / du); i * du + shift < u1; i++) {
        const u = i * du + shift;
        const w1 = ((b.y - c.y) * (u - c.x) + (c.x - b.x) * (v - c.y)) / det;
        const w2 = ((c.y - a.y) * (u - c.x) + (a.x - c.x) * (v - c.y)) / det;
        const w3 = 1 - w1 - w2;
        if (w1 < -1e-6 || w2 < -1e-6 || w3 < -1e-6) continue;
        A.fromBufferAttribute(pos, idx[t]); B.fromBufferAttribute(pos, idx[t + 1]); C.fromBufferAttribute(pos, idx[t + 2]);
        P.set(0, 0, 0).addScaledVector(A, w1).addScaledVector(B, w2).addScaledVector(C, w3);
        const k = `${P.x.toFixed(3)},${P.y.toFixed(3)},${P.z.toFixed(3)}`;
        if (seen.has(k)) continue; seen.add(k);
        NA.fromBufferAttribute(nor, idx[t]); NB.fromBufferAttribute(nor, idx[t + 1]); NC.fromBufferAttribute(nor, idx[t + 2]);
        N.set(0, 0, 0).addScaledVector(NA, w1).addScaledVector(NB, w2).addScaledVector(NC, w3).normalize();
        out.push({ pos: [P.x, P.y, P.z], nrm: [N.x, N.y, N.z], seed: i * 7.13 + j * 131.7 });
      }
    }
  }
  return out;
}
