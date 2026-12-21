import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, '..', '..');
const outputDirectory = path.join(here, 'patches');
const historyRoot = mkdtempSync(path.join(tmpdir(), 'rental-record-history-'));

const copy = (...files) => files.map((file) => ({ kind: 'copy', file }));
const prefix = (file, marker) => ({ kind: 'prefix', file, marker });

const stages = [
  {
    subject: 'draft product scope and user journeys',
    actions: [prefix('docs/PROJECT_SPEC.md', '## 7. Observation rules')],
  },
  {
    subject: 'define recording report and sharing behavior',
    actions: [prefix('docs/PROJECT_SPEC.md', '## 14. Technical architecture')],
  },
  {
    subject: 'design architecture data and API boundaries',
    actions: [prefix('docs/PROJECT_SPEC.md', '## 22. Development sequence')],
  },
  {
    subject: 'set the implementation plan and acceptance criteria',
    actions: copy('docs/PROJECT_SPEC.md'),
  },
  {
    subject: 'step 01: establish repository hygiene',
    actions: copy('.gitignore', '.gitattributes', '.npmrc'),
  },
  {
    subject: 'step 02: define the npm workspace',
    actions: copy(
      'package.json',
      'apps/api/package.json',
      'apps/web/package.json',
      'packages/contracts/package.json',
    ),
  },
  {
    subject: 'step 03: lock dependency versions',
    actions: copy('package-lock.json'),
  },
  {
    subject: 'step 04: configure TypeScript and code quality tools',
    actions: copy(
      '.prettierignore',
      '.prettierrc.json',
      'eslint.config.js',
      'tsconfig.base.json',
      'tsconfig.tests.json',
      'apps/api/tsconfig.json',
      'apps/web/tsconfig.json',
      'apps/web/vite.config.ts',
      'vitest.config.ts',
    ),
  },
  {
    subject: 'step 05: add shared domain constants',
    actions: [prefix('packages/contracts/src/index.ts', 'export type InspectionKind')],
  },
  {
    subject: 'step 06: model records inspections and reports',
    actions: [prefix('packages/contracts/src/index.ts', 'const shortText')],
  },
  {
    subject: 'step 07: add validation and domain rules',
    actions: copy('packages/contracts/src/index.ts'),
  },
  {
    subject: 'step 08: test the shared domain rules',
    actions: copy('tests/contracts.test.ts'),
  },
  {
    subject: 'step 09: create stay and room tables',
    actions: [prefix('db/migrations/001_initial.sql', 'CREATE TABLE app.inspections')],
  },
  {
    subject: 'step 10: add inspections and observations',
    actions: [prefix('db/migrations/001_initial.sql', 'CREATE TABLE app.photos')],
  },
  {
    subject: 'step 11: add private photo metadata',
    actions: [prefix('db/migrations/001_initial.sql', 'CREATE TABLE app.reports')],
  },
  {
    subject: 'step 12: add immutable reports and share links',
    actions: copy('db/migrations/001_initial.sql'),
  },
  {
    subject: 'step 13: validate runtime configuration',
    actions: copy('apps/api/src/config.ts'),
  },
  {
    subject: 'step 14: implement private photo storage adapters',
    actions: copy('apps/api/src/storage.ts'),
  },
  {
    subject: 'step 15: connect PostgreSQL and PGlite',
    actions: [prefix('apps/api/src/db.ts', 'export async function migrate')],
  },
  {
    subject: 'step 16: run ordered database migrations',
    actions: copy('apps/api/src/db.ts', 'scripts/migrate.ts'),
  },
  {
    subject: 'step 17: standardize API errors',
    actions: copy('apps/api/src/errors.ts'),
  },
  {
    subject: 'step 18: validate API request boundaries',
    actions: copy('apps/api/src/services/validation.ts'),
  },
  {
    subject: 'step 19: map database rows to API views',
    actions: copy('apps/api/src/services/rows.ts'),
  },
  {
    subject: 'step 20: create and read rental records',
    actions: [prefix('apps/api/src/services/stays.ts', 'export async function updateStay')],
  },
  {
    subject: 'step 21: edit record structure and archive records',
    actions: copy('apps/api/src/services/stays.ts'),
  },
  {
    subject: 'step 22: edit inspection drafts',
    actions: [
      prefix('apps/api/src/services/inspections.ts', 'export async function completeInspection'),
    ],
  },
  {
    subject: 'step 23: version reports and start move-out',
    actions: copy('apps/api/src/services/inspections.ts'),
  },
  {
    subject: 'step 24: upload and normalize photos',
    actions: [prefix('apps/api/src/services/photos.ts', 'export async function removePhoto')],
  },
  {
    subject: 'step 25: remove and serve authorized photos',
    actions: copy('apps/api/src/services/photos.ts'),
  },
  {
    subject: 'step 26: read completed reports',
    actions: [prefix('apps/api/src/services/reports.ts', 'export async function createShare')],
  },
  {
    subject: 'step 27: create revocable report shares',
    actions: copy('apps/api/src/services/reports.ts'),
  },
  {
    subject: 'step 28: delete records and clean orphaned files',
    actions: copy('apps/api/src/services/cleanup.ts'),
  },
  {
    subject: 'step 29: authenticate demo and Supabase users',
    actions: copy('apps/api/src/auth.ts'),
  },
  {
    subject: 'step 30: seed local demonstration data',
    actions: copy('apps/api/src/seed.ts', 'scripts/seed.ts'),
  },
  {
    subject: 'step 31: expose the business API routes',
    actions: copy('apps/api/src/routes.ts'),
  },
  {
    subject: 'step 32: assemble and operate the API server',
    actions: copy('apps/api/src/app.ts', 'apps/api/src/server.ts', 'scripts/cleanup.ts'),
  },
  {
    subject: 'step 33: build the API integration test harness',
    actions: copy('tests/api/helpers.ts'),
  },
  {
    subject: 'step 34: test ownership setup and inspection rules',
    actions: copy('tests/api/records.test.ts'),
  },
  {
    subject: 'step 35: test photos reports sharing and cleanup',
    actions: copy('tests/api/photos-sharing.test.ts'),
  },
  {
    subject: 'step 36: test storage startup safety',
    actions: copy('tests/storage-config.test.ts'),
  },
  {
    subject: 'step 37: bootstrap the React client and API wrapper',
    actions: copy(
      'apps/web/index.html',
      'apps/web/src/vite-env.d.ts',
      'apps/web/src/api/client.ts',
    ),
  },
  {
    subject: 'step 38: establish the visual system',
    actions: [
      ...copy('apps/web/src/styles/global.css'),
      prefix('apps/web/src/styles/App.module.css', '.authCard {'),
    ],
  },
  {
    subject: 'step 39: add shared interface components',
    actions: copy(
      'apps/web/src/components/Feedback.tsx',
      'apps/web/src/components/Modal.tsx',
      'apps/web/src/components/PageHeading.tsx',
      'apps/web/src/components/PhotoImage.tsx',
      'apps/web/src/hooks/useUnsavedChanges.tsx',
    ),
  },
  {
    subject: 'step 40: manage browser authentication state',
    actions: [
      ...copy('apps/web/src/auth/AuthProvider.tsx'),
      prefix('apps/web/src/styles/App.module.css', '.setupGrid {'),
    ],
  },
  {
    subject: 'step 41: build sign-in and account flows',
    actions: copy('apps/web/src/pages/AuthPage.tsx'),
  },
  {
    subject: 'step 42: format inspection and report values',
    actions: copy('apps/web/src/features/reports/format.ts'),
  },
  {
    subject: 'step 43: introduce the product on the landing page',
    actions: copy('apps/web/src/pages/LandingPage.tsx'),
  },
  {
    subject: 'step 44: create the reusable stay form',
    actions: copy('apps/web/src/components/StayForm.tsx'),
  },
  {
    subject: 'step 45: list and create rental records',
    actions: copy('apps/web/src/pages/StaysPage.tsx'),
  },
  {
    subject: 'step 46: show the record lifecycle dashboard',
    actions: copy('apps/web/src/pages/StayPage.tsx'),
  },
  {
    subject: 'step 47: customize rooms and checklist items',
    actions: [
      ...copy('apps/web/src/pages/SetupPage.tsx'),
      prefix('apps/web/src/styles/App.module.css', '.inspectionHeader {'),
    ],
  },
  {
    subject: 'step 48: edit observations and upload photos',
    actions: [
      ...copy('apps/web/src/features/inspections/ObservationEditor.tsx'),
      prefix('apps/web/src/styles/App.module.css', '.reportAddress {'),
    ],
  },
  {
    subject: 'step 49: build the inspection workspace',
    actions: [prefix('apps/web/src/pages/InspectionPage.tsx', 'export function ReviewPage')],
  },
  {
    subject: 'step 50: review and complete inspections',
    actions: copy('apps/web/src/pages/InspectionPage.tsx'),
  },
  {
    subject: 'step 51: render printable report documents',
    actions: [
      ...copy('apps/web/src/features/reports/ReportDocument.tsx', 'apps/web/src/styles/print.css'),
      prefix('apps/web/src/styles/App.module.css', '.hero {'),
    ],
  },
  {
    subject: 'step 52: manage read-only share links',
    actions: copy('apps/web/src/features/reports/SharePanel.tsx'),
  },
  {
    subject: 'step 53: list report versions',
    actions: [prefix('apps/web/src/pages/ReportsPage.tsx', 'export function ReportPage')],
  },
  {
    subject: 'step 54: display and compare report versions',
    actions: copy('apps/web/src/pages/ReportsPage.tsx', 'apps/web/src/styles/App.module.css'),
  },
  {
    subject: 'step 55: connect routes and mount React',
    actions: copy('apps/web/src/router.tsx', 'apps/web/src/main.tsx'),
  },
  {
    subject: 'step 56: test complete browser workflows',
    actions: copy('playwright.config.ts', 'tests/e2e/records.spec.ts'),
  },
  {
    subject: 'step 57: package local and production builds',
    actions: copy(
      '.dockerignore',
      '.env.example',
      'Dockerfile',
      'docker-compose.yml',
      'scripts/build.mjs',
    ),
  },
  {
    subject: 'step 58: automate quality checks',
    actions: copy('.github/workflows/check.yml'),
  },
  {
    subject: 'step 60: document setup testing and code flow',
    actions: copy('docs/SETUP.md', 'docs/TESTING.md', 'docs/CODE_GUIDE.md'),
  },
  {
    subject: 'step 61: write the project overview',
    actions: copy('README.md'),
  },
];

