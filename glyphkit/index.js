// glyphkit — render ANY Three.js scene as ASCII glyphs (the "every visible thing is a letter" look).
// Game-agnostic: no map, no characters, no camera rig in here. A game builds ordinary meshes and hands them over:
//
//   const kit = await createGlyphKit({ canvas, camera, fields, charsets, style });
//   kit.glyphify(mesh, { set: 'BODY', size: [0.04, 0.06] })    // mesh -> depth-only + rows of letters on its surface
//   kit.add(kit.layer(points, kit.material({...})))             // hand-placed glyphs (particles, walls, rings)
//   kit.groundLattice(); kit.coverField('moss'); kit.weatherField('snow'); // optional tiled fields round the view (y=0 ground)
//   kit.setKeyLight(dir, col); kit.setAmbient(col); kit.setPointLights([[x,y,z,range,r,g,b], ...])
//   kit.frame({ focus: [x, y, z] }) each frame, then kit.render()
//
// The look lives in three places: the charsets (which letters), the style (colours, fog, glyph sizes, bloom),
// and the rules baked into the shader (glyphs upright or on the surface, lit glyphs never bloom, near-camera cull).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import fontUrl from './assets/JetBrainsMono-Bold.ttf?url';
import { buildCharsets, SET_LEN } from './charsets.js';
import { NPL, NRIP, NCUT, NPUSH, NSW } from './limits.js';
import { vertexShader, fragmentShader } from './shader.js';
import { DEFAULT_FIELDS } from './fields.js';
import { uvLattice } from './lattice.js';
import { makeRng } from './sim.js';
import { coverOptions, weatherOptions, MOTIONS, DENSITIES } from './presets.js';
export { COVER_PRESETS, WEATHER_PRESETS, WEATHER_ALIASES, coverOptions, weatherOptions } from './presets.js';
export { makeFields } from './fields.js';
export { crossed, makeScript, makeRng, keyboard, startLoop } from './sim.js';
export { uvLattice } from './lattice.js';
export { NPL, NRIP, NCUT, NPUSH, NSW };

export const DEFAULT_STYLE = {
  background: 0x000000,
  fog: [12, 34],                  // glyphs fade out between these distances (m)
  nearCull: 2.2,                  // glyphs closer than this to the camera are dropped (third person). First person: ~0.25
  groundY: 0,
  ground: [0.6, 0.66, 0.85], path: [0.82, 0.8, 0.9], water: [0.32, 0.5, 0.85],
  grass: [[0.25, 0.55, 0.52], [0.7, 0.78, 0.4]],
  key: { dir: [-0.5, 0.7, 0.45], col: [1.0, 1.08, 1.4] }, ambient: [0.12, 0.13, 0.2],
  bloom: { strength: 0.7, radius: 0.4, threshold: 1.0 },
  shadow: { size: 2048, span: 48, depth: 80 },
  flickerSet: 'SPARK',            // glyphs of this charset twinkle wherever they are used (particles, fireflies)
  atlas: { tile: [40, 64] },      // glyph tile in the atlas: 40x64 keeps the letters' true aspect (pitfall: squashed)
};

const FONT = 'GlyphFont';
let fontPromise = null;
// The atlas font is embedded and loaded BEFORE drawing. A system font differs per machine (thin Courier on many
// boxes changes the whole look), and drawing before a web font has loaded silently gives fallback glyphs.
function loadFont() {
  fontPromise ??= (async () => {
    try { const ff = new FontFace(FONT, `url(${fontUrl})`, { weight: '700' }); await ff.load(); document.fonts.add(ff); return true; }
    catch (e) { console.warn('glyph font failed, falling back', e); return false; }
  })();
  return fontPromise;
}

