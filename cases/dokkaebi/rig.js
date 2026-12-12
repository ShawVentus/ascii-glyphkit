// The robed swordsman: simple procedural meshes (quality does not matter), each covered by a shell of
// glyphs laid on a UV lattice so the letters run in rows round the body. Joints are plain Groups.
import * as THREE from 'three';

const lathe = (pts, seg = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const G = {
  skirt: lathe([[0.34, -0.93], [0.29, -0.7], [0.235, -0.4], [0.2, -0.12], [0.185, 0.04]]),
  torso: lathe([[0.18, -0.02], [0.18, 0.2], [0.21, 0.42], [0.2, 0.52], [0.08, 0.62]]),
  head: new THREE.SphereGeometry(0.12, 18, 14),
  brim: new THREE.RingGeometry(0.17, 0.4, 40, 3).rotateX(-Math.PI / 2),
  crown: new THREE.ConeGeometry(0.19, 0.3, 24, 4, true),
  upper: new THREE.CylinderGeometry(0.065, 0.085, 0.36, 14, 3, true).translate(0, -0.18, 0),
  fore: new THREE.CylinderGeometry(0.08, 0.14, 0.48, 16, 3, true).translate(0, -0.24, 0),
  hand: new THREE.SphereGeometry(0.045, 10, 8),
  thigh: new THREE.CapsuleGeometry(0.07, 0.32, 4, 10).translate(0, -0.23, 0),
  shin: new THREE.CapsuleGeometry(0.06, 0.32, 4, 10).translate(0, -0.21, 0),
  foot: new THREE.BoxGeometry(0.1, 0.06, 0.22).translate(0, -0.44, 0.05),
  grip: new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8).rotateX(Math.PI / 2),
  blade: new THREE.BoxGeometry(0.012, 0.05, 1.05).translate(0, 0, 0.62),
};

