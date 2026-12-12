// Pose library (pure data + math, DOM-free so it can be unit tested).
// ---------------- poses ----------------
// fields: hipsY, hipsRx, chestRx, chestRy, headRx, aX, aZ, aE, bX, bZ, bE, swP (blade pitch rel. chest, -pi/2 = up), swY,
//         lX, lK, rX, rK, skirtRx
export const BASE = { hipsY: 0.95, hipsRx: 0, chestRx: 0, chestRy: 0, headRx: 0, aX: -0.25, aZ: 0.15, aE: -0.5, bX: 0.05, bZ: -0.12, bE: -0.3, swP: 0.3, swY: 0, lX: 0, lK: 0, rX: 0, rK: 0, skirtRx: 0 };
const P = (o) => ({ ...BASE, ...o });
export const POSES = {
  STAND: P({}),
  GUARD: P({ hipsY: 0.86, chestRx: 0.18, aX: -1.0, aZ: 0.3, aE: -0.4, swP: 0.05, bX: -0.6, bZ: -0.25, bE: -0.9, lX: -0.4, lK: 0.45, rX: 0.35, rK: 0.35 }),
  WIND: P({ hipsY: 0.84, chestRx: 0.15, chestRy: 0.95, aX: -0.2, aZ: 1.35, aE: -0.15, swP: 0.1, swY: 0.6, bX: -0.5, bZ: -0.3, bE: -0.8, lX: -0.4, lK: 0.45, rX: 0.35, rK: 0.35 }),
  SLASH: P({ hipsY: 0.82, chestRx: 0.25, chestRy: -1.0, aX: -1.3, aZ: 0.9, aE: -0.1, swP: 0.15, swY: -0.5, bX: 0.4, bZ: -0.6, bE: -0.2, lX: -0.55, lK: 0.6, rX: 0.45, rK: 0.4, skirtRx: -0.1 }),
  CROUCH: P({ hipsY: 0.62, chestRx: 0.75, headRx: -0.5, aX: 0.8, aZ: 0.35, aE: -0.2, swP: 0.4, bX: 0.5, bZ: -0.4, bE: -0.3, lX: -1.0, lK: 1.6, rX: 0.6, rK: 1.2, skirtRx: -0.25 }),
  DASH: P({ hipsY: 0.72, chestRx: 0.95, headRx: -0.7, aX: 1.3, aZ: 0.3, aE: -0.1, swP: 0.2, bX: 1.1, bZ: -0.3, bE: -0.2, lX: -1.1, lK: 0.4, rX: 1.0, rK: 0.6, skirtRx: 0.5 }),
  LAND: P({ hipsY: 0.5, chestRx: 0.85, headRx: -0.6, aX: 0.6, aZ: 0.55, aE: -0.1, swP: 0.9, bX: -0.4, bZ: -0.45, bE: -1.0, lX: -1.3, lK: 2.0, rX: 0.9, rK: 1.45, skirtRx: -0.3 }),
  RAISE: P({ hipsY: 0.9, chestRx: -0.12, headRx: 0.15, aX: -2.95, aZ: 0.2, aE: -0.15, swP: -1.5, bX: -0.4, bZ: -0.5, bE: -0.6, lX: -0.3, lK: 0.2, rX: 0.3, rK: 0.2 }),
  BEAM: P({ hipsY: 0.85, chestRx: 0.1, chestRy: -0.3, aX: -1.55, aZ: 0.25, aE: 0, swP: 0, bX: -1.4, bZ: -0.2, bE: -0.3, lX: -0.5, lK: 0.4, rX: 0.5, rK: 0.3 }),
  HIT: P({ hipsY: 0.9, chestRx: -0.4, headRx: 0.3, aX: 0.3, aZ: 0.6, aE: -0.4, bX: 0.3, bZ: -0.6, bE: -0.4, lX: 0.2, rX: -0.2 }),
};
export function walkPose(phase, speed) { // speed 0..1 walk, >1 run
  const s = Math.sin(phase), c = Math.cos(phase);
  const amp = Math.min(speed, 1.6);
  return P({
    hipsY: 0.95 - 0.025 * Math.abs(c) * amp - (speed > 1.05 ? 0.05 : 0),
    chestRx: 0.06 * amp + (speed > 1.05 ? 0.15 : 0), chestRy: 0.08 * s * amp,
    lX: -0.45 * s * amp, lK: Math.max(0, Math.sin(phase + 1.2)) * 0.7 * amp,
    rX: 0.45 * s * amp, rK: Math.max(0, Math.sin(phase + Math.PI + 1.2)) * 0.7 * amp,
    bX: 0.3 * s * amp, bZ: -0.15, bE: -0.35,
    aX: -0.25 - 0.12 * s * amp, aZ: 0.18, aE: -0.45, swP: 0.3,
    skirtRx: -0.05 * amp,
  });
}
export function lerpPose(a, b, k) {
  const o = {};
  for (const key in BASE) o[key] = a[key] + (b[key] - a[key]) * k;
  return o;
}
