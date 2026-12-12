// 独脚鬼 ASCII 庭院 — an open, playable night garden where every visible thing is an ASCII glyph.
//   ?t=6        run the scripted demo for 6 s, then freeze (for screenshots)
//   ?demo=1     play the scripted demo live
//   ?spawn=x,z  start position;  ?yaw=rad camera yaw;  ?rain=1;  ?light=0|1|2;  ?dist=9
import * as THREE from 'three';
import { createGlyphKit, crossed, makeScript, NRIP, NCUT, NSW } from '../../glyphkit/index.js';
import { installDebug } from '../../glyphkit/debug.js';
import { PONDS, HOUSES, LANTERNS, waterMask, pathMask, inBuilding, grassDensity, fields, CONFIG } from './world.js';
import { makeRigKit, POSES, walkPose, lerpPose, applyPose } from './rig.js';

const Q = new URLSearchParams(location.search);
const FREEZE = Q.has('t') ? parseFloat(Q.get('t')) : null;
const DEMO = FREEZE !== null || Q.get('demo') === '1';
if (FREEZE !== null) document.body.classList.add('shot');

const canvas = document.getElementById('c');
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
// everything below the kit is this game's own content; the kit only knows how to draw it as glyphs
const kit = await createGlyphKit({ canvas, camera, fields, style: { grass: [CONFIG.grass.colorA, CONFIG.grass.colorB] } });
const { scene, renderer, U, rnd } = kit;
const S = { ...kit.S, ACTOR: kit.S.BODY, LANTERN: kit.S.GLOW, RED: kit.S.EMBER, SKIRT: kit.S.BODY };
const glyphMaterial = kit.material, glyphGeometry = kit.geometry, glyphLayer = kit.layer;
const proxy = (geo, cast = true) => kit.proxy(geo, { cast });
const { buildRig, rigMaterials, PALETTES } = makeRigKit(kit);
const WINDOW_LAN = NSW - 1;   // switch slot reserved for house windows (always lit); lanterns use 0..NSW-2
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

