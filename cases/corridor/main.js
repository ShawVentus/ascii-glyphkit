// 字符地牢 — a first-person dungeon crawl, built only from glyphkit + this file.
// Different from the courtyard on purpose: eye-level camera, indoor light (torches carry the scene), walls right
// next to the lens, no grass. Same look: every visible thing is a glyph, lit per glyph, only emissive glyphs bloom.
//   ?t=6 frozen demo frame   ?demo=1 live demo   ?spawn=x,z  ?yaw=rad
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGlyphKit, makeFields, startLoop, keyboard } from '../../glyphkit/index.js';
import { installDebug } from '../../glyphkit/debug.js';

// ---------------- level: # wall  . floor  ~ pool  P start  K key  W watcher ----------------
const MAP = [
  '###############',
  '#.....#.....K.#',
  '#.###.#.#####.#',
  '#.#K....#..W#.#',
  '#.#.###.#.#.#.#',
  '#...#..P..#...#',
  '###.#.~~~.#.###',
  '#K..#.~~~.#..K#',
  '#.###..W..###.#',
  '#.W..........K#',
  '###############',
];
const CS = 3, WALL_H = 3.2, EYE = 1.6;
const cellAt = (x, z) => { const i = Math.floor(x / CS + 0.5), j = Math.floor(z / CS + 0.5); return (MAP[j] || '')[i] || '#'; };
const cells = (ch) => MAP.flatMap((row, j) => [...row].map((c, i) => (c === ch ? [i * CS, j * CS] : null)).filter(Boolean));
const walls = cells('#');
const pool = cells('~'), poolC = pool.reduce((a, p) => [a[0] + p[0] / pool.length, a[1] + p[1] / pool.length], [0, 0]);

// one description -> JS masks (wading, collision) + GLSL masks (floor glyphs): water in the pool room, walls solid
const fields = makeFields({ water: [[poolC[0], poolC[1], 5.2, 3.6]], solids: walls.map(([x, z]) => [x, z, CS, CS]), grass: false });

const Q = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 60);
const kit = await createGlyphKit({
  canvas, camera, fields,
  style: {
    fog: [5, 24], nearCull: 0.3,                       // first person: walls are right at the lens
    key: { dir: [0.25, 1, 0.15], col: [0.12, 0.13, 0.22] }, ambient: [0.035, 0.035, 0.06],   // torches carry the light
    ground: [0.62, 0.6, 0.68], water: [0.3, 0.55, 0.9],
  },
});
const { scene, rnd, S } = kit;
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(Math.max(v, a), b);

// ---------------- walls: one plane per exposed face, merged (one glyph layer, one depth proxy) ----------------
const open = (i, j) => (MAP[j] || '')[i] !== undefined && MAP[j][i] !== '#';
const faces = [], torchSpots = [];
walls.forEach(([x, z]) => {
  const i = x / CS, j = z / CS;
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!open(i + di, j + dj)) continue;
    const g = new THREE.PlaneGeometry(CS, WALL_H);
    g.rotateY(Math.atan2(di, dj));               // plane normal +z -> (di, dj)
    g.translate(x + di * CS / 2, WALL_H / 2, z + dj * CS / 2);
    faces.push(g);
    if ((i * 3 + j * 5 + di + dj * 2) % 4 === 0) torchSpots.push([x + di * (CS / 2 + 0.12), z + dj * (CS / 2 + 0.12), di, dj]);
  }
});
const wallMesh = new THREE.Mesh(mergeGeometries(faces, true));    // groups = faces: glyph rows are sized per face
kit.glyphify(wallMesh, { set: 'BRICK', size: [0.09, 0.13], tint: [0.95, 0.82, 0.72], gain: 1.25, lightPick: true, minB: 0.05 });
scene.add(wallMesh);
// ceiling: sparse marks, no shadow casting (it would shade the whole level from the key light)
const W = MAP[0].length * CS, D = MAP.length * CS;
const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(Math.PI / 2).translate(W / 2 - CS / 2, WALL_H, D / 2 - CS / 2));
kit.glyphify(ceil, { set: 'FAR', size: [0.16, 0.22], tint: [0.55, 0.6, 0.85], gain: 0.9, minB: 0.03, cast: false });
scene.add(ceil);
scene.add(kit.proxy(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2).translate(0, -0.02, 0), { cast: false }));  // floor occluder
// first person: the floor is 1.6 m from the eye, so the lattice is finer than the third-person default
// (pitfall: default-size floor glyphs filled the lower half of the frame with a few giant letters)
scene.add(kit.groundLattice({ tile: 32, step: [0.1, 0.16], size: [0.085, 0.125] }));

