// Screenshot any page at fixed demo times (starts its own dev server).
//   node tools/shots.mjs <page> <t1,t2,...> [w] [h] ["&extra=query"]
//   e.g. node tools/shots.mjs cases/corridor/index.html 1.35,3.2 900 600 "&spawn=21,15"
// ?t=<sec> runs the deterministic demo script for that long, then freezes; shots land in shots/.
import { resolve } from 'node:path';
import { makeHarness, ROOT } from '../tests/lib/harness.mjs';
const [page = 'cases/dokkaebi/index.html', times = '1', w = '900', h = '600', extra = ''] = process.argv.slice(2);
const H = await makeHarness({ outDir: resolve(ROOT, 'shots') });
for (const t of times.split(',')) {
  const name = `${page.split('/').slice(-2, -1)[0] || 'page'}_t${t}${extra.replace(/[^a-z0-9]/gi, '')}`;
  const before = H.errors.length;
  await H.shot(name, page, `t=${t}${extra}`, { w: +w, h: +h });
  console.log(`shots/${name}.png`, H.errors.slice(before).join(' | ') || 'ok');
}
await H.close();
