// World config for the case "独脚鬼 ASCII 庭院". A new game = a new file like this one + an entry in index.js.
// Everything here is data: world.js turns it into JS gameplay masks AND the GLSL render masks.
export default {
  name: 'dokkaebi',
  title: '独脚鬼 · ASCII 庭院',
  bounds: { x: [-58, 58], z: [-48, 34] },
  ponds: [[-12, 8, 6.5, 3.8], [21, 9, 4.2, 2.6], [-24, -16, 3.5, 2.4]],        // cx, cz, rx, rz
  river: { z0: 24, amp: 3, k: 0.07, half: 2.3 },                              // z = z0 + amp*sin(k*x), or null
  houses: [                                                                     // cx, cz, w(x), d(z), wall height
    [3, -14, 5, 3.6, 2.1], [17, -14, 5, 3.6, 2.1], [10, -22.5, 6.5, 4, 2.5],
    [2.5, -6, 4, 3, 1.9], [17.5, -6, 4, 3, 1.9], [-15, -6, 7, 4.5, 2.6], [30, -10, 5, 3.5, 2.1],
  ],
  lanterns: [[7, -1.6, 1], [13, -1.6, 0], [7.6, -10, 0], [12.4, -10, 1], [6.2, -18.5, 0], [13.8, -18.5, 0], [-8, 1.7, 0], [24, 1.7, 0], [-9, 4.6, 0], [-20, -12, 0]], // x, z, lit
  paths: [                                                                      // stone paths: segments (half width) and circles
    { seg: [-200, 0, 200, 0], w: 0.85 }, { seg: [10, -20, 10, 0], w: 0.8 }, { circle: [10, -14, 4.6] }, { seg: [0, 0, 0, 21], w: 0.7 },
  ],
  trees: { count: 34, minGap: 5, fixed: [[-6, -4, 1.25]], area: { x: [-55, 55], z: [-45, 25] } },
  rocks: 60,
  steppingStones: [[0, 21, 0, 28]],                                             // a row of flat stones x1,z1 -> x2,z2
  graves: { at: [-28, -21], cols: 3, rows: 3 },
  spawn: [2, 3, Math.PI * 0.5],
  enemies: [[8, 6], [14, 4], [22, -2], [-4, -10], [10, -8], [24, -12], [-16, 2], [6, -26]],
  wisps: [[-26, -18], [-23, -20], [-25.5, -14], [-12, 4], [-7, 9.5], [-17, 9], [19, 12], [23, 7], [3, 23], [-20, -26], [35, -4], [-30, 0]],
  grass: { colorA: [0.25, 0.55, 0.52], colorB: [0.7, 0.78, 0.4] },
  lightPresets: [
    { moon: [1.0, 1.08, 1.4], amb: [0.12, 0.13, 0.2], dir: [-0.5, 0.7, 0.45] },
    { moon: [1.6, 1.0, 0.6], amb: [0.16, 0.12, 0.13], dir: [0.8, 0.4, -0.3] },
    { moon: [0.38, 0.45, 0.72], amb: [0.05, 0.055, 0.09], dir: [-0.2, 0.9, -0.3] },
  ],
  camera: { yaw: -0.55, pitch: 0.68, dist: 9.5 },
};
