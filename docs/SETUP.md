# Setup and Deployment

## Local development

Use Node.js 24.15 or later within the 24.x line. Open a terminal in the project directory that contains `package.json`.

```bash
node --version
npm --version
npm ci
npm run dev
```

Open <http://127.0.0.1:5173>. Vite serves the web application on port 5173 and proxies `/api` to the Express server on port 3001. Press `Ctrl+C` to stop both processes.

No environment file is required for the first run. The default is local demo mode:

- PGlite data is stored under `.data/db`;
- private WebP files are stored under `.data/photos`;
- no Supabase account or separate PostgreSQL server is required;
- the server binds to the local computer only;
- demo mode refuses production mode.

| Email                | Password        | Purpose                                  |
| -------------------- | --------------- | ---------------------------------------- |
| `jordan@example.com` | `demo-pass-123` | Main walkthrough and sample records      |
| `taylor@example.com` | `demo-pass-123` | Separate owner for access-control checks |

Demo sessions last four hours and are invalidated when the API restarts. Email signup and password reset are available only in Supabase mode.

To start with clean demo data, stop the servers and rename `.data` to a dated backup such as `.data-backup-2026-10-30`. Do not open the same PGlite directory from two server processes.

## Common commands

| Command              | Purpose                                      |
| -------------------- | -------------------------------------------- |
| `npm run dev`        | Run web and API development servers          |
| `npm run dev:api`    | Run only the API with TypeScript watch mode  |
| `npm run dev:web`    | Run only Vite                                |
| `npm run typecheck`  | Check API, web, and test TypeScript projects |
| `npm run lint`       | Run ESLint                                   |
| `npm test`           | Run domain and API integration tests         |
| `npm run test:api`   | Run only API integration tests               |
| `npm run test:e2e`   | Run built-app browser workflows              |
| `npm run build`      | Create the production web and API output     |
| `npm run start`      | Start the built Express application          |
| `npm run db:migrate` | Apply pending SQL migrations                 |
| `npm run db:seed`    | Create local demonstration data              |
| `npm run cleanup`    | Retry deletion and remove unreferenced files |
| `npm run check`      | Run typecheck, lint, tests, and build        |

`npm run start` uses existing files under `dist`. Rebuild after changing the source.

## Environment file

Copy `.env.example` to `.env` only when overriding defaults.

Windows Command Prompt:

```bat
copy .env.example .env
```

PowerShell:

```powershell
Copy-Item .env.example .env
```

macOS and Linux:

```bash
cp .env.example .env
```

| Variable                    | Meaning                                       |
| --------------------------- | --------------------------------------------- |
| `APP_MODE`                  | `demo` or `supabase`                          |
| `PORT`                      | Express port                                  |
| `APP_URL`                   | Public origin without a path                  |
| `DATA_DIR`                  | Demo database and photo directory             |
| `DATABASE_URL`              | PostgreSQL connection string                  |
| `DATABASE_SSL`              | Whether PostgreSQL TLS is required            |
| `SUPABASE_URL`              | Supabase project URL                          |
| `SUPABASE_ANON_KEY`         | Public browser key                            |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only storage key                       |
| `SUPABASE_STORAGE_BUCKET`   | Private photo bucket name                     |
| `CRON_SECRET`               | Bearer secret for scheduled cleanup on Vercel |

Never commit `.env`. It may contain database credentials and a service-role key. Only the Supabase URL and anonymous key are returned to the browser.

## Checking a production-style local build

By default, generated links point to the Vite origin. To test the built application entirely through Express, set `APP_URL` to port 3001 before building and starting.

PowerShell:

```powershell
$env:APP_URL='http://127.0.0.1:3001'
npm run build
npm run start
Remove-Item Env:APP_URL
```

Open <http://127.0.0.1:3001>. Directly refresh `/login`, `/stays`, a report route, and a shared route to verify the SPA fallback.

## Supabase mode

### Create the project and database connection

Create a Supabase project and obtain:

- the project URL;
- the anonymous public key;
- the service-role server key;
- a PostgreSQL direct or session-pooler connection string appropriate for the host.