// =====================================================================================
// Environment
// =====================================================================================
// ---- tiled fields round the view: ground lattice (ground / path / water by the fields), grass, rain ----
scene.add(kit.groundLattice(), kit.grassField(), kit.rainField());
// ---- houses: plastered walls with wooden posts, lit windows, hip roofs of tile rows ----
const wallMat = glyphMaterial({ tint: [1.0, 0.86, 0.74], gain: 1.1, lightPick: true, minB: 0.07 });
const postMat = glyphMaterial({ tint: [0.85, 0.66, 0.5], gain: 0.7, lightPick: false, minB: 0.06 });
const roofMat = glyphMaterial({ tint: [0.7, 0.78, 1.0], gain: 1.1, lightPick: true, minB: 0.06 });
const winMat = glyphMaterial({ tint: [1.0, 0.62, 0.28], emissive: 1.4, switchable: true });
{
  const wall = [], post = [], roof = [], win = [];
  for (const [cx, cz, w, d, h] of HOUSES) {
    scene.add(proxy(new THREE.BoxGeometry(w, h, d).translate(cx, h / 2, cz)));
    // faces: [origin, u axis, normal, length]
    const faces = [
      [[cx - w / 2, cz + d / 2], [1, 0], [0, 1], w], [[cx + w / 2, cz - d / 2], [-1, 0], [0, -1], w],
      [[cx + w / 2, cz + d / 2], [0, -1], [1, 0], d], [[cx - w / 2, cz - d / 2], [0, 1], [-1, 0], d],
    ];
    faces.forEach(([o, u, nn, len], fi) => {
      const nWin = Math.floor(len / 1.6);
      for (let y = 0.1; y < h - 0.05; y += 0.15) for (let s = 0.05; s < len; s += 0.1) {
        const x = o[0] + u[0] * s + nn[0] * 0.01, z = o[1] + u[1] * s + nn[1] * 0.01;
        const p = { pos: [x, y, z], nrm: [nn[0], 0, nn[1]], size: [0.11, 0.155], seed: rnd() * 999, mode: 1 };
        const bay = s % 1.6;
        if (bay < 0.13 || s < 0.13 || len - s < 0.13 || y > h - 0.25) { post.push({ ...p, set: S.POST }); continue; }
        const wi = Math.floor(s / 1.6);
        const isWin = fi < 2 && wi < nWin && bay > 0.45 && bay < 1.15 && y > 0.85 && y < 1.6 && (wi + fi) % 2 === 0;
        if (isWin) { win.push({ ...p, set: S.LANTERN, mode: 3, param: WINDOW_LAN, pos: [x + nn[0] * 0.02, y, z + nn[1] * 0.02], size: [0.1, 0.14] }); continue; }
        if (y < 0.45) { post.push({ ...p, set: S.EDGE }); continue; }
        if (rnd() < 0.93) wall.push({ ...p, set: S.WALL });
      }
    });
    // hip roof: eave overhang 0.55, ridge height 1.35, ridge along the long axis
    const ov = 0.55, rh = 1.35;
    const W = w / 2 + ov, D = d / 2 + ov, along = w >= d;
    const rl = along ? Math.max(W - D, 0.2) : Math.max(D - W, 0.2);
    const ridge = along ? [[cx - rl, cz], [cx + rl, cz]] : [[cx, cz - rl], [cx, cz + rl]];
    const E = [[cx - W, cz - D], [cx + W, cz - D], [cx + W, cz + D], [cx - W, cz + D]];
    const y0 = h, y1 = h + rh;
    // four roof planes as triangles/quads (proxy + glyph rows)
    const V = (p, y) => new THREE.Vector3(p[0], y, p[1]);
    const r0 = V(ridge[0], y1), r1 = V(ridge[1], y1);
    const e = E.map((p) => V(p, y0));
    // assign each eave edge to its ridge end(s)
    const near = (p) => (p.distanceTo(r0) < p.distanceTo(r1) ? r0 : r1);
    const planes = [];
    for (let k = 0; k < 4; k++) {
      const a = e[k], b = e[(k + 1) % 4], ra = near(a), rb = near(b);
      planes.push(ra === rb ? [a, b, ra] : [a, b, rb, ra]);
    }
    const geo = new THREE.BufferGeometry();
    const verts = [];
    for (const pl of planes) {
      verts.push(...pl[0].toArray(), ...pl[1].toArray(), ...pl[2].toArray());
      if (pl.length === 4) verts.push(...pl[0].toArray(), ...pl[2].toArray(), ...pl[3].toArray());
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    scene.add(proxy(geo));
    for (const pl of planes) {
      const a = pl[0], b = pl[1];
      const top0 = pl.length === 4 ? pl[3] : pl[2], top1 = pl[2];
      const nrm = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(top0, a)).normalize();
      if (nrm.y < 0) nrm.negate();
      for (let v = 0; v <= 1.0001; v += 0.075) {
        const L = a.clone().lerp(top0, v), R = b.clone().lerp(top1, v);
        const len = L.distanceTo(R);
        const row = Math.round(v / 0.075);
        for (let s = 0; s < len; s += 0.12) {
          const P = L.clone().lerp(R, s / len).addScaledVector(nrm, 0.02);
          roof.push({ pos: P.toArray(), nrm: nrm.toArray(), size: [0.12, 0.16], seed: row * 31 + Math.floor(s * 8) * 7, set: v < 0.08 || v > 0.95 ? S.EDGE : S.ROOF, mode: 1 });
        }
      }
    }
  }
  scene.add(glyphLayer(wall, wallMat), glyphLayer(post, postMat), glyphLayer(roof, roofMat), glyphLayer(win, winMat));
}
// ---- stone lanterns ----
const lanternMat = glyphMaterial({ tint: [1.0, 0.72, 0.3], emissive: 1.7, switchable: true });
const stoneMat = glyphMaterial({ tint: [0.8, 0.82, 0.95], gain: 0.85, lightPick: true, minB: 0.06 });
const lanterns = LANTERNS.map(([x, z, on], i) => ({ x, z, on: !!on, i }));
if (lanterns.length > NSW - 1) throw new Error(`at most ${NSW - 1} lanterns`);
kit.setSwitch(WINDOW_LAN, 1); // last slot = house windows (always lit)
{
  const stone = [], light = [];
  const boxPts = (cx, cy, cz, sx, sy, sz, step, out, extra) => {
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const len = nx ? sz : sx;
      for (let y = -sy / 2 + step / 2; y < sy / 2; y += step * 1.35) for (let s = -len / 2 + step / 2; s < len / 2; s += step)
        out.push({ pos: [cx + (nx ? nx * sx / 2 : s), cy + y, cz + (nz ? nz * sz / 2 : s)], nrm: [nx, 0, nz], size: [step, step * 1.35], seed: rnd() * 999, mode: 1, ...extra });
    }
  };
  for (const L of lanterns) {
    scene.add(proxy(new THREE.BoxGeometry(0.22, 0.85, 0.22).translate(L.x, 0.42, L.z)));
    scene.add(proxy(new THREE.BoxGeometry(0.42, 0.12, 0.42).translate(L.x, 1.42, L.z)));
    boxPts(L.x, 0.42, L.z, 0.22, 0.85, 0.22, 0.07, stone, { set: S.ROCK });
    boxPts(L.x, 1.42, L.z, 0.46, 0.12, 0.46, 0.07, stone, { set: S.ROCK });
    boxPts(L.x, 1.12, L.z, 0.34, 0.46, 0.34, 0.075, light, { set: S.LANTERN, mode: 3, param: L.i });
  }
  scene.add(glyphLayer(stone, stoneMat), glyphLayer(light, lanternMat));
}
// ---- trees: trunk of | strokes, canopy blobs of pale leaf glyphs ----
const trees = [];
{
  const leaf = [], trunk = [];
  const tryPlace = (x, z) => grassDensity(x, z) > 0.2 && !inBuilding(x, z, 2) && waterMask(x, z) < -0.4 && Math.abs(z) > 2.5 && pathMask(x, z) === 0;
  const T = CONFIG.trees || { count: 0, fixed: [], minGap: 5, area: { x: [0, 0], z: [0, 0] } };
  const spots = [...(T.fixed || [])];
  for (let k = 0; k < T.count * 12 && spots.length < T.count; k++) {
    const x = T.area.x[0] + rnd() * (T.area.x[1] - T.area.x[0]), z = T.area.z[0] + rnd() * (T.area.z[1] - T.area.z[0]);
    if (tryPlace(x, z) && spots.every(([a, b]) => Math.hypot(a - x, b - z) > T.minGap)) spots.push([x, z, 0.75 + rnd() * 0.5]);
  }
  for (const [x, z, sc] of spots) {
    const h = 2.0 * sc;
    trees.push({ x, z, r: 0.35 * sc });
    scene.add(proxy(new THREE.CylinderGeometry(0.1 * sc, 0.18 * sc, h, 8).translate(x, h / 2, z)));
    for (let y = 0.1; y < h; y += 0.14) for (let a = 0; a < TAU; a += TAU / 9)
      trunk.push({ pos: [x + Math.cos(a) * 0.16 * sc * (1 - y / h * 0.4), y, z + Math.sin(a) * 0.16 * sc * (1 - y / h * 0.4)], nrm: [Math.cos(a), 0, Math.sin(a)], size: [0.1, 0.15], seed: rnd() * 999, set: S.TRUNK, mode: 1 });
    const blobs = 4 + Math.floor(rnd() * 3);
    for (let b = 0; b < blobs; b++) {
      const bx = x + (rnd() - 0.5) * 1.6 * sc, by = h + (rnd() - 0.1) * 0.9 * sc, bz = z + (rnd() - 0.5) * 1.6 * sc, br = (0.6 + rnd() * 0.45) * sc;
      scene.add(kit.proxy(new THREE.IcosahedronGeometry(br * 0.7, 1).translate(bx, by, bz), { shadowOnly: true }));
      const n = Math.floor(260 * br * br);
      for (let k = 0; k < n; k++) {
        const d = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
        const rr = br * (0.75 + rnd() * 0.3);
        leaf.push({ pos: [bx + d.x * rr, by + d.y * rr * 0.8, bz + d.z * rr], nrm: d.toArray(), size: [0.1, 0.13], seed: rnd() * 999, set: S.LEAF, mode: 0 });
      }
    }
  }
  scene.add(glyphLayer(leaf, glyphMaterial({ tint: [0.72, 0.95, 0.88], gain: 1.0, lightPick: false, minB: 0.07 })));
  scene.add(glyphLayer(trunk, glyphMaterial({ tint: [0.75, 0.6, 0.5], gain: 0.8, minB: 0.05 })));
}
// ---- rocks, river stepping stones, grave stones ----
const graves = [];
{
  const rock = [];
  const addRock = (x, z, r, sy = 0.6) => {
    const g = new THREE.IcosahedronGeometry(r, 1).scale(1, sy, 1).translate(x, r * sy * 0.5, z);
    scene.add(proxy(g));
    const p = g.attributes.position, nv = new THREE.Vector3();
    for (let k = 0; k < Math.floor(160 * r * r) + 8; k++) {
      const d = new THREE.Vector3(rnd() - 0.5, Math.abs(rnd() - 0.3), rnd() - 0.5).normalize();
      rock.push({ pos: [x + d.x * r, r * sy * 0.5 + d.y * r * sy, z + d.z * r], nrm: d.toArray(), size: [0.08, 0.11], seed: rnd() * 999, set: S.ROCK, mode: 1 });
    }
    void p; void nv;
  };
  const BX = CONFIG.bounds.x, BZ = CONFIG.bounds.z;
  for (let k = 0; k < (CONFIG.rocks ?? 0); k++) {
    const x = BX[0] + 8 + rnd() * (BX[1] - BX[0] - 16), z = BZ[0] + 8 + rnd() * (BZ[1] - BZ[0] - 16);
    if (waterMask(x, z) > -0.1) continue;
    if (inBuilding(x, z, 1) || pathMask(x, z) > 0) continue;
    addRock(x, z, 0.2 + rnd() * 0.45);
  }
  for (const [cx, cz, rx, rz] of PONDS) for (let a = 0; a < TAU; a += 0.55 + rnd() * 0.4) addRock(cx + Math.cos(a) * (rx + 0.3), cz + Math.sin(a) * (rz + 0.3), 0.18 + rnd() * 0.25);
  for (const [x1, z1, x2, z2] of CONFIG.steppingStones || []) { const L = Math.hypot(x2 - x1, z2 - z1); for (let s = 0; s <= L; s += 0.85) addRock(x1 + (x2 - x1) * s / L + (rnd() - 0.5) * 0.3, z1 + (z2 - z1) * s / L, 0.32, 0.35); }
  const GV = CONFIG.graves || { at: [0, 0], cols: 0, rows: 0 };
  for (let k = 0; k < GV.cols * GV.rows; k++) { // grave stones
    const x = GV.at[0] + (k % GV.cols) * 2.2 + rnd() * 0.4, z = GV.at[1] + Math.floor(k / GV.cols) * 2.0;
    graves.push([x, z]);
    scene.add(proxy(new THREE.BoxGeometry(0.5, 0.8, 0.16).translate(x, 0.4, z)));
    for (let y = 0.06; y < 0.8; y += 0.1) for (let s = -0.22; s < 0.25; s += 0.075) for (const sd of [1, -1])
      rock.push({ pos: [x + s, y, z + 0.085 * sd], nrm: [0, 0, sd], size: [0.075, 0.1], seed: rnd() * 999, set: S.WALL, mode: 1 });
  }
  scene.add(glyphLayer(rock, stoneMat));
}
// ---- fireflies ----
{
  const pts = [];
  for (let k = 0; k < 700; k++) pts.push({ pos: [-55 + rnd() * 110, 0.3 + rnd() * 2, -45 + rnd() * 75], size: [0.06, 0.08], seed: k * 5.1, set: S.SPARK, mode: 3 });
  scene.add(glyphLayer(pts, glyphMaterial({ tint: [0.95, 0.95, 0.75], emissive: 1.4 })));
}
// ---- distant ground plane for depth (keeps far glyph sorting sane) ----
{ const g = proxy(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2).translate(0, -0.02, 0), false); scene.add(g); }

