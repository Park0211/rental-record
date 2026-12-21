# Testing Guide

## Recorded verification

The following results were recorded on October 28, 2026 with Node.js 24.22.1.

| Check                                       | Recorded result |
| ------------------------------------------- | --------------- |
| PGlite API, domain, and configuration tests | 59 passed       |
| PostgreSQL 17.10 API tests                  | 44 passed       |
| Chromium browser workflows                  | 4 passed        |
| TypeScript, ESLint, and production build    | Passed          |
| Fresh-folder install, build, and demo seed  | Passed          |

The 59 default tests consist of 44 API cases, 12 domain/runtime cases, and 3 storage startup cases. The PostgreSQL run repeats the same 44 API cases through `pg` and a dedicated database.

The browser run covered record creation, photo upload, report revisions, move-out comparison, share revocation, unsaved input recovery, delayed-save typing, print-filter behavior, generated Letter-size PDF, and a 390-pixel viewport.

A source-only copy was installed and built in a separate directory. `npm audit` reported zero known vulnerabilities at that time. These results do not guarantee future dependency status or every execution environment.

Real Supabase email delivery, a real private bucket, public HTTPS deployment, and physical Android/iPhone behavior require separate environment-specific verification.

## Default automated checks

Run from the project root:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

`npm test` uses a temporary PGlite database and private photo directory for each API context. Supertest sends requests through Express, and the tests use real SQL constraints and Sharp image processing.

| Test file                          | Coverage                                                                                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `tests/contracts.test.ts`          | Unrecorded vs unavailable, condition comparison, calendar dates, time zones, demo runtime limits                                     |
| `tests/storage-config.test.ts`     | Private bucket verification and rejection of public or invalid bucket settings                                                       |
| `tests/api/records.test.ts`        | Account isolation, input validation, structure edits, database constraints, stale edits, report versions, move-out baseline, archive |
| `tests/api/photos-sharing.test.ts` | Decode/transform, upload idempotency, limits, failure/retry, historical photos, sharing, expiration, revocation, deletion races      |
| `tests/e2e/records.spec.ts`        | Primary browser journey, failed-save recovery, delayed-save typing, narrow layout                                                    |

Concurrency cases include duplicate completion requests, reopening move-in while move-out starts, deleting during a paused upload, and storage failure during cleanup.

Run a narrow group while diagnosing:

```bash
npx vitest run tests/contracts.test.ts
npx vitest run tests/api/records.test.ts
npx vitest run tests/api/photos-sharing.test.ts
npx vitest run tests/storage-config.test.ts
```

## PostgreSQL verification

Default tests use PGlite. To verify the `pg` pool and row-locking behavior, create a dedicated empty PostgreSQL database and set `TEST_DATABASE_URL`.

Never point tests at a production database or any database containing user records.

Windows Command Prompt:

```bat
set TEST_DATABASE_URL=postgresql://postgres:password@127.0.0.1:5432/rental_record_test
npm run test:api
set TEST_DATABASE_URL=
```

PowerShell:

```powershell
$env:TEST_DATABASE_URL='postgresql://postgres:password@127.0.0.1:5432/rental_record_test'
npm run test:api
Remove-Item Env:TEST_DATABASE_URL
```

macOS and Linux:

```bash
TEST_DATABASE_URL='postgresql://postgres:password@127.0.0.1:5432/rental_record_test' npm run test:api
```

Migrations are applied at test start and test records are created in that database. Photo files still use a temporary local directory, so no Supabase project is required.

GitHub Actions includes both the default test run and a PostgreSQL service run.

## Browser tests

Install Chromium once, then run Playwright.

```bash
npx playwright install chromium
npm run test:e2e
```

The browser suite builds the application and starts it on port 4173 with a temporary demo data directory. It does not modify the development `.data` directory. Stop any other process using port 4173 before running the suite.

Failure screenshots, videos when configured, and traces are stored under `test-results`. Open a trace with:

```bash
npx playwright show-trace test-results/path-to-failure/trace.zip
```

Do not use real addresses, credentials, or personal photos as browser fixtures because artifacts may contain entered values.

## Manual browser checkpoints

Automated tests do not judge visual hierarchy, wording, print composition, or physical-device behavior. Record the environment used for each manual check.

| Area            | Action                                 | Expected result                                                       |
| --------------- | -------------------------------------- | --------------------------------------------------------------------- |
| Landing         | Open desktop and 390px viewports       | No horizontal overflow; primary action and explanation remain clear   |
| Keyboard        | Navigate with Tab/Shift+Tab/Enter      | Skip link appears; focus is visible; dialogs and forms are operable   |
| Zoom            | Use 200% browser zoom                  | Labels, fields, and actions do not overlap                            |
| Signup          | Complete Supabase email signup         | Confirmation returns to the correct HTTPS origin and sign-in works    |
| Password reset  | Request and complete a reset           | Old password stops working; new password works                        |
| Session expiry  | Expire a session while editing         | Unsaved text/file selection remains and reauthentication can continue |
| Mobile photo    | Select JPEG, PNG, and WebP on a phone  | Orientation is correct and the upload finishes                        |
| Upload failure  | Disable network during save/upload     | Error is clear; input remains; retry succeeds                         |
| Two tabs        | Save conflicting changes               | The stale tab receives a conflict instead of overwriting              |
| Report versions | Complete, reopen, and complete again   | Earlier report content and photos remain unchanged                    |
| Move-out        | Start move-out, revise move-in later   | Move-out baseline does not change                                     |
| Shared link     | Open in a private window, then revoke  | Report/photos open before revocation and fail afterward               |
| Print           | Open print preview and save Letter PDF | Controls are hidden; headings/photos are not clipped                  |
| Ownership       | Open another owner's copied URL        | No title, address, room, report, or photo data leaks                  |

The detailed build-sequence checkpoints, including suggested evidence filenames, are in `docs/build-from-scratch/TEST_CHECKPOINTS.md`.

## Storage and cleanup checks

In a non-production environment:

1. Upload photos and complete a report.
2. Reopen the inspection and remove one photo.
3. Run cleanup and confirm the earlier report still loads that photo.
4. Delete the rental record while simulating storage failure.
5. Confirm the record becomes inaccessible immediately.
6. Restore storage access and rerun cleanup.
7. Confirm pending objects are removed and repeated cleanup remains safe.

For hosted mode, also verify at startup that the configured bucket exists and is private.

## Build and deployment checks

Test the built single-origin application:

```bash
npm run build
npm run start
```

Open direct URLs such as `/login`, `/stays`, a report route, and a shared route, then refresh. Express should return the SPA for browser routes while missing files and API routes still return proper 404 responses.

For Docker:

```bash
docker compose up --build
```

Confirm that the container starts as a non-root user, persists demo data through a restart, responds to the health check, and does not expose development servers.

## Release checklist

- [ ] Node.js version matches the declared engine.
- [ ] Fresh `npm ci` succeeds.
- [ ] TypeScript, lint, unit/integration tests, and build pass.
- [ ] PostgreSQL tests pass against a dedicated database.
- [ ] Playwright Chromium tests pass.
- [ ] Desktop, 390px, keyboard, and 200% zoom checks pass.
- [ ] Supabase signup, reset, private storage, and HTTPS checks are recorded.
- [ ] Print preview and generated PDF are reviewed.
- [ ] Shared link revocation blocks report and photo requests.
- [ ] Database and photo backups are restored together in a test environment.
- [ ] Proxy logs do not retain shared-token paths.
- [ ] Cleanup is scheduled and retry behavior is observed.
