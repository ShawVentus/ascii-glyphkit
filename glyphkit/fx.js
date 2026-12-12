// Particle effect presets in the glyph style, built only on kit.particles() (pool.emit). DOM-free and
// deterministic: every random number comes from kit.rnd, so ?t= frames and tests repeat exactly.
//
//   const pool = kit.particles(4000); scene.add(pool.mesh);
//   const fx = makeFx(kit, pool);
//   fx.burst('explosion', x, y, z, { scale: 1.5 });                    // one-shot
//   const fire = fx.emitter('fire', { x, y, z });                      // continuous
//   each sim step: fire.update(dt); pool.step(dt);     fire.setPosition(x, y, z); fire.stop();
//
// Options (all presets): scale (size, spread and speed), count (multiplies how many glyphs), color ([r,g,b];
// replaces the palette, >1 blooms), dir ([x,y,z], for directional presets), plus preset-specific ones listed in
// PRESETS[name].opts. Colours above 1.0 bloom; smoke, dust, ink, leaves, confetti stay below 1 on purpose.
// Glyph choice: a preset names a preferred charset (FLAME, SMOKE, ...: part of DEFAULT_CHARSETS) and a fallback
// (e.g. FLAME -> WISP) used only if a game builds its kit without the defaults.

// The preferred sets now ship in DEFAULT_CHARSETS (glyphkit/charsets.js); re-exported for older call sites.
export { FX_CHARSETS } from './charsets.js';

const TAU = Math.PI * 2;