// =====================================================================================
// Particles (one pool, one draw)
// =====================================================================================
const NP = 3000;
const part = { x: new Float32Array(NP), y: new Float32Array(NP), z: new Float32Array(NP), vx: new Float32Array(NP), vy: new Float32Array(NP), vz: new Float32Array(NP),
  age: new Float32Array(NP), life: new Float32Array(NP), grav: new Float32Array(NP), drag: new Float32Array(NP), r: new Float32Array(NP), g: new Float32Array(NP), b: new Float32Array(NP), set: new Float32Array(NP), size: new Float32Array(NP), head: 0 };
part.life.fill(0);
const partGeo = glyphGeometry(Array.from({ length: NP }, (_, i) => ({ pos: [0, -100, 0], size: [0.07, 0.1], seed: i * 1.7, set: S.SPARK, mode: 3 })));
for (const k of ['iPos', 'iCol', 'iSet', 'iSize']) partGeo.attributes[k].setUsage(THREE.DynamicDrawUsage);
const partLayer = glyphLayer(partGeo, glyphMaterial({ emissive: 1 }));
scene.add(partLayer);
function emit(x, y, z, vx, vy, vz, life, col, set = S.SPARK, size = 0.08, grav = 0, drag = 0) {
  const i = part.head; part.head = (part.head + 1) % NP;
  part.x[i] = x; part.y[i] = y; part.z[i] = z; part.vx[i] = vx; part.vy[i] = vy; part.vz[i] = vz;
  part.age[i] = 0; part.life[i] = life; part.r[i] = col[0]; part.g[i] = col[1]; part.b[i] = col[2]; part.set[i] = set; part.size[i] = size; part.grav[i] = grav; part.drag[i] = drag;
}
function stepParticles(dt) {
  const P = partGeo.attributes.iPos.array, C = partGeo.attributes.iCol.array, St = partGeo.attributes.iSet.array, Sz = partGeo.attributes.iSize.array;
  for (let i = 0; i < NP; i++) {
    if (part.age[i] >= part.life[i]) { P[i * 3 + 1] = -100; continue; }
    part.age[i] += dt;
    const k = Math.exp(-part.drag[i] * dt);
    part.vx[i] *= k; part.vz[i] *= k; part.vy[i] = part.vy[i] * k - part.grav[i] * dt;
    part.x[i] += part.vx[i] * dt; part.y[i] += part.vy[i] * dt; part.z[i] += part.vz[i] * dt;
    if (part.y[i] < 0.05 && part.grav[i] > 0) { part.y[i] = 0.05; part.vy[i] *= -0.3; part.vx[i] *= 0.6; part.vz[i] *= 0.6; }
    const f = 1 - part.age[i] / part.life[i];
    P[i * 3] = part.x[i]; P[i * 3 + 1] = part.y[i]; P[i * 3 + 2] = part.z[i];
    C[i * 3] = part.r[i] * f; C[i * 3 + 1] = part.g[i] * f; C[i * 3 + 2] = part.b[i] * f;
    St[i] = part.set[i]; Sz[i * 2] = part.size[i]; Sz[i * 2 + 1] = part.size[i] * 1.35;
  }
  for (const k of ['iPos', 'iCol', 'iSet', 'iSize']) partGeo.attributes[k].needsUpdate = true;
}

// =====================================================================================
// Effects: slash arc, red glyph wall + cracks + grid floor, beam
// =====================================================================================
const arcMat = glyphMaterial({ tint: [1.0, 0.88, 0.62], emissive: 2.2 });
const arcGeo = glyphGeometry((() => {
  const pts = [];
  for (let k = 0; k < 3; k++) for (let i = 0; i <= 110; i++) {
    const p = i / 110, a = 1.9 - p * 3.8, r = 1.2 + k * 0.09;
    pts.push({ pos: [Math.sin(a) * r, 1.05 - (p - 0.5) * 0.35 + k * 0.03, Math.cos(a) * r], size: [0.09, 0.12], seed: i * 3 + k, set: S.SLASH, mode: 3, param: p });
  }
  return pts;
})());
const wallMatRed = glyphMaterial({ tint: [1.0, 0.22, 0.16], emissive: 1.6, cycle: true });
const wallGroup = new THREE.Group(); scene.add(wallGroup); wallGroup.visible = false;
{
  const pts = [];
  for (let x = -2.1; x <= 2.1; x += 0.11) for (const z of [-0.14, 0, 0.14]) for (let y = 0.05; y < 3.1; y += 0.15)
    if (rnd() < 0.8) pts.push({ pos: [x + (rnd() - 0.5) * 0.02, y, z], size: [0.1, 0.14], seed: rnd() * 999, set: S.RAIN_WALL, mode: 3 });
  wallGroup.add(glyphLayer(pts, wallMatRed));
}
const crackMat = glyphMaterial({ tint: [1.0, 0.25, 0.18], emissive: 2.0, flat: true });
const crackGroup = new THREE.Group(); scene.add(crackGroup); crackGroup.visible = false;
{
  const pts = [];
  for (let b = 0; b < 7; b++) {
    let x = 0, z = 0.3, ang = (b - 3) * 0.16 + (rnd() - 0.5) * 0.1, d = 0;
    while (z < 3.3) {
      ang += (rnd() - 0.5) * 0.9; ang = clamp(ang, -0.9, 0.9);
      const st = 0.1; x += Math.sin(ang) * st; z += Math.cos(ang) * st; d += st;
      const code = Math.abs(ang) < 0.25 ? 3 : ang > 0 ? 0 : 1;
      pts.push({ pos: [x, 0.04, z], size: [0.1, 0.12], seed: code + 0.0001, set: S.CRACK, mode: 3, param: d });
      if (rnd() < 0.08) { // forks
        let fx = x, fz = z, fa = ang + (rnd() < 0.5 ? 1 : -1) * 0.9;
        for (let s = 0; s < 6; s++) { fx += Math.sin(fa) * 0.1; fz += Math.cos(fa) * 0.1; pts.push({ pos: [fx, 0.04, fz], size: [0.09, 0.11], seed: 2.0001, set: S.CRACK, mode: 3, param: d + s * 0.1 }); }
      }
    }
  }
  crackGroup.add(glyphLayer(pts, crackMat));
}
const gridMat = glyphMaterial({ tint: [0.45, 0.85, 1.0], emissive: 1.5, flat: true });
const gridGroup = new THREE.Group(); scene.add(gridGroup); gridGroup.visible = false;
{
  const pts = [];
  for (let a = -7.2; a <= 7.2; a += 1.2) for (let s = -7.2; s <= 7.2; s += 0.14) {
    const d1 = Math.hypot(a, s), d2 = Math.hypot(s, a);
    if (d1 < 7.2) pts.push({ pos: [s, 0.03, a], size: [0.13, 0.1], seed: 0.0001, set: S.EDGE, mode: 3, param: d1 });
    if (d2 < 7.2) pts.push({ pos: [a, 0.03, s], size: [0.1, 0.16], seed: 0.0001, set: S.POST, mode: 3, param: d2 });
  }
  gridGroup.add(glyphLayer(pts, gridMat));
}
const beamMat = glyphMaterial({ emissive: 1 });
const beamGroup = new THREE.Group(); scene.add(beamGroup); beamGroup.visible = false;
{
  const pts = [];
  for (let z = 0; z < 16; z += 0.06) {
    for (let k = 0; k < 3; k++) { const a = rnd() * TAU, r = rnd() * 0.07; pts.push({ pos: [Math.cos(a) * r, Math.sin(a) * r, z], size: [0.1, 0.12], seed: rnd() * 999, set: S.BEAM, mode: 3, param: z, col: [2.6, 2.4, 2.7] }); }
    if (rnd() < 0.6) { const a = rnd() * TAU, r = 0.13 + rnd() * 0.18; pts.push({ pos: [Math.cos(a) * r, Math.sin(a) * r, z], size: [0.08, 0.1], seed: rnd() * 999, set: S.SPARK, mode: 3, param: z, col: [1.8, 0.55, 1.1] }); }
  }
  beamGroup.add(glyphLayer(pts, beamMat));
}

