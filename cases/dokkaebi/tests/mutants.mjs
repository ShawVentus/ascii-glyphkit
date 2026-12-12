// Case mutants: break one feature of this game, expect the named check of its suite to FAIL.
// Loaded by tests/mutations.mjs (npm run test:mutations). Same fields as there; 'file' is relative to the repo root.
export default [
  { id: 'water-not-felt', file: 'cases/dokkaebi/main.js', from: '* (inWater ? 0.55 : 1)', to: '* 1', run: ['case', 'dokkaebi', 'water'], expect: 'water slows the hero' },
  { id: 'no-house-collider', file: 'cases/dokkaebi/main.js', from: '  if (inBuilding(x, z, rad)) return true;\n', to: '', run: ['case', 'dokkaebi', 'collision'], expect: 'houses block the hero' },
  { id: 'no-enemy-respawn', file: 'cases/dokkaebi/main.js', from: 'if (G.t - e.dead > 10 &&', to: 'if (false &&', run: ['case', 'dokkaebi', 'combat'], expect: 'dead enemies respawn' },
  { id: 'enemies-harmless', file: 'cases/dokkaebi/main.js', from: 'hurtHero(1, e.x, e.z);', to: 'void 0;', run: ['case', 'dokkaebi', 'combat'], expect: 'enemies attack' },
  { id: 'keys-ignored', file: 'cases/dokkaebi/main.js', from: 'if (!keys.has(k)) pressed.add(k); keys.add(k);', to: '', run: ['case', 'dokkaebi', 'live'], expect: 'keyboard: W moves' },
  { id: 'palette-drift', file: 'cases/dokkaebi/config/dokkaebi.js', from: 'colorA: [0.25, 0.55, 0.52], colorB: [0.7, 0.78, 0.4]', to: 'colorA: [0.7, 0.3, 0.6], colorB: [0.9, 0.5, 0.7]', run: ['case', 'dokkaebi', 'style'], expect: 'style matches reference' },
];
