// 字符竞技场 — a top-down twin-stick arena shooter, built only from glyphkit + this file.
// Different from the other cases on purpose: a high, steep follow camera over a walled stone plaza; you move with
// one stick (WASD) and aim/fire with the other (mouse or IJKL + space). Waves of glyph mites and brutes pour in
// through four red gates. Crates splinter, barrels explode (chain reactions, grass burnt flat), pools slow everyone.
// Same look: every visible thing is a glyph, objects wear glyph shells, ground/grass are upright glyph fields,
// per-glyph lighting, only emissive glyphs (gates, braziers, bullets, eyes, blasts) bloom.
//   ?t=6 frozen demo frame   ?demo=1 live demo   ?spawn=x,z   ?script=[[t,{move:[r,f]}|{aim:<rad>}|{fire:1|0}]]
//   ?noenemies=1 no enemies (for isolated tests)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGlyphKit, makeFields, startLoop, keyboard } from '../../glyphkit/index.js';
import { installDebug } from '../../glyphkit/debug.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(Math.max(v, a), b);

// ---------------- 1. arena layout: ONE description -> JS (gameplay) + GLSL (rendering) ----------------
const HALF = 18;                                          // walls at |x|, |z| = HALF
const GATES = [[0, -HALF + 1], [HALF - 1, 0], [0, HALF - 1], [-HALF + 1, 0]];
const POOLS = [[-7, 5, 3.4, 2.3], [7.5, -6, 2.8, 2.0]];
const PILLARS = [[5, 5], [-5, -5], [11.5, 3.5], [-11.5, -3.5]].map(([x, z]) => [x, z, 1.4, 1.4]);
const CRATES = [[-2, -8], [-3.2, -8.1], [-2.6, -9.2], [9, 1], [9, 2.2], [-9, 9.5], [-10.5, 0.5], [2, 9.5], [3.3, 9.6], [-13, -11], [13, 11], [12.6, -11.5]];
const BARRELS = [[5.5, -1.5], [-7.5, -1], [1, 6.2], [11, -9.5], [-4, -10.5]];
const BRAZIERS = [[10.5, 10.5], [-10.5, 10.5], [10.5, -10.5], [-10.5, -10.5]];
const fields = makeFields({
  water: POOLS,
  // paved walkways: a cross from gate to gate, an octagonal ring, a centre disc; grass grows in between
  paths: [{ circle: [0, 0, 3.2] }, { seg: [0, -HALF, 0, HALF], w: 1.3 }, { seg: [-HALF, 0, HALF, 0], w: 1.3 },
    ...Array.from({ length: 8 }, (_, k) => { const a0 = (k + 0.5) / 8 * TAU, a1 = (k + 1.5) / 8 * TAU, R = 10; return { seg: [Math.cos(a0) * R, Math.sin(a0) * R, Math.cos(a1) * R, Math.sin(a1) * R], w: 1.0 }; })],
  solids: PILLARS,
  grass: { base: 0.5, wave: 1.1, reeds: true },           // patchy meadow between the walkways, reeds round the pools
});

// ---------------- 2. kit ----------------
const Q = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 120);
const kit = await createGlyphKit({
  canvas, camera, fields,
  charsets: { MEDKIT: '+', ARROW: '^' },
  style: {
    nearCull: 2.2, fog: [17, 42],                           // camera ~16 m above the plaza: push the fog out
    key: { dir: [-0.45, 0.8, 0.35], col: [0.85, 0.92, 1.25] }, ambient: [0.1, 0.11, 0.17],
    path: [0.7, 0.68, 0.78], ground: [0.55, 0.6, 0.78],
  },
});
const { scene, rnd } = kit;