// =====================================================================================
// Actors
// =====================================================================================
function makeActor(pal, x, z, yaw) {
  const mats = rigMaterials(PALETTES[pal]);
  const rig = buildRig(mats, { sparkles: pal === 'hero' });
  scene.add(rig.root);
  return { rig, mats, x, z, yaw, vx: 0, vz: 0, phase: 0, speed: 0, pose: { ...POSES.STAND }, state: 'move', st: 0, hp: pal === 'hero' ? 10 : 3, combo: 0, flash: 0 };
}
const spawnArg = (Q.get('spawn') || '').split(',').map(Number);
const SP = CONFIG.spawn || [0, 0, 0];
const hero = makeActor('hero', spawnArg.length === 2 ? spawnArg[0] : SP[0], spawnArg.length === 2 ? spawnArg[1] : SP[1], SP[2]);
const arc = glyphLayer(arcGeo, arcMat); hero.rig.root.add(arc); arc.visible = false;
// afterimages
const ghosts = Array.from({ length: 7 }, () => {
  const mats = rigMaterials(null, true);
  const rig = buildRig(mats, { ghost: true, sparkles: false });
  rig.root.visible = false; scene.add(rig.root);
  return { rig, mat: mats.body, t: -99 };
});
let ghostHead = 0;
// enemies
const ENEMY_HOMES = CONFIG.enemies || [];
const enemies = ENEMY_HOMES.map(([x, z], i) => ({ ...makeActor('enemy', x, z, rnd() * TAU), home: [x, z], dead: 0, respawn: 0, tgt: [x, z], think: rnd() * 2, atkCd: 1 + i * 0.3, id: i }));
// ghost fires (will-o'-the-wisps)
const WISP_SPOTS = CONFIG.wisps || [];
const wisps = WISP_SPOTS.map(([x, z], i) => ({ x, z, alive: true, back: 0, ph: i * 1.7 }));
const lights = [];
window.__dbg = () => ({ t: G.t, state: hero.state, deaths: G.deaths || 0, inWater: waterMask(hero.x, hero.z) > 0, alive: enemies.filter((e) => !e.dead).length, beam: G.beam, wall: G.wall, x: hero.x, z: hero.z, hp: hero.hp, yaw: hero.yaw,
  ghosts: ghosts.filter((g) => G.t - g.t < 0.55).length, ripples: U.uRip.value.filter((r) => G.t - r.z < 3).length,
  cuts: U.uCut.value.filter((c) => G.t - c.w < 9).length, kills: G.kills, lit: lanterns.filter((l) => l.on).length, wisps: G.wisps,
  enemies: enemies.map((e) => [+e.x.toFixed(3), +e.z.toFixed(3), e.hp]) });

// =====================================================================================
// Game state, input
// =====================================================================================
const G = { t: 0, rip: 0, cut: 0, wisps: 0, kills: 0, wall: null, beam: null, grid: -99, rain: Q.get('rain') === '1' ? 1 : 0, rainT: Q.get('rain') === '1' ? 1 : 0,
  lightMode: +(Q.get('light') || 0), cdDash: 0, cdWall: 0, cdBeam: 0, slashFx: -99, msg: '', msgT: 0, hurt: 0, bolt: -99 };
const cam = { yaw: Q.has('yaw') ? +Q.get('yaw') : CONFIG.camera.yaw, pitch: CONFIG.camera.pitch, dist: +(Q.get('dist') || CONFIG.camera.dist), tx: hero.x, tz: hero.z };
const keys = new Set();
const pressed = new Set();
addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); if (!keys.has(k)) pressed.add(k); keys.add(k); if ([' ', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault(); });
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
let drag = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => { canvas.focus(); if (e.button === 0) pressed.add('j'); else drag = e.clientX; });
addEventListener('mouseup', () => { drag = null; });
addEventListener('mousemove', (e) => { if (drag !== null) { cam.yaw -= (e.clientX - drag) * 0.006; drag = e.clientX; } });
canvas.addEventListener('wheel', (e) => { cam.dist = clamp(cam.dist * (1 + Math.sign(e.deltaY) * 0.08), 4, 18); e.preventDefault(); }, { passive: false });

// scripted demo: [time, action]  (move vectors are camera-relative: [right, forward])
const DEMO_SCRIPTS = {};
DEMO_SCRIPTS.main = [
  [0.0, { move: [0.15, 1] }], [1.6, { move: [0.6, 0.8] }], [2.8, { move: [0, 0] }],
  [3.0, { press: 'j' }], [3.45, { press: 'j' }], [4.1, { move: [1, 0.2] }], [4.3, { press: ' ' }], [4.6, { move: [0, 0] }],
  [5.6, { press: 'k' }], [8.4, { press: 'l' }], [10.2, { move: [-0.2, -1] }], [10.25, { press: 'shift' }],
];
DEMO_SCRIPTS.water = [
  [0.0, { move: [1, 0] }], [2.4, { move: [0, 0] }], [2.6, { press: 'j' }], [3.0, { press: 'j' }], [3.6, { move: [1, 0.3] }], [3.7, { press: ' ' }], [4.2, { move: [0, 0] }],
  [4.6, { press: 'l' }], [6.2, { move: [-1, 0] }],
];
DEMO_SCRIPTS.rain = [[0.0, { press: 'r' }], [0.0, { move: [0.3, 1] }], [3.0, { move: [0, 0] }], [3.2, { press: 'j' }]];
// ?script=<JSON [[t,{move|press}],...]> lets tests drive any scenario; ?aggro=1 makes enemies fight in demos.
const DEMO_SCRIPT = Q.has('script') ? JSON.parse(Q.get('script')) : (DEMO_SCRIPTS[Q.get('scene') || 'main'] || DEMO_SCRIPTS.main);
const PASSIVE = DEMO && Q.get('aggro') !== '1';
const demo = makeScript(DEMO_SCRIPT);
const demoInput = (t) => demo.step(t);
function liveInput() {
  const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  const r = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const press = [...pressed]; pressed.clear();
  return { move: [r, f], run: keys.has('shift'), press };
}

