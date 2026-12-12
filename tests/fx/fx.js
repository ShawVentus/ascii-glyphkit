// FX preset viewer: one preset on a plinth, deterministic. Not a game: the test page for glyphkit/fx.js.
//   ?fx=<name>|none   ?t=<sec> frozen frame (bursts fire at t=1.0, then every 2.5 s live)
import * as THREE from 'three';
import { createGlyphKit, makeFields, startLoop } from '../../glyphkit/index.js';
import { installDebug } from '../../glyphkit/debug.js';
import { makeFx, fxCatalogue } from '../../glyphkit/fx.js';

const Q = new URLSearchParams(location.search), NAME = Q.get('fx') || 'explosion';
const CAT = fxCatalogue();
if (NAME !== 'none' && !CAT[NAME]) throw new Error(`unknown fx ${NAME}`);
const POND = [0, 1.45, 1.0, 0.5];   // in front of the plinth
const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 150);
const fields = makeFields({ water: [POND], grass: false });
const kit = await createGlyphKit({ canvas: document.getElementById('c'), camera, fields, 
  style: { key: { col: [0.45, 0.5, 0.65] }, ambient: [0.06, 0.06, 0.1], fog: [6, 20], nearCull: 1.2 } });   // dim stage: the effect is the subject
const { scene } = kit;

scene.add(kit.proxy(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2).translate(0, -0.02, 0), { cast: false }));
scene.add(kit.groundLattice({ gain: 0.55 }));
const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 1.2));
kit.glyphify(plinth, { set: 'WALL', size: [0.08, 0.11], tint: [0.75, 0.75, 0.85], gain: 0.9, lightPick: true });
plinth.position.set(0, 0.25, 0); scene.add(plinth);
const pool = kit.particles(6000, { floor: 0.02 });
scene.add(pool.mesh);
const fx = makeFx(kit, pool);

// where / how each preset is shown
const TOP = [0, 0.55, 0];
const SETUP = {
  sparks: { at: [0, 0.6, 0], o: { dir: [0, 1, 0.2] } },
  splash: { at: [POND[0], 0, POND[1]] },
  fireflies: { at: [0, 0, 0], o: { radius: 1.8 } },
  leaves: { at: [0, 0, 0], o: { radius: 1.8, height: 2.4 } },
  lightning: { at: [-1.2, 2.6, 0], o: { to: [0.2, 0.5, 0] } },
  zap: { at: [0, 0.9, 0] },
  splatter: { at: [-0.3, 0.9, 0], o: { dir: [1, 0.4, 0.3] } },
  muzzle: { at: [-0.5, 0.85, 0], o: { dir: [1, 0, 0.15] } },
  confetti: { at: TOP },
  trail: { at: TOP, mode: 'emitter' },
  shockwave: { at: [0, 0.02, 0] },
  heal: { at: TOP },
  explosion: { at: [0, 0.7, 0] },
};
const setup = SETUP[NAME] || { at: TOP };
const kind = NAME === 'none' ? 'none' : setup.mode || (CAT[NAME].kind === 'emitter' ? 'emitter' : 'burst');
const em = kind === 'emitter' ? fx.emitter(NAME, { x: setup.at[0], y: setup.at[1], z: setup.at[2], ...setup.o }) : null;
const G = { t: 0, bursts: 0 }, BURST_AT = 1.0, EVERY = 2.5;
let next = BURST_AT;

function step(inp, dt) {
  const t0 = G.t; G.t += dt; kit.setTime(G.t);
  if (kind === 'burst' && t0 < next && G.t >= next) { fx.burst(NAME, ...setup.at, setup.o || {}); G.bursts++; next += EVERY; }
  if (em) {
    if (NAME === 'trail') { const a = G.t * 2.2; em.setPosition(Math.cos(a) * 1.6, 0.9 + Math.sin(a * 2) * 0.25, Math.sin(a) * 1.6); }
    em.update(dt);
  }
  pool.step(dt);
}
function sync() {
  camera.position.set(0, 2.3, 4.3); camera.lookAt(0, 0.95, 0);
  kit.setPointLights([[2.2, 2.2, 2.2, 6, 0.9, 0.85, 0.8], [-2.2, 1.4, 1, 5, 0.35, 0.4, 0.7]], [0, 0.5, 0]);
  kit.frame({ focus: [0, 0, 0] });
}
const hud = () => { document.getElementById('hud').textContent = `fx: ${NAME}  (${kind})\n${NAME === 'none' ? '' : CAT[NAME].about}\nlive particles ${pool.count ? pool.count() : '?'}`; };
document.getElementById('list').innerHTML = ['none', ...Object.keys(CAT)].map((n) => `<a href="?fx=${n}" class="${n === NAME ? 'on' : ''}">${n}</a>`).join('<br>');
if (Q.has('t')) document.body.classList.add('shot');

addEventListener('resize', () => kit.resize()); kit.resize();
const loop = startLoop({ step, sync, draw: () => kit.render(), hud, script: [], live: () => ({ move: [0, 0], press: [] }) });
window.__dbg = () => ({ fx: NAME, kind, t: G.t, bursts: G.bursts, alive: pool.count ? pool.count() : null });
installDebug(kit, { step, input: () => loop.input(G.t) });