// ---------------- 3. environment: occluding floor + ground lattice + grass + walls ----------------
scene.add(kit.proxy(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2).translate(0, -0.02, 0), { cast: false }));
scene.add(kit.groundLattice({ step: [0.2, 0.3], size: [0.18, 0.26] }), kit.grassField({ count: 60000, height: [0.35, 0.8] }));
// perimeter wall, one box per segment, gaps at the gates; merged (one group per face) -> one glyph layer
const wallGeos = [];
const WH = 1.4, GAP = 2.2;
for (const side of [0, 1, 2, 3]) for (const [a, b] of [[-HALF, -GAP], [GAP, HALF]]) {
  const len = b - a, mid = (a + b) / 2;
  const g = new THREE.BoxGeometry(side % 2 ? 0.8 : len, WH, side % 2 ? len : 0.8);
  g.translate(side === 1 ? HALF : side === 3 ? -HALF : mid, WH / 2, side === 0 ? -HALF : side === 2 ? HALF : mid);
  wallGeos.push(g);
}
const wallMesh = new THREE.Mesh(mergeGeometries(wallGeos, true));
kit.glyphify(wallMesh, { set: 'BRICK', size: [0.13, 0.18], tint: [0.9, 0.85, 0.8], gain: 1.15, lightPick: true, minB: 0.06 });
scene.add(wallMesh);
const pillarMat = kit.material({ tint: [0.85, 0.88, 1.0], gain: 1.2, lightPick: true, minB: 0.06 });
for (const [x, z, w, d] of PILLARS) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 3.2, d));
  kit.glyphify(m, { set: 'WALL', size: [0.12, 0.17], mat: pillarMat }); m.position.set(x, 1.6, z); scene.add(m);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.3, d + 0.3));
  kit.glyphify(cap, { set: 'ROOF', size: [0.11, 0.15], mat: pillarMat }); cap.position.set(x, 3.35, z); scene.add(cap);
}
// gates: emissive red glyph arches either side of each gap (where enemies come from)
const gatePts = [];
GATES.forEach(([gx, gz], gi) => {
  const along = gi % 2 ? [0, 1] : [1, 0];
  for (const s of [-1, 1]) for (let k = 0; k < 16; k++) {
    const x = gx * HALF / (HALF - 1) + along[0] * s * (GAP + 0.05), z = gz * HALF / (HALF - 1) + along[1] * s * (GAP + 0.05);
    gatePts.push({ pos: [x + (k % 2 - 0.5) * 0.12 * along[1], 0.2 + Math.floor(k / 2) * 0.22, z + (k % 2 - 0.5) * 0.12 * along[0]], size: [0.12, 0.17], set: 'GLOW', seed: gi * 40 + k + s * 7 });
  }
});
scene.add(kit.layer(gatePts, kit.material({ tint: [1.0, 0.25, 0.2], emissive: 1.4 })));
// braziers: a glyph bowl on a post, emissive coals, embers rising, a warm point light
const brazPts = [];
for (const [x, z] of BRAZIERS) {
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.1, 8, 2, true));
  kit.glyphify(post, { set: 'POST', size: [0.07, 0.1], tint: [0.8, 0.65, 0.5], gain: 0.9 }); post.position.set(x, 0.55, z); scene.add(post);
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 6, 0, TAU, Math.PI / 2, Math.PI / 2));
  kit.glyphify(bowl, { set: 'METAL', size: [0.07, 0.1], tint: [0.75, 0.7, 0.65], gain: 1.0, lightPick: true }); bowl.position.set(x, 1.3, z); scene.add(bowl);
  for (let k = 0; k < 22; k++) { const a = k / 22 * TAU * 2, r = 0.12 + (k % 3) * 0.1; brazPts.push({ pos: [x + Math.cos(a) * r, 1.35 + (k % 4) * 0.07, z + Math.sin(a) * r], size: [0.1, 0.14], set: 'GLOW', seed: k + x * 3 }); }
}
scene.add(kit.layer(brazPts, kit.material({ tint: [1.0, 0.6, 0.25], emissive: 1.5 })));
const fx = kit.particles(3500);
scene.add(fx.mesh);

// ---------------- 4. destructibles: crates (splinter) and barrels (explode) ----------------
const crateGeo = new THREE.BoxGeometry(1, 1, 1);
const crates = CRATES.map(([x, z], i) => {
  const m = new THREE.Mesh(crateGeo);
  const mat = kit.material({ tint: [0.95, 0.72, 0.45], gain: 1.15, lightPick: true, minB: 0.08 });
  kit.glyphify(m, { set: 'BRICK', size: [0.09, 0.13], mat }); m.position.set(x, 0.5, z); m.rotation.y = (i * 0.37) % 0.6;
  scene.add(m);
  return { x, z, r: 0.6, hp: 3, m, mat, flash: 0, dead: 0, i };
});
const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.1, 16, 3);
const barrels = BARRELS.map(([x, z]) => {
  const m = new THREE.Mesh(barrelGeo);
  const mat = kit.material({ tint: [1.0, 0.35, 0.25], gain: 1.3, lightPick: true, minB: 0.12, stripe: [0.25, 3] });
  kit.glyphify(m, { set: 'METAL', size: [0.08, 0.11], mat }); m.position.set(x, 0.55, z);
  const warn = kit.layer(Array.from({ length: 14 }, (_, k) => { const a = k / 14 * TAU; return { pos: [Math.cos(a) * 0.44, 0.62, Math.sin(a) * 0.44], size: [0.08, 0.11], set: 'EMBER', seed: k }; }), kit.material({ tint: [1.0, 0.45, 0.15], emissive: 1.25 }));
  m.add(warn); scene.add(m);
  return { x, z, r: 0.5, hp: 2, m, mat, flash: 0, dead: 0, fuse: 0 };
});
// med-kits dropped by every third crate: a spinning emissive '+' cluster
const medMat = kit.material({ tint: [0.35, 1.0, 0.5], emissive: 1.4 });
const meds = Array.from({ length: 4 }, () => {
  const pts = [];
  for (let k = -2; k <= 2; k++) { pts.push({ pos: [k * 0.12, 0.6, 0], size: [0.11, 0.15], set: 'MEDKIT', seed: k }); if (k) pts.push({ pos: [0, 0.6 + k * 0.12, 0], size: [0.11, 0.15], set: 'MEDKIT', seed: k + 9 }); }
  const m = kit.layer(pts, medMat); m.visible = false; scene.add(m);
  return { m, on: false, x: 0, z: 0 };
});

