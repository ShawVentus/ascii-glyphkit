// 预设展示台 / preset showcase — every ground cover, weather and particle fx preset of glyphkit on one small stage.
// Not a game: a place to pick presets, look at them from any angle and check how they combine.
// Stage: a stone plinth with a figure on it, a pool (splash / ripples / poison), a lamp post, crates, a rock pillar.
//
//   ?cover=<cover preset>|none   ?weather=<weather preset>|none   ?fx=<fx preset>|none
//   ?t=<sec>   frozen frame (bursts fire at t=1.0, then every 2.5 s; emitters run from t=0)
//   ?yaw=<rad>&pitch=<rad>&dist=<m>   camera orbit (defaults: a three-quarter view)
// Live: drag = orbit, wheel = zoom, click / Space = fire the burst (or toggle the emitter), A = auto-fire on/off,
//       [ / ] = previous / next fx.  Pickers top-right; the choice is mirrored in the URL (shareable, reproducible).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGlyphKit, makeFields, startLoop, COVER_PRESETS, WEATHER_PRESETS } from '../../glyphkit/index.js';
import { installDebug } from '../../glyphkit/debug.js';
import { makeFx, fxCatalogue } from '../../glyphkit/fx.js';
import { COVER_ZH, WEATHER_ZH, FX_ZH, label } from './labels.js';

const Q = new URLSearchParams(location.search);
const CAT = fxCatalogue();
const pickQ = (k, def, list) => { const v = Q.get(k) ?? def; if (v !== 'none' && !(v in list)) throw new Error(`unknown ${k} ${v} (${Object.keys(list).join(', ')})`); return v; };
const SEL = { cover: pickQ('cover', 'flowers', COVER_PRESETS), weather: pickQ('weather', 'none', WEATHER_PRESETS), fx: pickQ('fx', 'fire', CAT) };

// ---------------- 1. stage layout: one description -> JS + GLSL fields ----------------
const POOL = [2.9, 1.3, 1.5, 1.0];
const PLINTH = [0, 0, 1.6, 1.6], LAMP = [-2.3, 1.2], CRATES = [[-2.5, -1.6], [-1.8, -2.3]], ROCK = [2.4, -2.2];
const fields = makeFields({
  water: [POOL],
  paths: [{ circle: [0, 0, 1.55] }, { seg: [0, 0, 0, 5], w: 0.55 }],      // paved round the plinth and toward the default camera
  solids: [PLINTH, [ROCK[0], ROCK[1], 0.9, 0.9]],
  grass: { base: 0.55, wave: 1, reeds: true },                              // only the 'grass' cover reads this field
});

// ---------------- 2. kit ----------------
const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 150);
const kit = await createGlyphKit({
  canvas: document.getElementById('c'), camera, fields,
  style: { key: { dir: [-0.4, 0.8, 0.45], col: [0.75, 0.8, 1.0] }, ambient: [0.1, 0.1, 0.15], fog: [8, 24], nearCull: 1.2 },
});
const { scene } = kit;
const at = (m, x, y, z) => { m.position.set(x, y, z); scene.add(m); return m; };

scene.add(kit.proxy(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2).translate(0, -0.02, 0), { cast: false }));
scene.add(kit.groundLattice({ gain: 0.7 }));

// plinth + figure (lit glyphs: shaded by the key light and the lamp, never bloom)
const plinth = new THREE.Mesh(new THREE.BoxGeometry(PLINTH[2], 0.5, PLINTH[3]));
kit.glyphify(plinth, { set: 'WALL', size: [0.08, 0.11], tint: [0.8, 0.8, 0.9], gain: 1.5, lightPick: true });
at(plinth, 0, 0.25, 0);
const part = (g, x, y, z, rz = 0) => g.rotateZ(rz).translate(x, y, z);
const body = mergeGeometries([
  part(new THREE.CylinderGeometry(0.2, 0.26, 0.7, 14), 0, 1.25, 0),            // torso
  part(new THREE.SphereGeometry(0.19, 16, 12), 0, 1.8, 0),                     // head
  part(new THREE.CylinderGeometry(0.07, 0.08, 0.7, 8), -0.12, 0.55 + 0.33, 0), // legs
  part(new THREE.CylinderGeometry(0.07, 0.08, 0.7, 8), 0.12, 0.55 + 0.33, 0),
  part(new THREE.CylinderGeometry(0.06, 0.06, 0.62, 8), -0.33, 1.3, 0, -0.35), // arms
  part(new THREE.CylinderGeometry(0.06, 0.06, 0.62, 8), 0.36, 1.42, 0.05, 0.9),
].map((g) => g.toNonIndexed()));
const figure = new THREE.Mesh(body);
kit.glyphify(figure, { set: 'BODY', size: [0.045, 0.062], tint: [1, 0.92, 0.82], gain: 2.3, minB: 0.22, lightPick: true });
at(figure, 0, 0, 0);

