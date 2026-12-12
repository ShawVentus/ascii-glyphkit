// Freeze the current look as the style reference the contract compares against ("no drift from its reference").
//   npm run style:ref                 every case
//   npm run style:ref -- arena        one case (do this once a new game looks right; commit the json)
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const run = (argv) => { const r = spawnSync(process.execPath, argv, { stdio: 'inherit' }); if (r.status) process.exit(r.status); };
run(['tests/contract/run.mjs', ...(ids.length ? ids : []), '--write-ref']);
// the courtyard's own suite keeps a second, game-specific reference (its "style" group)
if ((!ids.length || ids.includes('dokkaebi')) && existsSync('cases/dokkaebi/tests/browser.mjs')) run(['cases/dokkaebi/tests/browser.mjs', 'render', 'style', '--write-ref']);
