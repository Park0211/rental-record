import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..', '..');
const ignoredDirectories = new Set([
  '.git',
  '.data',
  'coverage',
  'dist',
  'node_modules',
  'playwright-report',
  'test-results',
]);

function collect(directory, relative = '') {
  const files = [];
  for (const name of readdirSync(directory).sort()) {
    if (ignoredDirectories.has(name)) continue;
    const nextRelative = relative ? `${relative}/${name}` : name;
    if (nextRelative === 'docs/build-from-scratch') continue;
    const absolute = path.join(directory, name);
    if (statSync(absolute).isDirectory()) files.push(...collect(absolute, nextRelative));
    else files.push(nextRelative);
  }
  return files;
}

const lines = collect(projectRoot).map((relative) => {
  const bytes = readFileSync(path.join(projectRoot, ...relative.split('/')));
  return `${createHash('sha256').update(bytes).digest('hex')}  ${relative}`;
});

writeFileSync(path.join(here, 'expected-tree.sha256'), `${lines.join('\n')}\n`, 'utf8');
process.stdout.write(`Wrote ${lines.length} entries to expected-tree.sha256\n`);
