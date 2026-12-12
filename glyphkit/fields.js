// Ground fields: where the ground lattice shows water, paving, nothing (solid), and how dense the grass is.
// One shape description generates BOTH the JS functions (gameplay, collision, placement) and the GLSL functions
// (rendering), so the two can never drift (pitfall: hand-copied GLSL masks drifted from the JS ones).
//
// makeFields({ water, river, paths, solids, grass })
//   water:  [[cx, cz, rx, rz], ...]                ellipses (ponds, lakes)
//   river:  { z0, amp, k, half } | null            z = z0 + amp*sin(k*x), half width
//   paths:  [{ seg:[x1,z1,x2,z2], w } | { circle:[x,z,r] }, ...]
//   solids: [[cx, cz, w, d], ...]                  boxes: no ground glyphs, no grass (houses, pillars)
//   grass:  false | { base, wave, reeds }          the cover density field (coverField density 'field', the grass
//           preset's default). OFF by default: pass grass: {} (or cover: {}) for a noisy meadow + reeds at shores.
// Returns { waterMask, pathMask, solidMask, grassDensity, hasCover, GLSL }. Every function takes world (x, z).
// A game with no ground at all (side view, space) just skips the ground/grass fields; DEFAULT_FIELDS is used.

export function makeFields({ water = [], river = null, paths = [], solids = [], grass = false, cover = undefined } = {}) {
  const g = cover !== undefined ? cover : grass;
  const G = g === false || g == null ? null : { base: 0.55, wave: 1, reeds: true, ...(g === true ? {} : g) };
  const segDist = (x, z, [x1, z1, x2, z2]) => {
    const dx = x2 - x1, dz = z2 - z1, L = dx * dx + dz * dz;
    const t = L > 0 ? Math.min(Math.max(((x - x1) * dx + (z - z1) * dz) / L, 0), 1) : 0;
    return Math.hypot(x - (x1 + t * dx), z - (z1 + t * dz));
  };
  // NOTE start at -9, not 0: "0" means "on the shoreline" (pitfall: JS started at 0, GLSL at -9 -> no trees placed)
  function waterMask(x, z) {
    let m = -9;
    for (const [cx, cz, rx, rz] of water) m = Math.max(m, 1 - Math.hypot((x - cx) / rx, (z - cz) / rz));
    if (river) m = Math.max(m, 1 - Math.abs(z - (river.z0 + river.amp * Math.sin(x * river.k))) / river.half);
    return m;
  }
  function pathMask(x, z) {
    for (const p of paths) {
      if (p.seg && segDist(x, z, p.seg) < p.w) return 1;
      if (p.circle && Math.hypot(x - p.circle[0], z - p.circle[1]) < p.circle[2]) return 1;
    }
    return 0;
  }
  function solidMask(x, z, pad = 0) {
    for (const [cx, cz, w, d] of solids) if (Math.abs(x - cx) < w / 2 + pad && Math.abs(z - cz) < d / 2 + pad) return 1;
    return 0;
  }
  function grassDensity(x, z) {
    if (!G) return 0;
    const w = waterMask(x, z);
    if (w > 0) return 0;
    if (pathMask(x, z) > 0 || solidMask(x, z, 0.5) > 0) return 0;
    if (G.reeds && w > -0.25) return 1;            // reeds hug the water
    const n = G.base + G.wave * (0.3 * Math.sin(x * 0.21 + 1.3) * Math.cos(z * 0.17 - 0.4) + 0.25 * Math.sin(x * 0.53 + z * 0.41));
    return Math.min(Math.max(n, 0), 1);
  }
  const f = (v) => (+v).toFixed(4);
  const GLSL = /* glsl */`
float segDist(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; float L = dot(d, d); float t = L > 0.0 ? clamp(dot(p - a, d) / L, 0.0, 1.0) : 0.0; return length(p - (a + t * d)); }
float waterMask(vec2 p){
  float m = -9.0;
  ${water.map(([cx, cz, rx, rz]) => `m = max(m, 1.0 - length((p - vec2(${f(cx)}, ${f(cz)})) / vec2(${f(rx)}, ${f(rz)})));`).join('\n  ')}
  ${river ? `m = max(m, 1.0 - abs(p.y - (${f(river.z0)} + ${f(river.amp)} * sin(p.x * ${f(river.k)}))) / ${f(river.half)});` : ''}
  return m;
}
float pathMask(vec2 p){
  ${paths.map((q) => (q.seg ? `if (segDist(p, vec2(${f(q.seg[0])}, ${f(q.seg[1])}), vec2(${f(q.seg[2])}, ${f(q.seg[3])})) < ${f(q.w)}) return 1.0;`
    : `if (length(p - vec2(${f(q.circle[0])}, ${f(q.circle[1])})) < ${f(q.circle[2])}) return 1.0;`)).join('\n  ')}
  return 0.0;
}
float solidMaskPad(vec2 p, float pad){
  ${solids.map(([cx, cz, w, d]) => `if (abs(p.x - ${f(cx)}) < ${f(w / 2)} + pad && abs(p.y - ${f(cz)}) < ${f(d / 2)} + pad) return 1.0;`).join('\n  ')}
  return 0.0;
}
float solidMask(vec2 p){ return solidMaskPad(p, 0.0); }
float grassDensity(vec2 p){
  ${G ? `float w = waterMask(p);
  if (w > 0.0) return 0.0;
  if (pathMask(p) > 0.0 || solidMaskPad(p, 0.5) > 0.0) return 0.0;
  ${G.reeds ? 'if (w > -0.25) return 1.0;' : ''}
  float n = ${f(G.base)} + ${f(G.wave)} * (0.3 * sin(p.x * 0.21 + 1.3) * cos(p.y * 0.17 - 0.4) + 0.25 * sin(p.x * 0.53 + p.y * 0.41));
  return clamp(n, 0.0, 1.0);` : 'return 0.0;'}
}
`;
  return { waterMask, pathMask, solidMask, grassDensity, hasCover: !!G, GLSL };
}

export const DEFAULT_FIELDS = makeFields({ grass: false });