export function makeFx(kit, pool) {
  const R = kit.rnd, S = kit.S;
  const pick = (want, fallback) => (want in S ? want : fallback);
  const rr = (a, b) => a + R() * (b - a);
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
  const mix = (a, b, k) => a.map((c, i) => c + (b[i] - c) * k);

  // e(): emit through the pool with the call's options applied (scale, color override)
  function mk(o) {
    const s = o.scale ?? 1;
    return (x, y, z, vx, vy, vz, life, col, set, size, grav = 0, drag = 0) =>
      pool.emit(x, y, z, vx * s, vy * s, vz * s, life, o.color || col, set, size * s, grav * s, drag);
  }
  const n = (base, o) => Math.max(1, Math.round(base * (o.count ?? 1)));

  // jagged line from a to b (midpoint displacement), glyphs on it; used by lightning and zap
  function bolt(e, a, b, o, { col, set, rough = 0.25, depth = 5, life = 0.18, size = 0.08, branch = 0.3 }) {
    let pts = [a, b];
    let amp = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * rough;
    for (let d = 0; d < depth; d++) {
      const out = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1], q = pts[i];
        out.push([(p[0] + q[0]) / 2 + rr(-amp, amp), (p[1] + q[1]) / 2 + rr(-amp, amp) * 0.6, (p[2] + q[2]) / 2 + rr(-amp, amp)], q);
      }
      pts = out; amp *= 0.55;
    }
    const s = o.scale ?? 1, step = size * s * 0.9;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), k = Math.max(1, Math.ceil(L / step));
      for (let j = 0; j < k; j++) { const t = j / k; e(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, 0, 0, 0, life * rr(0.7, 1.2), col, set, size); }
      if (R() < branch * 0.15 && depth > 2) bolt(e, p, [p[0] + rr(-1, 1) * L * 3, p[1] - rr(0.2, 1) * L * 3, p[2] + rr(-1, 1) * L * 3], o, { col: col.map((c) => c * 0.7), set, rough, depth: 3, life: life * 0.8, size: size * 0.8, branch: 0 });
    }
    return pts;
  }

  // Every preset: kind 'burst' | 'emitter' | 'both'; glow: blooms (colour > 1); burst(e,x,y,z,o); tick(e,x,y,z,o,dt,state)
  const PRESETS = {
    fire: {
      kind: 'emitter', glow: true, about: 'continuous flame: white-yellow core, orange body, red tips, a few embers and smoke',
      tick(e, x, y, z, o, dt, st) {
        const s = o.scale ?? 1;
        st.acc = (st.acc || 0) + dt * 240 * (o.count ?? 1);
        for (; st.acc >= 1; st.acc--) {
          const a = R() * TAU, r = Math.sqrt(R()) * 0.28 * s, h = R();
          const col = h < 0.3 ? [3.0, 2.4, 1.0] : h < 0.8 ? [2.6, 1.0, 0.25] : [1.5, 0.3, 0.1];
          e(x + Math.cos(a) * r, y + R() * 0.08 * s, z + Math.sin(a) * r, -Math.cos(a) * r * 2.2, rr(1.0, 2.0) * (1.1 - h * 0.4), -Math.sin(a) * r * 2.2, rr(0.25, 0.55) * (1.1 - r / s), col, pick('FLAME', 'WISP'), rr(0.08, 0.13), -0.5, 1.4);
        }
        if (R() < dt * 5) e(x + rr(-0.1, 0.1) * s, y + 0.4 * s, z + rr(-0.1, 0.1) * s, rr(-0.3, 0.3), rr(1, 1.8), rr(-0.3, 0.3), rr(1.2, 2.2), [2.2, 0.75, 0.2], 'EMBER', 0.045, -0.4, 0.6);
        if (R() < dt * 5) e(x + rr(-0.1, 0.1) * s, y + 0.6 * s, z + rr(-0.1, 0.1) * s, rr(-0.2, 0.2), rr(0.35, 0.6), rr(-0.2, 0.2), rr(1.2, 2.0), [0.24, 0.23, 0.25], pick('SMOKE', 'HALO'), rr(0.09, 0.14), -0.15, 0.8);
      },
    },
    smoke: {
      kind: 'both', glow: false, about: 'grey puffs that rise, slow down and drift',
      burst(e, x, y, z, o) { for (let i = 0; i < n(40, o); i++) { const a = R() * TAU, r = R() * 0.3; e(x + Math.cos(a) * r, y + R() * 0.2, z + Math.sin(a) * r, Math.cos(a) * rr(0.3, 0.9), rr(0.5, 1.3), Math.sin(a) * rr(0.3, 0.9), rr(1.5, 2.8), [0.42, 0.42, 0.45].map((c) => c * rr(0.7, 1.1)), pick('SMOKE', 'HALO'), rr(0.1, 0.17), -0.1, 1.4); } },
      tick(e, x, y, z, o, dt, st) { st.acc = (st.acc || 0) + dt * 14 * (o.count ?? 1); for (; st.acc >= 1; st.acc--) e(x + rr(-0.12, 0.12), y, z + rr(-0.12, 0.12), rr(-0.15, 0.15) + (o.wind || 0), rr(0.6, 1.1), rr(-0.15, 0.15), rr(2, 3.4), [0.4, 0.4, 0.43].map((c) => c * rr(0.7, 1.1)), pick('SMOKE', 'HALO'), rr(0.1, 0.18), -0.12, 0.7); },
    },
    sparks: {
      kind: 'burst', glow: true, about: 'impact sparks: fast, bouncing on the floor, white-hot to orange', opts: 'dir',
      burst(e, x, y, z, o) {
        const d = norm(o.dir || [0, 1, 0]);
        for (let i = 0; i < n(70, o); i++) {
          const v = rr(2.5, 6), sp = 0.9;
          const dv = norm([d[0] + rr(-sp, sp), d[1] + rr(-sp, sp), d[2] + rr(-sp, sp)]);
          e(x, y, z, dv[0] * v, dv[1] * v, dv[2] * v, rr(0.3, 0.8), R() < 0.4 ? [2.8, 2.4, 1.5] : [2.6, 1.1, 0.3], 'SPARK', rr(0.06, 0.1), 9, 0.8);
        }
      },
    },
    embers: {
      kind: 'both', glow: true, about: 'glowing embers floating up and drifting',
      burst(e, x, y, z, o) { for (let i = 0; i < n(30, o); i++) e(x + rr(-0.3, 0.3), y + rr(0, 0.2), z + rr(-0.3, 0.3), rr(-0.5, 0.5), rr(0.6, 1.8), rr(-0.5, 0.5), rr(1.5, 3), [2.4, rr(0.5, 0.9), 0.2], 'EMBER', rr(0.05, 0.08), -0.3, 0.6); },
      tick(e, x, y, z, o, dt, st) { st.acc = (st.acc || 0) + dt * 10 * (o.count ?? 1); for (; st.acc >= 1; st.acc--) e(x + rr(-0.3, 0.3), y, z + rr(-0.3, 0.3), rr(-0.4, 0.4), rr(0.5, 1.4), rr(-0.4, 0.4), rr(1.8, 3.2), [2.4, rr(0.5, 0.9), 0.2], 'EMBER', rr(0.05, 0.08), -0.3, 0.6); },
    },
    explosion: {
      kind: 'burst', glow: true, about: 'white flash core, orange fireball, flying debris and a rising smoke ring',
      burst(e, x, y, z, o) {
        for (let i = 0; i < n(22, o); i++) { const d = norm([rr(-1, 1), rr(-1, 1), rr(-1, 1)]), v = rr(1, 3); e(x + d[0] * 0.2, y + d[1] * 0.2, z + d[2] * 0.2, d[0] * v, d[1] * v, d[2] * v, rr(0.12, 0.28), [2.6, 2.2, 1.5], 'GLOW', rr(0.1, 0.14), 0, 5); }   // few: 60 overlapping white glyphs bloom into a featureless blob
        for (let i = 0; i < n(120, o); i++) { const d = norm([rr(-1, 1), rr(-0.6, 1), rr(-1, 1)]), v = rr(2.5, 6.5); e(x, y, z, d[0] * v, d[1] * v, d[2] * v, rr(0.35, 0.8), R() < 0.5 ? [3.0, 1.5, 0.35] : [2.6, 0.7, 0.15], pick('FLAME', 'EMBER'), rr(0.08, 0.13), 0, 4.5); }
        for (let i = 0; i < n(40, o); i++) { const d = norm([rr(-1, 1), rr(0.3, 1.2), rr(-1, 1)]), v = rr(3, 7); e(x, y, z, d[0] * v, d[1] * v, d[2] * v, rr(0.8, 1.6), [0.55, 0.5, 0.45], 'ROCK', rr(0.05, 0.08), 12, 0.3); }
        for (let i = 0; i < n(32, o); i++) { const a = i / n(32, o) * TAU; e(x + Math.cos(a) * 0.3, y - 0.1, z + Math.sin(a) * 0.3, Math.cos(a) * rr(1.6, 2.4), rr(0.2, 0.7), Math.sin(a) * rr(1.6, 2.4), rr(1.2, 2.0), [0.26, 0.25, 0.25], pick('SMOKE', 'HALO'), rr(0.12, 0.18), -0.1, 1.6); }
        if (kit.ripple && o.shock !== false) kit.ripple(x, z, 1.5 * (o.scale ?? 1));
      },
    },
    dust: {
      kind: 'burst', glow: false, about: 'footstep / landing puff: low, spreading sideways, brown-grey',
      burst(e, x, y, z, o) { for (let i = 0; i < n(30, o); i++) { const a = R() * TAU, v = rr(0.8, 2.0); e(x + Math.cos(a) * 0.12, y + rr(0.06, 0.16), z + Math.sin(a) * 0.12, Math.cos(a) * v, rr(0.3, 0.9), Math.sin(a) * v, rr(0.5, 0.9), [0.9, 0.8, 0.62].map((c) => c * rr(0.75, 1.1)), pick('PUFF', 'ROCK'), rr(0.1, 0.15), -0.2, 3.5); } },
    },
    splash: {
      kind: 'burst', glow: true, about: 'water splash: a crown of droplets that fall back, plus a ripple ring on the water lattice',
      burst(e, x, y, z, o) {
        for (let i = 0; i < n(70, o); i++) { const a = R() * TAU, r = rr(0.6, 1.8); e(x + Math.cos(a) * 0.15, y, z + Math.sin(a) * 0.15, Math.cos(a) * r, rr(2.2, 4.2), Math.sin(a) * r, rr(0.5, 0.9), [0.85, 1.05, 1.6], 'WATER', rr(0.07, 0.1), 10, 0.3); }
        if (kit.ripple && o.ripple !== false) kit.ripple(x, z, 1.2 * (o.scale ?? 1));
      },
    },
    fireflies: {
      kind: 'emitter', glow: true, about: 'slow wandering points of yellow-green light in an area (opts.radius)', opts: 'radius',
      tick(e, x, y, z, o, dt, st) {
        const rad = o.radius ?? 3;
        if (!st.init) { st.init = true; for (let i = 0; i < n(30, o); i++) spawn(rr(0, 5)); }
        st.acc = (st.acc || 0) + dt * 7 * (o.count ?? 1); for (; st.acc >= 1; st.acc--) spawn(rr(3, 6));
        function spawn(life) { e(x + rr(-rad, rad), y + rr(0.3, 1.8), z + rr(-rad, rad), rr(-0.3, 0.3), rr(-0.12, 0.12), rr(-0.3, 0.3), life, [1.9, 2.4, 0.6], 'SPARK', rr(0.06, 0.085), 0, 0.05); }
      },
    },
    leaves: {
      kind: 'emitter', glow: false, about: 'falling leaves drifting down from a canopy (opts.radius, opts.height)', opts: 'radius, height',
      tick(e, x, y, z, o, dt, st) {
        const rad = o.radius ?? 2.5, h = o.height ?? 3;
        st.acc = (st.acc || 0) + dt * 12 * (o.count ?? 1);
        for (; st.acc >= 1; st.acc--) { const g = R(); e(x + rr(-rad, rad), y + h + rr(-0.3, 0.3), z + rr(-rad, rad), rr(-0.4, 0.4) + (o.wind || 0.3), rr(-0.2, 0), rr(-0.4, 0.4), rr(4, 6), g < 0.5 ? [0.85, 0.45, 0.15] : g < 0.8 ? [0.75, 0.62, 0.2] : [0.4, 0.65, 0.3], 'LEAF', rr(0.1, 0.14), 0.35, 0.9); }
      },
    },
    sparkle: {
      kind: 'burst', glow: true, about: 'magic sparkle: a star burst of violet-cyan glints',
      burst(e, x, y, z, o) { for (let i = 0; i < n(70, o); i++) { const d = norm([rr(-1, 1), rr(-0.4, 1), rr(-1, 1)]), v = rr(0.8, 2.4), c = R() < 0.5 ? [2.0, 1.0, 2.8] : [0.9, 2.0, 2.8]; e(x, y + 0.2, z, d[0] * v, d[1] * v, d[2] * v, rr(0.6, 1.2), c, 'SPARK', rr(0.06, 0.1), 0.6, 2.2); } },
    },
    portal: {
      kind: 'emitter', glow: true, about: 'magic portal: glyphs orbiting a vertical ring and spiralling inward (opts.radius)', opts: 'radius',
      tick(e, x, y, z, o, dt, st) {
        const rad = (o.radius ?? 0.9) * (o.scale ?? 1);
        st.acc = (st.acc || 0) + dt * 160 * (o.count ?? 1);
        for (; st.acc >= 1; st.acc--) {
          // glyphs born on the ring, drifting along it (tangent) and slightly inward: short lives keep the ring sharp
          const a = R() * TAU, r = rad * rr(0.9, 1.04), ca = Math.cos(a), sa = Math.sin(a), w = rr(0.5, 0.9), inw = rr(0.1, 0.4);
          e(x + ca * r, y + rad + sa * r, z, (-sa * w - ca * inw) * rad, (ca * w - sa * inw) * rad, 0, rr(0.35, 0.7), R() < 0.6 ? [1.8, 0.8, 2.8] : [0.7, 1.8, 2.8], 'SPARK', rr(0.06, 0.09), 0, 0.5);
        }
        if (R() < dt * 25) e(x + rr(-0.3, 0.3) * rad, y + rad + rr(-0.3, 0.3) * rad, z, 0, 0, 0, rr(0.3, 0.6), [0.6, 0.4, 1.1], 'HALO', rr(0.08, 0.12), 0, 0);   // dim swirl inside
      },
    },
    lightning: {
      kind: 'burst', glow: true, about: 'a jagged bolt with side branches between two points (opts.to = [x,y,z])', opts: 'to',
      burst(e, x, y, z, o) {
        const to = o.to || [x, y - 3, z];
        bolt(e, [x, y, z], to, o, { col: [2.2, 2.4, 3.2], set: pick('ZAP', 'CRACK'), rough: 0.22, depth: 5, life: 0.22, size: 0.085, branch: 1 });
        for (let i = 0; i < n(14, o); i++) e(to[0], to[1] + 0.05, to[2], rr(-2, 2), rr(0.5, 3), rr(-2, 2), rr(0.2, 0.5), [2.4, 2.6, 3.0], 'SPARK', 0.05, 8, 1);
      },
    },
    zap: {
      kind: 'burst', glow: true, about: 'electric zap: short arcs crackling out from a point (opts.radius)', opts: 'radius',
      burst(e, x, y, z, o) {
        const rad = (o.radius ?? 0.7) * (o.scale ?? 1);
        for (let i = 0; i < n(6, o); i++) { const d = norm([rr(-1, 1), rr(-1, 1), rr(-1, 1)]); bolt(e, [x, y, z], [x + d[0] * rad, y + d[1] * rad, z + d[2] * rad], o, { col: [0.9, 1.9, 3.0], set: pick('ZAP', 'CRACK'), rough: 0.3, depth: 3, life: 0.16, size: 0.06, branch: 0 }); }
      },
    },
    heal: {
      kind: 'both', glow: true, about: 'healing: green-white crosses rising in a column round the target',
      burst(e, x, y, z, o) { for (let i = 0; i < n(36, o); i++) { const a = R() * TAU, r = rr(0.2, 0.55); e(x + Math.cos(a) * r, y + rr(0, 0.6), z + Math.sin(a) * r, 0, rr(0.8, 1.6), 0, rr(0.7, 1.3), R() < 0.7 ? [0.6, 2.2, 0.9] : [1.8, 2.4, 1.8], pick('HEAL', 'GRID'), rr(0.06, 0.09), -0.2, 1.5); } },
      tick(e, x, y, z, o, dt, st) { st.acc = (st.acc || 0) + dt * 18 * (o.count ?? 1); for (; st.acc >= 1; st.acc--) { const a = R() * TAU, r = rr(0.25, 0.5); e(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, rr(0.6, 1.2), 0, rr(0.8, 1.4), [0.6, 2.0, 0.9], pick('HEAL', 'GRID'), rr(0.05, 0.08), 0, 1.2); } },
    },
    shockwave: {
      kind: 'burst', glow: true, about: 'a ring racing out along the ground, plus a ripple on water if any',
      burst(e, x, y, z, o) {
        const k = n(90, o);
        for (let ring = 0; ring < 2; ring++) for (let i = 0; i < k; i++) { const a = (i + rr(-0.3, 0.3)) / k * TAU + ring * 0.03, v = (5.5 - ring * 1.2) * rr(0.96, 1.04); e(x + Math.cos(a) * 0.2, y + 0.08 + ring * 0.08, z + Math.sin(a) * 0.2, Math.cos(a) * v, 0, Math.sin(a) * v, 0.55, ring ? [1.4, 1.9, 2.4] : [2.4, 2.6, 2.8], pick('ZAP', 'SLASH'), 0.08, 0, 2.2); }
        if (kit.ripple) kit.ripple(x, z, 1.4 * (o.scale ?? 1));
      },
    },
    splatter: {
      kind: 'burst', glow: false, about: 'dark-red (or ink, opts.color) drops sprayed along dir, falling and settling on the floor', opts: 'dir',
      burst(e, x, y, z, o) {
        const d = norm(o.dir || [1, 0.3, 0]);
        for (let i = 0; i < n(40, o); i++) { const v = rr(1.2, 4), sp = 0.55, dv = norm([d[0] + rr(-sp, sp), d[1] + rr(-sp, sp), d[2] + rr(-sp, sp)]); e(x, y, z, dv[0] * v, dv[1] * v, dv[2] * v, rr(1.8, 3), [0.8, 0.09, 0.08].map((c) => c * rr(0.75, 1.1)), pick('INK', 'EMBER'), rr(0.06, 0.1), 9, 0.6); }
      },
    },
    muzzle: {
      kind: 'burst', glow: true, about: 'muzzle flash: a short bright cone along dir and a whiff of smoke', opts: 'dir',
      burst(e, x, y, z, o) {
        const d = norm(o.dir || [1, 0, 0]);
        for (let i = 0; i < n(45, o); i++) { const v = rr(3, 9), sp = 0.22, dv = norm([d[0] + rr(-sp, sp), d[1] + rr(-sp, sp), d[2] + rr(-sp, sp)]); e(x, y, z, dv[0] * v, dv[1] * v, dv[2] * v, rr(0.07, 0.15), [3.0, 2.3, 1.2], R() < 0.6 ? 'SLASH' : 'SPARK', rr(0.07, 0.12), 0, 6); }
        for (let i = 0; i < n(5, o); i++) e(x + d[0] * 0.08, y + d[1] * 0.08, z + d[2] * 0.08, 0, 0, 0, 0.06, [3.2, 2.8, 1.8], 'GLOW', 0.1, 0, 0);   // the flash itself, one frame or two
        for (let i = 0; i < n(6, o); i++) e(x + d[0] * 0.2, y + d[1] * 0.2, z + d[2] * 0.2, d[0] * 0.6 + rr(-0.2, 0.2), rr(0.2, 0.5), d[2] * 0.6 + rr(-0.2, 0.2), rr(0.6, 1), [0.4, 0.4, 0.42], pick('SMOKE', 'HALO'), 0.08, -0.1, 2);
      },
    },
    trail: {
      kind: 'both', glow: true, about: 'glyph trail behind a moving object: setPosition() every step, glyphs fill the path; as a burst, a streak to opts.to', opts: 'spacing (0.035), life (0.7), to',
      burst(e, x, y, z, o) { const st = { last: [x, y, z], carry: 0 }, to = o.to || [x + 1.2, y, z]; PRESETS.trail.tick(e, to[0], to[1], to[2], o, 0, st); },
      tick(e, x, y, z, o, dt, st) {
        if (!st.last) { st.last = [x, y, z]; st.carry = 0; return; }
        const [lx, ly, lz] = st.last, L = Math.hypot(x - lx, y - ly, z - lz), sp = (o.spacing ?? 0.035) * (o.scale ?? 1);
        st.carry += L; const k = Math.floor(st.carry / sp); st.carry -= k * sp;   // distance carried over: slow movers still leave a trail
        for (let i = 0; i < Math.round(k * (o.count ?? 1)); i++) { const t = R(); e(lx + (x - lx) * t + rr(-0.025, 0.025), ly + (y - ly) * t + rr(-0.025, 0.025), lz + (z - lz) * t + rr(-0.025, 0.025), 0, 0, 0, (o.life ?? 0.7) * rr(0.8, 1.1), [2.6, 1.8, 0.8], 'SLASH', rr(0.06, 0.085), 0, 0); }
        st.last = [x, y, z];
      },
    },
    confetti: {
      kind: 'burst', glow: false, about: 'party confetti: coloured glyphs shot up, fluttering down',
      burst(e, x, y, z, o) {
        const pal = [[0.95, 0.35, 0.4], [0.35, 0.8, 0.95], [0.98, 0.85, 0.3], [0.5, 0.9, 0.45], [0.85, 0.5, 0.95]];
        for (let i = 0; i < n(90, o); i++) { const d = norm([rr(-0.7, 0.7), 1, rr(-0.7, 0.7)]), v = rr(3, 6); e(x, y, z, d[0] * v, d[1] * v, d[2] * v, rr(2, 3.5), pal[Math.floor(R() * pal.length)], pick('CONFETTI', 'SLASH'), rr(0.05, 0.08), 3.5, 2.2); }
      },
    },
    steam: {
      kind: 'emitter', glow: false, about: 'steam vent: fast white jets that slow and spread (opts.dir)', opts: 'dir',
      tick(e, x, y, z, o, dt, st) {
        const d = norm(o.dir || [0, 1, 0]);
        st.acc = (st.acc || 0) + dt * 70 * (o.count ?? 1);
        for (; st.acc >= 1; st.acc--) { const v = rr(2, 3.5), sp = 0.3; const dv = norm([d[0] + rr(-sp, sp), d[1] + rr(-sp, sp), d[2] + rr(-sp, sp)]); e(x, y, z, dv[0] * v, dv[1] * v, dv[2] * v, rr(0.6, 1.1), [0.8, 0.84, 0.9].map((c) => c * rr(0.75, 1)), pick('SMOKE', 'WATER'), rr(0.09, 0.16), -0.3, 2.6); }
      },
    },
    poison: {
      kind: 'emitter', glow: true, about: 'poison bubbles: sickly green rings rising and wobbling out of a pool (opts.radius)', opts: 'radius',
      tick(e, x, y, z, o, dt, st) {
        const rad = (o.radius ?? 0.5) * (o.scale ?? 1);
        st.acc = (st.acc || 0) + dt * 16 * (o.count ?? 1);
        for (; st.acc >= 1; st.acc--) { const a = R() * TAU, r = Math.sqrt(R()) * rad; e(x + Math.cos(a) * r, y, z + Math.sin(a) * r, rr(-0.15, 0.15), rr(0.35, 0.9), rr(-0.15, 0.15), rr(0.9, 1.7), R() < 0.75 ? [0.55, 1.4, 0.25] : [0.9, 1.6, 0.4], pick('BUBBLE', 'HALO'), rr(0.05, 0.1), -0.15, 0.8); }
        if (R() < dt * 6) e(x + rr(-rad, rad), y + 0.02, z + rr(-rad, rad), 0, 0.1, 0, 0.5, [0.3, 0.8, 0.15], pick('PUFF', 'ROCK'), 0.06, 0, 1);
      },
    },
  };

  function burst(name, x, y, z, o = {}) {
    const P = PRESETS[name]; if (!P) throw new Error(`unknown fx preset ${name}`);
    const e = mk(o);
    if (P.burst) P.burst(e, x, y, z, o);
    else { const st = {}; for (let i = 0; i < 30; i++) P.tick(e, x, y, z, o, 1 / 30, st); }   // a second's worth, at once
  }
  function emitter(name, { x = 0, y = 0, z = 0, ...o } = {}) {
    const P = PRESETS[name]; if (!P) throw new Error(`unknown fx preset ${name}`);
    const e = mk(o), st = {};
    const em = {
      x, y, z, stopped: false, t: 0,
      setPosition(nx, ny, nz) { em.x = nx; em.y = ny; em.z = nz; return em; },
      stop() { em.stopped = true; return em; },
      update(dt) {
        if (em.stopped) return em;
        em.t += dt;
        if (P.tick) P.tick(e, em.x, em.y, em.z, o, dt, st);
        else { st.next ??= 0; if (em.t >= st.next) { P.burst(e, em.x, em.y, em.z, o); st.next = em.t + (o.every ?? 0.8); } }   // burst-only presets repeat
        return em;
      },
    };
    return em;
  }
  return { burst, emitter, presets: PRESETS, names: Object.keys(PRESETS) };
}

/** Preset catalogue without a kit (for docs, galleries and tests): name -> { kind, glow, about, opts }. */
export function fxCatalogue() {
  const fake = { rnd: () => 0.5, S: new Proxy({}, { get: () => 0, has: () => true }) };
  const { presets } = makeFx(fake, { emit: () => 0 });
  return Object.fromEntries(Object.entries(presets).map(([k, p]) => [k, { kind: p.kind, glow: p.glow, about: p.about, opts: p.opts || '' }]));
}
