// __TITLE__ — the smallest complete game on glyphkit. Copy it with `node tools/new-case.mjs <name> --camera <mode>`.
// What is here, top to bottom: fields (ground layout) -> kit -> environment -> props -> character -> sim step ->
// sync (sim state -> visuals, camera, lights) -> input -> demo script + loop -> debug hooks.
//   ?t=2 frozen frame of the demo script (tests, screenshots)   ?demo=1 live demo   ?spawn=x,z
import * as THREE from 'three';
import { createGlyphKit, startLoop, keyboard } from '../../glyphkit/index.js';
import { installDebug } from '../../glyphkit/debug.js';
import { layout, moveStep, HOUSE } from './logic.js';

const CAMERA_MODE = 'third';   // third | top | first | side   (new-case.mjs sets this)

// ---------------- 1. ground layout + rules: in logic.js (DOM-free, unit-tested by tests/logic.test.mjs) ----------------
const fields = layout(CAMERA_MODE);
const TOP = CAMERA_MODE === 'top';                         // top-down needs a few different numbers, see docs/WORKFLOW.md

// ---------------- 2. the kit: renderer + glyph style ----------------
const Q = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const camera = new THREE.PerspectiveCamera(CAMERA_MODE === 'first' ? 70 : CAMERA_MODE === 'side' ? 32 : 42, 1, 0.05, 150);
// first person: nearCull 0.3 or walls at the lens vanish; top-down: the camera is ~14 m away, push the fog out
const kit = await createGlyphKit({ canvas, camera, fields, style: { nearCull: CAMERA_MODE === 'first' ? 0.3 : 2.2, ...(TOP ? { fog: [17, 42] } : {}) } });
const { scene, rnd } = kit;

// ---------------- 3. environment: occluding floor + tiled ground lattice + ground cover ----------------
// Ground cover: pick one (or stack several: each coverField call is its own layer). Presets (glyphkit/presets.js):
//   grass reeds wheat flowers snow sand rubble bones cables mushrooms moss
// e.g. kit.coverField('snow'), kit.coverField({ preset: 'flowers', density: 'all', count: 8000 }).
// 'grass' and density 'field' need makeFields({ grass: {} }) in logic.js (that is where the meadow/shore noise lives).
// Weather (strength per frame with kit.setWeather(layer, 0..1)): rain snow embers petals fireflies dust digital
//   e.g. scene.add(kit.weatherField('petals'));
const COVER = Q.get('cover') || 'moss';
scene.add(kit.proxy(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2).translate(0, -0.02, 0), { cast: false }));
scene.add(TOP ? kit.groundLattice({ step: [0.2, 0.3], size: [0.18, 0.26] }) : kit.groundLattice(), kit.coverField(COVER));   // top-down: coarser ground or it turns to streaks

// ---------------- 4. props: ordinary meshes -> glyphs (depth-only mesh + rows of letters on its surface) ----------------
const add = (geo, opts, x, y, z) => { const m = new THREE.Mesh(geo); kit.glyphify(m, opts); m.position.set(x, y, z); scene.add(m); return m; };
add(new THREE.BoxGeometry(HOUSE[2], 2.2, HOUSE[3]), { set: 'WALL', size: [0.11, 0.155], tint: [1, 0.86, 0.74], gain: 1.1, lightPick: true }, HOUSE[0], 1.1, HOUSE[1]);
add(new THREE.SphereGeometry(0.7, 16, 10), { set: 'ROCK', size: [0.08, 0.11], tint: [0.8, 0.82, 0.95], gain: 0.9, lightPick: true }, 3, 0.3, -3).rotation.z = Math.PI / 2;   // poles sideways (see below)
const lampPost = add(new THREE.CylinderGeometry(0.1, 0.12, 1.4, 8, 2, true), { set: 'POST', size: [0.06, 0.09], tint: [0.8, 0.65, 0.5], gain: 0.8 }, -1, 0.7, 2.5);
const lampGlow = kit.layer(Array.from({ length: 12 }, (_, i) => ({ pos: [(i % 3 - 1) * 0.08, 0.8 + Math.floor(i / 3) * 0.1, 0], size: [0.08, 0.11], set: 'GLOW', seed: i })), kit.material({ tint: [1, 0.72, 0.3], emissive: 1.6 }));
lampPost.add(lampGlow);                                    // emissive glyphs: the only things that bloom
const fx = kit.particles(1500);
scene.add(fx.mesh);

