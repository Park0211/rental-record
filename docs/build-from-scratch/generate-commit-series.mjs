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
const outputDirectory = path.join(here, 'commits');
const historyRoot = mkdtempSync(path.join(tmpdir(), 'rental-record-commits-'));

const copy = (...files) => files.map((file) => ({ kind: 'copy', file, target: file }));
const snapshot = (source, target) => ({ kind: 'snapshot', file: source, target });
const cssSnapshot = (marker) => ({
  kind: 'css-snapshot',
  file: 'apps/web/src/styles/App.module.css',
  target: 'apps/web/src/styles/App.module.css',
  marker,
});

const commits = [
  {
    title: 'Product scope and acceptance criteria',
    subject: 'docs: define the rental record MVP',
    actions: copy('docs/PROJECT_SPEC.md'),
  },
  {
    title: 'Workspace and development tooling',
    subject: 'chore: bootstrap the TypeScript workspace',
    actions: copy(
      '.gitignore',
      '.gitattributes',
      '.npmrc',
      '.prettierignore',
      '.prettierrc.json',
      'package.json',
      'package-lock.json',
      'eslint.config.js',
      'tsconfig.base.json',
      'tsconfig.tests.json',
      'vitest.config.ts',
      'apps/api/package.json',
      'apps/api/tsconfig.json',
      'apps/web/package.json',
      'apps/web/tsconfig.json',
      'apps/web/vite.config.ts',
      'packages/contracts/package.json',
    ),
  },
  {
    title: 'Shared domain contracts',
    subject: 'feat(contracts): define rental record rules',
    actions: copy('packages/contracts/src/index.ts', 'tests/contracts.test.ts'),
  },
  {
    title: 'Database constraints',
    subject: 'feat(db): add the rental record schema',
    actions: copy('db/migrations/001_initial.sql'),
  },
  {
    title: 'Local and hosted data adapters',
    subject: 'feat(runtime): add database and photo storage adapters',
    actions: copy(
      'apps/api/src/config.ts',
      'apps/api/src/storage.ts',
      'apps/api/src/db.ts',
      'scripts/migrate.ts',
    ),
  },
  {
    title: 'API boundaries',
    subject: 'feat(api): add validation errors and row mapping',
    actions: copy(
      'apps/api/src/errors.ts',
      'apps/api/src/services/validation.ts',
      'apps/api/src/services/rows.ts',
    ),
  },
  {
    title: 'Rental record service',
    subject: 'feat(stays): manage records rooms and checklist items',
    actions: copy('apps/api/src/services/stays.ts'),
  },
  {
    title: 'Inspection and versioning service',
    subject: 'feat(inspections): add report versioning and move-out',
    actions: copy('apps/api/src/services/inspections.ts'),
  },
  {
    title: 'Private photo service',
    subject: 'feat(photos): add private image uploads',
    actions: copy('apps/api/src/services/photos.ts'),
  },
  {
    title: 'Reports, sharing, and cleanup',
    subject: 'feat(reports): add sharing and record cleanup',
    actions: copy('apps/api/src/services/reports.ts', 'apps/api/src/services/cleanup.ts'),
  },
  {
    title: 'Authentication and demo data',
    subject: 'feat(auth): add demo and Supabase sessions',
    actions: copy('apps/api/src/auth.ts', 'apps/api/src/seed.ts', 'scripts/seed.ts'),
  },
  {
    title: 'Runnable Express API',
    subject: 'feat(api): expose the rental record endpoints',
    actions: copy(
      'apps/api/src/routes.ts',
      'apps/api/src/app.ts',
      'apps/api/src/server.ts',
      'scripts/cleanup.ts',
    ),
  },
  {
    title: 'Record and inspection integration tests',
    subject: 'test(api): cover records ownership and inspections',
    actions: copy('tests/api/helpers.ts', 'tests/api/records.test.ts'),
  },
  {
    title: 'Photo, sharing, and storage integration tests',
    subject: 'test(api): cover photos sharing and cleanup',
    actions: copy('tests/api/photos-sharing.test.ts', 'tests/storage-config.test.ts'),
  },
  {
    title: 'Runnable public and authentication shell',
    subject: 'feat(web): add the public and authentication shell',
    actions: [
      ...copy(
        'apps/web/index.html',
        'apps/web/src/vite-env.d.ts',
        'apps/web/src/api/client.ts',
        'apps/web/src/styles/global.css',
        'apps/web/src/components/Feedback.tsx',
        'apps/web/src/components/Modal.tsx',
        'apps/web/src/hooks/useUnsavedChanges.tsx',
        'apps/web/src/auth/AuthProvider.tsx',
        'apps/web/src/pages/AuthPage.tsx',
        'apps/web/src/pages/LandingPage.tsx',
        'apps/web/src/main.tsx',
      ),
      cssSnapshot('.toolbar {'),
      snapshot('docs/build-from-scratch/snapshots/router-auth.tsx', 'apps/web/src/router.tsx'),
    ],
  },
  {
    title: 'Record creation and setup screens',
    subject: 'feat(stays): add record setup screens',
    actions: [
      ...copy(
        'apps/web/src/components/PageHeading.tsx',
        'apps/web/src/components/StayForm.tsx',
        'apps/web/src/features/reports/format.ts',
        'apps/web/src/pages/StaysPage.tsx',
        'apps/web/src/pages/StayPage.tsx',
        'apps/web/src/pages/SetupPage.tsx',
      ),
      cssSnapshot('.inspectionHeader {'),
      snapshot('docs/build-from-scratch/snapshots/router-stays.tsx', 'apps/web/src/router.tsx'),
    ],
  },
  {
    title: 'Room-by-room inspection workspace',
    subject: 'feat(inspections): add the room-by-room workspace',
    actions: [
      ...copy(
        'apps/web/src/components/PhotoImage.tsx',
        'apps/web/src/features/inspections/ObservationEditor.tsx',
        'apps/web/src/pages/InspectionPage.tsx',
      ),
      cssSnapshot('.reportAddress {'),
      snapshot(
        'docs/build-from-scratch/snapshots/router-inspections.tsx',
        'apps/web/src/router.tsx',
      ),
    ],
  },
  {
    title: 'Report, comparison, and sharing screens',
    subject: 'feat(reports): add printable reports and sharing',
    actions: copy(
      'apps/web/src/features/reports/ReportDocument.tsx',
      'apps/web/src/features/reports/SharePanel.tsx',
      'apps/web/src/pages/ReportsPage.tsx',
      'apps/web/src/styles/print.css',
      'apps/web/src/styles/App.module.css',
      'apps/web/src/router.tsx',
    ),
  },
  {
    title: 'Complete browser journey',
    subject: 'test(e2e): cover the complete rental record journey',
    actions: copy('playwright.config.ts', 'tests/e2e/records.spec.ts'),
  },
  {
    title: 'Build and Docker deployment',
    subject: 'build: package the application for deployment',
    actions: copy(
      '.dockerignore',
      '.env.example',
      'Dockerfile',
      'docker-compose.yml',
      'scripts/build.mjs',
    ),
  },
  {
    title: 'Continuous integration',
    subject: 'ci: run checks and browser tests',
    actions: copy('.github/workflows/check.yml'),
  },
  {
    title: 'Setup, testing, and code guides',
    subject: 'docs: add setup testing and code guides',
    actions: copy('README.md', 'docs/SETUP.md', 'docs/TESTING.md', 'docs/CODE_GUIDE.md'),
  },
];

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: historyRoot,
    encoding: 'utf8',
    stdio: options.capture ? 'pipe' : 'inherit',
    ...options,
  });
}