// ---------------- torches: emissive glyph blocks on the walls + flame particles + a point light each ----------------
const torchPts = [];
for (const [x, z, di, dj] of torchSpots) {
  for (let k = 0; k < 14; k++) torchPts.push({ pos: [x + (k % 3 - 1) * 0.07 * Math.abs(dj), 1.95 + Math.floor(k / 3) * 0.09, z + (k % 3 - 1) * 0.07 * Math.abs(di)], size: [0.08, 0.11], set: 'GLOW', seed: rnd() * 99 });
  for (let k = 0; k < 6; k++) torchPts.push({ pos: [x - di * 0.06, 1.55 + k * 0.06, z - dj * 0.06], size: [0.06, 0.09], set: 'POST', seed: rnd() * 99, col: [0.35, 0.22, 0.12] });
}
scene.add(kit.layer(torchPts, kit.material({ tint: [1.0, 0.65, 0.3], emissive: 1.5 })));
const fx = kit.particles(2500, { floor: 0.05 });
scene.add(fx.mesh);

// ---------------- keys (rotating glyph crystals) and watchers (floating glyph orbs) ----------------
const keyMat = kit.material({ tint: [0.45, 0.95, 1.0], emissive: 1.35 });
const keys = cells('K').map(([x, z]) => {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 1));
  kit.glyphify(m, { set: 'GLOW', size: [0.05, 0.07], mat: keyMat });
  m.position.set(x, 1.2, z); scene.add(m);
  return { x, z, m, got: false };
});
const eyeMat = kit.material({ tint: [1.0, 0.95, 0.6], emissive: 2.0 });
const watchers = cells('W').map(([x, z], n) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 14));
  const mat = kit.material({ tint: [1.0, 0.5, 0.2], gain: 1.5, lightPick: true, minB: 0.2 });
  kit.glyphify(m, { set: 'BODY', size: [0.05, 0.07], mat });
  const eye = kit.layer(Array.from({ length: 26 }, (_, i) => { const a = i / 26 * TAU; return { pos: [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.46], size: [0.05, 0.065], set: 'HALO', seed: i }; }), eyeMat);
  m.add(eye); m.position.set(x, 1.5, z); scene.add(m);
  return { x, z, home: [x, z], m, mat, hp: 3, dead: 0, flash: 0, cd: 1 + n * 0.4, ph: n * 2.1 };
});

// ---------------- state ----------------
const startXZ = cells('P')[0];
const sp = (Q.get('spawn') || '').split(',').map(Number);
const P = { x: sp.length === 2 ? sp[0] : startXZ[0], z: sp.length === 2 ? sp[1] : startXZ[1], yaw: Q.has('yaw') ? +Q.get('yaw') : 0, hp: 5, bob: 0, hurt: 0 };
const G = { t: 0, keys: 0, kills: 0, deaths: 0, bolts: [], ripples: 0, cd: 0, msg: '', msgT: 0, dist: 0 };
const say = (m) => { G.msg = m; G.msgT = 2; };
const blocked = (x, z, r = 0.3) => [[r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, -r * 0.7]].some(([a, b]) => cellAt(x + a, z + b) === '#');
const ripple = (x, z, s) => { kit.ripple(x, z, s); G.ripples++; };

