import { build as buildWeb } from 'vite';
import { build as buildServer } from 'esbuild';
import fs from 'node:fs/promises';

await fs.rm('dist', { recursive: true, force: true });
await buildWeb({ configFile: 'apps/web/vite.config.ts' });
await buildServer({
  entryPoints: ['apps/api/src/server.ts'],
  outfile: 'dist/server.js',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  sourcemap: true,
  packages: 'external',
});
