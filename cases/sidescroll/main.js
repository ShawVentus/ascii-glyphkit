// 字符横版 — a side-view platformer, built only from glyphkit + this file.
// Different from the courtyard on purpose: the camera looks from the side (2.5D), the hero is a small robot, the
// game is about jumping. Same look: ground lattice + grass field + water lattice, glyph shells on every mesh,
// per-glyph light, shadows from the key light, only emissive glyphs bloom.
//   ?t=6 frozen demo frame   ?demo=1 live demo   ?spawn=x   ?rain=1
import * as THREE from 'three';
import { createGlyphKit, makeFields, startLoop, keyboard } from '../../glyphkit/index.js';
import { installDebug } from '../../glyphkit/debug.js';

// ---------------- level (x along the run, y up; the play plane is z = 0) ----------------
const PLATFORMS = [[6, 10, 1.6], [12, 15, 3.0], [17.5, 21, 4.4], [24, 27, 2.2], [33, 38, 1.8], [40, 43, 3.6], [46, 50, 5.0]]; // x0, x1, top y
const RIVERS = [[29.5, 2.6]];                        // centre x, half width: wade through (slow, ripples)
const SPIKES = [[15.8, 0], [22.6, 0], [44.5, 0]];    // x, y
const COINS = [[8, 2.6], [13.5, 4.0], [19, 5.4], [25.5, 3.2], [29.5, 1.2], [35.5, 2.8], [41.5, 4.6], [48, 6.0], [52, 1.0]];
const CRAWLERS = [[11, 0, 2.2], [19, 4.4, 1.4], [36, 1.8, 2.0], [54, 0, 3]]; // x, y (standing surface), patrol half-range
const END_X = 58;

// river crosses the whole strip; the ground between the play lane and the camera is paved, so grass grows only
// BEHIND the lane (pitfall: a side view looks straight through the near meadow and the blades hid the hero)
const fields = makeFields({ water: RIVERS.map(([x, w]) => [x, 0, w, 40]), paths: [{ seg: [-200, 9.5, 400, 9.5], w: 10.5 }], grass: {} });
const Q = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 140);
const kit = await createGlyphKit({
  canvas, camera, fields,
  style: { fog: [16, 44], key: { dir: [-0.35, 0.8, 0.5], col: [1.05, 1.0, 1.35] }, ambient: [0.11, 0.11, 0.18], shadow: { span: 40 } },
});
const { scene, rnd } = kit;
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(Math.max(v, a), b);

// ---------------- environment ----------------
scene.add(kit.proxy(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2).translate(0, -0.02, 0), { cast: false }));
scene.add(kit.groundLattice(), kit.grassField({ count: 60000 }), kit.rainField());
const stoneMat = kit.material({ tint: [0.85, 0.88, 1.0], gain: 1.2, lightPick: true, minB: 0.06 });
for (const [x0, x1, y] of PLATFORMS) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.5, 2.2).translate((x0 + x1) / 2, y - 0.25, 0));
  kit.glyphify(m, { set: 'BRICK', size: [0.11, 0.15], mat: stoneMat }); scene.add(m);
  for (const sx of [x0 + 0.3, x1 - 0.3]) {         // posts down to the ground
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, y - 0.5, 8, 2, true).translate(sx, (y - 0.5) / 2, -0.6));
    kit.glyphify(p, { set: 'POST', size: [0.06, 0.09], tint: [0.8, 0.65, 0.5], gain: 0.9, minB: 0.05 }); scene.add(p);
  }
}
// far hills and a moon: big glyph shells far back, dim and foggy
const farMat = kit.material({ tint: [0.5, 0.58, 0.9], gain: 0.9, minB: 0.04 });
for (let k = 0; k < 9; k++) {
  const r = 5 + rnd() * 6, hill = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 12, 0, TAU, 0, Math.PI / 2).scale(1.6, 0.7, 1).translate(-8 + k * 9 + rnd() * 4, 0, -24 - rnd() * 6));
  kit.glyphify(hill, { set: 'FAR', size: [0.3, 0.42], mat: farMat, cast: false }); scene.add(hill);
}
const moon = kit.layer(Array.from({ length: 160 }, (_, i) => { const a = i / 160 * TAU * 3, r = 1.2 + (i % 3) * 0.55; return { pos: [Math.cos(a) * r, Math.sin(a) * r, 0], size: [0.3, 0.4], set: 'HALO', seed: i }; }), kit.material({ tint: [0.9, 0.95, 1.0], emissive: 1.3 }));
scene.add(moon);
// spikes (red, emissive: danger reads at a glance), coins (gold rings), the goal gate
const spikeMat = kit.material({ tint: [1.0, 0.25, 0.18], emissive: 1.4 });
for (const [x, y] of SPIKES) for (let k = -1; k <= 1; k++) {
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.55, 10, 2, true).translate(x + k * 0.36, y + 0.27, 0));
  kit.glyphify(c, { set: 'EMBER', size: [0.05, 0.07], mat: spikeMat }); scene.add(c);
}
const coinMat = kit.material({ tint: [1.0, 0.78, 0.3], emissive: 1.3 });
const coins = COINS.map(([x, y]) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.07, 8, 24));
  kit.glyphify(m, { set: 'GLOW', size: [0.045, 0.06], mat: coinMat }); m.position.set(x, y, 0); scene.add(m);
  return { x, y, m, got: false };
});
const gate = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.16, 10, 40, Math.PI).translate(END_X, 0, 0));
kit.glyphify(gate, { set: 'HALO', size: [0.07, 0.09], tint: [0.5, 1.0, 0.8], emissive: 1.5 }); scene.add(gate);
const fx = kit.particles(2500);
scene.add(fx.mesh);