export async function createGlyphKit({ canvas, renderer, camera, scene = new THREE.Scene(), fields = DEFAULT_FIELDS, charsets = {}, style = {}, seed = 777 } = {}) {
  const ST = { ...DEFAULT_STYLE, ...style, key: { ...DEFAULT_STYLE.key, ...style.key }, bloom: { ...DEFAULT_STYLE.bloom, ...style.bloom }, shadow: { ...DEFAULT_STYLE.shadow, ...style.shadow } };
  const fontOk = await loadFont();
  const { S, SETS } = buildCharsets(charsets);
  for (const [n, s] of Object.entries(SETS)) if (s.length > SET_LEN) throw new Error(`charset ${n} longer than ${SET_LEN}`);
  const rnd = makeRng(seed);

  // ---------------- atlas: the 95 printable ASCII glyphs, white on black ----------------
  const [TW, TH] = ST.atlas.tile, AC = 16, AR = 6;
  const ac = document.createElement('canvas'); ac.width = AC * TW; ac.height = AR * TH;
  {
    const g = ac.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, ac.width, ac.height);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold ${Math.round(TH * 0.8)}px "${FONT}", "JetBrains Mono", "DejaVu Sans Mono", monospace`;
    for (let i = 0; i < 95; i++) g.fillText(String.fromCharCode(32 + i), (i % AC + 0.5) * TW, (Math.floor(i / AC) + 0.56) * TH);
  }
  const atlas = new THREE.CanvasTexture(ac);
  atlas.colorSpace = THREE.NoColorSpace; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.anisotropy = 8;
  // charsets as a data texture (row = set, columns 0..SET_LEN-1 = atlas codes, column SET_LEN = length): no uniform
  // array, so adding charsets never runs the vertex shader out of uniform slots
  const SW = SET_LEN + 1, setData = new Float32Array(SETS.length * SW);
  SETS.forEach((str, k) => { setData[k * SW + SET_LEN] = str.length; for (let i = 0; i < SET_LEN; i++) setData[k * SW + i] = str.charCodeAt(Math.min(i, str.length - 1)) - 32; });
  const setTex = new THREE.DataTexture(setData, SW, SETS.length, THREE.RedFormat, THREE.FloatType);
  setTex.minFilter = setTex.magFilter = THREE.NearestFilter; setTex.needsUpdate = true;

  // ---------------- shared uniforms ----------------
  const V3 = (a) => new THREE.Vector3(...a), C3 = (a) => new THREE.Color(...a);
  const U = {
    tAtlas: { value: atlas }, tSets: { value: setTex },
    uTime: { value: 0 }, uCamPos: { value: new THREE.Vector3() }, uCenter: { value: new THREE.Vector2() },
    uFogNear: { value: ST.fog[0] }, uFogFar: { value: ST.fog[1] }, uNearCull: { value: ST.nearCull }, uGroundY: { value: ST.groundY },
    uKeyDir: { value: V3(ST.key.dir).normalize() }, uKeyCol: { value: C3(ST.key.col) }, uAmb: { value: C3(ST.ambient) },
    uPL: { value: Array.from({ length: NPL }, () => new THREE.Vector4(0, -100, 0, 0)) },
    uPC: { value: Array.from({ length: NPL }, () => new THREE.Vector3()) },
    uRip: { value: Array.from({ length: NRIP }, () => new THREE.Vector4(0, 0, -100, 0)) },
    uCut: { value: Array.from({ length: NCUT }, () => new THREE.Vector4(0, 0, 0, -100)) },
    uPush: { value: Array.from({ length: NPUSH }, () => new THREE.Vector3(0, -100, 0)) },
    uSwitch: { value: new Float32Array(NSW) }, uRain: { value: 0 },
    uGroundCol: { value: C3(ST.ground) }, uPathCol: { value: C3(ST.path) }, uWaterCol: { value: C3(ST.water) },
    tShadow: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowOn: { value: 1 }, uShadowTexel: { value: 1 / ST.shadow.size },
    uFlickerSet: { value: ST.flickerSet in S ? S[ST.flickerSet] : -1 },
  };
  const VS = vertexShader(S, SETS, fields.GLSL);
  const materials = [];

  /** A glyph material. tint/gain: colour and brightness of lit glyphs; emissive > 0: self-lit (only these bloom);
   *  lightPick: pick the glyph by brightness from the set (dark->light); stripe [belowY, perMetre]: banded skirts;
   *  flicker: sparkle; switchable: brightness from uSwitch[iParam] (lamps that turn on); cycle: glyphs re-roll
   *  over time with a falling bright head (matrix-like rain walls). */
  function material({ tint = [1, 1, 1], gain = 1, emissive = 0, lightPick = false, minB = 0.06, tile = 32, flat = false, stripe = null, flicker = false, switchable = false, cycle = false, transparent = false } = {}) {
    const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide, transparent,
      uniforms: {
        ...U,
        uTint: { value: new THREE.Color(...tint) }, uGain: { value: gain }, uEmissive: { value: emissive },
        uLightPick: { value: lightPick ? 1 : 0 }, uMinB: { value: minB },
        uFade: { value: 0 }, uReveal: { value: 99 }, uTail: { value: 99 }, uClipY: { value: 1e9 }, uTile: { value: tile }, uFlat: { value: flat ? 1 : 0 },
        uStripe: { value: new THREE.Vector2(...(stripe || [0, 0])) }, uFlicker: { value: flicker ? 1 : 0 }, uSwitchable: { value: switchable ? 1 : 0 }, uCycle: { value: cycle ? 1 : 0 },
        // per-material ground cover (mode 2) and weather (mode 5) settings; coverField / weatherField fill them in
        uCoverSet: { value: S.GRASS }, uMotion: { value: 0 }, uDenMode: { value: 0 }, uDenScale: { value: 1 }, uDenOffset: { value: 0 }, uPatch: { value: 0 },
        uHeightK: { value: 1 }, uSway: { value: 1 }, uLean: { value: 1.3 }, uTwinkle: { value: 0 }, uCoverEmis: { value: 0 }, uDrift: { value: 0 },
        uColA: { value: C3(ST.grass[0]) }, uColB: { value: C3(ST.grass[1]) }, uLift: { value: new THREE.Vector2() },
        uWSet: { value: S.RAIN }, uWStrength: { value: 0 }, uWFall: { value: 9 }, uWHeight: { value: 10 }, uWSlant: { value: 0.18 }, uWPick: { value: 0 },
        uWGain: { value: 0.85 }, uWWander: { value: 0 }, uWBlink: { value: 0 }, uWHead: { value: 0 }, uWCycle: { value: 0 }, uWFog: { value: 0 }, uWNear: { value: 0 },
        uWCol: { value: C3([0.6, 0.7, 0.95]) }, uWSwirl: { value: new THREE.Vector2() },
      },
      vertexShader: VS, fragmentShader,
    });
    m.userData.glyph = true;
    materials.push(m);
    return m;
  }

  const quadGeo = new THREE.PlaneGeometry(1, 1);
  /** points: [{ pos, nrm, size:[w,h] metres, seed, set (name or id), mode, param, col }] -> instanced geometry */
  function geometry(points) {
    const n = points.length, g = new THREE.InstancedBufferGeometry();
    g.index = quadGeo.index; g.setAttribute('position', quadGeo.getAttribute('position'));
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), size = new Float32Array(n * 2);
    const seedA = new Float32Array(n), set = new Float32Array(n), mode = new Float32Array(n), param = new Float32Array(n), col = new Float32Array(n * 3);
    points.forEach((p, i) => {
      pos.set(p.pos, i * 3); nrm.set(p.nrm || [0, 1, 0], i * 3); size.set(p.size, i * 2);
      seedA[i] = p.seed ?? rnd() * 1000; set[i] = typeof p.set === 'string' ? S[p.set] : p.set; mode[i] = p.mode ?? 0; param[i] = p.param ?? 0;
      if (!(set[i] >= 0)) throw new Error(`unknown charset ${p.set}`);
      col.set(p.col || [1, 1, 1], i * 3);
    });
    const A = (arr, k) => new THREE.InstancedBufferAttribute(arr, k);
    g.setAttribute('iPos', A(pos, 3)); g.setAttribute('iNrm', A(nrm, 3)); g.setAttribute('iSize', A(size, 2));
    g.setAttribute('iSeed', A(seedA, 1)); g.setAttribute('iSet', A(set, 1)); g.setAttribute('iMode', A(mode, 1));
    g.setAttribute('iParam', A(param, 1)); g.setAttribute('iCol', A(col, 3));
    g.instanceCount = n;
    return g;
  }
  function layer(points, mat) {
    const m = new THREE.Mesh(points.isBufferGeometry ? points : geometry(points), mat);
    m.frustumCulled = false;
    return m;
  }

  // ---------------- real meshes: depth only (they occlude glyphs and cast shadows, never show colour) ----------------
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4, side: THREE.DoubleSide });
  const hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  /** A depth-only stand-in. cast: true -> it casts key-light shadows (shadow pass renders layer 1).
   *  shadowOnly: true -> invisible in the main view (pitfall: tree-canopy proxies punched black holes in the frame). */
  function proxy(geo, { cast = true, shadowOnly = false, occlude = true } = {}) {
    const m = new THREE.Mesh(geo, occlude ? depthOnly : hidden);
    m.renderOrder = -1;
    if (shadowOnly) m.layers.set(1); else if (cast) m.layers.enable(1);
    return m;
  }
  const shellCache = new Map();
  /** Glyph shell over a mesh's surface: a UV lattice, one glyph per cell, odd rows shifted half a cell, letters'
   *  "up" along the surface. Needs UVs (any Three.js primitive has them). Cached per (geometry, size, set). */
  function shell(geo, size, set, mode = 1) {
    const key = `${geo.uuid}|${size}|${set}|${mode}`;
    if (!shellCache.has(key)) shellCache.set(key, geometry(uvLattice(geo, size[0], size[1]).map((q) => ({ ...q, size, set, mode }))));
    return shellCache.get(key);
  }
  /** Turn an ordinary mesh into glyphs IN PLACE: its material becomes depth-only, a shell layer is added as a child.
   *  Works for animated hierarchies: the shell rides on the mesh's transform. */
  function glyphify(mesh, { set = 'BODY', size = [0.042, 0.058], mat, cast = true, ghost = false, ...matOpts } = {}) {
    mesh.material = ghost ? hidden : depthOnly; mesh.renderOrder = -1;
    if (cast && !ghost) mesh.layers.enable(1);
    const m = mat || material(matOpts);
    const l = layer(shell(mesh.geometry, size, set), m);
    mesh.add(l);
    return l;
  }

  // ---------------- tiled fields round the view (only for worlds with a ground plane at groundY) ----------------
  function groundLattice({ tile = 50, step = [0.17, 0.27], size = [0.15, 0.22], tint, gain = 1 } = {}) {
    const pts = [];
    for (let j = 0; j * step[1] < tile; j++) for (let i = 0; i * step[0] < tile; i++)
      pts.push({ pos: [i * step[0] + (j % 2) * step[0] * 0.5, 0, j * step[1]], size, seed: i * 1.31 + j * 7.7, set: S.GROUND, mode: 4 });
    return layer(pts, material({ tile, gain, tint }));
  }
  const setId = (n) => { const id = typeof n === 'string' ? S[n] : n; if (!(id >= 0)) throw new Error(`unknown charset ${n}`); return id; };
  /** Ground cover tiled round the view: coverField('snow') or coverField({ preset: 'flowers', density: 'all', ... }).
   *  Presets and options: presets.js. Each call is its own material, so covers stack (moss under flowers...).
   *  Returns the layer; layer.userData.cover holds the resolved options. */
  function coverField(arg = 'grass') {
    const o = coverOptions(arg);
    const colors = o.colors ?? ST.grass, set = setId(o.set);
    if (o.density === 'field' && fields.hasCover === false) console.warn(`coverField ${o.preset ?? o.set}: density 'field' but makeFields has no grass/cover field -> nothing shows; pass density: 'open' or makeFields({ grass: {} })`);
    const pts = [];
    for (let k = 0; k < o.count; k++) pts.push({ pos: [rnd() * o.tile, 0, rnd() * o.tile], size: [o.width[0] + rnd() * (o.width[1] - o.width[0]), o.height[0] + rnd() * (o.height[1] - o.height[0])], seed: k * 0.37 + 0.5, set, mode: 2 });
    const m = material({ tile: o.tile, gain: o.gain ?? 1 });
    const u = m.uniforms;
    u.uCoverSet.value = set; u.uMotion.value = MOTIONS[o.motion]; u.uDenMode.value = DENSITIES[o.density];
    u.uDenScale.value = o.densityScale; u.uDenOffset.value = o.densityOffset; u.uPatch.value = o.patch; u.uHeightK.value = o.heightK;
    u.uSway.value = o.sway; u.uLean.value = o.lean; u.uTwinkle.value = o.twinkle; u.uCoverEmis.value = o.emissive; u.uDrift.value = o.drift;
    u.uColA.value.setRGB(...colors[0]); u.uColB.value.setRGB(...colors[1]); u.uLift.value.set(...o.lift);
    const l = layer(pts, m);
    l.userData.cover = o;
    return l;
  }
  const weathers = [];
  /** Weather tiled round the view: weatherField('snow') or weatherField({ preset: 'petals', count: 2000, ... }).
   *  Strength (share of glyphs shown, 0..1) per frame: kit.setWeather(layer | preset name, v). 'rain' follows setRain. */
  function weatherField(arg = 'rain') {
    const o = weatherOptions(arg), set = setId(o.set), T = o.tile, c = o.columns;
    // columns > 0: glyphs stacked one above the other in columns on a c-metre grid (digital rain)
    const per = c > 0 ? Math.max(1, Math.floor(o.height / (o.size[1] * 1.15))) : 1;
    let cx = 0, cz = 0;
    const pts = [];
    for (let k = 0; k < o.count; k++) {
      if (c > 0 && k % per === 0) { cx = (Math.floor(rnd() * T / c) + 0.5) * c; cz = (Math.floor(rnd() * T / c) + 0.5) * c; }
      const pos = c > 0 ? [cx, (k % per) * o.height / per, cz] : [rnd() * T, rnd() * o.height, rnd() * T];
      const p = { pos, size: o.size, seed: k * 0.71, set, mode: 5 };
      if (o.colors) p.col = o.colors[k % o.colors.length];
      pts.push(p);
    }
    const m = material({ tile: T });
    const u = m.uniforms;
    u.uWSet.value = set; u.uWStrength.value = o.preset === 'rain' ? U.uRain.value : o.strength; u.uWFall.value = o.fall; u.uWHeight.value = o.height;
    u.uWSlant.value = o.slant; u.uWPick.value = o.pick === 'first' ? 0 : 1; u.uWGain.value = o.gain; u.uWWander.value = o.wander;
    u.uWBlink.value = o.blink; u.uWHead.value = o.head; u.uWCycle.value = o.cycle; u.uWFog.value = o.fog; u.uWNear.value = o.near;
    u.uWCol.value.setRGB(...o.color); u.uWSwirl.value.set(...o.swirl);
    const l = layer(pts, m);
    l.userData.weather = o;
    weathers.push(l);
    return l;
  }
  /** Weather strength 0..1: a layer from weatherField, or a preset name (every weather layer of that preset). */
  function setWeather(which, v) {
    for (const l of weathers) if (l === which || l.userData.weather.preset === which) l.material.uniforms.uWStrength.value = v;
  }
  const setRain = (v) => { U.uRain.value = v; setWeather('rain', v); };
  const grassField = (o = {}) => coverField({ ...o, preset: 'grass' });
  const rainField = (o = {}) => weatherField({ ...o, preset: 'rain' });

  // ---------------- particles: a pool of emissive glyphs (sparks, embers, debris, splashes) ----------------
  /** emit(x,y,z, vx,vy,vz, life, col[r,g,b] (>1 blooms), set, size, gravity, drag) -> slot index; step(dt) once per
   *  sim step; kill(i) removes one particle (e.g. a bullet that hit), clear() removes all.
   *  floor: particles with gravity bounce at this height (null = fall through). */
  function particles(n = 3000, { floor = 0.05 } = {}) {
    const F = (k = 1) => new Float32Array(n * k);
    const P = { x: F(), y: F(), z: F(), vx: F(), vy: F(), vz: F(), age: F(), life: F(), grav: F(), drag: F(), col: F(3), set: F(), size: F(), head: 0 };
    const geo = geometry(Array.from({ length: n }, (_, i) => ({ pos: [0, -1e4, 0], size: [0.07, 0.1], seed: i * 1.7, set: 0, mode: 0 })));
    for (const k of ['iPos', 'iCol', 'iSet', 'iSize']) geo.attributes[k].setUsage(THREE.DynamicDrawUsage);
    const mesh = layer(geo, material({ emissive: 1 }));
    function emit(x, y, z, vx, vy, vz, life, col, set = S.SPARK, size = 0.08, grav = 0, drag = 0) {
      const i = P.head; P.head = (P.head + 1) % n;
      P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz; P.age[i] = 0; P.life[i] = life;
      P.col.set(col, i * 3); P.set[i] = typeof set === 'string' ? S[set] : set; P.size[i] = size; P.grav[i] = grav; P.drag[i] = drag;
      return i;
    }
    const kill = (i) => { P.life[i] = 0; P.age[i] = 1; };      // e.g. a bullet glyph that hit something
    const clear = () => { P.life.fill(0); P.age.fill(1); };
    function step(dt) {
      const Pos = geo.attributes.iPos.array, C = geo.attributes.iCol.array, St = geo.attributes.iSet.array, Sz = geo.attributes.iSize.array;
      let alive = 0;
      for (let i = 0; i < n; i++) {
        if (P.age[i] >= P.life[i]) { Pos[i * 3 + 1] = -1e4; continue; }
        alive++; P.age[i] += dt;
        const k = Math.exp(-P.drag[i] * dt);
        P.vx[i] *= k; P.vz[i] *= k; P.vy[i] = P.vy[i] * k - P.grav[i] * dt;
        P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt;
        if (floor !== null && P.y[i] < floor && P.grav[i] > 0) { P.y[i] = floor; P.vy[i] *= -0.3; P.vx[i] *= 0.6; P.vz[i] *= 0.6; }
        const f = 1 - P.age[i] / P.life[i];
        Pos[i * 3] = P.x[i]; Pos[i * 3 + 1] = P.y[i]; Pos[i * 3 + 2] = P.z[i];
        C[i * 3] = P.col[i * 3] * f; C[i * 3 + 1] = P.col[i * 3 + 1] * f; C[i * 3 + 2] = P.col[i * 3 + 2] * f;
        St[i] = P.set[i]; Sz[i * 2] = P.size[i]; Sz[i * 2 + 1] = P.size[i] * 1.35;
      }
      for (const k of ['iPos', 'iCol', 'iSet', 'iSize']) geo.attributes[k].needsUpdate = true;
      return alive;
    }
    return { mesh, emit, step, kill, clear, count: () => P.life.reduce((a, l, i) => a + (P.age[i] < l ? 1 : 0), 0) };
  }

  // ---------------- lights & interactions ----------------
  const setKeyLight = (dir, col) => { if (dir) U.uKeyDir.value.set(...dir).normalize(); if (col) U.uKeyCol.value.setRGB(...col); };
  const setAmbient = (col) => U.uAmb.value.setRGB(...col);
  /** lights: [[x, y, z, range, r, g, b], ...]; the NPL nearest to `near` are used (pitfall: a far lamp stole a slot). */
  function setPointLights(lights, near = [U.uCamPos.value.x, U.uCamPos.value.y, U.uCamPos.value.z]) {
    const d = (l) => Math.hypot(l[0] - near[0], l[1] - near[1], l[2] - near[2]);
    const L = [...lights].sort((a, b) => d(a) - d(b));
    for (let i = 0; i < NPL; i++) {
      const l = L[i];
      if (l) { U.uPL.value[i].set(l[0], l[1], l[2], l[3]); U.uPC.value[i].set(l[4], l[5], l[6]); }
      else { U.uPL.value[i].set(0, -100, 0, 0); U.uPC.value[i].set(0, 0, 0); }
    }
  }
  let ripI = 0, cutI = 0;
  const ripple = (x, z, s = 1) => { U.uRip.value[ripI].set(x, z, U.uTime.value, s); ripI = (ripI + 1) % NRIP; };
  const cut = (x, z, r) => { U.uCut.value[cutI].set(x, z, r, U.uTime.value); cutI = (cutI + 1) % NCUT; };
  const setPushers = (ps) => { for (let i = 0; i < NPUSH; i++) { const p = ps[i]; U.uPush.value[i].set(p ? p[0] : 0, p ? 0 : -100, p ? p[1] : 0); } };
  const setSwitch = (i, on) => { if (i >= NSW) throw new Error(`switch slot ${i} >= ${NSW}`); U.uSwitch.value[i] = on ? 1 : 0; };

  // ---------------- renderer, shadow pass, bloom ----------------
  renderer ??= new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setClearColor(ST.background, 1); renderer.toneMapping = THREE.NoToneMapping;
  const SH = ST.shadow.size, half = ST.shadow.span / 2;
  const shadowRT = new THREE.WebGLRenderTarget(SH, SH, { depthTexture: new THREE.DepthTexture(SH, SH) });
  shadowRT.depthTexture.type = THREE.UnsignedIntType;
  const shadowCam = new THREE.OrthographicCamera(-half, half, half, -half, 0.5, ST.shadow.depth);
  shadowCam.layers.set(1);
  const shadowMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  U.tShadow.value = shadowRT.depthTexture;
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), ST.bloom.strength, ST.bloom.radius, ST.bloom.threshold);
  composer.addPass(bloom); composer.addPass(new OutputPass());
  let focus = new THREE.Vector3();

  /** Per frame: where the view is looking (shadow map + tiled fields centre on it) and the time. */
  function frame({ focus: f = null, center = null, time = null } = {}) {
    if (time !== null) U.uTime.value = time;
    camera.updateMatrixWorld();
    U.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    if (f) focus.set(...f);
    else { const dir = new THREE.Vector3(); camera.getWorldDirection(dir); focus.copy(U.uCamPos.value).addScaledVector(dir, 8); }
    if (center) U.uCenter.value.set(...center);
    else { // fields are centred a bit ahead of the view, on the ground
      const dir = new THREE.Vector3(); camera.getWorldDirection(dir); const h = Math.hypot(dir.x, dir.z) || 1;
      U.uCenter.value.set(focus.x + dir.x / h * 6, focus.z + dir.z / h * 6);
    }
  }
  function render() {
    const kd = U.uKeyDir.value, span = ST.shadow.span / SH;
    const cx = Math.round(focus.x / span) * span, cy = Math.round(focus.y / span) * span, cz = Math.round(focus.z / span) * span; // texel-snapped: no shimmering
    const D = ST.shadow.depth / 2;
    shadowCam.position.set(cx + kd.x * D, cy + kd.y * D, cz + kd.z * D);
    shadowCam.lookAt(cx, cy, cz); shadowCam.updateMatrixWorld();
    U.uShadowMat.value.multiplyMatrices(shadowCam.projectionMatrix, shadowCam.matrixWorldInverse);
    scene.overrideMaterial = shadowMat;
    renderer.setRenderTarget(shadowRT); renderer.clear(); renderer.render(scene, shadowCam);
    renderer.setRenderTarget(null); scene.overrideMaterial = null;
    composer.render();
  }
  function resize(w = innerWidth, h = innerHeight) {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr); composer.setSize(w, h);
    if (camera.isPerspectiveCamera) camera.aspect = w / h;
    else if (camera.isOrthographicCamera) { const hh = (camera.top - camera.bottom) / 2; camera.left = -hh * w / h; camera.right = hh * w / h; }
    camera.updateProjectionMatrix();
  }

  const kit = {
    S, SETS, U, style: ST, fields, rnd, renderer, scene, camera, atlasCanvas: ac, fontOk, composer, bloom,
    material, geometry, layer, proxy, shell, glyphify, groundLattice, coverField, weatherField, grassField, rainField, setWeather, particles,
    setKeyLight, setAmbient, setPointLights, ripple, cut, setPushers, setSwitch, setRain,
    setTime: (t) => { U.uTime.value = t; },   // call at the start of each sim step: ripples/cuts are stamped with it
    frame, render, resize, add: (...o) => { scene.add(...o); return o[0]; },
  };
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  if (q.has('noshadow')) U.uShadowOn.value = [1, 0, 2, 3][+q.get('noshadow')];
  return kit;
}
