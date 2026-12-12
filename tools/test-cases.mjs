// Runs every cases/*/tests/browser.mjs in turn; exit code = number of failing case suites.
import { readdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '..');
let bad = 0;
for (const d of readdirSync(resolve(root, 'cases')).filter((x) => !x.startsWith('_'))) {   // _template is not a game
  const f = resolve(root, 'cases', d, 'tests/browser.mjs');
  if (!existsSync(f)) continue;
  console.log(`\n===== case: ${d} =====`);
  const r = spawnSync(process.execPath, [f], { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) bad++;
}
process.exit(bad);
