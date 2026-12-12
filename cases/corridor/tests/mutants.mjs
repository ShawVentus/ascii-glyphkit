// Case mutants: break one feature of this game, expect the named check of its suite to FAIL.
// Loaded by tests/mutations.mjs (npm run test:mutations). Same fields as there; 'file' is relative to the repo root.
export default [
  { id: 'corridor-walls-open', file: 'cases/corridor/main.js', from: ".some(([a, b]) => cellAt(x + a, z + b) === '#');", to: '.some(() => false);', run: ['case', 'corridor'], expect: 'walls block' },
];
