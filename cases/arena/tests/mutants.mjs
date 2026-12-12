// Case mutants: break one feature of this game, expect the named check of its suite to FAIL.
// Loaded by tests/mutations.mjs (npm run test:mutations). Same fields as there; 'file' is relative to the repo root.
export default [
  { id: 'arena-water-not-felt', file: 'cases/arena/main.js', from: 'const spd = 5.0 * (wet ? 0.5 : 1) * dt;', to: 'const spd = 5.0 * dt;', run: ['case', 'arena'], expect: 'pools slow you' },
  { id: 'arena-barrel-no-blast', file: 'cases/arena/main.js', from: 'if (o.fuse <= 0) explode(o);', to: 'if (o.fuse <= 0) o.dead = G.t;', run: ['case', 'arena'], expect: 'barrels explode' },
  { id: 'arena-crate-no-collider', file: 'cases/arena/main.js', from: 'const propHit = (x, z, r) => crates.some(', to: 'const propHit = (x, z, r) => false && crates.some(', run: ['case', 'arena'], expect: 'crates block' },
];
