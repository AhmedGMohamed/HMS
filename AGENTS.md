# HMS Agent Guide

Repository: Hospital Management System (HMS) — Electron client + Express/PostgreSQL server + React renderer.

## Quick Start

- `npm install`
- `.env` exists with values (hidden from the LLM for security purposes), with the variables listed in `.ENV-EXAMPLE` at the repo root (see [Environment](#environment)).
- Ensure PostgreSQL is running and accessible.

## Build & Run

- `npm run build` — Builds the React renderer, compiles Electron and the Express server, then copies Electron assets. Renderer output: `dist-electron/app/renderer`. Server output: `dist-electron/app`. Electron output: `dist-electron/electron` (`src/electron/tsconfig.json` sets `outDir: "../../dist-electron"`).
- `npm run dev:server` — Runs the Express API/server with nodemon + tsx from `src/app/index.ts`.
- `npm run dev:renderer` — Runs Vite on port 5173 and proxies `/api` to the Express server.
- `npm run dev:e` — Runs Electron via `electron .` (resolves through `package.json` `main`). Requires a build first.
- `npm run dev:te` — Builds, then runs Electron.
- `npm run dist` — Builds and packages the Electron client for Windows x64 (MSI) via `electron-builder`.
- `npm run test` — Runs the jasmine backend suite (test bootstrap migrations first, then jasmine). `NODE_ENV=test` is pinned automatically by the script (`cross-env`, for both the bootstrap and jasmine processes) so the `_TEST` pool is selected — no manual env setting needed.
- `npm run build:t` — Build + backend tests.
- `npm run build:renderer` — Vite build of the React renderer (→ `dist-electron/app/renderer`).
- `npm run build:app` — Compiles the Electron main process and the server (`tsc --project ./src/electron/tsconfig.json` → `dist-electron/electron`, chained with `tsc --project ./src/app/tsconfig.json` → `dist-electron/app`), then copies `src/app/migrations` → `dist-electron/app/migrations` (`node scripts/copy-migrations.js`, after the server tsc step).
- `npm run copyDist` — Copy Electron assets/views after compilation.
- `npm run format` — Prettier `--write "**/*.{ts,tsx}"`.
- `npm run check-i18n:renderer` — Exact duplicate alias of `check-i18n` (audits renderer translation keys).

## Environment

- `.ENV-EXAMPLE` is at the repo root.
- `.env` is loaded by `src/app/index.ts` via `path.join(__dirname, ".env")` → `src/app/.env` when run from source (`dev:server`), but from beside the compiled entry (`dist-electron/app/`) when built. Deployment must supply that file; nothing copies it.
- Electron main uses cwd-based `dotenv.config()` plus electron-store for `serverUrl`.
- Required variables: `NODE_ENV`, `JWT_SECRET`, `PORT`, `DB_USER`, `DB_HOST`, `DB_PASSWORD` (+ `_TEST` counterparts). `DB_NAME` defaults to `"HMS"` and `DB_PORT` defaults to `5432` (present in `.ENV-EXAMPLE` but defaulted).
- `.ENV-EXAMPLE` also contains a `DEV` token that is unused as a server env var.
- The server auto-creates the database if it does not exist (empty), then **applies all pending migrations at boot, fail-fast** (via `scripts/db-migrate.js up`; a non-zero migration exit aborts boot before listen). The 52 migrations (latest `20261219143932-scope-staff-assignment-episodes`) are the single source of truth for schema + baseline seeds. `npm run migrate*` remain manual controls/preflight (dev scripts, `NODE_ENV=development` → `_TEST` vars; `migrate:prod*` → production `DB_*` vars) — `migrate:prod` is still the explicit prod path, but the first boot of a new build also applies pending migrations automatically (idempotent).
- Dev migrate scripts target the `_TEST` database (same mapping as the server pools: `NODE_ENV` of `test`/`dev`/`development` selects the `_TEST` vars). Running them against production requires the `migrate:prod` variants explicitly.
- `UPLOADS_DIR` (optional): logo upload dir, default `<cwd>/uploads` (`src/app/utils/uploads.ts`), must NOT point inside `dist-electron/`; auto-created at boot (non-fatal on failure); DB stores only the file name.

## Architecture

- **Server entry:** `src/app/index.ts` — thin bootstrapper only: env load, prod DB creation if missing, boot migrations (`db-migrate up`, fail-fast), `createApp()`, explicit cron `.start()`, `listen`. Express assembly (middleware, dual health routes, API mounting, JSON 404 for unknown `/api/*` paths, SPA fallback) lives in `src/app/app.ts` (`createApp()`).
- **Electron entry:** `src/electron/main.ts` — loads `config.html` or the configured remote `serverUrl`. The MSI does not bundle the Express server.
- **Renderer:** React 19 + Vite 8 + Tailwind v4 + shadcn/Radix under `src/renderer/`. Entry: `src/renderer/src/main.tsx`; routes: `src/renderer/src/App.tsx`.
- **API routes:** `src/app/routes/api.routes.ts` mounts all `/api/*` sub-routers.
- **SPA serving:** `src/app/app.ts` (`createApp()`; `index.ts` only calls `createApp()`) serves `dist-electron/app/renderer` with an Express 5 catch-all. Unknown `/api/*` paths return JSON 404 before the SPA fallback.
- **Database:** `src/app/models/database/connection.ts` uses a `pg` Pool, with separate env vars for test vs default environments. `NODE_ENV` of `test`, `dev`, **or** `development` selects the `_TEST` credentials pool; anything else uses the default pool. The bootstrap pool used for DB creation always uses non-`_TEST` credentials.
- **Transactions:** Use the `withTransaction` helper from `src/app/models/database/connection.ts` (dedicated client) — never emulate transactions with `query("BEGIN")` on the pooled `query()` (leaks transaction state across pool clients).
- **Cron:** importing `EmployeePaymentCron` or calling `createApp()` starts NO cron timers; the server starts jobs explicitly via `.start()` in `index.ts` (supertest-safe by design).
- **Backend models:** `src/app/models`.
- **Schema/Seeds:** The 52 db-migrate migrations in `src/app/migrations/` (latest: `20261219143932-scope-staff-assignment-episodes`, scoping doctor/nurse assignments to admission episodes with `assigned_at`/`unassigned_at` in `DoctorPatientHistory`/`NursePatientHistory`; the previous `20261215191152-create-facility-settings` added `FacilitySettings` + `PdfReportSettings`) are the **single source of truth** for schema and baseline seeds — a fresh database is created empty and then fully migrated+seeded at boot; an existing database applies whatever is pending. `src/app/utils/setUpDatabase.ts` only creates the empty database when missing (no DDL; `initDB`/`ensureAdminSchema` were deleted when boot switched to db-migrate). `src/app/tests/helpers/db.helper.ts` seeds fixtures after `test:bootstrap` has created (when missing) and migrated the test DB. Migration layout: `--sql-file` pairs (`<ts>-<name>.js` CJS loader per pair, `sqls/<ts>-<name>-up.sql`/`-down.sql`, `{"type":"commonjs"}` marker package.json in both `src/app/migrations/` and `src/app/migrations/sqls/`) created via `npm run migrate:create -- <name> --sql-file`; NEVER hand-edit or rename the CJS loaders; edit only the `.sql` pair.
- **Migrations config:** Root `database.json` is the db-migrate config (`{"ENV":...}` interpolation; the `"default"` env is a pointer to `"dev"` — do not pass `--env default`).
- **Migrations runner:** `scripts/db-migrate.js` wraps the CLI (ESM; dotenv loads `src/app/.env` with root `.env` fallback, shell env wins; fail-fast validation of required `DB_*`/`DB_*_TEST` vars + integer port check before spawning; `NODE_ENV` `test`/`dev`/`development` → `--env test`, otherwise `--env dev`). It uses `src/app/migrations` and falls back to `dist-electron/app/migrations` (copied by `build:app` via `scripts/copy-migrations.js`) when the src dir is absent. Deployment assumption: repo-root-shaped bundle (`scripts/`, `database.json`, `node_modules` at root beside `dist-electron/`) — the copy step ships the migrations payload only.
- **Migrations are destructive downward:** `migrate:down`/`migrate:reset` are DESTRUCTIVE (down migrations DROP without CASCADE, seed down deletes rows) — prefer `migrate:status` first.

## Linting & Type Checking

- `npm run lint` — ESLint via `eslint.config.js`; lints `**/*.ts` and `**/*.tsx`, ignores build output.
- Custom ESLint rule `hms-snake/no-snake-case` — warns on snake_case JSX attributes under `src/renderer`. Server/DB snake_case fields must be mapped to camelCase (e.g., via `src/renderer/src/lib/api.ts`) before reaching JSX.
- `npm run typecheck` — Runs the renderer and server TypeScript configs separately.
- Do **not** run root `tsc --noEmit`; the root config is solution-style and its references have `noEmit: true`.
- Target commands:
  - `npx tsc -p src/renderer/tsconfig.json --noEmit`
  - `npx tsc -p src/app/tsconfig.json --noEmit`

## TypeScript Config

- Root `tsconfig.json` is a solution-style config referencing `tsconfig.app.json` and `tsconfig.node.json`.
- **Electron compile:** `src/electron/tsconfig.json` — outputs to `dist-electron/electron` (`outDir: "../../dist-electron"`), targets ES2020, module NodeNext, strict disabled.
- **Server compile:** `src/app/tsconfig.json` — outputs to `dist-electron/app`, strict disabled, includes server tests.
- **Renderer type-check:** `src/renderer/tsconfig.json` — `strict` + `noUnusedLocals`, but **no** `noEmit`; no-emit comes from the `--noEmit` flag in the `typecheck` script and from `tsconfig.app.json`/`tsconfig.node.json`.
- **App alias config:** `tsconfig.app.json` — paths `@/*` → `src/renderer/src/*`, includes the renderer source tree.

## Renderer Conventions

- `src/renderer/src/locales/<ns>.<lang>.json` — one file per (namespace, locale).
- **Baked on boot** (static-imported in `i18n.ts`): `common`, `sidebar`, `navigation`, `topbar`, `breadcrumbs`, `breadcrumb`, `userMenu`, `errors`, `auth`, `success`.
- **Lazy per-page:** `login`, `dashboard`, `patients`, `pharmacy`, `services`, `vault`, `reports`, `insurance`, `users`, `roles`, `employees`, `clocking`, `medicalSupplies`, `priceLists`, `facility`. Pages opt in via `lazyLoadWithNamespace(callbackFn, namespace)`.
- Client route permissions live in `src/renderer/src/lib/routes.ts`; sidebar navigation and filtering live in `src/renderer/src/lib/navigation.ts`.
- Page access is guarded client-side by three layers: `PrivateRoute` (wraps everything authenticated), `PermissionRoute` (permission-scoped), `AdminRoute` (admin-only), plus a dev-only route via `DevOnly`; API authorization remains server-side.
- `src/renderer/src/components/common/DataTable.tsx` — the caller owns data flow (controlled `sort`/`onSortToggle` props; pagination via `DataTablePagination`). DataTable owns presentation, accessibility, expansion rendering, row motion, and the sort/pagination UI slots. Reuse it rather than rebuilding tables.
- See `design.md` for visual, accessibility, and motion rules.

## Important Quirks

- **Electron output layout is unified under `dist-electron/electron`:** `src/electron/tsconfig.json` compiles the Electron main process there (`outDir: "../../dist-electron"`), `copyDist` copies its assets/views there, `package.json` `"main"` points at `./dist-electron/electron/main.js` (so `dev:e`/`electron .` resolves after a build), and `electron-builder.json` packs `dist-electron/**` (excluding the `dist-electron/app` server tree) into `app.asar` (asar is not disabled), with its icon at `./src/electron/assets/desktopIcon.png` (a source asset referenced directly, so packaging does not depend on a prior build for the icon).
- **Electron runtime path resolution (`src/electron/utils/getPaths.ts`):** `getPaths.ts` exposes only `getPreloadPath`/`getViewPath`. In dev, `app.getAppPath()` is the repo root, so both resolve under `dist-electron/electron/…`. When packaged, `app.getAppPath()` is `…/resources/app.asar`, so the `".."` segment lands in `resources/` and both resolve to the `extraResources` copies under `resources/dist-electron/electron/…`. Assets have **no runtime resolver**: they land at `dist-electron/electron/assets` in dev (`copyDist` output) and `resources/src/electron/assets` when packaged (via `extraResources`), but nothing currently reads them via a resolver.
- **`extraResources` coverage is selective:** `electron-builder.json` copies only `dist-electron/electron/preload.cjs`, `dist-electron/electron/views/**/*`, and `src/electron/assets/**/*` into `resources/` — the rest of `dist-electron/electron/**` (e.g. `main.js`, `utils/`) exists only inside `app.asar` (`utils/` ships there for `require()` from `main.js`; it was dropped from `extraResources` as a redundant duplicate copy). **Warning:** files inside `app.asar` are NOT reachable via the `".."`-based packaged resolution in `getPaths.ts`; any new runtime-resolved file under `dist-electron/electron` must be added to `extraResources` or packaged loading breaks.
- Build scripts are sequential. Do not reintroduce parallel `&` steps; `copyDist` must run after compilation.
- `copyDist` only copies Electron assets/views. The renderer is built directly into `dist-electron/app/renderer` by Vite.
- The Express server serves the SPA; Electron loads the remote server URL. There is no legacy HTML page surface.
- Express 5 does not accept `app.get("*")`; the SPA fallback uses `app.get("/{*splat}")`.
- `npm run check-i18n` audits only the React renderer split files. The legacy checker and `src/app/views` were removed in Phase 8.
- `check-i18n` (and its `check-i18n:renderer` alias) exits 0 by default — missing/unused keys are reported but only `--strict` makes it fail.
- Vite dev proxy (`src/renderer/vite.config.ts`) loads env from `../env` relative to the renderer (i.e. `src/env`, which may not exist) — proxy target is `http://localhost:${PORT || 3000}`; it does **not** read `src/app/.env`.
- Health endpoints are dual: `/health` and `/api/health` — Electron probes `/api/health`.
- Backend jasmine tests compile to `dist-electron/app/tests`. Jasmine config (`spec/support/jasmine.json`) sets `spec_dir: "/dist-electron/app/tests"` (leading-slash literal) — jasmine reads compiled specs from there.

## Commands Reference

| Command | Purpose |
|---------|---------|
| `npm run build` | Build renderer + Electron + server + copy assets |
| `npm run build:t` | Build + backend tests |
| `npm run build:renderer` | Vite build of React renderer (→ `dist-electron/app/renderer`) |
| `npm run build:app` | Compile Electron main process (→ `dist-electron/electron`) and server (→ `dist-electron/app`), then copy `src/app/migrations` → `dist-electron/app/migrations` |
| `npm run copyDist` | Copy Electron assets/views after compilation |
| `npm run format` | Prettier `--write "**/*.{ts,tsx}"` |
| `npm run dev:server` | Run Express server with nodemon |
| `npm run dev:renderer` | Run Vite renderer dev server |
| `npm run dev:e` | Run Electron (requires build) |
| `npm run dev:te` | Build then run Electron |
| `npm run dist` | Build + package Windows MSI |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Type-check renderer and server |
| `npm run test` | Run jasmine backend suite (`NODE_ENV=test` pinned automatically via `cross-env` for both bootstrap and jasmine — no manual env needed) |
| `npm run test:bootstrap` | Create the test DB when missing (`TEMPLATE template0`); apply pending migrations (up-only; refuse-guarded on `DB_NAME_TEST` naming); chained automatically before jasmine by `npm test` |
| `npm run test:renderer` | Run renderer Vitest suite |
| `npm run check-i18n` | Check renderer translation keys |
| `npm run check-i18n:renderer` | Exact duplicate alias of `check-i18n` |
| `npm run migrate` | Apply pending migrations — dev/TEST DB (pinned `NODE_ENV=development` → `_TEST` vars, `--env test`) |
| `npm run migrate:down` | Revert one migration, destructive — dev/TEST DB (pinned `NODE_ENV=development` → `_TEST` vars) |
| `npm run migrate:reset` | Revert all migrations, destructive — dev/TEST DB (pinned `NODE_ENV=development` → `_TEST` vars) |
| `npm run migrate:status` | List pending/applied migrations — dev/TEST DB (pinned `NODE_ENV=development` → `_TEST` vars) |
| `npm run migrate:create` | Scaffold a new `--sql-file` migration pair (no DB connection) |
| `npm run migrate:prod` | Apply pending migrations — production DB (pinned `NODE_ENV=production` → `DB_*` vars, `--env dev`) |
| `npm run migrate:prod:down` | Revert one migration, destructive — production DB (pinned `NODE_ENV=production` → `DB_*` vars) |
| `npm run migrate:prod:reset` | Revert all migrations, destructive — production DB (pinned `NODE_ENV=production` → `DB_*` vars) |
| `npm run migrate:prod:status` | List pending/applied migrations — production DB (pinned `NODE_ENV=production` → `DB_*` vars) |
