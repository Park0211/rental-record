import { build as buildWeb } from 'vite';
import { build as buildServer } from 'esbuild';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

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
  plugins: [
    {
      name: 'bundle-contracts',
      setup(build) {
        build.onResolve({ filter: /^@rental-record\/contracts$/ }, () => ({
          path: fileURLToPath(new URL('../packages/contracts/src/index.ts', import.meta.url)),
        }));
      },
    },
  ],
});