// ---------------- 5. characters: the gunner and the enemy pool ----------------
const hero = new THREE.Group(); hero.scale.setScalar(1.35); scene.add(hero);
const bodyMat = kit.material({ tint: [0.85, 0.95, 1.0], gain: 1.7, lightPick: true, minB: 0.3 });
const hpart = (geo, y, set = 'BODY', mat = bodyMat, size = [0.065, 0.09]) => { const m = new THREE.Mesh(geo); kit.glyphify(m, { set, size, mat }); m.position.y = y; hero.add(m); return m; };
hpart(new THREE.CapsuleGeometry(0.36, 0.7, 4, 16), 0.75);
hpart(new THREE.SphereGeometry(0.27, 18, 12), 1.65).rotation.z = Math.PI / 2;   // poles to the sides: no bullseye seen from above
const gun = hpart(new THREE.BoxGeometry(0.16, 0.16, 0.95), 1.05, 'METAL', kit.material({ tint: [0.7, 0.8, 0.95], gain: 1.4, lightPick: true, minB: 0.25 }), [0.06, 0.08]);
gun.position.set(0.32, 1.05, 0.45);
const sash = kit.layer(Array.from({ length: 36 }, (_, i) => { const a = i / 36 * TAU; return { pos: [Math.cos(a) * 0.42, 1.0, Math.sin(a) * 0.42], size: [0.07, 0.09], set: 'HALO', seed: i }; }), kit.material({ tint: [0.4, 0.95, 1.0], emissive: 1.6 }));
hero.add(sash);
const heroAim = kit.layer(Array.from({ length: 5 }, (_, i) => ({ pos: [0, 0.08, 1.4 + i * 0.35], size: [0.12, 0.16], set: 'ARROW', seed: i, mode: 1, nrm: [0, 1, 0] })), kit.material({ tint: [0.4, 0.95, 1.0], emissive: 1.1 }));
hero.add(heroAim);                                        // aim marker lying on the floor in front of the gunner

const KIND = { mite: { hp: 1, spd: 2.7, r: 0.45, scale: 0.75, score: 10, tint: [1.0, 0.45, 0.3] }, brute: { hp: 5, spd: 1.4, r: 0.85, scale: 1.4, score: 40, tint: [0.85, 0.4, 1.0] } };
const enemyBodyGeo = new THREE.SphereGeometry(0.6, 20, 14), hornGeo = new THREE.ConeGeometry(0.14, 0.45, 8, 2, true);
const eyeMat = kit.material({ tint: [1.0, 0.95, 0.5], emissive: 1.9 });
function makeEnemy(kind) {
  const K = KIND[kind], g = new THREE.Group();
  const mat = kit.material({ tint: K.tint, gain: 1.5, lightPick: true, minB: 0.2 });
  const body = new THREE.Mesh(enemyBodyGeo); kit.glyphify(body, { set: 'BODY', size: [0.06, 0.085], mat }); body.position.y = 0.6; body.rotation.z = Math.PI / 2; g.add(body);   // poles to the sides: from above you see rows, not a bullseye
  for (const s of [-1, 1]) { const h = new THREE.Mesh(hornGeo); kit.glyphify(h, { set: 'BODY', size: [0.05, 0.07], mat }); h.position.set(s * 0.3, 1.15, 0.1); h.rotation.z = -s * 0.5; g.add(h); }
  const eyes = kit.layer([-1, 1].flatMap((s) => Array.from({ length: 6 }, (_, k) => ({ pos: [s * 0.2 + (k % 2) * 0.06, 0.72 + Math.floor(k / 2) * 0.06, 0.6], size: [0.07, 0.09], set: 'GLOW', seed: k + s * 5 }))), eyeMat);
  g.add(eyes);
  g.scale.setScalar(K.scale); g.visible = false; scene.add(g);
  return { kind, K, g, mat, eyes, on: false, x: 0, z: 0, hp: 0, flash: 0, dead: 0, cd: 0, ph: rnd() * TAU, kx: 0, kz: 0, detour: 0, dside: 1 };
}
const enemies = [...Array.from({ length: 16 }, () => makeEnemy('mite')), ...Array.from({ length: 4 }, () => makeEnemy('brute'))];

