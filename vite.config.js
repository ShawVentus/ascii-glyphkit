// Multi-page build: the gallery + every case page. `npm run build` -> dist/
import { defineConfig } from 'vite';
import { readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
const root = import.meta.dirname;
const input = { main: resolve(root, 'index.html') };
for (const d of readdirSync(resolve(root, 'cases'))) if (existsSync(resolve(root, 'cases', d, 'index.html'))) input[d] = resolve(root, 'cases', d, 'index.html');
export default defineConfig({ base: './', server: { host: '127.0.0.1' }, build: { target: 'es2022', rollupOptions: { input } } });
