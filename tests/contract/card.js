// glyphkit test card: tiny scenes that isolate one renderer rule each, independent of any game.
//   ?scene=full|upright|depth|bloom|shadow|cull|cover|weather   ?cam=third|top|side|first|roll|low   ?noshadow=1
//   cover:   ?preset=<cover preset>|none  (ground lattice + one ground cover; pond, path, a box)   &t=<time>
//   weather: ?preset=<weather preset>|none  &strength=0..1  (ground lattice + one weather)        &t=<time>
import * as THREE from 'three';
import { createGlyphKit, makeFields } from '../../glyphkit/index.js';
import { installDebug } from '../../glyphkit/debug.js';

const Q = new URLSearchParams(location.search), SCENE = Q.get('scene') || 'full', CAM = Q.get('cam') || (SCENE === 'cover' ? 'low' : 'third');
const PRESET = Q.get('preset') || 'none', T = Q.has('t') ? +Q.get('t') : 1;
const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 200);
const fields = makeFields({ water: [[3, 2, 2, 1.4]], paths: [{ seg: [-8, -1.5, 8, -1.5], w: 0.6 }], solids: [[-3, 2, 1.5, 1.5]], grass: {} });
const kit = await createGlyphKit({ canvas: document.getElementById('c'), camera, fields: ['full', 'shadow', 'cover', 'weather'].includes(SCENE) ? fields : undefined,
  style: Q.has('bloom') ? { bloom: { strength: +Q.get('bloom') } } : {} });
const { scene, rnd } = kit;
const at = (m, x, y, z) => { m.position.set(x, y, z); scene.add(m); return m; };

if (SCENE === 'full' || SCENE === 'shadow') {
  scene.add(kit.proxy(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2).translate(0, -0.02, 0), { cast: false }));
  scene.add(kit.groundLattice(), kit.grassField({ count: 30000 }));
}
if (SCENE === 'full') {
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.8, 24, 16)); kit.glyphify(ball, { set: 'BODY', size: [0.05, 0.07], lightPick: true, gain: 1.6, minB: 0.2 }); at(ball, 0, 0.8, 0);
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2, 1.5)); kit.glyphify(box, { set: 'WALL', size: [0.1, 0.14], lightPick: true, gain: 1.1, tint: [1, 0.86, 0.74] }); at(box, -3, 1, 2);
  const ring = kit.layer(Array.from({ length: 60 }, (_, i) => { const a = i / 60 * Math.PI * 2; return { pos: [Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1], size: [0.06, 0.08], set: 'HALO', seed: i }; }), kit.material({ tint: [1, 0.9, 0.7], emissive: 2 }));
  at(ring, 0, 1.8, 0);
  kit.setPointLights([[1.5, 1.5, 1.5, 6, 2.5, 1.4, 0.6]]);
}
if (SCENE === 'cover' || SCENE === 'weather') {   // one ground cover / one weather preset over a plain ground lattice
  scene.add(kit.proxy(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2).translate(0, -0.02, 0), { cast: false }));
  scene.add(kit.groundLattice());
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2, 1.5)); kit.glyphify(box, { set: 'WALL', size: [0.1, 0.14], lightPick: true, gain: 1.1, tint: [1, 0.86, 0.74] }); at(box, -3, 1, 2);
  if (SCENE === 'cover' && PRESET !== 'none') scene.add(kit.coverField(PRESET));
  if (SCENE === 'weather' && PRESET !== 'none') {
    scene.add(kit.weatherField(PRESET));
    const v = Q.has('strength') ? +Q.get('strength') : 1;
    if (PRESET === 'rain') kit.setRain(v); else kit.setWeather(PRESET, v);
  }
}
if (SCENE === 'upright') {   // one tall glyph: must stay upright on screen from any camera
  scene.add(kit.layer([{ pos: [0, 0, 0], size: [0.5, 1.4], set: 'POST', seed: 0 }], kit.material({ emissive: 0.9 })));
}
if (SCENE === 'depth') {     // the same glyph at 5 m and 20 m: perspective must shrink it ~4x
  scene.add(kit.layer([{ pos: [-1.2, 0, -5], size: [0.3, 0.45], set: 'BODY', seed: 1 }, { pos: [1.2, 0, -20], size: [0.3, 0.45], set: 'BODY', seed: 1 }], kit.material({ emissive: 0.9 })));
}
if (SCENE === 'bloom') {     // a lit body under a blinding light next to an emissive ring
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.8, 24, 16)); kit.glyphify(ball, { set: 'BODY', size: [0.05, 0.07], lightPick: true, gain: 1.6, minB: 0.2 }); at(ball, -1.2, 0, 0);
  kit.setPointLights([[-1.2, 0.5, 2.0, 8, 30, 30, 30]]);
  if (Q.get('ring') !== '0') scene.add(at(kit.layer(Array.from({ length: 60 }, (_, i) => { const a = i / 60 * Math.PI * 2; return { pos: [Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0], size: [0.07, 0.09], set: 'HALO', seed: i }; }), kit.material({ tint: [1, 0.9, 0.7], emissive: 2.2 })), 1.4, 0, 0));
}
if (SCENE === 'shadow') {    // an invisible (shadow-only) slab above the ground: the only change it can make is its shadow
  scene.add(kit.proxy(new THREE.BoxGeometry(5, 0.3, 5).translate(0, 2.2, 0), { shadowOnly: true }));
}
if (SCENE === 'cull') {      // camera right in front of a glyph sphere: near glyphs must be dropped, not fill the screen
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1.0, 24, 16)); kit.glyphify(ball, { set: 'BODY', size: [0.05, 0.07], emissive: 0.8 }); at(ball, 0, 1.6, 0);
}
const cams = {
  third: [[6, 5, 8], [0, 0.5, 0]], top: [[0.01, 14, 0.01], [0, 0, 0]], side: [[0, 1.2, 10], [0, 1.2, 0]], first: [[0, 1.6, 7], [0, 1.2, 0]], roll: [[6, 5, 8], [0, 0.5, 0]], low: [[3.5, 2.4, 6.5], [0, 0.3, 0]],
};
if (SCENE === 'depth') cams[CAM] = [[0, 0, 0], [0, 0, -1]];
if (SCENE === 'cull') cams[CAM] = [[0, 1.6, 1.5], [0, 1.6, 0]];   // half a metre in front of the sphere
const [p, t] = cams[CAM] || cams.third;
camera.position.set(...p); camera.lookAt(...t);
if (CAM === 'roll') camera.rotateZ(0.6);
kit.resize();
kit.frame({ focus: t, time: T });
kit.render();
requestAnimationFrame(() => { kit.render(); window.__ready = true; });
installDebug(kit);
window.__dbg = () => ({ scene: SCENE, cam: CAM, preset: PRESET, t: T });
void rnd;
