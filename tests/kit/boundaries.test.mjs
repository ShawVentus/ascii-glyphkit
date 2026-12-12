// The renderer stays a library and every case is built only from it: files under cases/<x>/ may import only
// three (and three/addons), ../../glyphkit/*, and files inside their own case directory. glyphkit imports no case.
// Pitfall this guards: a "new game" quietly importing the courtyard's rig or world proves nothing about the kit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const walk = (d) => readdirSync(d).flatMap((f) => { const p = resolve(d, f); if (f === 'node_modules' || f === 'out') return []; return statSync(p).isDirectory() ? walk(p) : [p]; });
const imports = (file) => [...readFileSync(file, 'utf8').matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s*['"]([^'"]+)['"]/gm)].map((m) => m[1] || m[2] || m[3]);

for (const c of readdirSync(resolve(ROOT, 'cases')).filter((d) => statSync(resolve(ROOT, 'cases', d)).isDirectory())) {
  const base = resolve(ROOT, 'cases', c);
  test(`case ${c} imports only three, glyphkit and its own files`, () => {
    for (const f of walk(base).filter((p) => /\.(m?js)$/.test(p) && !p.includes(`${sep}tests${sep}`))) {
      for (const spec of imports(f)) {
        if (spec === 'three' || spec.startsWith('three/addons/')) continue;
        assert.ok(spec.startsWith('.'), `${relative(ROOT, f)} imports package ${spec}`);
        const target = resolve(dirname(f), spec.split('?')[0]);
        const ok = target.startsWith(resolve(ROOT, 'glyphkit') + sep) || target.startsWith(base + sep);
        assert.ok(ok, `${relative(ROOT, f)} imports ${spec} (outside glyphkit and ${c}/)`);
      }
    }
  });
}
test('glyphkit imports no case and no test code', () => {
  for (const f of walk(resolve(ROOT, 'glyphkit')).filter((p) => p.endsWith('.js'))) {
    for (const spec of imports(f)) {
      if (!spec.startsWith('.')) { assert.ok(spec === 'three' || spec.startsWith('three/addons/'), `${relative(ROOT, f)} imports ${spec}`); continue; }
      assert.ok(resolve(dirname(f), spec.split('?')[0]).startsWith(resolve(ROOT, 'glyphkit') + sep), `${relative(ROOT, f)} imports ${spec}`);
    }
  }
});