const commitMessages = [
  'docs: define MVP scope and user flow',
  'docs: spell out inspection and sharing rules',
  'docs: sketch the data model and API',
  'docs: add delivery plan and acceptance criteria',
  'chore: add repository defaults',
  'chore: set up npm workspaces',
  'chore: lock dependency versions',
  'chore: configure TypeScript, linting, and tests',
  'feat(contracts): add room and condition constants',
  'feat(contracts): add inspection and report types',
  'feat(contracts): validate stays and observations',
  'test(contracts): cover dates and comparison rules',
  'feat(db): add stays, rooms, and checklist items',
  'feat(db): add inspections and observations',
  'feat(db): track private photo files',
  'feat(db): add immutable reports and share links',
  'feat(api): validate runtime configuration',
  'feat(storage): support local and Supabase photo storage',
  'feat(db): support PostgreSQL and PGlite',
  'feat(db): run migrations in order',
  'feat(api): return consistent error responses',
  'feat(api): validate route input',
  'feat(api): map database rows to response models',
  'feat(stays): create and view rental records',
  'feat(stays): edit rooms and checklist items',
  'feat(inspections): save draft observations',
  'feat(inspections): complete reports and start move-out',
  'feat(photos): validate and store uploads',
  'feat(photos): remove and serve private photos',
  'feat(reports): list and read completed reports',
  'feat(sharing): add expiring report links',
  'feat(cleanup): purge deleted records and orphaned photos',
  'feat(auth): support demo and Supabase sessions',
  'feat(demo): seed sample rental records',
  'feat(api): wire business routes',
  'feat(api): start the Express server',
  'test(api): add integration test helpers',
  'test(api): cover ownership and inspection rules',
  'test(api): cover photos, sharing, and cleanup',
  'test(storage): reject unsafe bucket settings',
  'feat(web): add the Vite shell and API client',
  'style(web): add the base visual system',
  'feat(web): add shared feedback and modal components',
  'feat(auth): keep browser sessions in sync',
  'feat(auth): add sign-in and recovery screens',
  'feat(reports): format dates and condition summaries',
  'feat(web): add the landing page',
  'feat(stays): add the stay form',
  'feat(stays): add record list and creation pages',
  'feat(stays): add the record overview page',
  'feat(setup): edit rooms and checklist items',
  'feat(inspections): edit observations and upload photos',
  'feat(inspections): add the room-by-room workspace',
  'feat(inspections): add review and completion',
  'feat(reports): render printable report snapshots',
  'feat(sharing): manage read-only report links',
  'feat(reports): list report versions',
  'feat(reports): show reports and move-in comparisons',
  'feat(web): connect routes and mount the app',
  'test(e2e): cover the main rental record journey',
  'build: package the app for local and Docker runs',
  'ci: run checks and browser tests',
  'docs: add setup, testing, and code guides',
  'docs: add the project README',
];