// ---------------- actors: a robot hero, orange crawlers ----------------
function robot(tint, emissiveEye) {
  const body = kit.material({ tint, gain: 1.6, lightPick: true, minB: 0.25 });
  const eye = kit.material({ tint: emissiveEye, emissive: 2.0 });
  const root = new THREE.Group(), parts = {};
  const add = (name, geo, set = 'BODY', mat = body, size = [0.04, 0.056]) => { const m = new THREE.Mesh(geo); kit.glyphify(m, { set, size, mat }); parts[name] = m; return m; };
  root.add(add('torso', new THREE.BoxGeometry(0.46, 0.5, 0.34).translate(0, 0.82, 0)));
  root.add(add('head', new THREE.SphereGeometry(0.2, 18, 12).translate(0, 1.27, 0)));
  const visor = kit.layer(Array.from({ length: 9 }, (_, i) => ({ pos: [0, 1.29, -0.06 + i * 0.015], size: [0.05, 0.06], set: 'GLOW', seed: i })), eye);
  visor.position.x = 0.2; root.add(visor);
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(0, 0.6, s * 0.11); root.add(hip);
    hip.add(add(`leg${s}`, new THREE.CapsuleGeometry(0.07, 0.36, 4, 10).translate(0, -0.27, 0)));
    parts[`hip${s}`] = hip;
    const sh = new THREE.Group(); sh.position.set(0, 1.0, s * 0.27); root.add(sh);
    sh.add(add(`arm${s}`, new THREE.CapsuleGeometry(0.055, 0.3, 4, 8).translate(0, -0.2, 0)));
    parts[`sh${s}`] = sh;
  }
  scene.add(root);
  return { root, parts, body, eye };
}
const heroRig = robot([0.92, 0.94, 1.0], [0.5, 1.0, 1.4]);
const crawlers = CRAWLERS.map(([x, y, r], n) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.38, 18, 10, 0, TAU, 0, Math.PI / 2));
  const mat = kit.material({ tint: [1.0, 0.5, 0.2], gain: 1.5, lightPick: true, minB: 0.2 });
  kit.glyphify(m, { set: 'BODY', size: [0.045, 0.06], mat }); scene.add(m);
  return { x, y, x0: x, r, m, mat, dir: 1, dead: 0, ph: n };
});