// ---------------- 6. simulation ----------------
const sp = (Q.get('spawn') || '').split(',').map(Number);
const START = sp.length === 2 ? sp : [0, 2];
const P = { x: START[0], z: START[1], yaw: 0, aim: 0, walk: 0, hp: 5, hurt: 0, cd: 0, firing: false };
const G = { t: 0, score: 0, kills: 0, deaths: 0, shots: 0, bullets: [], ripples: 0, cratesBroken: 0, barrelsBlown: 0, medsTaken: 0, spawnCd: 0.8, spawned: 0, gate: 0, blasts: [], wave: 1, msg: '', msgT: 0, dist: 0 };
const NOENEMY = Q.get('noenemies') === '1';
const say = (m) => { G.msg = m; G.msgT = 1.6; };
const ripple = (x, z, s) => { kit.ripple(x, z, s); G.ripples++; };
const inWall = (x, z, r) => Math.abs(x) > HALF - 0.4 - r || Math.abs(z) > HALF - 0.4 - r;
const propHit = (x, z, r) => crates.some((c) => !c.dead && Math.hypot(c.x - x, c.z - z) < c.r + r) || barrels.some((b) => !b.dead && Math.hypot(b.x - x, b.z - z) < b.r + r);
const blocked = (x, z, r) => inWall(x, z, r) || fields.solidMask(x, z, r) > 0 || propHit(x, z, r);

function spawnEnemy(kind, x, z) {
  const e = enemies.find((q) => q.kind === kind && !q.on);
  if (!e) return null;
  Object.assign(e, { on: true, x, z, hp: e.K.hp, flash: 0, dead: 0, cd: 0.5, kx: 0, kz: 0, detour: 0 });
  G.spawned++;
  for (let q = 0; q < 24; q++) { const a = rnd() * TAU; fx.emit(x, 0.3, z, Math.cos(a) * 2, 1 + rnd() * 2, Math.sin(a) * 2, 0.5, [2.0, 0.4, 0.3], 'SPARK', 0.09, 4); }
  return e;
}
if (!NOENEMY) [[0, -9], [8, -10], [-9, -6], [10, 7], [-12, 6], [6, 13]].forEach(([x, z], i) => spawnEnemy(i === 3 ? 'brute' : 'mite', x, z));