function step(inp, dt) {
  G.t += dt; kit.setTime(G.t);
  G.cd -= dt; P.hurt -= dt; G.msgT -= dt;
  // turn: Q/E snap 45 deg, arrows / drag turn smoothly
  for (const p of inp.press) { if (p === 'q') P.yaw += Math.PI / 4; if (p === 'e') P.yaw -= Math.PI / 4; }
  P.yaw += (inp.turn || 0) * dt * 2.2;
  const fx_ = Math.sin(P.yaw), fz = Math.cos(P.yaw), rx = -fz, rz = fx_;
  let [mx, mf] = inp.move; const ml = Math.hypot(mx, mf); if (ml > 1) { mx /= ml; mf /= ml; }
  const wet = fields.waterMask(P.x, P.z) > 0;
  const spd = (inp.run ? 5.5 : 3.2) * (wet ? 0.55 : 1);
  const dx = (fx_ * mf + rx * mx) * spd * dt, dz = (fz * mf + rz * mx) * spd * dt;
  const before = G.dist;
  if (!blocked(P.x + dx, P.z)) P.x += dx;
  if (!blocked(P.x, P.z + dz)) P.z += dz;
  G.dist += Math.hypot(dx, dz); P.bob += Math.hypot(dx, dz) * 2.4;
  if (wet && Math.floor(G.dist / 0.6) !== Math.floor(before / 0.6)) {
    ripple(P.x + fx_ * 0.5, P.z + fz * 0.5, 0.9);
    for (let q = 0; q < 8; q++) fx.emit(P.x + fx_ * 0.6, 0.1, P.z + fz * 0.6, (rnd() - 0.5) * 1.5, 1 + rnd() * 1.2, (rnd() - 0.5) * 1.5, 0.6, [0.6, 0.8, 1.3], 'WATER', 0.05, 6);
  }
  // fire a glyph bolt
  if (inp.press.includes('j') && G.cd <= 0) {
    G.cd = 0.35;
    G.bolts.push({ x: P.x + fx_ * 0.5, y: EYE - 0.25, z: P.z + fz * 0.5, vx: fx_ * 18, vz: fz * 18, life: 1.4 });
  }
  for (const b of G.bolts) {
    b.life -= dt; b.x += b.vx * dt; b.z += b.vz * dt;
    for (let q = 0; q < 4; q++) fx.emit(b.x - b.vx * dt * q / 4, b.y + (rnd() - 0.5) * 0.06, b.z - b.vz * dt * q / 4, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, 0.25, [2.2, 1.6, 0.6], 'SLASH', 0.06);
    if (fields.waterMask(b.x, b.z) > 0 && rnd() < 0.25) ripple(b.x, b.z, 0.8);
    if (cellAt(b.x, b.z) === '#') { b.life = 0; for (let q = 0; q < 24; q++) fx.emit(b.x - b.vx * 0.02, b.y, b.z - b.vz * 0.02, (rnd() - 0.5) * 4 - b.vx * 0.1, rnd() * 3, (rnd() - 0.5) * 4 - b.vz * 0.1, 0.6, [2.2, 1.0, 0.3], 'SPARK', 0.06, 6); }
    for (const w of watchers) if (!w.dead && Math.hypot(w.x - b.x, w.z - b.z) < 0.7) {
      b.life = 0; w.hp--; w.flash = 0.15;
      for (let q = 0; q < 30; q++) fx.emit(w.x, 1.5, w.z, (rnd() - 0.5) * 4, (rnd() - 0.3) * 4, (rnd() - 0.5) * 4, 0.7, [2.0, 0.8, 0.25], 'BODY', 0.06, 5);
      if (w.hp <= 0) { w.dead = G.t; G.kills++; say('击 退'); for (let q = 0; q < 120; q++) fx.emit(w.x, 1.5, w.z, (rnd() - 0.5) * 3, (rnd() - 0.2) * 3, (rnd() - 0.5) * 3, 1.2, [1.9, 0.7, 0.22], 'BODY', 0.06, 3, 1); }
    }
  }
  G.bolts = G.bolts.filter((b) => b.life > 0);
  // watchers drift toward you when close, bump for damage
  for (const w of watchers) {
    w.flash -= dt; w.cd -= dt;
    if (w.dead) { if (G.t - w.dead > 12) { w.dead = 0; w.hp = 3; [w.x, w.z] = w.home; } continue; }
    const d = Math.hypot(P.x - w.x, P.z - w.z);
    const tx = d < 9 ? P.x : w.home[0] + Math.sin(G.t * 0.4 + w.ph) * 2, tz = d < 9 ? P.z : w.home[1] + Math.cos(G.t * 0.3 + w.ph) * 2;
    const a = Math.atan2(tx - w.x, tz - w.z), v = d < 9 ? 1.6 : 0.8;
    const nx = w.x + Math.sin(a) * v * dt, nz = w.z + Math.cos(a) * v * dt;
    if (!blocked(nx, w.z, 0.45)) w.x = nx;
    if (!blocked(w.x, nz, 0.45)) w.z = nz;
    if (d < 0.95 && w.cd <= 0 && P.hurt <= 0) {
      w.cd = 1.2; P.hp--; P.hurt = 0.5; say('受 伤');
      if (P.hp <= 0) { P.hp = 5; [P.x, P.z] = startXZ; G.deaths++; say('· 重 生 ·'); }
    }
  }
  // keys
  for (const k of keys) if (!k.got && Math.hypot(k.x - P.x, k.z - P.z) < 0.9) {
    k.got = true; G.keys++; say(G.keys === keys.length ? '钥 匙 齐 了' : `钥 匙 ${G.keys}/${keys.length}`);
    for (let q = 0; q < 90; q++) { const a = rnd() * TAU; fx.emit(k.x, 1.2, k.z, Math.cos(a) * 2.5, rnd() * 3, Math.sin(a) * 2.5, 0.9, [0.6, 1.4, 2.2], 'GLOW', 0.06, 2, 1.2); }
  }
  // torch flames
  for (const [x, z] of torchSpots) if (rnd() < 0.5) fx.emit(x + (rnd() - 0.5) * 0.1, 2.3, z + (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.3, 0.6 + rnd() * 0.6, (rnd() - 0.5) * 0.3, 0.5 + rnd() * 0.3, [2.0, 0.9 + rnd() * 0.4, 0.3], rnd() < 0.5 ? 'EMBER' : 'SPARK', 0.07, -0.4, 0.5);
  fx.step(dt);
}

function sync() {
  camera.position.set(P.x, EYE + Math.sin(P.bob) * 0.04, P.z);
  camera.lookAt(P.x + Math.sin(P.yaw), EYE - 0.12, P.z + Math.cos(P.yaw));
  for (const k of keys) { k.m.visible = !k.got; k.m.rotation.y = G.t * 1.4 + k.x; k.m.position.y = 1.2 + Math.sin(G.t * 2 + k.z) * 0.12; }
  for (const w of watchers) {
    const fade = w.dead ? clamp((G.t - w.dead) / 0.6, 0, 1) : 0;
    w.m.visible = fade < 1; w.mat.uniforms.uFade.value = fade; eyeMat.uniforms.uFade.value = 0;
    w.mat.uniforms.uEmissive.value = w.flash > 0 ? 1.6 : 0;
    w.m.position.set(w.x, 1.5 + Math.sin(G.t * 1.6 + w.ph) * 0.15, w.z);
    w.m.rotation.y = Math.atan2(P.x - w.x, P.z - w.z);
  }
  const lights = torchSpots.map(([x, z]) => [x, 2.15, z, 8, 3.2 + Math.sin(G.t * 9 + x) * 0.3, 1.7, 0.6]);
  for (const k of keys) if (!k.got) lights.push([k.x, 1.2, k.z, 4, 0.3, 0.9, 1.4]);
  for (const b of G.bolts) lights.push([b.x, b.y, b.z, 5, 2.2, 1.5, 0.6]);
  for (const w of watchers) if (!w.dead) lights.push([w.x, 1.5, w.z, 3, 0.9, 0.45, 0.15]);
  kit.setPointLights(lights, [P.x, EYE, P.z]);
  kit.frame({ focus: [P.x, 0, P.z] });
}
function hud() {
  document.getElementById('hud').textContent = `字符地牢\nHP  [${'#'.repeat(P.hp)}${'-'.repeat(5 - P.hp)}]\n钥匙 ${G.keys}/${keys.length}   击退 ${G.kills}${G.msgT > 0 ? `\n${G.msg}` : ''}`;
}

// live input: WASD + arrows turn + Q/E snap + J/left click fire + right-drag turn
const kb = keyboard(window);
let drag = null, dragTurn = 0;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => { canvas.focus(); if (e.button === 0) kb.pressed.add('j'); else drag = e.clientX; });
addEventListener('mouseup', () => { drag = null; });
addEventListener('mousemove', (e) => { if (drag !== null) { dragTurn += -(e.clientX - drag) * 0.006; drag = e.clientX; } });
const live = () => {
  const i = kb.read();
  i.turn = (kb.keys.has('arrowleft') ? 1 : 0) - (kb.keys.has('arrowright') ? 1 : 0);
  if (kb.keys.has('arrowleft') || kb.keys.has('arrowright')) i.move = [(kb.keys.has('d') ? 1 : 0) - (kb.keys.has('a') ? 1 : 0), i.move[1]];
  P.yaw += dragTurn; dragTurn = 0;
  return i;
};

// demo: shoot the watcher across the pool (bolts skim the water), wade in, turn to the west passage
const DEMO = [
  [0.3, { press: 'j' }], [0.75, { press: 'j' }], [1.2, { press: 'j' }], [1.8, { move: [0, 1] }], [3.4, { move: [0.6, 0.6] }], [4.4, { move: [0, 0] }],
  [4.6, { press: 'q' }], [5.0, { press: 'q' }], [5.3, { move: [0, 1] }], [7.5, { move: [0, 0] }],
];
const script = Q.has('script') ? JSON.parse(Q.get('script')) : DEMO;
addEventListener('resize', () => kit.resize()); kit.resize();   // size the canvas BEFORE the first (frozen) frame
const loop = startLoop({ step, sync, draw: () => kit.render(), hud, script, live });
window.__dbg = () => ({ t: G.t, x: P.x, z: P.z, yaw: P.yaw, hp: P.hp, keys: G.keys, kills: G.kills, deaths: G.deaths, bolts: G.bolts.length, ripples: G.ripples, inWater: fields.waterMask(P.x, P.z) > 0, alive: watchers.filter((w) => !w.dead).length });
installDebug(kit, { step, input: () => loop.input(G.t) });