// ---------------- state & physics ----------------
const sp = +(Q.get('spawn') || 0);
const H = { x: sp, y: 0, vx: 0, vy: 0, face: 1, ground: true, hp: 3, inv: 0, walk: 0, slash: -9, cp: sp };
const G = { t: 0, coins: 0, kills: 0, deaths: 0, ripples: 0, jumps: 0, msg: '', msgT: 0, rain: Q.get('rain') === '1' ? 1 : 0, rainT: Q.get('rain') === '1' ? 1 : 0, won: false };
const say = (m) => { G.msg = m; G.msgT = 2; };
const surfaceBelow = (x, y) => { let best = 0; for (const [x0, x1, top] of PLATFORMS) if (x > x0 - 0.15 && x < x1 + 0.15 && y >= top - 0.05 && top > best) best = top; return best; };
function hurt() {
  if (H.inv > 0) return;
  H.hp--; H.inv = 1; H.vy = 6; H.vx = -H.face * 4; say('受 伤');
  for (let q = 0; q < 40; q++) fx.emit(H.x, H.y + 0.8, 0, (rnd() - 0.5) * 4, rnd() * 4, (rnd() - 0.5) * 2, 0.7, [2.0, 0.4, 0.3], 'EMBER', 0.06, 6);
  if (H.hp <= 0) { H.hp = 3; H.x = H.cp; H.y = 0; H.vx = H.vy = 0; G.deaths++; say('· 重 生 ·'); }
}
function step(inp, dt) {
  G.t += dt; kit.setTime(G.t); G.msgT -= dt; H.inv -= dt;
  for (const p of inp.press) if (p === 'r') G.rain = G.rain ? 0 : 1;
  G.rainT += (G.rain - G.rainT) * (1 - Math.exp(-dt * 3));
  const wet = H.y < 0.05 && fields.waterMask(H.x, 0) > 0;
  const want = inp.move[0] * (inp.run ? 7.5 : 4.5) * (wet ? 0.5 : 1);
  H.vx += (want - H.vx) * (1 - Math.exp(-dt * (H.ground ? 14 : 5)));
  if (Math.abs(inp.move[0]) > 0.1) H.face = Math.sign(inp.move[0]);
  if ((inp.press.includes(' ') || inp.press.includes('w')) && H.ground) {
    H.vy = wet ? 7 : 9.2; H.ground = false; G.jumps++;
    for (let q = 0; q < 12; q++) fx.emit(H.x, H.y + 0.05, (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 2, rnd() * 1.2, (rnd() - 0.5), 0.5, wet ? [0.6, 0.8, 1.3] : [0.8, 0.9, 1.0], wet ? 'WATER' : 'SPARK', 0.05, 4);
    if (wet) { kit.ripple(H.x, 0, 1.2); G.ripples++; }
  }
  if (inp.press.includes('j') && G.t - H.slash > 0.35) {
    H.slash = G.t;
    for (let q = 0; q < 26; q++) { const a = -1 + q / 13; fx.emit(H.x + H.face * (0.6 + Math.cos(a) * 0.4), H.y + 0.9 + Math.sin(a) * 0.6, 0.3, H.face * 2, 0, 0, 0.25, [2.2, 1.6, 0.7], 'SLASH', 0.08); }
    for (const c of crawlers) if (!c.dead && Math.abs(c.x - (H.x + H.face * 0.8)) < 0.9 && Math.abs(c.y - H.y) < 1.2) kill(c);
    if (H.y < 0.05) kit.cut(H.x + H.face * 0.8, 0, 0.9);
  }
  H.vy -= 24 * dt;
  const prevY = H.y;
  H.x = clamp(H.x + H.vx * dt, -6, END_X + 4); H.y += H.vy * dt;
  const floor = surfaceBelow(H.x, prevY);
  if (H.y <= floor) { if (!H.ground && H.vy < -6) for (let q = 0; q < 10; q++) fx.emit(H.x, floor + 0.05, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 3, rnd(), 0, 0.4, [0.7, 0.8, 1.0], 'SPARK', 0.05, 3); H.y = floor; H.vy = 0; H.ground = true; }
  else H.ground = false;
  if (H.ground && Math.abs(H.vx) > 0.5) {
    const before = Math.floor(H.walk / Math.PI); H.walk += Math.abs(H.vx) * dt * 4.2;
    if (wet && Math.floor(H.walk / Math.PI) !== before) { kit.ripple(H.x, 0.3, 0.9); G.ripples++; for (let q = 0; q < 8; q++) fx.emit(H.x, 0.1, 0.2, (rnd() - 0.5) * 1.5, 1 + rnd(), (rnd() - 0.5), 0.5, [0.6, 0.8, 1.3], 'WATER', 0.05, 6); }
  }
  for (const [x, y] of SPIKES) if (Math.abs(H.x - x) < 0.6 && H.y - y < 0.5) hurt();
  for (const c of crawlers) {
    if (c.dead) { if (G.t - c.dead > 10 && Math.abs(H.x - c.x0) > 12) { c.dead = 0; c.x = c.x0; } continue; }
    c.x += c.dir * 1.3 * dt; if (Math.abs(c.x - c.x0) > c.r) c.dir *= -1;
    if (Math.abs(c.x - H.x) < 0.6 && Math.abs(c.y - H.y) < 0.7) {
      if (H.vy < -1 && H.y > c.y + 0.25) { kill(c); H.vy = 7; } else hurt();
    }
  }
  for (const c of coins) if (!c.got && Math.hypot(c.x - H.x, c.y - (H.y + 0.8)) < 0.8) {
    c.got = true; G.coins++; H.cp = c.x; say(`金 币 ${G.coins}/${coins.length}`);
    for (let q = 0; q < 50; q++) { const a = rnd() * TAU; fx.emit(c.x, c.y, 0, Math.cos(a) * 2.5, Math.sin(a) * 2.5, (rnd() - 0.5), 0.8, [2.2, 1.6, 0.5], 'GLOW', 0.05, 2, 1); }
  }
  if (!G.won && H.x > END_X - 0.5) { G.won = true; say('到 达 终 点'); }
  if (G.rainT > 0.05 && rnd() < dt * 20 * G.rainT) { kit.ripple(H.x + (rnd() - 0.5) * 30, (rnd() - 0.5) * 20, 0.6); }
  fx.step(dt);
}
function kill(c) {
  c.dead = G.t; G.kills++; say('击 退');
  for (let q = 0; q < 90; q++) fx.emit(c.x, c.y + 0.3, 0, (rnd() - 0.5) * 4, rnd() * 4, (rnd() - 0.5) * 2, 0.9, [1.9, 0.7, 0.22], 'BODY', 0.06, 6, 1);
}

const cam = { x: H.x, y: 2 };
function sync(dt) {
  const k = dt === 0 ? 1 : 1 - Math.exp(-dt * 4);
  cam.x += (H.x + H.face * 1.5 - cam.x) * k; cam.y += (Math.max(H.y, 0) + 1.6 - cam.y) * k * 0.6;
  camera.position.set(cam.x, cam.y + 1.6, 15); camera.lookAt(cam.x, cam.y, 0);
  moon.position.set(cam.x + 9, 11, -30); moon.lookAt(camera.position);
  const r = heroRig;
  r.root.position.set(H.x, H.y, 0); r.root.rotation.y = H.face > 0 ? -0.35 : Math.PI + 0.35;
  const sw = H.ground ? Math.sin(H.walk) * clamp(Math.abs(H.vx) / 4, 0, 1) * 0.8 : 0.5;
  r.parts['hip-1'].rotation.z = sw; r.parts.hip1.rotation.z = -sw;
  r.parts['sh-1'].rotation.z = -sw * 0.7; r.parts.sh1.rotation.z = G.t - H.slash < 0.25 ? -2.2 + (G.t - H.slash) * 8 : sw * 0.7;
  r.body.uniforms.uFade.value = H.inv > 0 && Math.sin(G.t * 40) > 0 ? 0.6 : 0;
  for (const c of coins) { c.m.visible = !c.got; c.m.rotation.y = G.t * 2.5 + c.x; }
  for (const c of crawlers) { c.m.visible = !c.dead; c.m.position.set(c.x, c.y, 0); c.m.scale.y = 1 + Math.sin(G.t * 8 + c.ph) * 0.12; }
  const lights = [[H.x + H.face * 0.25, H.y + 1.3, 0.3, 3, 0.4, 0.8, 1.1]];
  for (const c of coins) if (!c.got) lights.push([c.x, c.y, 0.3, 3.5, 1.2, 0.85, 0.3]);
  for (const [x, y] of SPIKES) lights.push([x, y + 0.4, 0.4, 3.5, 1.6, 0.35, 0.2]);
  lights.push([END_X, 1.2, 0.5, 6, 0.6, 1.6, 1.1]);
  if (G.t - H.slash < 0.25) lights.push([H.x + H.face, H.y + 0.9, 0.5, 4, 2.0, 1.3, 0.5]);
  kit.setPointLights(lights, [H.x, H.y + 1, 0]);
  kit.setRain(G.rainT);
  kit.frame({ focus: [cam.x, 0, 0], center: [cam.x, -4] });
}
function hud() {
  document.getElementById('hud').textContent = `字符横版\nHP  [${'#'.repeat(H.hp)}${'-'.repeat(3 - H.hp)}]\n金币 ${G.coins}/${coins.length}   击退 ${G.kills}${G.won ? '\n· 通 关 ·' : ''}${G.msgT > 0 ? `\n${G.msg}` : ''}`;
}

const kb = keyboard(window);
canvas.addEventListener('mousedown', () => { canvas.focus(); kb.pressed.add('j'); });
// demo: run, hop onto the first platforms, slash a crawler, take a coin, wade the river
const DEMO = [
  [0, { move: [1, 0] }], [1.15, { press: ' ' }], [2.0, { press: 'j' }], [2.25, { press: 'j' }], [2.6, { press: ' ' }], [3.5, { press: ' ' }],
  [4.6, { move: [0, 0] }], [5.0, { move: [1, 0] }], [6.2, { press: ' ' }], [8.0, { move: [0, 0] }],
];
const script = Q.has('script') ? JSON.parse(Q.get('script')) : DEMO;
addEventListener('resize', () => kit.resize()); kit.resize();
const loop = startLoop({ step, sync, draw: () => kit.render(), hud, script, live: () => kb.read() });
window.__dbg = () => ({ t: G.t, x: H.x, y: H.y, vy: H.vy, ground: H.ground, hp: H.hp, coins: G.coins, kills: G.kills, deaths: G.deaths, jumps: G.jumps, ripples: G.ripples, won: G.won, inWater: H.y < 0.05 && fields.waterMask(H.x, 0) > 0 });
installDebug(kit, { step, input: () => loop.input(G.t) });