// ---------------- 5. the character: primitives glyphified, parented to a Group you animate ----------------
const hero = new THREE.Group(); hero.scale.setScalar(TOP ? 1.35 : 1); scene.add(hero);   // top-down: bigger, or the hero is a few pixels
const bodyMat = kit.material({ tint: [0.92, 0.93, 1.0], gain: 1.7, lightPick: true, minB: 0.3 });
const GS = TOP ? [0.063, 0.087] : [0.042, 0.058];          // body glyph size: ~1.5x from far above
const part = (geo, y) => { const m = new THREE.Mesh(geo); kit.glyphify(m, { set: 'BODY', size: GS, mat: bodyMat }); m.position.y = y; hero.add(m); return m; };
part(new THREE.CapsuleGeometry(0.28, 0.6, 4, 16), 0.6);
part(new THREE.SphereGeometry(0.2, 18, 12), 1.35).rotation.z = Math.PI / 2;   // sphere poles to the side: from above you see rows, not a bullseye
const halo = kit.layer(Array.from({ length: 40 }, (_, i) => { const a = i / 40 * Math.PI * 2; return { pos: [Math.cos(a) * 0.32, 1.58, Math.sin(a) * 0.32], size: [0.04, 0.05], set: 'HALO', seed: i }; }), kit.material({ tint: [0.95, 0.97, 1.0], emissive: 2.0 }));
hero.add(halo);

// ---------------- 6. simulation (deterministic: kit.rnd only, fixed dt, time from the step) ----------------
const sp = (Q.get('spawn') || '').split(',').map(Number);
const P = { x: sp.length === 2 ? sp[0] : 0, z: sp.length === 2 ? sp[1] : 4, yaw: Math.PI, walk: 0 };
const G = { t: 0, sparks: 0, ripples: 0 };
function step(inp, dt) {
  G.t += dt; kit.setTime(G.t);
  for (const p of inp.press) { if (p === 'q') P.yaw += Math.PI / 4; if (p === 'e') P.yaw -= Math.PI / 4; }
  const m = moveStep(P, inp.move, dt, fields, CAMERA_MODE);
  if (m.stepped && m.wet) { kit.ripple(P.x, P.z, 0.9); G.ripples++; }
  if (inp.press.includes('j')) {
    G.sparks++;
    for (let q = 0; q < 40; q++) { const a = rnd() * Math.PI * 2; fx.emit(P.x, 1.0, P.z, Math.cos(a) * 3, 1 + rnd() * 2, Math.sin(a) * 3, 0.7, [2.2, 1.0, 0.3], 'SPARK', 0.07, 5); }
    kit.cut(P.x, P.z, 1.0);
  }
  fx.step(dt);
}

// ---------------- 7. sync: sim -> visuals, camera, lights ----------------
function sync() {
  hero.position.set(P.x, Math.abs(Math.sin(P.walk)) * 0.05, P.z); hero.rotation.y = P.yaw;
  hero.visible = CAMERA_MODE !== 'first';
  if (CAMERA_MODE === 'third') { camera.position.set(P.x, 1 + 6.0, P.z + 7.5); camera.lookAt(P.x, 1, P.z); }
  if (CAMERA_MODE === 'top') { camera.position.set(P.x, 12.5, P.z + 6.5); camera.lookAt(P.x, 0, P.z - 0.8); }   // steep, not straight down
  if (CAMERA_MODE === 'side') { camera.position.set(P.x, 3.2, 14); camera.lookAt(P.x, 1.2, 0); }
  if (CAMERA_MODE === 'first') { camera.position.set(P.x, 1.6, P.z); camera.lookAt(P.x + Math.sin(P.yaw), 1.5, P.z + Math.cos(P.yaw)); }
  kit.setPointLights([[-1, 1.6, 2.5, 7, 2.6, 1.6, 0.7], [P.x, 1.6, P.z, 2.5, 0.4, 0.5, 0.8]], [P.x, 1, P.z]);
  kit.setPushers([[P.x, P.z]]);                            // grass bends away from the character
  kit.frame({ focus: [P.x, 0, P.z] });
}
const hud = () => { document.getElementById('hud').textContent = `__TITLE__\n火花 ${G.sparks}`; };

// ---------------- 8. input, demo script, loop ----------------
const kb = keyboard(window);
canvas.addEventListener('mousedown', () => { canvas.focus(); kb.pressed.add('j'); });
const DEMO = [[0, { move: [0.4, 1] }], [1.2, { move: [0, 0] }], [1.4, { press: 'j' }], [1.8, { move: [1, 0] }], [3.2, { move: [0, 0] }]];
const script = Q.has('script') ? JSON.parse(Q.get('script')) : DEMO;
addEventListener('resize', () => kit.resize()); kit.resize();   // size BEFORE the first (frozen) frame
const loop = startLoop({ step, sync, draw: () => kit.render(), hud, script, live: () => kb.read() });

// ---------------- 9. debug hooks for tests ----------------
window.__dbg = () => ({ t: G.t, x: P.x, z: P.z, yaw: P.yaw, sparks: G.sparks, ripples: G.ripples, inWater: fields.waterMask(P.x, P.z) > 0 });
installDebug(kit, { step, input: () => loop.input(G.t) });