function damageEnemy(e, n, fromX, fromZ) {
  e.hp -= n; e.flash = 0.12;
  const a = Math.atan2(e.x - fromX, e.z - fromZ); e.kx += Math.sin(a) * 3 / e.K.scale; e.kz += Math.cos(a) * 3 / e.K.scale;
  for (let q = 0; q < 10; q++) fx.emit(e.x, 0.7, e.z, (rnd() - 0.5) * 4, rnd() * 3, (rnd() - 0.5) * 4, 0.45, [1.8, 0.6, 0.3], 'BODY', 0.07, 6);
  if (e.hp <= 0 && !e.dead) {
    e.dead = G.t; G.kills++; G.score += e.K.score; say(`+${e.K.score}`);
    for (let q = 0; q < 70 * e.K.scale; q++) fx.emit(e.x, 0.7, e.z, (rnd() - 0.5) * 5, rnd() * 4, (rnd() - 0.5) * 5, 0.9, [e.K.tint[0] * 1.8, e.K.tint[1] * 1.8, e.K.tint[2] * 1.8], 'BODY', 0.08, 7, 1);
    G.wave = 1 + Math.floor(G.kills / 8);
  }
}
function breakCrate(c) {
  c.dead = G.t; G.cratesBroken++; G.score += 5;
  for (let q = 0; q < 60; q++) fx.emit(c.x + (rnd() - 0.5) * 0.8, 0.2 + rnd() * 0.8, c.z + (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 5, 1 + rnd() * 4, (rnd() - 0.5) * 5, 1.2, [0.75, 0.55, 0.35], 'BRICK', 0.09, 9, 1);
  if (G.cratesBroken % 3 === 1) { const m = meds.find((q) => !q.on); if (m) Object.assign(m, { on: true, x: c.x, z: c.z }); }
}
function explode(b) {
  b.dead = G.t; G.barrelsBlown++; G.score += 15;
  G.blasts.push({ x: b.x, z: b.z, t: G.t });
  kit.cut(b.x, b.z, 3.2);                                 // the blast flattens the grass round it
  if (fields.waterMask(b.x, b.z) > -0.6) ripple(b.x, b.z, 1.6);
  for (let q = 0; q < 260; q++) { const a = rnd() * TAU, s = 2 + rnd() * 9; fx.emit(b.x, 0.5 + rnd() * 0.8, b.z, Math.cos(a) * s, 1 + rnd() * 7, Math.sin(a) * s, 0.6 + rnd() * 0.8, [2.6, 0.9 + rnd() * 0.7, 0.3], rnd() < 0.5 ? 'EMBER' : 'SPARK', 0.16 + rnd() * 0.1, 6, 1.5); }
  for (let q = 0; q < 64; q++) { const a = q / 64 * TAU; fx.emit(b.x, 0.3, b.z, Math.cos(a) * 11, 0, Math.sin(a) * 11, 0.45, [2.8, 1.8, 0.7], 'GLOW', 0.2, 0, 3.5); }   // shock ring
  for (const e of enemies) if (e.on && !e.dead && Math.hypot(e.x - b.x, e.z - b.z) < 3.5) damageEnemy(e, 6, b.x, b.z);
  for (const c of crates) if (!c.dead && Math.hypot(c.x - b.x, c.z - b.z) < 3) breakCrate(c);
  for (const o of barrels) if (!o.dead && !o.fuse && Math.hypot(o.x - b.x, o.z - b.z) < 3.5) o.fuse = 0.25;   // chain reaction
  if (Math.hypot(P.x - b.x, P.z - b.z) < 3 && P.hurt <= 0) hurtPlayer(2);
}
function hurtPlayer(n) {
  P.hp -= n; P.hurt = 1.0; say('受 伤');
  for (let q = 0; q < 30; q++) fx.emit(P.x, 1, P.z, (rnd() - 0.5) * 4, rnd() * 3, (rnd() - 0.5) * 4, 0.5, [0.6, 1.6, 2.0], 'BODY', 0.07, 6);
  if (P.hp <= 0) { P.hp = 5; P.x = START[0]; P.z = START[1]; P.hurt = 2; G.deaths++; say('· 重 生 ·'); }
}

function step(inp, dt) {
  G.t += dt; kit.setTime(G.t);
  P.cd -= dt; P.hurt -= dt; G.msgT -= dt;
  // twin-stick: aim (rad) and fire are held state, from the script ({aim: 1.57}, {fire: 1}) or live (mouse / IJKL)
  if (inp.aim !== undefined) P.aim = inp.aim;
  if (inp.fire !== undefined) P.firing = !!inp.fire;
  // ---- move (camera looks toward -z: right = +x, forward = -z) ----
  let [mr, mf] = inp.move; const ml = Math.hypot(mr, mf); if (ml > 1) { mr /= ml; mf /= ml; }
  const wet = fields.waterMask(P.x, P.z) > 0;
  const spd = 5.0 * (wet ? 0.5 : 1) * dt;
  const dx = mr * spd, dz = -mf * spd;
  const d0 = G.dist;
  if (!blocked(P.x + dx, P.z, 0.4)) P.x += dx;
  if (!blocked(P.x, P.z + dz, 0.4)) P.z += dz;
  G.dist += Math.hypot(dx, dz); P.walk += Math.hypot(dx, dz) * 4;
  if (wet && Math.floor(G.dist / 0.55) !== Math.floor(d0 / 0.55)) {
    ripple(P.x, P.z, 1.0);
    for (let q = 0; q < 6; q++) fx.emit(P.x, 0.1, P.z, (rnd() - 0.5) * 2, 1 + rnd(), (rnd() - 0.5) * 2, 0.5, [0.6, 0.85, 1.3], 'WATER', 0.07, 6);
  }
  P.yaw = P.aim;                                          // body faces where it shoots (twin-stick)
  // ---- shoot ----
  const ax = Math.sin(P.aim), az = -Math.cos(P.aim);
  if (P.firing && P.cd <= 0) {
    P.cd = 0.13; G.shots++;
    const spread = (rnd() - 0.5) * 0.06, bx = Math.sin(P.aim + spread), bz = -Math.cos(P.aim + spread);
    G.bullets.push({ x: P.x + ax * 0.9 + az * -0.3, z: P.z + az * 0.9 - ax * -0.3, vx: bx * 24, vz: bz * 24, life: 0.8 });
    fx.emit(P.x + ax * 1.0, 1.05, P.z + az * 1.0, ax * 3, 0.5, az * 3, 0.12, [2.4, 2.2, 1.2], 'SPARK', 0.14);
  }
  for (const b of G.bullets) {
    const sub = 3;                                        // sub-steps: a 24 m/s bolt must not tunnel through a mite
    for (let s = 0; s < sub && b.life > 0; s++) {
      b.x += b.vx * dt / sub; b.z += b.vz * dt / sub;
      if (inWall(b.x, b.z, 0) || fields.solidMask(b.x, b.z) > 0) { b.life = 0; for (let q = 0; q < 14; q++) fx.emit(b.x - b.vx * 0.01, 1.0, b.z - b.vz * 0.01, (rnd() - 0.5) * 4 - b.vx * 0.08, rnd() * 3, (rnd() - 0.5) * 4 - b.vz * 0.08, 0.4, [2.2, 1.6, 0.6], 'SPARK', 0.08, 6); break; }
      for (const e of enemies) if (e.on && !e.dead && Math.hypot(e.x - b.x, e.z - b.z) < e.K.r + 0.15) { b.life = 0; damageEnemy(e, 1, b.x - b.vx, b.z - b.vz); break; }
      if (b.life <= 0) break;
      for (const c of crates) if (!c.dead && Math.hypot(c.x - b.x, c.z - b.z) < c.r) { b.life = 0; c.hp--; c.flash = 0.1; for (let q = 0; q < 8; q++) fx.emit(b.x, 0.7, b.z, (rnd() - 0.5) * 3, rnd() * 3, (rnd() - 0.5) * 3, 0.5, [0.7, 0.5, 0.3], 'BRICK', 0.08, 8); if (c.hp <= 0) breakCrate(c); break; }
      if (b.life <= 0) break;
      for (const o of barrels) if (!o.dead && Math.hypot(o.x - b.x, o.z - b.z) < o.r + 0.1) { b.life = 0; o.hp--; o.flash = 0.1; if (o.hp <= 0 && !o.fuse) o.fuse = 0.05; break; }
    }
    b.life -= dt;
    if (b.life > 0) {
      for (let q = 0; q < 3; q++) fx.emit(b.x - b.vx * dt * q / 3, 1.0, b.z - b.vz * dt * q / 3, 0, 0, 0, 0.1 + q * 0.03, q ? [2.2, 1.4, 0.5] : [3.0, 2.6, 1.4], q ? 'SLASH' : 'GLOW', q ? 0.14 : 0.2);
      if (fields.waterMask(b.x, b.z) > 0 && rnd() < 0.3) ripple(b.x, b.z, 0.7);   // bolts skim the pools
    }
  }
  G.bullets = G.bullets.filter((b) => b.life > 0);
  // ---- barrels: fuse then blast ----
  for (const o of barrels) { o.flash -= dt; if (o.fuse && !o.dead) { o.fuse -= dt; if (o.fuse <= 0) explode(o); } }
  for (const c of crates) c.flash -= dt;
  // ---- enemies: chase, separate, slow in water, bite ----
  if (!NOENEMY) {
    G.spawnCd -= dt;
    const alive = enemies.filter((e) => e.on && !e.dead).length;
    if (G.spawnCd <= 0 && alive < 5 + G.wave * 2) {
      G.spawnCd = Math.max(0.5, 2.2 - G.wave * 0.25);
      const [gx, gz] = GATES[G.gate++ % 4];
      spawnEnemy(G.spawned % 6 === 5 ? 'brute' : 'mite', gx * 0.9, gz * 0.9);   // just inside the gate, clear of the wall collider
    }
  }
  for (const e of enemies) {
    if (!e.on) continue;
    e.flash -= dt; e.cd -= dt;
    if (e.dead) { if (G.t - e.dead > 0.6) e.on = false; continue; }
    const d = Math.hypot(P.x - e.x, P.z - e.z) || 1e-6;
    let vx = (P.x - e.x) / d, vz = (P.z - e.z) / d;
    if (e.detour > 0) { e.detour -= dt; [vx, vz] = [-vz * e.dside, vx * e.dside]; }   // committed sidestep round a prop
    vx += Math.sin(G.t * 1.3 + e.ph) * 0.35; vz += Math.cos(G.t * 1.1 + e.ph) * 0.35;   // a little weave
    for (const o of enemies) if (o !== e && o.on && !o.dead) { const dd = Math.hypot(e.x - o.x, e.z - o.z); if (dd < e.K.r + o.K.r) { vx += (e.x - o.x) / (dd + 1e-3); vz += (e.z - o.z) / (dd + 1e-3); } }
    const vl = Math.hypot(vx, vz) || 1, wetE = fields.waterMask(e.x, e.z) > 0;
    const s = e.K.spd * (wetE ? 0.45 : 1) * dt;
    const nx = e.x + vx / vl * s + e.kx * dt, nz = e.z + vz / vl * s + e.kz * dt;
    e.kx *= Math.exp(-8 * dt); e.kz *= Math.exp(-8 * dt);
    const ox = e.x, oz = e.z, er = e.K.r * 0.8;
    if (!blocked(nx, e.z, er)) e.x = nx;
    if (!blocked(e.x, nz, er)) e.z = nz;
    if (Math.hypot(e.x - ox, e.z - oz) < s * 0.3) {       // wedged on a crate or pillar: sidestep along it
      // pitfall: two crates side by side make a notch; a greedy chaser jitters in it for ever. Commit to a side for a while.
      if (!(e.detour > 0)) { e.dside = e.dside === 1 ? -1 : 1; e.detour = 0.7; }
    }
    if (wetE && rnd() < 0.08) ripple(e.x, e.z, 0.6 * e.K.scale);
    if (d < e.K.r + 0.45 && e.cd <= 0 && P.hurt <= 0) { e.cd = 1; hurtPlayer(e.kind === 'brute' ? 2 : 1); }
  }
  // ---- pickups ----
  for (const m of meds) if (m.on && Math.hypot(m.x - P.x, m.z - P.z) < 0.9) { m.on = false; P.hp = Math.min(5, P.hp + 2); G.medsTaken++; say('+ 生命'); }
  // ---- braziers: embers ----
  for (const [x, z] of BRAZIERS) if (rnd() < 0.4) fx.emit(x + (rnd() - 0.5) * 0.3, 1.5, z + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3, 0.8 + rnd() * 0.8, (rnd() - 0.5) * 0.3, 0.7 + rnd() * 0.4, [2.0, 0.9 + rnd() * 0.4, 0.3], rnd() < 0.5 ? 'EMBER' : 'SPARK', 0.1, -0.3, 0.5);
  fx.step(dt);
}

// ---------------- 7. sync: sim -> visuals, camera, lights ----------------
const CAM = { h: Q.has('camh') ? +Q.get('camh') : 12.5, back: Q.has('camb') ? +Q.get('camb') : 6.5 };
function sync() {
  hero.position.set(P.x, Math.abs(Math.sin(P.walk)) * 0.06, P.z);
  hero.rotation.y = Math.PI - P.yaw;                      // group's +z faces the aim
  bodyMat.uniforms.uEmissive.value = P.hurt > 0 && Math.floor(P.hurt * 12) % 2 ? 1.2 : 0;
  sash.rotation.y = G.t * 2;
  for (const e of enemies) {
    e.g.visible = e.on;
    if (!e.on) continue;
    const fade = e.dead ? clamp((G.t - e.dead) / 0.5, 0, 1) : 0;
    e.mat.uniforms.uFade.value = fade; e.mat.uniforms.uEmissive.value = e.flash > 0 ? 1.5 : 0;
    e.eyes.visible = !e.dead;
    e.g.position.set(e.x, Math.abs(Math.sin(G.t * 9 + e.ph)) * 0.12 * e.K.scale, e.z);
    e.g.rotation.y = Math.atan2(P.x - e.x, P.z - e.z);
  }
  for (const c of crates) { c.m.visible = !c.dead; c.mat.uniforms.uEmissive.value = c.flash > 0 ? 1.2 : 0; }
  for (const o of barrels) { o.m.visible = !o.dead; o.mat.uniforms.uEmissive.value = o.flash > 0 || (o.fuse > 0 && Math.floor(G.t * 20) % 2) ? 1.3 : 0; }
  for (const m of meds) { m.m.visible = m.on; m.m.position.set(m.x, Math.sin(G.t * 3) * 0.1, m.z); m.m.rotation.y = G.t * 2; }
  camera.position.set(P.x, CAM.h, P.z + CAM.back); camera.lookAt(P.x, 0, P.z - 0.8);                      // a little ahead: enemies pour in from the far gates too
  const lights = BRAZIERS.map(([x, z]) => [x, 1.9, z, 9, 2.6 + Math.sin(G.t * 8 + x) * 0.25, 1.4, 0.55]);
  lights.push([P.x, 2.2, P.z, 4.5, 0.35, 0.7, 0.85]);
  GATES.forEach(([x, z]) => lights.push([x * 1.05, 1.2, z * 1.05, 5, 1.6, 0.3, 0.25]));
  for (const b of G.bullets) lights.push([b.x, 1.0, b.z, 3.2, 1.8, 1.3, 0.5]);
  for (const bl of G.blasts) { const a = G.t - bl.t; if (a < 0.6) lights.push([bl.x, 1.2, bl.z, 8, 6 * (1 - a / 0.6), 2.6 * (1 - a / 0.6), 0.8 * (1 - a / 0.6)]); }
  kit.setPointLights(lights, [P.x, 1, P.z]);
  kit.setPushers([[P.x, P.z], ...enemies.filter((e) => e.on && !e.dead).slice(0, 7).map((e) => [e.x, e.z])]);
  kit.frame({ focus: [P.x, 0, P.z], center: [P.x, P.z - 2] });
}
const hud = () => {
  document.getElementById('hud').textContent = `字符竞技场\nSCORE ${String(G.score).padStart(5, '0')}\nHP    [${'#'.repeat(Math.max(P.hp, 0))}${'-'.repeat(5 - Math.max(P.hp, 0))}]\nWAVE  ${G.wave}   KILLS ${G.kills}${G.msgT > 0 ? `\n${G.msg}` : ''}`;
};

// ---------------- 8. input, demo script, loop ----------------
// live twin-stick: WASD move; mouse aims (ray to the floor) and holds fire; or IJKL aim + space fire
const kb = keyboard(window);
const mouse = { x: 0, y: 0, down: false, used: false };
canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.used = true; });
canvas.addEventListener('mousedown', () => { canvas.focus(); mouse.down = true; mouse.used = true; });
addEventListener('mouseup', () => { mouse.down = false; });
const ray = new THREE.Raycaster(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.0), hit = new THREE.Vector3();
const live = () => {
  const i = kb.read(), k = kb.keys;
  const ar = (k.has('l') ? 1 : 0) - (k.has('j') ? 1 : 0), af = (k.has('i') ? 1 : 0) - (k.has('k') ? 1 : 0);
  i.press = i.press.filter((p) => !'ijkl'.includes(p));  // IJKL are an aim stick here, not presses
  if (ar || af) { i.aim = Math.atan2(ar, af); mouse.used = false; }
  else if (mouse.used) {
    ray.setFromCamera(new THREE.Vector2(mouse.x / innerWidth * 2 - 1, -(mouse.y / innerHeight) * 2 + 1), camera);
    if (ray.ray.intersectPlane(floor, hit)) i.aim = Math.atan2(hit.x - P.x, -(hit.z - P.z));
  }
  i.fire = mouse.down || k.has(' ');
  return i;
};
// demo (built by reading __dbg() enemy bearings at each step): mow the north mites, turn on the flankers, the brute
// gets past the pillar and dies, wade into the west pool (ripples, slowed), blow the barrel, then the east and north mites
const DEMO = [
  [0, { aim: 0 }], [0, { fire: 1 }], [2, { aim: -0.75 }], [3, { aim: 2.6 }], [3.4, { aim: 0.6 }],
  [3.9, { aim: 2.0 }], [4.8, { aim: -1.85 }], [5.5, { aim: 1.55 }], [5.5, { move: [-1, -0.35] }], [7.2, { aim: 2.45 }],
  [8, { move: [0, 0] }], [8, { aim: -0.83 }], [8.6, { aim: 0.1 }], [9.3, { aim: 1.5 }], [10.3, { aim: 0.39 }], [11.5, { fire: 0 }],
];
const script = Q.has('script') ? JSON.parse(Q.get('script')) : DEMO;
addEventListener('resize', () => kit.resize()); kit.resize();   // size BEFORE the first (frozen) frame
const loop = startLoop({ step, sync, draw: () => kit.render(), hud, script, live });

// ---------------- 9. debug hooks for tests ----------------
window.__dbg = () => ({
  t: +G.t.toFixed(4), x: P.x, z: P.z, aim: P.aim, hp: P.hp, score: G.score, kills: G.kills, deaths: G.deaths, shots: G.shots, bullets: G.bullets.length,
  ripples: G.ripples, inWater: fields.waterMask(P.x, P.z) > 0, crates: crates.filter((c) => !c.dead).length, barrels: barrels.filter((b) => !b.dead).length,
  cratesBroken: G.cratesBroken, barrelsBlown: G.barrelsBlown, meds: G.medsTaken, wave: G.wave,
  alive: enemies.filter((e) => e.on && !e.dead).length, enemies: enemies.filter((e) => e.on && !e.dead).map((e) => [e.kind, +e.x.toFixed(2), +e.z.toFixed(2), e.hp]),
});
installDebug(kit, { step, input: () => loop.input(G.t) });