Encode special characters in the database password for use in a URL.

Example `.env` values:

```dotenv
APP_MODE=supabase
PORT=3001
APP_URL=http://127.0.0.1:5173
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/postgres
DATABASE_SSL=true
SUPABASE_URL=https://PROJECT.supabase.co
SUPABASE_ANON_KEY=PUBLIC_KEY
SUPABASE_SERVICE_ROLE_KEY=SERVER_ONLY_KEY
SUPABASE_STORAGE_BUCKET=condition-photos
```

Apply the schema and start development servers:

```bash
npm run db:migrate
npm run dev
```

Application tables live in the `app` schema. Do not expose that schema through the Supabase Data API. Do not grant `anon` or `authenticated` direct table access; browser traffic goes through Express.

Do not disable TLS certificate verification to work around connection errors in production. Fix the connection endpoint or certificate chain instead.

### Configure email authentication

Enable email and password authentication and email confirmation. Register the application URL and allowed redirects.

Development redirects:

```text
http://127.0.0.1:5173/auth/callback
http://127.0.0.1:5173/reset-password
```

Use the same paths with the production HTTPS origin. Test signup confirmation and password reset with real messages before launch. Supabase mode does not create the Jordan and Taylor demo accounts.

### Configure private photo storage

Create a private bucket named `condition-photos`, or set a different name in `SUPABASE_STORAGE_BUCKET`.

Do not add policies that let anonymous or authenticated browser users read or write the bucket directly. The Express server uses the service role only after verifying record or shared-report access.

The server checks the bucket at startup and refuses a public bucket. Keep this bucket exclusive to the application because cleanup removes unreferenced WebP objects.

## Production deployment

For Vercel with Neon as the application database, use the [Vercel deployment guide](VERCEL.md). The instructions below apply to a persistent Node server.

Deploy to a host that supports Node.js 24. Express serves both `/api` and the compiled Vite output from one origin.

Required production values include:

```text
APP_MODE=supabase
NODE_ENV=production
APP_URL=https://your-service.example
DATABASE_URL=...
DATABASE_SSL=true
SUPABASE_URL=...
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
SUPABASE_STORAGE_BUCKET=condition-photos
```

Run:

```bash
npm ci
npm run db:migrate
npm run build
npm run start
```

The start command's working directory must contain `package.json` and `db/migrations`. A deployment that copies only `dist` must separately provide runtime dependencies and a migration strategy.

Use HTTPS and route external traffic to the Express port. Shared tokens appear in URL paths, so configure proxy and hosting logs to mask or omit `/shared/...` and `/api/shared/...` paths.

Before accepting real data, verify with two accounts:

- owner isolation;
- signup confirmation and password reset messages;
- photo upload and display;
- report completion and version history;
- print preview and generated PDF;
- shared report access and revocation;
- record deletion and cleanup retry.

## Cleanup and backups

Schedule `npm run cleanup` daily with the same environment variables as the application. The command retries pending file deletion and removes unreferenced photo files. It is safe to run repeatedly and preserves photos referenced by completed reports.

Back up PostgreSQL and the private photo bucket as one recovery set. Report JSON stores photo IDs and metadata, not image bytes. A database-only restore can therefore produce incomplete reports.

Test restoration in a separate environment before collecting real user data.

## Troubleshooting

| Symptom                            | Check                                                           |
| ---------------------------------- | --------------------------------------------------------------- |
| `npm ci` rejects the engine        | Confirm Node.js 24                                              |
| Web loads but API calls fail       | Check the API terminal and port 3001                            |
| Demo login disappears              | The API restarted or the four-hour session expired              |
| Shared link uses the wrong port    | Match `APP_URL` to the current public origin                    |
| Supabase database connection fails | Check URL, network access, password encoding, and TLS           |
| Photo storage fails                | Check service key, private bucket name, and bucket visibility   |
| Email link opens the wrong origin  | Check Supabase site URL and allowed redirects                   |
| Completion remains disabled        | Check unrecorded items, required notes, date, and failed photos |
| Deletion remains pending           | Restore storage access, then run cleanup again                  |