if (commitMessages.length !== stages.length) {
  throw new Error(`Expected ${stages.length} commit messages, received ${commitMessages.length}.`);
}

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: historyRoot,
    encoding: 'utf8',
    stdio: options.capture ? 'pipe' : 'inherit',
    ...options,
  });
}

function destination(relativePath) {
  return path.join(historyRoot, ...relativePath.split('/'));
}

function materialize(action) {
  const source = path.join(projectRoot, ...action.file.split('/'));
  const target = destination(action.file);
  mkdirSync(path.dirname(target), { recursive: true });
  if (action.kind === 'copy') {
    copyFileSync(source, target);
    return;
  }
  const content = readFileSync(source, 'utf8');
  const markerIndex = content.indexOf(action.marker);
  if (markerIndex < 0) throw new Error(`Marker not found in ${action.file}: ${action.marker}`);
  writeFileSync(target, `${content.slice(0, markerIndex).trimEnd()}\n`, 'utf8');
}

rmSync(outputDirectory, { recursive: true, force: true });
mkdirSync(outputDirectory, { recursive: true });

try {
  run('git', ['init', '--quiet']);
  run('git', ['config', 'user.name', 'Rental Record Tutorial']);
  run('git', ['config', 'user.email', 'tutorial@example.invalid']);
  run('git', ['config', 'core.autocrlf', 'false']);

  stages.forEach((stage, index) => {
    stage.actions.forEach(materialize);
    run('git', ['add', '--all']);
    const sequence = String(index + 1).padStart(2, '0');
    const subject = commitMessages[index];
    const timestamp = `2026-10-29T${String(9 + Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}:00+09:00`;
    run('git', ['commit', '--quiet', '--no-gpg-sign', '-m', subject], {
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: timestamp,
        GIT_COMMITTER_DATE: timestamp,
      },
    });
    process.stdout.write(`${sequence}/${stages.length} ${subject}\n`);
  });

  run('git', ['format-patch', '--quiet', '--root', '--output-directory', outputDirectory]);
  const patchNames = readdirSync(outputDirectory)
    .filter((name) => name.endsWith('.patch'))
    .sort();
  writeFileSync(path.join(here, 'series'), `${patchNames.join('\n')}\n`, 'utf8');
  writeFileSync(
    path.join(here, 'commit-messages.txt'),
    `${commitMessages.map((message, index) => `${String(index + 1).padStart(2, '0')}  ${message}`).join('\n')}\n`,
    'utf8',
  );
  writeFileSync(
    path.join(here, 'steps.json'),
    `${JSON.stringify(
      stages.map((stage, index) => ({
        number: index + 1,
        title: stage.subject.replace(/^step \d+:\s*/, ''),
        commit: commitMessages[index],
        patch: patchNames[index],
        files: stage.actions.map((action) => action.file),
      })),
      null,
      2,
    )}\n`,
    'utf8',
  );
  process.stdout.write(`Generated ${patchNames.length} patches in ${outputDirectory}\n`);
} finally {
  rmSync(historyRoot, { recursive: true, force: true });
}