// =====================================================================================
// Simulation
// =====================================================================================
function blocked(x, z, rad = 0.35) {
  if (x < CONFIG.bounds.x[0] || x > CONFIG.bounds.x[1] || z < CONFIG.bounds.z[0] || z > CONFIG.bounds.z[1]) return true;
  if (inBuilding(x, z, rad)) return true;
  for (const t of trees) if (Math.hypot(x - t.x, z - t.z) < t.r + rad * 0.6) return true;
  for (const L of lanterns) if (Math.hypot(x - L.x, z - L.z) < 0.25 + rad * 0.6) return true;
  for (const [gx, gz] of graves) if (Math.abs(x - gx) < 0.3 + rad * 0.5 && Math.abs(z - gz) < 0.15 + rad * 0.5) return true;
  return false;
}
function moveActor(a, dx, dz) {
  const nx = a.x + dx, nz = a.z + dz;
  if (!blocked(nx, nz)) { a.x = nx; a.z = nz; return true; }
  if (!blocked(nx, a.z)) { a.x = nx; return true; }
  if (!blocked(a.x, nz)) { a.z = nz; return true; }
  return false;
}
const addRipple = (x, z, s = 1) => { U.uRip.value[G.rip].set(x, z, G.t, s); G.rip = (G.rip + 1) % NRIP; };
const addCut = (x, z, r) => { U.uCut.value[G.cut].set(x, z, r, G.t); G.cut = (G.cut + 1) % NCUT; };
const fwd = (yaw) => [Math.sin(yaw), Math.cos(yaw)];
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
function say(m) { G.msg = m; G.msgT = 2.2; }

