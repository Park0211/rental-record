# Rental Record

Rental Record helps a renter keep room-by-room notes and photos at move-in and move-out. Each completed report captures one version of the record. Later edits leave earlier reports intact, and a share link opens only the report it was created for.

The interface, source-facing documentation, commit messages, and patch contents are in English. The separate reconstruction guide under `docs/build-from-scratch` is written in Korean.

## Run locally

Install Node.js 24.15 or later within the 24.x line, open a terminal in this directory, and run:

```bash
npm ci
npm run dev
```

Open <http://127.0.0.1:5173>. The API runs on port 3001.

The default demo mode uses an embedded PostgreSQL database through PGlite and private files under `.data`. It needs no Supabase account or separate database server. Demo mode binds to the local computer and refuses production mode.

| Account              | Password        | Use                                        |
| -------------------- | --------------- | ------------------------------------------ |
| `jordan@example.com` | `demo-pass-123` | Sample records and the main walkthrough    |
| `taylor@example.com` | `demo-pass-123` | A separate owner for checking access rules |

Demo sessions expire after four hours or when the API restarts. Sign in again to continue. Email signup, verification and password reset use Supabase mode; demo mode provides the two accounts above.

## Working with a record

Create a stay, choose rooms, and adjust the checklist before completing the first report. Save a condition and notes for each item. Photos have a separate upload action, so selecting a file does not mark it as saved.

An item can be unrecorded, have no observed issue, have an issue, be not applicable, or be unavailable for inspection. An issue needs a description. The last two conditions need a reason. An unrecorded item prevents completion.

After completing move-in, open a new version if a note needs correction. Once move-out starts, its baseline is fixed to the latest completed move-in report. Move-out uses the same item IDs and starts with blank observations.

Reports can be printed or saved as PDF through the browser. A read-only link expires after 1, 7 or 30 days and can be revoked earlier. Access is checked for every report and photo request.

## Design decisions

**Mutable inspections and fixed reports.** Editing operates on inspection rows. Completion creates a JSON snapshot and the set of photos that belong to it in one transaction. A photo removed from a later draft remains available to reports that already include it.

**Explicit concurrency.** Changes carry an edit version. A stale version is rejected instead of overwriting another tab's work. Completion and upload IDs make retries return the existing result. Related writes lock the stay before the inspection.

**Private photos.** The API validates the decoded image and stores WebP copies with metadata removed. The long edge is limited to 2,400 pixels, with a 1,200-pixel preview. Photos are served through authorized API endpoints rather than public storage URLs. Keep the original files separately if they are needed.

**Two runtime modes.** Local demo mode makes the project easy to run and inspect. Hosted mode connects Supabase email accounts and private photo storage to PostgreSQL. Business rules and the SQL schema are shared by both modes.

## Project layout

| Path                     | Responsibility                                              |
| ------------------------ | ----------------------------------------------------------- |
| `apps/web/src`           | React pages, forms, authentication and report rendering     |
| `apps/api/src`           | Express routes, authorization, record services and storage  |
| `packages/contracts/src` | API types, input rules and date helpers                     |
| `db/migrations`          | Database tables, constraints, indexes and report protection |
| `scripts`                | Build, migration, seed and cleanup commands                 |
| `tests/api`              | API integration tests with SQL and image files              |
| `tests/e2e`              | Browser workflows against the built application             |
| `docs`                   | Setup, testing and the original project specification       |

The frontend uses React, TypeScript, React Router, TanStack Query, React Hook Form and CSS Modules. The API uses Express, PostgreSQL, `pg`, Supabase Auth and Storage, and `sharp`.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

`npm test` covers domain rules and API integration. The default API tests use temporary PGlite databases and private photo directories. Set `TEST_DATABASE_URL` to a dedicated PostgreSQL test database to run the same API cases through `pg`. The browser suite starts its own built server on port 4173 with temporary demo data.

For test coverage and checks that need a real device or hosted account, see the [testing guide](docs/TESTING.md).

## Deploy

For Vercel, Neon and Supabase, follow the [Vercel deployment guide](docs/VERCEL.md). Vercel serves the built web files and runs the API as a function. Migrations run separately against Neon.

For a host with a persistent Node process, follow [setup and deployment](docs/SETUP.md). That server serves both the API and the compiled frontend from one origin.

```bash
npm ci
npm run db:migrate
npm run build
npm run start
```

Use HTTPS for the public application. Keep the database connection and Supabase service key on the server. Run `npm run cleanup` daily to retry pending deletion and remove unreferenced files. The seed command is for local demo data.

## Scope

One owner edits a stay. Others can read a specific completed report through a share link. The application records observations; it does not determine responsibility for damage or certify when an original photo was taken.

Each stay supports up to 10 rooms and 60 checklist items. An inspection allows up to 40 current photos, with up to 5 per item. Uploads accept still JPEG, PNG and WebP images up to 4 MB (4,000,000 bytes) and 50 megapixels. HEIC, shared editing and automatic damage assessment are outside this version.

The [code reading guide](docs/CODE_GUIDE.md) follows a saved entry from the React form through the API and database. Further details are in the [project specification](docs/PROJECT_SPEC.md).
