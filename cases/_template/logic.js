// DOM-free game rules: no three.js, no window. Keep them here so `npm test` can unit-test them in node
// (tests/logic.test.mjs) without a browser. main.js imports them; the browser suite still checks the whole game.
import { makeFields } from '../../glyphkit/fields.js';

export const HOUSE = [-4, -4, 3, 2.4];                       // cx, cz, w(x), d(z)
/** The ground layout: ONE description -> JS (gameplay, here) + GLSL (rendering, main.js passes it to the kit). */
export function layout(cameraMode) {
  return makeFields({
    water: [[5, 3, 3, 2]],                                    // a pond: ellipse cx, cz, rx, rz
    // side view: pave the strip in front of the lane, or the near grass hides the hero
    paths: [{ seg: [-12, 0.5, 12, 0.5], w: 0.7 }, ...(cameraMode === 'side' ? [{ seg: [-200, 9, 200, 9], w: 8.5 }] : [])],
    solids: [HOUSE],                                          // no ground glyphs / grass inside the house
  });
}

export const SPEED = 3.1, WADE = 0.55;
/** One movement step. P {x, z, yaw, walk}; move [right, forward]; returns { stepped, wet } (a footstep crossed). */
export function moveStep(P, move, dt, fields, cameraMode) {
  let [mr, mf] = move;
  if (cameraMode === 'side') mf = 0;
  let dx, dz;
  if (cameraMode === 'first') { dx = Math.sin(P.yaw) * mf - Math.cos(P.yaw) * mr; dz = Math.cos(P.yaw) * mf + Math.sin(P.yaw) * mr; }
  else { dx = mr; dz = -mf; }                                 // camera looks toward -z: right = +x, forward = -z
  const l = Math.hypot(dx, dz), wet = fields.waterMask(P.x, P.z) > 0;
  if (l <= 0.05) return { stepped: false, wet };
  const spd = SPEED * (wet ? WADE : 1) * dt / Math.max(l, 1);
  const nx = P.x + dx * spd, nz = P.z + dz * spd;
  if (!fields.solidMask(nx, nz, 0.35)) { P.x = nx; P.z = nz; }
  if (cameraMode !== 'first') P.yaw = Math.atan2(dx, dz);
  const before = Math.floor(P.walk / Math.PI); P.walk += spd * 6;
  return { stepped: Math.floor(P.walk / Math.PI) !== before, wet };
}