function hurtEnemy(e, dmg, fromX, fromZ, kb = 3) {
  if (e.dead) return;
  e.hp -= dmg; e.flash = 0.12;
  const d = Math.hypot(e.x - fromX, e.z - fromZ) || 1;
  e.vx = (e.x - fromX) / d * kb; e.vz = (e.z - fromZ) / d * kb;
  e.state = 'hit'; e.st = 0;
  for (let k = 0; k < 18; k++) emit(e.x, 1.0 + rnd() * 0.6, e.z, (rnd() - 0.5) * 4, rnd() * 3, (rnd() - 0.5) * 4, 0.6 + rnd() * 0.4, [2.0, 0.8, 0.25], S.ACTOR, 0.07, 6, 1);
  if (e.hp <= 0) {
    e.dead = G.t; G.kills++;
    for (let k = 0; k < 140; k++) emit(e.x + (rnd() - 0.5) * 0.5, 0.2 + rnd() * 1.8, e.z + (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 2, 0.5 + rnd() * 2, (rnd() - 0.5) * 2, 0.8 + rnd() * 0.8, [1.9, 0.7, 0.22], S.ACTOR, 0.06, -0.5, 1.5);
  }
}
function hurtHero(dmg, fromX, fromZ) {
  if (hero.state === 'dash' || G.hurt > 0) return;
  hero.hp -= dmg; G.hurt = 0.6;
  const d = Math.hypot(hero.x - fromX, hero.z - fromZ) || 1;
  hero.vx = (hero.x - fromX) / d * 4; hero.vz = (hero.z - fromZ) / d * 4;
  hero.state = 'hit'; hero.st = 0;
  document.getElementById('flash').style.opacity = 1;
  setTimeout(() => (document.getElementById('flash').style.opacity = 0), 160);
  if (hero.hp <= 0) { hero.hp = 10; hero.x = SP[0]; hero.z = SP[1]; G.deaths = (G.deaths || 0) + 1; say('· 重 生 ·'); }
}

function heroActions(inp, dt) {
  const h = hero;
  for (const p of inp.press) {
    if (p === 'r') { G.rain = G.rain ? 0 : 1; say(G.rain ? '下 雨' : '雨 停'); }
    if (p === 't') { G.lightMode = (G.lightMode + 1) % 3; say(['月 夜', '黄 昏', '暗 夜'][G.lightMode]); }
    if (p === 'q') cam.yaw += 0.5;
    if (p === 'e') cam.yaw -= 0.5;
    const free = h.state === 'move' || (h.state === 'slash' && h.st > 0.24);
    // soft lock: face the nearest enemy in reach when attacking
    const lock = () => {
      let best = null, bd = 4.5;
      for (const e of enemies) { if (e.dead) continue; const d = Math.hypot(e.x - h.x, e.z - h.z); if (d < bd) { bd = d; best = e; } }
      if (best) h.yaw = Math.atan2(best.x - h.x, best.z - h.z);
    };
    if (p === 'j' && free) {
      lock();
      h.combo = h.state === 'slash' ? h.combo + 1 : 0;
      h.state = 'slash'; h.st = 0; G.slashFx = G.t;
      arc.scale.x = h.combo % 2 ? -1 : 1;
    }
    if (p === ' ' && free && G.cdDash <= 0) { h.state = 'dash'; h.st = 0; G.cdDash = 0.55; addRipple(h.x, h.z, 1); }
    if (p === 'k' && free && G.cdWall <= 0) { lock(); h.state = 'wall'; h.st = 0; G.cdWall = 3.5; }
    if (p === 'l' && free && G.cdBeam <= 0) { lock(); h.state = 'beam'; h.st = 0; G.cdBeam = 2.5; }
  }
}

function stepHero(inp, dt) {
  const h = hero;
  h.st += dt;
  G.cdDash -= dt; G.cdWall -= dt; G.cdBeam -= dt; G.hurt -= dt;
  const inWater = waterMask(h.x, h.z) > 0;
  const [mx, mf] = inp.move;
  const cy = cam.yaw;
  const fx = -Math.sin(cy), fz = -Math.cos(cy), rx = Math.cos(cy), rz = -Math.sin(cy);
  let dx = rx * mx + fx * mf, dz = rz * mx + fz * mf;
  const ml = Math.hypot(dx, dz);
  if (ml > 1) { dx /= ml; dz /= ml; }
  let target = POSES.STAND, k = 18;
  // knockback velocity
  if (Math.hypot(h.vx, h.vz) > 0.01) { moveActor(h, h.vx * dt, h.vz * dt); h.vx *= Math.exp(-dt * 8); h.vz *= Math.exp(-dt * 8); }
  if (h.state === 'move') {
    const spd = (inp.run ? 6.2 : 3.1) * (inWater ? 0.55 : 1);
    if (ml > 0.05) {
      const want = Math.atan2(dx, dz);
      h.yaw += angDiff(want, h.yaw) * (1 - Math.exp(-dt * 12));
      const before = Math.floor(h.phase / Math.PI);
      if (moveActor(h, dx * spd * dt, dz * spd * dt)) h.phase += spd * dt * TAU / (inp.run ? 2.2 : 1.5);
      if (Math.floor(h.phase / Math.PI) !== before) { // footstep
        if (inWater) { addRipple(h.x, h.z, 0.9); for (let q = 0; q < 10; q++) emit(h.x + (rnd() - 0.5) * 0.3, 0.1, h.z + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 1.5, 1 + rnd() * 1.5, (rnd() - 0.5) * 1.5, 0.6, [0.6, 0.8, 1.3], S.WATER, 0.06, 6); }
        else if (grassDensity(h.x, h.z) > 0.3 && rnd() < 0.5) emit(h.x, 0.4, h.z, (rnd() - 0.5), 0.6, (rnd() - 0.5), 1.2, [0.9, 1.0, 0.6], S.SPARK, 0.05, -0.1, 0.5);
      }
      h.speed = spd / 3.1;
    } else h.speed *= Math.exp(-dt * 10);
    target = walkPose(h.phase, h.speed);
    if (inWater && h.speed < 0.1 && Math.floor(G.t / 1.3) !== Math.floor((G.t - dt) / 1.3)) addRipple(h.x, h.z, 0.5);
  } else if (h.state === 'slash') {
    const odd = h.combo % 2 === 1;
    target = h.st < 0.1 ? (odd ? POSES.SLASH : POSES.WIND) : (odd ? POSES.WIND : POSES.SLASH);
    k = 26;
    if (h.st < 0.2) moveActor(h, Math.sin(h.yaw) * 2.2 * dt, Math.cos(h.yaw) * 2.2 * dt);
    if (crossed(h.st, dt, 0.12)) { // strike
      const [ffx, ffz] = fwd(h.yaw);
      for (const e of enemies) {
        if (e.dead) continue;
        const ex = e.x - h.x, ez = e.z - h.z, d = Math.hypot(ex, ez);
        if (d < 2.3 && (ex * ffx + ez * ffz) / (d || 1) > -0.2) hurtEnemy(e, 1, h.x, h.z);
      }
      addCut(h.x + ffx * 1.0, h.z + ffz * 1.0, 1.4);
      for (const L of lanterns) if (!L.on && Math.hypot(L.x - h.x, L.z - h.z) < 2.3) {
        L.on = true; say('灯 笼 点 亮');
        for (let q = 0; q < 60; q++) emit(L.x, 1.12, L.z, (rnd() - 0.5) * 3, rnd() * 3, (rnd() - 0.5) * 3, 0.9, [2.2, 1.4, 0.5], S.SPARK, 0.07, 3, 1);
      }
      for (let q = 0; q < 40; q++) {
        const a = (rnd() - 0.5) * 3.2 + h.yaw;
        emit(h.x + Math.sin(a) * 1.2, 0.9 + rnd() * 0.4, h.z + Math.cos(a) * 1.2, Math.sin(a) * 2 + (rnd() - 0.5) * 2, 1 + rnd() * 2, Math.cos(a) * 2 + (rnd() - 0.5) * 2, 0.5 + rnd() * 0.6, [2.2, 1.0, 0.3], S.SPARK, 0.06, 5, 1);
      }
      if (waterMask(h.x + ffx, h.z + ffz) > 0) addRipple(h.x + ffx, h.z + ffz, 1.2);
    }
    if (h.st > 0.45) h.state = 'move';
  } else if (h.state === 'dash') {
    target = h.st < 0.06 ? POSES.CROUCH : POSES.DASH; k = 30;
    if (h.st > 0.05 && h.st < 0.33) {
      const [ffx, ffz] = fwd(h.yaw);
      const sp = 15 * dt;
      moveActor(h, ffx * sp, ffz * sp);
      for (const e of enemies) if (!e.dead && Math.hypot(e.x - h.x, e.z - h.z) < 1.0 && !e.dashHit) { e.dashHit = true; hurtEnemy(e, 1, h.x - ffx, h.z - ffz, 5); }
      addCut(h.x, h.z, 0.9);
      for (let q = 0; q < 6; q++) emit(h.x + (rnd() - 0.5) * 0.5, 0.15 + rnd() * 1.6, h.z + (rnd() - 0.5) * 0.5, -ffx * 2 + (rnd() - 0.5), rnd() * 0.5, -ffz * 2 + (rnd() - 0.5), 0.5 + rnd() * 0.5, [0.75, 0.78, 0.9], S.ACTOR, 0.05, 0, 2);
      for (let q = 0; q < 3; q++) emit(h.x + (rnd() - 0.5) * 0.4, 0.1, h.z + (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 2, rnd() * 2.5, (rnd() - 0.5) * 2, 0.8 + rnd() * 0.6, [2.2, 0.9, 0.25], S.SPARK, 0.06, 3, 1);
      if (waterMask(h.x, h.z) > 0 && rnd() < 0.3) addRipple(h.x, h.z, 1);
      // afterimage snapshot
      if (Math.floor(h.st / 0.04) !== Math.floor((h.st - dt) / 0.04)) {
        const g = ghosts[ghostHead]; ghostHead = (ghostHead + 1) % ghosts.length;
        g.t = G.t; g.x = h.x; g.z = h.z; g.yaw = h.yaw; g.pose = { ...h.pose };
      }
    }
    if (h.st > 0.34) { h.state = 'land'; h.st = 0; addRipple(h.x, h.z, 0.8); for (const e of enemies) e.dashHit = false; }
  } else if (h.state === 'land') {
    target = POSES.LAND; k = 20;
    if (h.st < 0.25 && rnd() < 0.5) emit(h.x - Math.sin(h.yaw) * 0.8, 0.1, h.z - Math.cos(h.yaw) * 0.8, (rnd() - 0.5) * 2, rnd() * 2, (rnd() - 0.5) * 2, 0.7, [2.2, 0.9, 0.25], S.SPARK, 0.06, 4, 1);
    if (h.st > 0.5) h.state = 'move';
  } else if (h.state === 'wall') {
    target = POSES.RAISE; k = 16;
    if (crossed(h.st, dt, 0.3)) {
      const [ffx, ffz] = fwd(h.yaw);
      G.wall = { t: G.t, x: h.x + ffx * 3.4, z: h.z + ffz * 3.4, yaw: h.yaw, hit: 0 };
      wallGroup.position.set(G.wall.x, 0, G.wall.z); wallGroup.rotation.y = h.yaw;
      crackGroup.position.set(h.x, 0, h.z); crackGroup.rotation.y = h.yaw;
      gridGroup.position.set(h.x, 0, h.z);
      G.grid = G.t;
      addRipple(h.x, h.z, 1.4);
    }
    if (h.st > 1.0) h.state = 'move';
  } else if (h.state === 'beam') {
    target = h.st < 0.2 ? POSES.GUARD : POSES.BEAM; k = 20;
    if (crossed(h.st, dt, 0.25)) {
      const hand = new THREE.Vector3(); hero.rig.A.hand.getWorldPosition(hand);
      G.beam = { t: G.t, x: h.x + Math.sin(h.yaw) * 0.5, y: Math.max(hand.y, 1.0), z: h.z + Math.cos(h.yaw) * 0.5, yaw: h.yaw };
      beamGroup.position.set(G.beam.x, G.beam.y, G.beam.z); beamGroup.rotation.set(0, h.yaw, 0);
      const [ffx, ffz] = fwd(h.yaw);
      for (const e of enemies) {
        if (e.dead) continue;
        const ex = e.x - G.beam.x, ez = e.z - G.beam.z, along = ex * ffx + ez * ffz, perp = Math.abs(ex * ffz - ez * ffx);
        if (along > 0 && along < 16 && perp < 1.0) hurtEnemy(e, 5, G.beam.x, G.beam.z, 6);
      }
      for (let s = 1; s < 16; s += 0.5) { const x = G.beam.x + ffx * s, z = G.beam.z + ffz * s; if (waterMask(x, z) > 0) addRipple(x, z, 1.3); }
      addCut(G.beam.x + ffx * 4, G.beam.z + ffz * 4, 1.2); addCut(G.beam.x + ffx * 8, G.beam.z + ffz * 8, 1.2); addCut(G.beam.x + ffx * 12, G.beam.z + ffz * 12, 1.2);
    }
    if (h.st > 1.25) h.state = 'move';
  } else if (h.state === 'hit') {
    target = POSES.HIT; k = 20;
    if (h.st > 0.35) h.state = 'move';
  }
  h.pose = lerpPose(h.pose, target, 1 - Math.exp(-dt * k));
}

function stepEnemy(e, dt) {
  e.st += dt; e.flash -= dt;
  if (e.dead) {
    if (G.t - e.dead > 10 && Math.hypot(e.home[0] - hero.x, e.home[1] - hero.z) > 10) { e.dead = 0; e.hp = 3; e.x = e.home[0]; e.z = e.home[1]; e.state = 'move'; }
    return;
  }
  if (Math.hypot(e.vx, e.vz) > 0.01) { moveActor(e, e.vx * dt, e.vz * dt); e.vx *= Math.exp(-dt * 7); e.vz *= Math.exp(-dt * 7); }
  const dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
  let target = POSES.STAND, k = 14;
  e.atkCd -= dt;
  if (e.state === 'hit') { target = POSES.HIT; k = 22; if (e.st > 0.4) e.state = 'move'; }
  else if (e.state === 'atk') {
    target = e.st < 0.45 ? POSES.WIND : POSES.SLASH; k = e.st < 0.45 ? 10 : 26;
    if (crossed(e.st, dt, 0.5)) {
      if (d < 1.9 && Math.abs(angDiff(Math.atan2(dx, dz), e.yaw)) < 1.2) hurtHero(1, e.x, e.z);
      for (let q = 0; q < 20; q++) emit(e.x + Math.sin(e.yaw) * 1.0, 1.0, e.z + Math.cos(e.yaw) * 1.0, (rnd() - 0.5) * 3, rnd() * 2, (rnd() - 0.5) * 3, 0.5, [2.0, 0.5, 0.15], S.SPARK, 0.06, 4, 1);
    }
    if (e.st > 0.85) { e.state = 'move'; e.atkCd = 1.4 + rnd(); }
  } else {
    let goal = null, spd = 1.3;
    if (d < 7 && (!PASSIVE || e.hp < 3)) { goal = [hero.x, hero.z]; spd = 2.2; }
    else { e.think -= dt; if (e.think < 0) { e.think = 2 + rnd() * 3; e.tgt = [e.home[0] + (rnd() - 0.5) * 8, e.home[1] + (rnd() - 0.5) * 8]; } goal = e.tgt; }
    const gx = goal[0] - e.x, gz = goal[1] - e.z, gd = Math.hypot(gx, gz);
    if (d < 1.5 && e.atkCd <= 0 && (!PASSIVE || e.hp < 3)) { e.state = 'atk'; e.st = 0; e.yaw = Math.atan2(dx, dz); }
    else if (gd > (goal[0] === hero.x ? 1.3 : 0.3)) {
      e.yaw += angDiff(Math.atan2(gx, gz), e.yaw) * (1 - Math.exp(-dt * 6));
      if (moveActor(e, Math.sin(e.yaw) * spd * dt, Math.cos(e.yaw) * spd * dt)) e.phase += spd * dt * TAU / 1.5;
      if (waterMask(e.x, e.z) > 0 && Math.floor(e.phase / Math.PI) !== Math.floor((e.phase - spd * dt * TAU / 1.5) / Math.PI)) addRipple(e.x, e.z, 0.7);
      target = walkPose(e.phase, spd / 3.1);
    }
  }
  e.pose = lerpPose(e.pose, target, 1 - Math.exp(-dt * k));
}

function stepWorld(dt) {
  // wall
  if (G.wall) {
    const age = G.t - G.wall.t;
    if (age > 3.2) G.wall = null;
    else if (Math.floor(age / 0.5) !== Math.floor((age - dt) / 0.5)) {
      const [ffx, ffz] = fwd(G.wall.yaw);
      for (const e of enemies) {
        if (e.dead) continue;
        const ex = e.x - G.wall.x, ez = e.z - G.wall.z, along = ex * ffx + ez * ffz, across = Math.abs(ex * ffz - ez * ffx);
        if (across < 2.3 && along > -0.8 && along < 3) hurtEnemy(e, 1, G.wall.x - ffx * 2, G.wall.z - ffz * 2, 5);
      }
    }
    if (G.wall && age < 2.8) for (let q = 0; q < 4; q++) {
      const a = rnd() * TAU, r = 0.4 + rnd() * 2.2;
      const [ffx, ffz] = fwd(G.wall.yaw);
      const s = (rnd() - 0.5) * 4.2;
      emit(G.wall.x + ffz * s, 0.1, G.wall.z - ffx * s, Math.cos(a) * 0.6, 1.2 + rnd() * 1.5, Math.sin(a) * 0.6, 1.2, [2.2, 0.35, 0.25], S.RED, 0.07, -0.2, 0.5);
      emit(hero.x + Math.cos(a) * r, 0.1 + rnd() * 0.3, hero.z + Math.sin(a) * r, -Math.sin(a) * 1.5, 0.6 + rnd(), Math.cos(a) * 1.5, 1.0, [2.0, 0.3, 0.22], S.RED, 0.06, -0.3, 0.3);
    }
  }
  // wisps
  for (const w of wisps) {
    if (!w.alive) { if (G.t > w.back) w.alive = true; else continue; }
    const y = 0.8 + Math.sin(G.t * 1.7 + w.ph) * 0.15;
    const wx = w.x + Math.sin(G.t * 0.6 + w.ph) * 0.4, wz = w.z + Math.cos(G.t * 0.5 + w.ph) * 0.4;
    w.cx = wx; w.cz = wz; w.cy = y;
    for (let q = 0; q < 3; q++) emit(wx + (rnd() - 0.5) * 0.25, y - 0.15 + rnd() * 0.1, wz + (rnd() - 0.5) * 0.25, (rnd() - 0.5) * 0.25, 0.7 + rnd() * 0.7, (rnd() - 0.5) * 0.25, 0.5 + rnd() * 0.4, [0.45, 0.8, 2.4], S.WISP, 0.09 + rnd() * 0.06, -0.3, 1);
    if (Math.hypot(wx - hero.x, wz - hero.z) < 1.0) {
      w.alive = false; w.back = G.t + 20; G.wisps++; say(`收 集 鬼 火  ${G.wisps}`);
      for (let q = 0; q < 80; q++) { const a = rnd() * TAU; emit(wx, y, wz, Math.cos(a) * 2.5, rnd() * 3, Math.sin(a) * 2.5, 0.9, [0.6, 0.9, 2.6], S.WISP, 0.08, 1, 1.5); }
    }
  }
  // rain fades in/out
  G.rainT += (G.rain - G.rainT) * (1 - Math.exp(-dt * (FREEZE !== null ? 6 : 1.2)));
  if (G.rain && rnd() < dt * 0.12) G.bolt = G.t;   // lightning now and then
}

function simStep(inp, dt) {
  G.t += dt;
  heroActions(inp, dt);
  stepHero(inp, dt);
  for (const e of enemies) stepEnemy(e, dt);
  stepWorld(dt);
  stepParticles(dt);
  G.msgT -= dt;
}

// =====================================================================================
// Shadow map (moon), lights, camera, render
// =====================================================================================
const LIGHT_PRESETS = CONFIG.lightPresets;
const tmpV = new THREE.Vector3();
function syncVisuals() {
  // actors
  const place = (a) => {
    const wd = Math.max(waterMask(a.x, a.z), 0);
    a.rig.root.position.set(a.x, -Math.min(wd * 0.6, 0.18), a.z);
    a.rig.root.rotation.y = a.yaw;
    applyPose(a.rig, a.pose);
  };
  place(hero);
  arc.visible = G.t - G.slashFx < 0.4;
  if (arc.visible) { arcMat.uniforms.uReveal.value = (G.t - G.slashFx - 0.06) * 5.0; arcMat.uniforms.uTail.value = 0.55; }
  for (const e of enemies) {
    place(e);
    const fade = e.dead ? clamp((G.t - e.dead) / 0.8, 0, 1) : 0;
    e.rig.root.visible = fade < 1;
    for (const m of e.mats.all) m.uniforms.uFade.value = fade;
    e.mats.body.uniforms.uEmissive.value = e.mats.skirt.uniforms.uEmissive.value = e.flash > 0 ? 1.6 : 0;
  }
  hero.mats.body.uniforms.uEmissive.value = hero.mats.skirt.uniforms.uEmissive.value = G.hurt > 0.45 ? 1.4 : 0;
  for (const g of ghosts) {
    const age = G.t - g.t;
    g.rig.root.visible = age < 0.55;
    if (!g.rig.root.visible) continue;
    g.rig.root.position.set(g.x, 0, g.z); g.rig.root.rotation.y = g.yaw;
    applyPose(g.rig, g.pose);
    g.mat.uniforms.uFade.value = clamp(age / 0.55, 0, 1) * 0.95;
  }
  // wall / cracks / grid / beam
  const wa = G.wall ? G.t - G.wall.t : 99;
  wallGroup.visible = wa < 3.2;
  wallMatRed.uniforms.uClipY.value = clamp(wa * 5, 0, 3.1);
  wallMatRed.uniforms.uFade.value = smooth(2.5, 3.2, wa);
  crackGroup.visible = wa < 3.2;
  crackMat.uniforms.uReveal.value = wa * 9; crackMat.uniforms.uFade.value = smooth(2.3, 3.2, wa);
  const ga = G.t - G.grid;
  gridGroup.visible = ga < 2.2;
  gridMat.uniforms.uReveal.value = ga * 7; gridMat.uniforms.uTail.value = 3 + ga * 4; gridMat.uniforms.uFade.value = smooth(1.2, 2.2, ga);
  const ba = G.beam ? G.t - G.beam.t : 99;
  beamGroup.visible = ba < 1.0;
  beamMat.uniforms.uReveal.value = ba * 110; beamMat.uniforms.uFade.value = smooth(0.55, 1.0, ba);
  if (ba < 0.9) {
    const [ffx, ffz] = fwd(G.beam.yaw);
    for (let q = 0; q < 10; q++) { const s = rnd() * Math.min(ba * 110, 16); emit(G.beam.x + ffx * s, G.beam.y + (rnd() - 0.5) * 0.3, G.beam.z + ffz * s, (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 1.2, 0.4 + rnd() * 0.3, [2.2, 1.0, 1.8], S.SPARK, 0.06, 0, 2); }
  }
  // lights
  lights.length = 0;
  for (const L of lanterns) { kit.setSwitch(L.i, L.on); if (L.on) lights.push([L.x, 1.15, L.z, 9, 3.0, 1.85, 0.8]); }
  for (const w of wisps) if (w.alive && w.cx !== undefined) lights.push([w.cx, w.cy, w.cz, 4.5, 0.35, 0.6, 1.5]);
  hero.rig.A.hand.getWorldPosition(tmpV); lights.push([tmpV.x, tmpV.y, tmpV.z, 2.6, 0.35, 0.45, 0.7]);
  if (G.t - G.slashFx < 0.35) lights.push([hero.x + Math.sin(hero.yaw), 1.0, hero.z + Math.cos(hero.yaw), 5, 2.0, 1.1, 0.45]);
  if (wa < 3.0) lights.push([G.wall.x, 1.4, G.wall.z, 10, 3.2 * (1 - smooth(2.2, 3.0, wa)), 0.4, 0.3]);
  if (ba < 0.9) { const [ffx, ffz] = fwd(G.beam.yaw); for (const s of [1.5, 6, 11]) lights.push([G.beam.x + ffx * s, G.beam.y, G.beam.z + ffz * s, 6, 2.6, 0.9, 2.0]); }
  for (const e of enemies) if (!e.dead && Math.hypot(e.x - hero.x, e.z - hero.z) < 14) { e.rig.A.hand.getWorldPosition(tmpV); lights.push([tmpV.x, tmpV.y, tmpV.z, 2.2, 0.8, 0.3, 0.1]); }
  kit.setPointLights(lights, [cam.tx, 1, cam.tz]);
  // grass pushers: hero + nearest enemies
  const pushers = [hero, ...enemies.filter((e) => !e.dead).sort((a, b) => Math.hypot(a.x - hero.x, a.z - hero.z) - Math.hypot(b.x - hero.x, b.z - hero.z))];
  kit.setPushers(pushers.map((p) => [p.x, p.z]));
  // light preset + lightning
  const lp = LIGHT_PRESETS[G.lightMode];
  const bolt = Math.max(0, 1 - (G.t - G.bolt) / 0.25) * (Math.sin((G.t - G.bolt) * 60) > 0 ? 1 : 0.4);
  const dim = 1 - G.rainT * 0.35;
  kit.setKeyLight(lp.dir, [lp.moon[0] * dim + bolt * 1.5, lp.moon[1] * dim + bolt * 1.6, lp.moon[2] * dim + bolt * 2.0]);
  kit.setAmbient([lp.amb[0] + bolt * 0.2, lp.amb[1] + bolt * 0.22, lp.amb[2] + bolt * 0.3]);
  U.uRain.value = G.rainT;
  U.uTime.value = G.t;
}
function updateCamera(dt, snap) {
  const k = snap ? 1 : 1 - Math.exp(-dt * 5);
  cam.tx += (hero.x - cam.tx) * k; cam.tz += (hero.z - cam.tz) * k;
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  camera.position.set(cam.tx + Math.sin(cam.yaw) * cp * cam.dist, 1.0 + sp * cam.dist, cam.tz + Math.cos(cam.yaw) * cp * cam.dist);
  camera.lookAt(cam.tx, 1.0, cam.tz);
  kit.frame({ focus: [cam.tx, 0, cam.tz], center: [cam.tx - Math.sin(cam.yaw) * 6, cam.tz - Math.cos(cam.yaw) * 6] });
}
const render = () => kit.render();
function hud() {
  const lit = lanterns.filter((l) => l.on).length;
  const bar = '#'.repeat(Math.max(hero.hp, 0)) + '-'.repeat(10 - Math.max(hero.hp, 0));
  const cd = (v) => (v <= 0 ? 'ready' : v.toFixed(1) + 's');
  document.getElementById('hud').textContent =
    `独脚鬼 · ASCII 庭院\nHP  [${bar}]\n鬼火 ${G.wisps}   灯笼 ${lit}/${lanterns.length}   击退 ${G.kills}\n冲刺 ${cd(G.cdDash)}  字符墙 ${cd(G.cdWall)}  光束 ${cd(G.cdBeam)}${G.rainT > 0.5 ? '\n· 下雨中 ·' : ''}`;
  const m = document.getElementById('msg'); m.textContent = G.msg; m.style.opacity = G.msgT > 0 ? 1 : 0;
}

const resize = () => kit.resize();
addEventListener('resize', resize); resize();

const DT = 1 / 60;
window.__obstacles = () => ({ trees: trees.map((t) => [t.x, t.z, t.r]), lanterns: lanterns.map((l) => [l.x, l.z]), graves });
installDebug(kit, { step: simStep, input: () => demoInput(G.t) });
if (FREEZE !== null) {
  updateCamera(0, true);
  const steps = Math.round(FREEZE / DT);
  for (let i = 0; i < steps; i++) { simStep(demoInput(G.t), DT); syncVisuals(); updateCamera(DT, false); }
  syncVisuals(); updateCamera(0, false); render();
  requestAnimationFrame(() => { render(); window.__ready = true; });
} else {
  updateCamera(0, true);
  let last = performance.now(), acc = 0, first = true;
  const loop = () => {
    const now = performance.now();
    acc += Math.min((now - last) / 1000, 0.1); last = now;
    while (acc >= DT) { simStep(DEMO ? demoInput(G.t) : liveInput(), DT); acc -= DT; updateCamera(DT, false); }
    syncVisuals(); render(); hud();
    if (first) { first = false; window.__ready = true; canvas.focus(); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
