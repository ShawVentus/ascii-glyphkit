// Case mutants: break one feature of this game, expect the named check of its suite to FAIL.
// Loaded by tests/mutations.mjs (npm run test:mutations). Same fields as there; 'file' is relative to the repo root.
export default [
  { id: 'sidescroll-no-stomp', file: 'cases/sidescroll/main.js', from: 'if (H.vy < -1 && H.y > c.y + 0.25) { kill(c); H.vy = 7; } else hurt();', to: 'hurt();', run: ['case', 'sidescroll'], expect: 'stomps it' },
];
