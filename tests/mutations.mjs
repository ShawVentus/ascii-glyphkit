// Proof that the tests can fail: break one thing at a time, run the matching suite, expect a named FAIL.
// A test that still passes with its feature broken is decoration. Run: npm run test:mutations [-- <id> ...]
// Files are restored after every mutation (also on Ctrl-C).
//   run: ['unit']                      node --test over tests/kit + cases/*/tests unit files
//        ['contract', ...groups]        tests/contract/run.mjs (groups: card | <case id>)
//        ['case', <case>, ...groups]    cases/<case>/tests/browser.mjs
// Renderer mutants live here; each case's gameplay mutants live in cases/<case>/tests/mutants.mjs.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const MUTANTS = [
  // ---- renderer rules (glyphkit) ----
  { id: 'fields-glsl-drift', file: 'glyphkit/fields.js', from: '/ vec2(${f(rx)}, ${f(rz)})', to: '/ vec2(${f(rx * 1.2)}, ${f(rz)})', run: ['contract', 'corridor'], expect: 'GLSL fields = JS fields' },
  { id: 'system-font', file: 'glyphkit/index.js', from: 'await ff.load(); document.fonts.add(ff); return true;', to: 'throw 0;', run: ['contract', 'corridor'], expect: 'embedded font' },
  { id: 'near-cull-ignored', file: 'glyphkit/shader.js', from: 'if (distance(wPos, uCamPos) < uNearCull)', to: 'if (false)', run: ['contract', 'card'], expect: 'glyphs at the lens are culled' },
  { id: 'world-space-billboards', file: 'glyphkit/shader.js', from: '} else mv.xy += position.xy * size;', to: '} else mv = modelViewMatrix * vec4(iPos + vec3(position.xy * size, 0.0), 1.0);', run: ['contract', 'card'], expect: 'glyphs stay upright' },
  { id: 'lit-clamp-removed', file: 'glyphkit/shader.js', from: 'vCol = min(vCol, vec3(0.95));', to: '', run: ['contract', 'card'], expect: 'lit glyphs never bloom' },
  { id: 'bloom-off', file: 'glyphkit/index.js', from: 'bloom: { strength: 0.7,', to: 'bloom: { strength: 0.0,', run: ['contract', 'card'], expect: 'emissive glyphs do bloom' },
  { id: 'shadow-pass-off', file: 'glyphkit/index.js', from: 'renderer.clear(); renderer.render(scene, shadowCam);', to: 'renderer.clear();', run: ['contract', 'card'], expect: 'shadows darken' },
  { id: 'glyphs-blurred', file: 'glyphkit/index.js', from: "g.fillStyle = '#fff'; g.textAlign", to: "g.filter = 'blur(6px)'; g.fillStyle = '#fff'; g.textAlign", run: ['contract', 'corridor'], expect: 'style family' },
  { id: 'per-face-lattice-off', file: 'glyphkit/lattice.js', from: 'if (groups.length > 1) return', to: 'if (false) return', run: ['unit'], expect: 'per-face' },
  { id: 'float-trigger', file: 'glyphkit/sim.js', from: 'return st >= x - 1e-9 && st - dt < x - 1e-9;', to: 'return st >= x && st - dt < x;', run: ['case', 'dokkaebi', 'skills'], expect: 'beam fires' },
  { id: 'switch-slots-shrunk', file: 'glyphkit/limits.js', from: 'NSW = 32;', to: 'NSW = 10;', run: ['unit'], expect: 'lantern' },
  { id: 'cover-sway-frozen', file: 'glyphkit/shader.js', from: 'lean = uSway * (gust * (0.35 + uRain * 0.4) + 0.2) + hs * uLean;', to: 'lean = hs * uLean;', run: ['contract', 'covers'], expect: 'cover grass: moves' },
  { id: 'cover-drift-dead', file: 'glyphkit/shader.js', from: '} else if (uMotion < 1.5) {', to: '} else if (false) {', run: ['contract', 'covers'], expect: 'cover sand: moves' },
  { id: 'weather-strength-ignored', file: 'glyphkit/index.js', from: 'l.material.uniforms.uWStrength.value = v;', to: 'void v;', run: ['contract', 'weather'], expect: 'strength follows setWeather' },
  { id: 'charset-name-twice', file: 'glyphkit/charsets.js', from: "  PUFF: '.:.,:',", to: "  DUST: '.:.,:',\n  PUFF: '.:.,:',", run: ['unit'], expect: 'no charset name is defined twice' },
  { id: 'grass-default-on', file: 'glyphkit/fields.js', from: 'grass = false, cover = undefined', to: 'grass = {}, cover = undefined', run: ['unit'], expect: 'grass is OFF unless asked' },
  // ---- every case is held to the contract ----
  { id: 'non-glyph-mesh', file: 'cases/corridor/main.js', from: '\nscene.add(wallMesh);', to: '\nscene.add(wallMesh); scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));', run: ['contract', 'corridor'], expect: 'every visible mesh is glyphs' },
  { id: 'case-imports-courtyard', file: 'cases/corridor/main.js', from: "import { installDebug } from '../../glyphkit/debug.js';", to: "import { installDebug } from '../../glyphkit/debug.js';\nimport '../dokkaebi/poses.js';", run: ['unit'], expect: 'imports only three' },
];

