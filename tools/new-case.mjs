// Start a new game from the template:  node tools/new-case.mjs <name> [--camera third|top|first|side] [--title "标题"]
// Copies cases/_template to cases/<name>, fills in the name/title, sets the camera preset, writes case.json
// (which puts the new game under the renderer contract tests automatically).
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync, renameSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const name = args.find((a, i) => !a.startsWith('--') && !(args[i - 1] || '').startsWith('--'));
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const camera = opt('camera', 'third'), title = opt('title', name);
if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) { console.error('usage: node tools/new-case.mjs <name: a-z0-9-> [--camera third|top|first|side] [--title "..."]'); process.exit(2); }
if (!['third', 'top', 'first', 'side'].includes(camera)) { console.error(`unknown camera ${camera}`); process.exit(2); }
const dst = resolve(root, 'cases', name);
if (existsSync(dst)) { console.error(`cases/${name} already exists`); process.exit(2); }

cpSync(resolve(root, 'cases/_template'), dst, { recursive: true, filter: (p) => !p.includes(`${join('tests', 'out')}`) });
renameSync(join(dst, 'case.json.tpl'), join(dst, 'case.json'));
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
for (const f of walk(dst)) {
  if (!/\.(js|mjs|json|html|md)$/.test(f)) continue;
  let s = readFileSync(f, 'utf8').replaceAll('__NAME__', name).replaceAll('__TITLE__', title);
  if (f.endsWith('main.js')) s = s.replace("const CAMERA_MODE = 'third';", `const CAMERA_MODE = '${camera}';`);
  writeFileSync(f, s);
}
// the copied README describes the template ("do not edit this directory"): give the new game its own header
const readme = join(dst, 'README.md');
writeFileSync(readme, `# ${title}

用 glyphkit 做的新游戏（${camera} 镜头），从 \`cases/_template\` 复制而来。下面保留了模板的结构说明，按你的游戏改写。

` + readFileSync(readme, 'utf8').split('\n').slice(1).join('\n').replace(/^最小的完整游戏骨架[^\n]*\n\n```bash[\s\S]*?```\n/m, ''));
// add a link to the gallery page (root index.html)
const gallery = resolve(root, 'index.html'), MARK = '<!-- new cases are inserted above this line by tools/new-case.mjs -->';
const g = readFileSync(gallery, 'utf8');
if (g.includes(MARK) && !g.includes(`./cases/${name}/index.html`)) writeFileSync(gallery, g.replace(MARK, `<li><a href="./cases/${name}/index.html">${title}</a> <small>${camera} 镜头 · 新游戏</small></li>\n${MARK}`));
console.log(`created cases/${name} (camera: ${camera})
  npm run dev                      -> open /cases/${name}/index.html
  node cases/${name}/tests/browser.mjs
  npm run test:contract -- ${name}
  npm run style:ref -- ${name}       (once the look is right: freeze it as this game's style reference)`);
