// Case mutants: break one feature of the showcase, expect the named check of its suite to FAIL.
// Loaded by tests/mutations.mjs (npm run test:mutations). 'file' is relative to the repo root.
export default [
  { id: 'showcase-cover-rebuilt', file: 'cases/showcase/main.js', from: 'if (!covers[name]) { const l = kit.coverField(name);', to: 'if (true) { const l = kit.coverField(name);', run: ['case', 'showcase'], expect: 'covers are built once' },
  { id: 'showcase-drag-fires', file: 'cases/showcase/main.js', from: 'if (drag && drag.moved < 6) G.queued++;', to: 'if (drag) G.queued++;', run: ['case', 'showcase'], expect: 'click fires, drag orbits' },
];