// lamp post: lit pole, emissive lantern (blooms) + a point light that lights the plinth side
const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.0, 8));
kit.glyphify(pole, { set: 'POST', size: [0.06, 0.09], tint: [0.7, 0.7, 0.8], gain: 1.4, lightPick: true });
at(pole, LAMP[0], 1.0, LAMP[1]);
const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10));
kit.glyphify(lantern, { set: 'HALO', size: [0.07, 0.09], tint: [1, 0.75, 0.4], emissive: 2.2, cast: false });
at(lantern, LAMP[0], 2.15, LAMP[1]);
for (const [x, z] of CRATES) {
  const c = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7));
  kit.glyphify(c, { set: 'WALL', size: [0.07, 0.1], tint: [0.95, 0.72, 0.45], gain: 1.4, lightPick: true });
  at(c, x, 0.35, z);
}
const rock = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, 1.5, 7));
kit.glyphify(rock, { set: 'ROCK', size: [0.08, 0.11], tint: [0.7, 0.72, 0.8], gain: 1.4, lightPick: true });
at(rock, ROCK[0], 0.75, ROCK[1]);

// ---------------- 3. cover + weather: one layer per preset, built on first use, toggled by visibility ----------------
const covers = {}, weathers = {};
function showCover(name) {
  for (const l of Object.values(covers)) l.visible = false;
  if (name === 'none') return;
  if (!covers[name]) { const l = kit.coverField(name); scene.add(l); covers[name] = l; }
  covers[name].visible = true;
}
function showWeather(name) {
  for (const l of Object.values(weathers)) l.visible = false;
  if (name === 'none') { kit.setRain(0); return; }
  if (!weathers[name]) { const l = kit.weatherField(name); scene.add(l); weathers[name] = l; }
  weathers[name].visible = true;
  if (name === 'rain') kit.setRain(1); else kit.setWeather(weathers[name], 1);
}

// ---------------- 4. particle fx: where each preset is shown on this stage ----------------
const pool = kit.particles(8000, { floor: 0.02 });
scene.add(pool.mesh);
const fx = makeFx(kit, pool);
const TOP = [0, 2.1, 0], HAND = [0.62, 1.72, 0.05];
const SETUP = {
  fire: { at: [-1.6, 0, 0.9] }, smoke: { at: [-1.6, 0.1, 0.9] }, steam: { at: [ROCK[0], 1.5, ROCK[1]] },
  sparks: { at: HAND, o: { dir: [1, 0.6, 0.2] } }, muzzle: { at: HAND, o: { dir: [1, 0.15, 0.3] } },
  splatter: { at: [0.2, 1.4, 0.2], o: { dir: [1, 0.4, 0.4] } },
  splash: { at: [POOL[0], 0, POOL[1]] }, poison: { at: [POOL[0], 0, POOL[1]], o: { radius: 0.9 } },
  fireflies: { at: [0, 0, 0], o: { radius: 2.6 } }, leaves: { at: [0, 0, 0], o: { radius: 2.6, height: 3.2 } },
  lightning: { at: [-1.5, 4.2, -0.6], o: { to: [0, 2.0, 0] } }, zap: { at: HAND },
  shockwave: { at: [0, 0.52, 0] }, explosion: { at: [1.2, 0.6, -1.4] }, dust: { at: [0.9, 0.05, 1.3] },
  portal: { at: [0.9, 1.25, -2.4] }, heal: { at: [0, 0.55, 0] }, confetti: { at: TOP },
  trail: { at: TOP, mode: 'emitter' }, embers: { at: [-1.6, 0.2, 0.9] }, sparkle: { at: TOP },
};
const kindOf = (n) => (n === 'none' ? 'none' : SETUP[n]?.mode || (CAT[n].kind === 'emitter' ? 'emitter' : 'burst'));
const G = { t: 0, bursts: 0, auto: true, emitterOn: true, queued: 0 };
let em = null, next = 1.0;
const EVERY = 2.5;
function setFx(name) {
  if (em) em.stop();
  em = null; SEL.fx = name; G.emitterOn = true; next = G.t + (G.t < 1 ? 1 - G.t : 0.3);
  if (kindOf(name) === 'emitter') { const s = SETUP[name] || { at: TOP }; em = fx.emitter(name, { x: s.at[0], y: s.at[1], z: s.at[2], ...s.o }); }
}
function fire() {
  const n = SEL.fx; if (n === 'none') return;
  if (kindOf(n) === 'emitter') { G.emitterOn = !G.emitterOn; return; }
  const s = SETUP[n] || { at: TOP }; fx.burst(n, ...s.at, s.o || {}); G.bursts++;
}

