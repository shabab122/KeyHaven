import { build } from 'esbuild';
import { landscape } from './landscape.js';
import { cp, mkdir, writeFile } from 'node:fs/promises';

await mkdir('dist/assets', { recursive: true });
await build({
  entryPoints: { app: 'client/src/main.jsx' },
  outdir: 'dist/assets',
  assetNames: '[name]-[hash]',
  bundle: true,
  external: ['/assets/*'],
  minify: true,
  legalComments: 'eof',
  jsx: 'automatic',
  target: 'es2022',
  loader: { '.woff2': 'file' },
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
});
await cp('client/index.html', 'dist/index.html');
await cp('client/public', 'dist/assets', { recursive: true });
await writeFile('dist/assets/haven.svg', landscape());