// each case keeps its own gameplay mutants in cases/<case>/tests/mutants.mjs (a new case never edits this file)
for (const c of readdirSync(resolve(root, 'cases'))) {
  const f = resolve(root, 'cases', c, 'tests', 'mutants.mjs');
  if (!c.startsWith('_') && existsSync(f)) MUTANTS.push(...(await import(f)).default);
}
const unitFiles = () => [...readdirSync(resolve(root, 'tests/kit')).filter((f) => f.endsWith('.test.mjs')).map((f) => `tests/kit/${f}`),
  ...readdirSync(resolve(root, 'cases')).flatMap((c) => (existsSync(resolve(root, 'cases', c, 'tests')) ? readdirSync(resolve(root, 'cases', c, 'tests')).filter((f) => f.endsWith('.test.mjs')).map((f) => `cases/${c}/tests/${f}`) : []))];
const only = process.argv.slice(2);
const list = only.length ? MUTANTS.filter((m) => only.includes(m.id)) : MUTANTS;
let originals = new Map();
const restore = () => { for (const [f, s] of originals) writeFileSync(f, s); originals = new Map(); };
process.on('SIGINT', () => { restore(); process.exit(130); });
let bad = 0;
const rows = [];
for (const m of list) {
  const f = resolve(root, m.file), src = readFileSync(f, 'utf8');
  if (!src.includes(m.from)) { console.log(`SKIP    ${m.id}: pattern not found in ${m.file}`); rows.push([m.id, 'SKIP']); bad++; continue; }
  originals.set(f, src); writeFileSync(f, src.replace(m.from, m.to));
  try {
    const [kind, ...rest] = m.run;
    const argv = kind === 'unit' ? ['--test', ...unitFiles()] : kind === 'contract' ? ['tests/contract/run.mjs', ...rest] : [`cases/${rest[0]}/tests/browser.mjs`, ...rest.slice(1)];
    const r = spawnSync(process.execPath, argv, { cwd: root, encoding: 'utf8', timeout: 900000 });
    const txt = (r.stdout || '') + (r.stderr || '');
    const caught = r.status !== 0 && txt.split('\n').some((l) => /^(FAIL|not ok)/.test(l.trim()) && l.includes(m.expect));
    console.log(`${caught ? 'CAUGHT' : 'MISSED'}  ${m.id.padEnd(24)} expected FAIL: ${m.expect}`);
    rows.push([m.id, caught ? 'CAUGHT' : 'MISSED']);
    if (!caught) { bad++; console.log(txt.split('\n').filter((l) => /FAIL|not ok|Error/.test(l)).slice(0, 5).join('\n')); }
  } finally { restore(); }
}
console.log(`\n${list.length - bad}/${list.length} mutants caught`);
process.exit(bad ? 1 : 0);