function targetPath(relativePath) {
  return path.join(historyRoot, ...relativePath.split('/'));
}

function materialize(action) {
  const source = path.join(projectRoot, ...action.file.split('/'));
  const target = targetPath(action.target);
  mkdirSync(path.dirname(target), { recursive: true });
  if (action.kind === 'copy' || action.kind === 'snapshot') {
    copyFileSync(source, target);
    return;
  }
  const content = readFileSync(source, 'utf8');
  const markerIndex = content.indexOf(action.marker);
  const landingIndex = content.indexOf('.hero {');
  if (markerIndex < 0 || landingIndex < 0 || markerIndex >= landingIndex) {
    throw new Error(`Cannot build CSS snapshot at ${action.marker}`);
  }
  const base = content.slice(0, markerIndex).trimEnd();
  const landingAndResponsive = content.slice(landingIndex).trimStart();
  writeFileSync(target, `${base}\n\n${landingAndResponsive}`, 'utf8');
}

rmSync(outputDirectory, { recursive: true, force: true });
mkdirSync(outputDirectory, { recursive: true });

try {
  run('git', ['init', '--quiet']);
  run('git', ['config', 'user.name', 'Rental Record Tutorial']);
  run('git', ['config', 'user.email', 'tutorial@example.invalid']);
  run('git', ['config', 'core.autocrlf', 'false']);

  commits.forEach((commit, index) => {
    commit.actions.forEach(materialize);
    run('git', ['add', '--all']);
    const timestamp = `2026-10-30T${String(9 + Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}:00+09:00`;
    run('git', ['commit', '--quiet', '--no-gpg-sign', '-m', commit.subject], {
      env: {
        ...process.env,
        GIT_AUTHOR_DATE: timestamp,
        GIT_COMMITTER_DATE: timestamp,
      },
    });
    process.stdout.write(
      `${String(index + 1).padStart(2, '0')}/${commits.length} ${commit.subject}\n`,
    );
  });

  run('git', ['format-patch', '--quiet', '--root', '--output-directory', outputDirectory]);
  const patchNames = readdirSync(outputDirectory)
    .filter((name) => name.endsWith('.patch'))
    .sort();
  writeFileSync(path.join(here, 'commit-series'), `${patchNames.join('\n')}\n`, 'utf8');
  writeFileSync(
    path.join(here, 'recommended-commit-messages.txt'),
    `${commits.map((commit, index) => `${String(index + 1).padStart(2, '0')}  ${commit.subject}`).join('\n')}\n`,
    'utf8',
  );
  writeFileSync(
    path.join(here, 'commit-plan.json'),
    `${JSON.stringify(
      commits.map((commit, index) => ({
        number: index + 1,
        title: commit.title,
        commit: commit.subject,
        patch: patchNames[index],
        files: commit.actions.map((action) => action.target),
      })),
      null,
      2,
    )}\n`,
    'utf8',
  );
  process.stdout.write(`Generated ${patchNames.length} realistic commits in ${outputDirectory}\n`);
} finally {
  rmSync(historyRoot, { recursive: true, force: true });
}
