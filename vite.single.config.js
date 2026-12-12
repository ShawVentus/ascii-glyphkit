// One self-contained HTML file per case (JS and the font inlined): opens by double-click, publishes as one page.
//   CASE=corridor npm run build:single   ->  dist-single/corridor.html   (default CASE=dokkaebi)
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { renameSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
const root = import.meta.dirname, CASE = process.env.CASE || 'dokkaebi';
const out = resolve(root, 'dist-single');
export default defineConfig({
  root: resolve(root, 'cases', CASE), base: './',
  plugins: [viteSingleFile(), { name: 'name-by-case', closeBundle() { const f = resolve(out, 'index.html'); if (existsSync(f)) renameSync(f, resolve(out, `${CASE}.html`)); } }],
  build: { outDir: out, emptyOutDir: false, target: 'es2022', assetsInlineLimit: 100000000 },
});