// ---------------- 5. sim step / camera ----------------
function step(inp, dt) {
  const t0 = G.t; G.t += dt; kit.setTime(G.t);
  for (; G.queued > 0; G.queued--) fire();
  if (kindOf(SEL.fx) === 'burst' && G.auto && t0 < next && G.t >= next) { fire(); next += EVERY; }
  if (em && G.emitterOn) {
    if (SEL.fx === 'trail') { const a = G.t * 2.0; em.setPosition(Math.cos(a) * 1.9, 1.3 + Math.sin(a * 2) * 0.3, Math.sin(a) * 1.9); }
    em.update(dt);
  }
  pool.step(dt);
}
const ORB = { yaw: +(Q.get('yaw') ?? 0.55), pitch: +(Q.get('pitch') ?? 0.42), dist: +(Q.get('dist') ?? 7.2) };
const LOOK = [0, 0.95, 0];
function sync() {
  ORB.pitch = Math.min(Math.max(ORB.pitch, 0.08), 1.45); ORB.dist = Math.min(Math.max(ORB.dist, 3), 16);
  const c = Math.cos(ORB.pitch) * ORB.dist;
  camera.position.set(LOOK[0] + Math.sin(ORB.yaw) * c, LOOK[1] + Math.sin(ORB.pitch) * ORB.dist, LOOK[2] + Math.cos(ORB.yaw) * c);
  camera.lookAt(...LOOK);
  kit.setPointLights([[LAMP[0], 2.1, LAMP[1], 6.5, 1.5, 1.0, 0.55], [2.6, 2.4, 2.6, 6, 0.45, 0.55, 0.9]], [0, 0.5, 0]);
  kit.frame({ focus: [0, 0, 0] });
}

// ---------------- 6. UI: pickers + HUD (both hidden in ?t= frozen shots) ----------------
const ui = document.getElementById('ui');
const row = (key, title, names, zh) => `<div class="row"><b>${title}</b>${['none', ...names].map((n) => `<button data-k="${key}" data-v="${n}">${label(zh, n)}</button>`).join('')}</div>`;
ui.innerHTML = row('cover', '地表 cover', Object.keys(COVER_PRESETS), COVER_ZH) + row('weather', '天气 weather', Object.keys(WEATHER_PRESETS), WEATHER_ZH) + row('fx', '粒子 fx', Object.keys(CAT), FX_ZH);
function mark() {
  for (const b of ui.querySelectorAll('button')) b.classList.toggle('on', SEL[b.dataset.k] === b.dataset.v);
  const u = new URL(location.href); for (const k of ['cover', 'weather', 'fx']) u.searchParams.set(k, SEL[k]);
  history.replaceState(null, '', u);
}
function choose(k, v) {
  SEL[k] = v;
  if (k === 'cover') showCover(v); else if (k === 'weather') showWeather(v); else setFx(v);
  mark();
}
ui.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) choose(b.dataset.k, b.dataset.v); });
const hud = () => {
  const k = kindOf(SEL.fx);
  document.getElementById('hud').textContent =
    `预设展示台 preset showcase\n地表 cover   ${label(COVER_ZH, SEL.cover)}\n天气 weather ${label(WEATHER_ZH, SEL.weather)}\n粒子 fx      ${label(FX_ZH, SEL.fx)}` +
    (k === 'none' ? '' : `  (${k === 'emitter' ? (G.emitterOn ? '持续 emitter: on' : '持续 emitter: off') : `爆发 burst ×${G.bursts}${G.auto ? ' · auto' : ''}`})\n  ${CAT[SEL.fx].about}`) +
    `\n存活粒子 live particles ${pool.count()}`;
};

// orbit: drag rotates, wheel zooms, a click without drag fires
const cv = document.getElementById('c');
let drag = null;
cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
  ORB.yaw -= dx * 0.008; ORB.pitch += dy * 0.006;
});
cv.addEventListener('pointerup', () => { if (drag && drag.moved < 6) G.queued++; drag = null; });
cv.addEventListener('wheel', (e) => { ORB.dist *= Math.exp(e.deltaY * 0.001); e.preventDefault(); }, { passive: false });
const FXN = ['none', ...Object.keys(CAT)];
addEventListener('keydown', (e) => {
  if (e.code === 'Space') { G.queued++; e.preventDefault(); }
  if (e.code === 'KeyA') G.auto = !G.auto;
  if (e.code === 'BracketRight' || e.code === 'BracketLeft') choose('fx', FXN[(FXN.indexOf(SEL.fx) + (e.code === 'BracketRight' ? 1 : FXN.length - 1)) % FXN.length]);
});

// ---------------- 7. go ----------------
showCover(SEL.cover); showWeather(SEL.weather); setFx(SEL.fx); mark();
addEventListener('resize', () => kit.resize()); kit.resize();
const loop = startLoop({ step, sync, draw: () => kit.render(), hud, script: [], live: () => ({ move: [0, 0], press: [] }) });
window.__dbg = () => ({ cover: SEL.cover, weather: SEL.weather, fx: SEL.fx, kind: kindOf(SEL.fx), t: +G.t.toFixed(4), bursts: G.bursts, alive: pool.count(), emitterOn: G.emitterOn, auto: G.auto, yaw: +ORB.yaw.toFixed(3),
  coverLayers: scene.children.filter((c) => c.userData.cover).length, weatherLayers: scene.children.filter((c) => c.userData.weather).length });   // in the scene, not in the cache
window.__choose = choose;   // tests: switch presets live without a reload
installDebug(kit, { step, input: () => loop.input(G.t) });