// glyphkit-specific part: shells, materials, the rig builder. Call once per kit.
export function makeRigKit(kit) {
  const S = { ...kit.S, ACTOR: kit.S.BODY, SKIRT: kit.S.BODY };
  const rnd = kit.rnd;
  const shellCache = new Map();
  function ring(key, r, n, size, set) {
    if (!shellCache.has(key)) {
      const pts = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push({ pos: [Math.cos(a) * r, 0, Math.sin(a) * r], size, seed: i * 3.3, set, mode: 3 }); }
      shellCache.set(key, kit.geometry(pts));
    }
    return shellCache.get(key);
  }
  const sparkleGeo = kit.geometry(Array.from({ length: 9 }, (_, i) => ({
    pos: [(rnd() - 0.5) * 0.3, 0.42 + rnd() * 0.22, (rnd() - 0.5) * 0.3], size: [0.05, 0.07], seed: i * 17, set: S.SPARK, mode: 3,
  })));

  const PALETTES = {
    hero: { body: [0.92, 0.93, 1.0], halo: [0.95, 0.97, 1.0], haloE: 2.2, hand: [0.7, 0.85, 1.0], blade: [0.85, 0.92, 1.0], gain: 1.7, minB: 0.3 },
    enemy: { body: [1.0, 0.5, 0.2], halo: [1.0, 0.45, 0.15], haloE: 1.5, hand: [1.0, 0.5, 0.2], blade: [1.0, 0.6, 0.3], gain: 1.5, minB: 0.22 },
  };
  function rigMaterials(pal, ghost = false) {
    if (ghost) {
      const m = kit.material({ tint: [0.8, 0.85, 1.0], emissive: 0.5 });
      return { body: m, skirt: m, halo: m, hand: m, blade: m, all: [m] };
    }
    const body = kit.material({ tint: pal.body, gain: pal.gain, lightPick: true, minB: pal.minB });
    const halo = kit.material({ tint: pal.halo, emissive: pal.haloE });
    const hand = kit.material({ tint: pal.hand, emissive: 1.5 });
    const blade = kit.material({ tint: pal.blade, emissive: 1.25 });
    const skirt = kit.material({ tint: pal.body, gain: pal.gain, lightPick: true, minB: pal.minB, stripe: [-0.5, 16] }); // banded hem
    return { body, skirt, halo, hand, blade, all: [body, skirt, halo, hand, blade] };
  }


  function buildRig(mats, { ghost = false, sparkles = true } = {}) {
    const GS = [0.042, 0.058];           // glyph size on the body
    const mk = (geo, key, mat, set = S.ACTOR, size = GS) => {
      const m = new THREE.Mesh(geo);
      kit.glyphify(m, { set, size, mat, ghost });   // depth-only body + rows of letters on its surface
      return m;
    };
    const root = new THREE.Group();
    const hips = new THREE.Group(); root.add(hips);
    const skirt = mk(G.skirt, 'skirt', mats.skirt, S.SKIRT); hips.add(skirt);
    const sash = kit.layer(ring('sash', 0.185, 40, [0.035, 0.05], S.HALO), mats.halo); sash.position.y = 0.02; hips.add(sash);
    const chest = new THREE.Group(); hips.add(chest);
    chest.add(mk(G.torso, 'torso', mats.body));
    const neck = new THREE.Group(); neck.position.y = 0.66; chest.add(neck);
    const head = mk(G.head, 'head', mats.body); head.position.y = 0.08; neck.add(head);
    const hat = new THREE.Group(); hat.position.y = 0.17; neck.add(hat);
    const brim = mk(G.brim, 'brim', mats.body, S.ACTOR, [0.03, 0.042]); hat.add(brim);
    const crown = mk(G.crown, 'crown', mats.body, S.ACTOR, [0.03, 0.042]); crown.position.y = 0.16; hat.add(crown);
    const halo = kit.layer(ring('halo', 0.41, 110, [0.04, 0.05], S.HALO), mats.halo); hat.add(halo);
    if (sparkles) hat.add(kit.layer(sparkleGeo, mats.hand));
    const arm = (side) => {
      const sh = new THREE.Group(); sh.position.set(0.26 * side, 0.52, 0); chest.add(sh);
      sh.add(mk(G.upper, 'upper', mats.body));
      const el = new THREE.Group(); el.position.y = -0.34; sh.add(el);
      el.add(mk(G.fore, 'fore', mats.body));
      const hand = mk(G.hand, 'hand', mats.hand, S.SPARK, [0.03, 0.04]); hand.position.y = -0.44; el.add(hand);
      return { sh, el, hand };
    };
    const A = arm(1), B = arm(-1);
    const sword = new THREE.Group(); A.hand.add(sword);
    sword.add(mk(G.grip, 'grip', mats.body));
    sword.add(mk(G.blade, 'blade', mats.blade, S.BEAM, [0.026, 0.036]));
    const leg = (side) => {
      const th = new THREE.Group(); th.position.set(0.1 * side, -0.02, 0); hips.add(th);
      th.add(mk(G.thigh, 'thigh', mats.body));
      const kn = new THREE.Group(); kn.position.y = -0.46; th.add(kn);
      kn.add(mk(G.shin, 'shin', mats.body));
      kn.add(mk(G.foot, 'foot', mats.body));
      return { th, kn };
    };
    const L = leg(1), R = leg(-1);
    return { root, hips, skirt, chest, neck, hat, A, B, sword, L, R, mats };
  }
  return { buildRig, rigMaterials, PALETTES };
}

export { POSES, walkPose, lerpPose, BASE } from './poses.js';
export function applyPose(rig, p) {
  rig.hips.position.y = p.hipsY; rig.hips.rotation.x = p.hipsRx;
  rig.chest.rotation.set(p.chestRx, p.chestRy, 0);
  rig.neck.rotation.x = p.headRx - p.chestRx * 0.6;
  rig.A.sh.rotation.set(p.aX, 0, p.aZ); rig.A.el.rotation.x = p.aE;
  rig.B.sh.rotation.set(p.bX, 0, p.bZ); rig.B.el.rotation.x = p.bE;
  rig.sword.rotation.set(p.swP - p.chestRx - p.aX - p.aE, p.swY, 0);
  rig.L.th.rotation.x = p.lX; rig.L.kn.rotation.x = p.lK;
  rig.R.th.rotation.x = p.rX; rig.R.kn.rotation.x = p.rK;
  rig.skirt.rotation.x = p.skirtRx;
}
