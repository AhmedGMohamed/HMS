<p align="center">
  <img src="docs/images/banner.png" alt="HealthCore HMS — Hospital Management System" width="380"/>
</p>

<h1 align="center">HealthCore — Hospital Management System (HMS)</h1>

<p align="center">
  A full-stack, bilingual hospital management platform: Electron desktop client, Express 5 API server, and a PostgreSQL data layer.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-0.5.2-blue?style=flat-square" alt="Version 0.5.2"/>
  <img src="https://img.shields.io/badge/Electron-42-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 42"/>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19"/>
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.7"/>
  <img src="https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white" alt="Express 5"/>
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL"/>
  <img src="https://img.shields.io/badge/License-Proprietary-red?style=flat-square" alt="Proprietary License"/>
</p>

---

## Table of Contents

- [Overview](#overview)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Data Flow](#data-flow)
- [Feature Matrix](#feature-matrix)
- [Screenshots](#screenshots)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation & Environment](#installation--environment)
  - [First Run & Database Bootstrap](#first-run--database-bootstrap)
- [Development Workflow](#development-workflow)
  - [Migrations](#migrations)
- [Production Build & Packaging](#production-build--packaging)
- [Desktop Client Configuration](#desktop-client-configuration)
- [Testing & Quality](#testing--quality)
- [Security Model](#security-model)
- [Internationalization & RTL](#internationalization--rtl)
- [Project Structure](#project-structure)
- [Additional Documentation](#additional-documentation)
- [License](#license)

---

## Overview

**HealthCore HMS** is a production-oriented hospital management system built as a **client/server desktop application**:

- **Desktop client** — an Electron 42 shell that renders a React 19 SPA and connects to a centrally hosted API server.
- **API server** — an Express 5 / TypeScript backend that owns authentication, role-based authorization, business logic, scheduled jobs, and static hosting of the renderer build.
- **Data layer** — PostgreSQL. At server boot the server creates the database if it is missing (empty), then applies all pending db-migrate migrations — fail-fast, before listening. The 51 migrations (latest: `20261215191152-create-facility-settings`) under `src/app/migrations/` are the **single source of truth** for schema and baseline seeds (see [Migrations](#migrations)); `npm run migrate` / `npm run migrate:prod` remain available as manual controls.

The system covers the daily operating loop of a clinic or hospital: patient registration and admissions, service catalog and price lists, pharmacy and medical-supply inventory, insurance billing and ledgers, cash-vault reconciliation, employee and doctor management, shift clocking, automated payroll, financial reporting, and full audit logging — all available in **English and Arabic with first-class RTL support**.

### Key highlights

- **Role-routed dashboards** — administrators see KPI tiles, revenue charts, and recent activity; every other role sees a grid of only the modules they are permitted to use.
- **Granular RBAC** — 20 seeded permissions, custom roles, two privileged system roles (`Admin`, `System`), and defense-in-depth route guards on the client with authoritative checks on the server.
- **Bilingual by design** — 25 translation namespaces per language, lazy-loaded per page, with a global RTL synchronizer and Arabic-capable PDF output.
- **Client-side PDF reporting** — themed, Arabic-ready PDFs via `@digicole/pdfmake-rtl`, with charts rendered as snapshot bitmaps through `html-to-image`; every report also ships a CSV alternative.
- **Automated operations** — scheduled jobs for patient service renewals, drug and supply administration due-checks, employee payments/deductions, and daily staff assignments.
- **Auditable by default** — an `auditLogger` middleware records every mutating request to the `AuditLog` table.

---

## Tech Stack

| Layer | Technology | Notes |
|---|---|---|
| Desktop shell | **Electron 42** | Config window, remote `serverUrl` loading, IPC-based setup, health-probe before saving |
| UI framework | **React 19** + **React Router 7** | Lazy-loaded route modules, permission-guarded routes |
| Build tool | **Vite 8** | Renderer build, dev server on `:5173` with `/api` proxy |
| Language | **TypeScript 5.7** | Strict renderer config; server/electron configs compiled via `tsc` |
| Styling | **Tailwind CSS v4** (`@tailwindcss/vite`) | Token-driven healthcare palette, light / dark / true-dark parity |
| Components | **Radix UI** + **Base UI** + shadcn-style primitives | ~55 reusable primitives under `components/ui/` |
| Forms & validation | **react-hook-form** + **Zod** | Multi-step wizards, schema-based validation |
| State | **Zustand** | `authStore`, `uiStore`, `breadcrumbStore`, `facilityStore` |
| Charts | **Recharts 3** | Dashboard KPIs, revenue/donut charts, report tabs |
| i18n | **i18next** + **react-i18next** | `en` + `ar`, 25 namespaces, language detection & persistence |
| Toasts | **Sonner** | Themed notifications |
| PDF | **pdfmake** + **@digicole/pdfmake-rtl** + **html-to-image** | Client-side generation with RTL text and chart snapshots |
| Icons | **lucide-react** | Consistent icon set |
| Backend | **Express 5** + **TypeScript** + **multer** | 26 mounted sub-routers under `/api`; separated drug / medical-supply warehouse inventory + shipments endpoints (see [Feature Matrix](#feature-matrix)) |
| Auth | **jsonwebtoken** + **bcryptjs** + **cookie-parser** | 1-day JWT, `auth` cookie, per-request live re-verification |
| Database | **PostgreSQL** + **node-postgres (`pg`)**, **db-migrate** / **db-migrate-pg** | Pool-based access, separate prod/test connection settings; explicit migrations for existing databases (see [Migrations](#migrations)) |
| Scheduled jobs | **cron 4** | Patient renewals, administration checks, payroll, staff assignments |
| Testing | **Jasmine** (backend) + **Vitest** (renderer) | 84 backend spec files, 17 renderer specs |
| Tooling | ESLint 9, Prettier, nodemon, tsx, electron-builder | Lint, format, dev loops, MSI/DMG/AppImage packaging |

---

## Architecture

<p align="center">
  <img src="docs/images/architecture.svg" alt="HMS system architecture: Electron client, Express API server, PostgreSQL" width="100%"/>
</p>

**Three-tier design:**

1. **Client tier** — the Electron main process shows a configuration window on first launch, validates the server URL with a `/api/health` probe, and then loads the configured remote `serverUrl`. The renderer is the built React SPA (`dist-electron/app/renderer`).
2. **Application tier** — Express 5 exposes 26 `/api/*` route groups (auth, patients, bills, pharmacy, supplies, services, price lists, insurance, vault, employees, doctors, clocking, reports, users, roles, permissions, audit logs, warehouses, dashboard, facility). Cookie parsing and JWT verification run per-router; every mutating endpoint is wrapped by the audit middleware. The same server hosts the compiled SPA, returns JSON 404s for unknown `/api/*` paths, and exposes `GET /health` / `GET /api/health`.
3. **Data tier** — PostgreSQL accessed through a `pg` pool. At boot the server creates the database if missing (empty; `setUpDatabase.ts` applies no DDL), then applies **all pending migrations** under `src/app/migrations/` via the `scripts/db-migrate.js` wrapper — fail-fast before listen. The migrations are the single source of truth: they create the full schema (15 enum types, 41 tables — including `FacilitySettings` and `PdfReportSettings` — 51 indexes, 6 operational SQL views and helper functions) and seed permissions, roles, accounts, a default price list, and a default warehouse — identically for fresh and existing databases. `npm run migrate` (`NODE_ENV=development` → `*_TEST`) and `npm run migrate:prod` (`production` → `DB_*`) remain as manual controls/preflight (see [Migrations](#migrations)).

- **Facility API (`/api/facility`)** — 7 endpoints: `GET`/`PUT /settings`, `POST`/`DELETE`/`GET /logo`, `GET /pdf-settings`, `PUT /pdf-settings/:report_type` — all require authentication; writes require `manage_settings` and are audit-logged; `GET /logo` serves the binary with `ETag`/304 (intentionally not audit-logged) and `logo_path` is never exposed; `GET /pdf-settings` returns server-resolved header/footer configs (type override → default → legacy).

> The MSI installer ships **only the client**. The API server and database run on the configured host, which is also what enables centralized multi-workstation deployments.

---

## Data Flow

<p align="center">
  <img src="docs/images/data-flow.svg" alt="Authenticated request lifecycle, audit trail, and client-side PDF generation" width="100%"/>
</p>

**Lifecycle of an authenticated request**

1. A user acts in the React renderer; forms validate locally with Zod and state is held in Zustand stores.
2. The renderer calls `/api/*` with `fetch`; the `auth` cookie travels with the request.
3. Express parses the cookie, then `verifyToken` re-reads the user's **live database state** on every request — deactivated or renamed accounts fail fast (401), which ends the client session.
4. Authorization helpers (`checkPermission`, `checkAnyPermission`, `checkPermissions`, `checkRole`, `adminOnly`, `checkSelfOrAdmin`) gate the handler. The privileged `Admin` and `System` roles bypass permission checks.
5. Controllers apply validation, business rules, and transactions; the model layer executes SQL through the `pg` pool.
6. Responses return as JSON; Zustand stores update and the UI reacts (DataTable, charts, Sonner toasts).

**Cross-cutting pipelines**

- **Audit trail** — every mutating request flows through `auditLogger` into the `AuditLog` table (user, action, target), alongside login events and `last_login` timestamps.
- **Report generation** — reports are generated **client-side**: report data and Recharts SVGs are captured with `html-to-image`, then composed into themed, Arabic-ready PDFs with `@digicole/pdfmake-rtl`; CSV exports are available for the same datasets.
- **Scheduled server jobs** — patient service auto-renewal, drug and medical-supply administration due-checks, employee payment/deduction processing, and daily staff assignments run on recurring cron schedules configured at server boot.

---

## Feature Matrix

### Authentication & Access Control

- Credential login with bcrypt verification; deactivated accounts rejected with `ACCOUNT_DEACTIVATED`.
- JWT session with **1-day expiry**, issued as an `auth` cookie (token also echoed in the login response for API clients).
- `GET /api/auth/verify` session re-validation on app load and per protected request.
- **20 granular permissions**: `view_dashboard`, `manage_patients`, `view_patients`, `manage_billing`, `manage_services`, `manage_prices`, `manage_pharmacy`, `manage_supplies`, `manage_shipments`, `manage_insurance`, `manage_employees`, `manage_clocking`, `manage_payments`, `manage_vault`, `view_vault`, `manage_reports`, `view_reports`, `manage_users`, `manage_settings`, `view_only`.
- Custom roles with a visual permission grid; `Admin` and `System` are privileged and protected server-side.
- Admin-only user management (create / edit / delete, role filtering) and role management.
- Client route guards: `PrivateRoute`, `PermissionRoute` (per-route permission map in `lib/routes.ts`), and `AdminRoute`; the sidebar is filtered per user.
- Full audit logging of mutating operations; login events and `last_login` tracking.

### Dashboard

- **Role-routed experience**: admins get 5 KPI tiles, a revenue line chart, a distribution donut, and recent activity; other users get a feature grid limited to their permitted modules.
- Server endpoints: `GET /api/dashboard/admin-statistics`, `/user-statistics`, `/chart-data`.
- **"Today" KPI windows** — the today revenue/profit/insurance-payment windows use SQL `CURRENT_DATE` bounds (local calendar day in the DB session timezone — Africa/Cairo), not UTC-shifted client/server dates.

### Facility Customization & Branding

- **Facility identity** — bilingual name (EN/AR), phone, address, and tax ID, plus a single logo (PNG/JPG only, magic-byte validated, 5 MB cap), editable at `/admin/facility-settings`.
- **PDF branding** — per-report-type header/footer customization: a shared `default` config plus 11 report overrides, left/center/right footer zones, and a live preview.
- **Branding presentation** — when configured, the sidebar and window title show the facility identity with a small "Powered by HealthCore+" credit, and PDFs keep the credit line; the login page is unchanged, and unconfigured facilities keep the exact legacy UI/PDF presentation.
- **Access** — no new permission: reuses `manage_settings` (`Admin`/`System` bypass as usual).

### Patients

- Multi-step patient **registration wizard**.
- **All Patients** list with search and server-driven paging.
- **Staff Status** tab: currently clocked-in doctors and nurses with their active patient assignments, polled every 30 seconds.
- **Patient detail** view with tabs:
  - *Profile* — demographics and contact data.
  - *Assigned* — active services, dispensed drugs, and medical supplies.
  - *Billing* — live bill totals with selective **discount and VAT scopes**, and a printable bill PDF.
  - *Admissions* — admission history and current admission state.
- Admissions workflow with per-patient doctor/nurse assignment history.
- Automated service renewal processing plus recurring drug/supply administration due-checks.

### Pharmacy (Drugs)

- Drug catalog with cards, stock levels, and pricing.
- Shipments and warehouses management (shared with supplies).
- Separated warehouse inventory/shipments endpoint for drugs: `GET /api/warehouse/:id/inventory/drugs` and `GET /api/warehouse/:id/shipments/drugs` (both `manage_pharmacy`-gated).
- Sell / dispense transactions with filtered search and suggestions.
- Usage tracking tied to shipments, with pending-usage monitoring.
- **Low-stock** and **near-expiry** monitoring endpoints and KPI strip.

### Medical Supplies

- Supplies inventory catalog with search.
- Shipments, warehouses, and dispense-to-patient flows.
- Separated warehouse inventory/shipments endpoint for medical supplies: `GET /api/warehouse/:id/inventory/medical-supplies` and `GET /api/warehouse/:id/shipments/medical-supplies` (both `manage_pharmacy`-gated). Drug and medical-supply result sets are always kept separate — the four routes above never mix domains.
- Warehouse stats additionally include the additive `total_medical_supply_shipments` count (existing drug metrics unchanged).

> ⚠️ **Renderer note:** the renderer does **not yet surface** the new `total_medical_supply_shipments` field or the four separated warehouse endpoints — they are API-only for now (UI adoption is a follow-up).

### Services & Price Lists

- Service catalog CRUD with per-price-list pricing matrix, prepayment flags, and a drug picker for service components.
- Price lists: card-grid management, CRUD, default-list invariant enforcement, and a transactional bulk **Add Prices** flow.
- Doctor-specific service pricing.

### Insurance

- Insurance company CRUD with a deep-linkable detail view (`/insurance/:companyId`).
- Per-company patient coverage listing.
- Payment ledger: record payments, delete entries, clear balances.
- Company-wide and per-patient reports with **PDF and CSV** export.

### Vault (Cash Management)

- KPI summary strip with accordion revenue breakdowns: patient services, drugs, supplies, and payments.
- Date-range report dialog with PDF export.
- Manual payment recording gated by the `manage_vault` permission.

### Employees & HR

- Merged **Employees / Doctors** workspace with tabs; legacy `/doctors` deep links redirect into the doctor tab.
- Doctor records with service-price management.
- Employee payments: list, detail, create, mark-paid, and void flows.
- **Clocking**: clock-in/out actions, active clock-in board with quick clock-out, filtered history, and KPI strip.
- Automated payroll jobs: daily payments/deductions, hourly per-patient dismissal payments, and daily staff assignments.

### Reports

Six report tabs, each with URL-driven filters and per-tab session caching:

1. **Patients** — list and detail reports with PDF export.
2. **Doctors** — performance and assignment reporting with charts and PDF.
3. **Nurses** — assignment reporting with PDF.
4. **Statistics** — multi-chart analytics (bar, line, composed, dual-axis) with PDF.
5. **Employee Payments (Payroll)** — period summaries with charts and PDF.
6. **Clock-ins** — attendance reporting with charts and PDF.

All exports require the appropriate permission (`manage_reports`) and are generated client-side, including chart snapshots in the PDF.

### Platform & UX

- **Command palette** (cmdk) with keyboard navigation for fast module switching.
- **Four theme modes**: light, dark, **true-dark**, and system — with a keyboard toggle.
- **Accessible DataTable**: sorting, pagination, row expansion, keyboard support, and row motion.
- Standardized `PageHeader`, `ConfirmDialog`, `EmptyState`, and `StatCard` components.
- Sonner toast notifications and a logout confirmation flow.
- Breadcrumb navigation, sidebar collapse persistence, and a polished 404 experience.
- Dev-only component gallery at `/__dev/components` (automatically disabled in production).

---

## Screenshots

Captures from the running application — shown in the Arabic RTL interface unless noted. Click any image to view it full-size.

### Authentication & Dashboard

| | |
|---|---|
| ![Login — Arabic RTL](docs/screenshots/login.png)<br><sub><b>Login</b> — Arabic RTL, with language switcher</sub> | ![Admin Dashboard](docs/screenshots/dashboard-admin.png)<br><sub><b>Admin Dashboard</b> — KPI tiles, revenue & profit chart, revenue distribution donut, recent activity</sub> |

### Patients & Pharmacy

| | |
|---|---|
| ![Patients](docs/screenshots/patients-list.png)<br><sub><b>Patients</b> — searchable, paginated DataTable</sub> | ![Patient Billing](docs/screenshots/patient-billing.png)<br><sub><b>Patient Detail — Billing</b> — charges with discount/VAT scopes and printable bill</sub> |
| ![Pharmacy](docs/screenshots/pharmacy.png)<br><sub><b>Pharmacy</b> — drug cards and low-stock / near-expiry monitoring</sub> | ![Command Palette](docs/screenshots/command-palette.png)<br><sub><b>Command Palette</b> — keyboard-first navigation (Ctrl/Cmd-K)</sub> |

### Reports & Theming

| | |
|---|---|
| ![Reports — Statistics](docs/screenshots/reports-statistics.png)<br><sub><b>Reports — Statistics</b> — chart-driven analytics with PDF/CSV export</sub> | ![Reports — Statistics (2)](docs/screenshots/reports-statistics-2.png)<br><sub><b>Reports — Statistics</b> — additional chart views</sub> |
| ![Reports — Statistics (3)](docs/screenshots/reports-statistics-3.png)<br><sub><b>Reports — Statistics</b> — further report breakdowns</sub> | ![True-dark theme — Arabic RTL patient detail](docs/screenshots/dark-rtl.png)<br><sub><b>True-Dark + Arabic RTL</b> — patient detail in the true-dark theme</sub> |

> The Electron first-launch server-configuration window (`electron-config.png`) is the one planned capture not yet added — see the [capture guide](docs/screenshots/README.md) for the full checklist.

---

## Getting Started

### Prerequisites

| Requirement | Details |
|---|---|
| **Node.js 20 LTS or newer** | Required by Vite 8 and the TypeScript toolchain |
| **npm** | Ships with Node.js |
| **PostgreSQL server** | Reachable from the API server host; a fresh database is created on first boot, while existing databases are upgraded explicitly via migrations (`npm run migrate` / `migrate:prod` — see [Migrations](#migrations)) |
| **Windows** (optional) | Only needed to build the MSI installer; Linux/macOS can run the dev workflow |

### Installation & Environment

1. **Clone and install dependencies**

   ```bash
   git clone <repository-url> HealthCore-HMS
   cd HealthCore-HMS
   npm install
   ```

2. **Create the server environment file**

   The API server loads `src/app/.env`. Copy the values from `.ENV-EXAMPLE` and fill them in:

   | Variable | Purpose |
   |---|---|
   | `NODE_ENV` | Runtime mode; `test` / `dev` / `development` select the `*_TEST` database block (`DB_*_TEST`), anything else (e.g. `production`) selects `DB_*` |
   | `DEV` | Development flag used by the server |
   | `JWT_SECRET` | Signing secret for session tokens — use a long random value |
   | `PORT` | Port the Express server listens on |
   | `DB_USER` / `DB_PASSWORD` | PostgreSQL credentials |
   | `DB_HOST` / `DB_PORT` | PostgreSQL host and port |
   | `DB_NAME` | Application database name (auto-created if missing) |
   | `DB_USER_TEST` / `DB_PASSWORD_TEST` | Test-database credentials (used by Jasmine) |
   | `DB_HOST_TEST` / `DB_PORT_TEST` | Test-database host and port |
   | `DB_NAME_TEST` | Test database name (auto-created from `template0` by the test bootstrap when missing, under the naming guard; then migrated — see [Testing & Quality](#testing--quality)) |
   | `UPLOADS_DIR` (optional) | Directory for the facility logo upload; defaults to `<cwd>/uploads`. Use an absolute path outside `dist-electron/` for service deployments, and back it up with the database — the DB stores only the file name |

   The test scripts (`scripts/test-bootstrap.js`, `scripts/db-migrate.js`) load `src/app/.env`, falling back to the repo-root `.env`; shell variables win over file values. The test bootstrap **hard-refuses** to run unless `DB_NAME_TEST` matches `hms_test` / `*_test` / `*_scratch` or contains `scratch` — a production-named database can never be targeted by the test workflow. When the named database does not exist yet, the bootstrap creates it (`TEMPLATE template0`) before migrating — no manual `CREATE DATABASE` step.

   > ⚠️ **The dev migration scripts target the TEST database.** Because `test` / `dev` / `development` select the `*_TEST` block, the pinned dev scripts (`npm run migrate`, `migrate:down`, `migrate:reset`, `migrate:status`) run against `DB_NAME_TEST`, while the `migrate:prod*` scripts run against the production database (`DB_*`). See [Migrations](#migrations).

### First Run & Database Bootstrap

**Server boot applies migrations.** On startup the server creates the database if it is missing (empty — `setUpDatabase.ts` contains no DDL), then applies **all pending migrations** via `scripts/db-migrate.js up` — fail-fast: a non-zero migration exit aborts boot before the server listens. The 51 migrations are the single source of truth for schema and baseline seeds, for fresh and existing databases alike. The explicit commands remain available as manual controls/preflight: `npm run migrate` for the test database (`DB_NAME_TEST`, the database used under `NODE_ENV=development`) or `npm run migrate:prod` for production (see [Migrations](#migrations)).

For a fresh database, start the API server:

```bash
npm run dev:server
```

On startup the server will:

1. **Create the database** if it does not exist (empty).
2. **Apply all pending migrations** (fail-fast): 15 enum types, 41 tables, 51 indexes, 6 operational SQL views (`CurrentAdmissions`, `ServiceRenewalsDue`, `DrugAdministrationsDue`, `DrugReplenishmentNeeded`, `MedicalSupplyAdministrationsDue`, `MedicalSupplyReplenishmentNeeded`), and helper functions. The database timezone is set to `Africa/Cairo`.
3. **Seed baseline data** (via the seed migration):
   - 20 permissions (listed in [Security Model](#security-model))
   - `Admin` and `System` role definitions
   - `admin` and `system` user accounts (bcrypt-hashed — the initial credentials are defined in the seed migration SQL)
   - The `Default` price list and `Default` warehouse
4. Start the scheduled cron jobs and begin listening on `PORT`.

> **Existing database?** Boot applies any pending migrations automatically (idempotent) before listening — a fresh and an existing database converge to the same schema. Recommended preflight before the first production boot of a new build: take a DB snapshot and run the read-only `npm run migrate:prod:status`.

Verify the server is healthy:

```bash
curl http://localhost:<PORT>/api/health
# → { "status": "ok", "timestamp": ..., "service": "HMS API", "version": ... }
```

---

## Development Workflow

The project uses three cooperating processes. Run them in separate terminals:

| Command | What it does |
|---|---|
| `npm run dev:server` | Express API with `nodemon` + `tsx` (auto-restart), loading `src/app/index.ts` and `src/app/.env` |
| `npm run dev:renderer` | Vite dev server on **http://localhost:5173** with `/api` proxied to the Express server |
| `npm run dev:e` | Launches Electron from `dist-electron/electron/main.js` (requires `npm run build` first) |
| `npm run dev:te` | Builds everything, then launches Electron |

**Recommended loop:**

1. `npm run dev:server` — API + database.
2. `npm run dev:renderer` — open http://localhost:5173 in a browser for fast UI iteration (Vite HMR).
3. Before testing the desktop shell: `npm run build` once, then `npm run dev:e`.

> In browser-only mode the SPA talks to the API through Vite's proxy; the packaged Electron client loads the same build from the remote server URL instead.

**Additional quality commands:**

| Command | Purpose |
|---|---|
| `npm run lint` | ESLint over all TypeScript/TSX |
| `npm run format` | Prettier formatting |
| `npm run typecheck` | Targeted renderer + server type checks (never run root `tsc --noEmit` — the root config is solution-style) |
| `npm run check-i18n` | Audit translation keys for missing/unused entries |

### Migrations

The schema is owned by **db-migrate** — the 51 migrations are the **single source of truth** for schema and baseline seeds. **Server boot applies all pending migrations automatically and fail-fast** (via `scripts/db-migrate.js up`, before listen); the commands below remain available as manual controls and preflight (`migrate:status` is read-only). `NODE_ENV` is pinned per script in `package.json` via `cross-env`, and `scripts/db-migrate.js` maps `NODE_ENV` to a `database.json` env block (mirroring `connection.ts`): `test` / `dev` / `development` → the `test` block (`DB_*_TEST`), anything else (e.g. `production`) → the `dev` block (`DB_*`). The wrapper loads `src/app/.env` (repo-root `.env` fallback), validates the required variables for the selected block, and fails fast without spawning db-migrate if any are missing — shell variables take precedence over the env file.

| Command | db-migrate | `NODE_ENV` pin / target database |
|---|---|---|
| `npm run migrate` | `up` | `development` → `test` block (`DB_*_TEST`) |
| `npm run migrate:down` | `down` | `development` → `test` block (`DB_*_TEST`) |
| `npm run migrate:reset` | `reset` | `development` → `test` block (`DB_*_TEST`) |
| `npm run migrate:status` | `status` (read-only) | `development` → `test` block (`DB_*_TEST`) |
| `npm run migrate:prod` | `up` | `production` → `dev` block (`DB_*`) |
| `npm run migrate:prod:down` | `down` | `production` → `dev` block (`DB_*`) |
| `npm run migrate:prod:reset` | `reset` | `production` → `dev` block (`DB_*`) |
| `npm run migrate:prod:status` | `status` (read-only) | `production` → `dev` block (`DB_*`) |
| `npm run migrate:create` | `create` (scaffold only) | env-agnostic — no `NODE_ENV` pin |

> ⚠️ **The dev scripts target the TEST database** (`DB_NAME_TEST`) and the `migrate:prod*` scripts target the **production** database (`DB_NAME`). Always run the matching `migrate:status` / `migrate:prod:status` first to confirm the pending migrations and the target database before any `up` / `down`.

**Creating a migration** — from the repo root:

```bash
npm run migrate:create -- <name> --sql-file
```

Migrations live in `src/app/migrations/`, one generated `<ts>-<name>.js` CJS loader plus an editable `sqls/<ts>-<name>-up.sql` / `sqls/<ts>-<name>-down.sql` pair per migration. Edit **only** the `.sql` pair. Never hand-edit or rename the generated CJS loader `<ts>-<name>.js`, and never modify the `{"type":"commonjs"}` `package.json` markers in `migrations/` and `sqls/`.

**Single source of truth:** `src/app/migrations/` owns schema and seeds for fresh and existing databases alike — a fresh database is created empty, then fully migrated and seeded at boot; an existing database simply applies whatever is pending. `src/app/utils/setUpDatabase.ts` only creates the empty database when missing (it applies no DDL); the former `initDB`/`ensureAdminSchema` code was deleted. Every schema change is exactly one migration pair.

> ⚠️ **Warning — destructive operations:** `migrate:down` and `migrate:reset` (and their `migrate:prod:*` equivalents) run down migrations that **DROP objects without CASCADE** and **DELETE baseline seed rows**. Back up the database first, confirm with `migrate:status` / `migrate:prod:status`, and never run them casually against production.

---

## Production Build & Packaging

### Building

```bash
npm run build
```

This runs, **in order** (the steps must stay sequential):

1. `build:renderer` — Vite production build into `dist-electron/app/renderer`.
2. `build:app` — `tsc` for the Electron main process (`dist-electron/electron`) and the server (`dist-electron/app`).
3. `copyDist` — copies Electron assets and view HTML/CSS into `dist-electron/electron`.

### Packaging the desktop client

```bash
npm run dist
```

Runs the build, then `electron-builder --win --x64`, producing a **per-machine MSI installer** (non-one-click; appId `com.ahmed-gamal.hms`). The builder configuration in `electron-builder.json` also defines **macOS DMG** and **Linux AppImage** targets if built on those platforms.

### Deploying the server

**First boot of a new server build auto-applies pending migrations** to the production database before listening (idempotent, fail-fast — a failed migration aborts boot). Recommended preflight before that first production boot: snapshot the database, then run the read-only `npm run migrate:prod:status` to review what will be applied. `npm run migrate:prod` remains available to apply pending migrations manually, ahead of a restart (see [Migrations](#migrations)).

The API server is the single deployment unit for the web surface:

- It serves the compiled SPA from `dist-electron/app/renderer`, with an Express 5 catch-all (`/{*splat}`) SPA fallback.
- Unknown `/api/*` paths return a **JSON 404** before the SPA fallback.
- `GET /health` and `GET /api/health` are available for load balancers and the Electron setup probe.
- Scheduled cron jobs start automatically with the server process.
- Facility-logo uploads live in `UPLOADS_DIR` (default `<cwd>/uploads`) — outside `dist-electron/`, auto-created at boot; preserve/back up this directory with the database across deploys (a missing file simply falls back to legacy branding). Boot auto-migration applies `create-facility-settings` (41 tables total) — no new manual step; the `migrate:prod:status` preflight above is recommended as usual.

Building on a machine where the app runs behind a service manager (systemd, PM2, Windows Service) is recommended for production.

---

## Desktop Client Configuration

The packaged client is a thin shell around the remote web app:

- **First launch**: a non-resizable configuration window (700×900) collects the server URL. **Save is only allowed after a successful `GET <serverUrl>/api/health` probe** (5s timeout).
- **Subsequent launches**: the Electron window (1920×1080, maximized) loads the configured `serverUrl`; if it becomes unreachable, a dedicated connection-error view is shown.
- **Window title**: when a facility is configured, the window/browser-tab title shows the facility name (bilingual, following UI language); otherwise the static "HealthCore HMS" title stands.
- **Re-open configuration** at any time with **Ctrl+Shift+C** (also available from the window menu).
- Settings persist locally via `electron-store`.
- DevTools shortcuts are blocked in production builds.
- There is no auto-update mechanism; distribute new MSI builds manually.

---

## Testing & Quality

### Backend — Jasmine (84 spec files)

**Test-suite quick start:**

1. **Set the test environment** in `src/app/.env`: `DB_USER_TEST` / `DB_HOST_TEST` / `DB_NAME_TEST` / `DB_PASSWORD_TEST` (plus `JWT_SECRET` and `NODE_ENV`). No pre-created database needed — step 3 creates it when missing.
2. **Build** — `npm run build` (Jasmine reads the compiled specs from `dist-electron/app/tests`).
3. **Test** — `npm test` (auto-runs `test:bootstrap` → creates the test DB from `template0` when missing under the refuse-guarded naming check, applies migrations up-only, then runs the suite with `NODE_ENV=test` pinned for both processes).

```bash
npm run build   # compile specs into dist-electron/app/tests
npm test        # test bootstrap (migrations) + jasmine
# or:
npm run build:t # build + test in one step
```

`npm test` is bootstrap-first: it first runs `test:bootstrap` (`cross-env NODE_ENV=test node scripts/test-bootstrap.js`), then Jasmine — with `NODE_ENV=test` pinned for **both** processes, so the suite always binds the `*_TEST` database pool and the `NODE_ENV`-guarded suites always run. The bootstrap loads `src/app/.env` (repo-root `.env` fallback; shell variables win), **hard-refuses** unless `DB_NAME_TEST` matches `hms_test` / `*_test` / `*_scratch` or contains `scratch`, then creates the database from `template0` when it does not exist yet, and applies all pending migrations (`db-migrate up --env test` — up-only, never down/reset) before Jasmine runs. Server boot applies migrations the same way (see [Migrations](#migrations)).

**Prerequisites:**

- PostgreSQL running and reachable.
- `DB_USER_TEST` / `DB_HOST_TEST` / `DB_NAME_TEST` / `DB_PASSWORD_TEST` set (in `src/app/.env`, the root `.env`, or the shell).
- No pre-created database needed: `test:bootstrap` creates `DB_NAME_TEST` from `template0` when it is missing (the naming guard above still runs first), then applies pending migrations.
- Run `npm run build` (or `build:t`) first: Jasmine reads the compiled specs from `dist-electron/app/tests`.

After bootstrap, fixtures are seeded by `db.helper.ts` with prod-parity data — including exactly the 20 production permissions. Coverage includes model and controller suites for users, roles, permissions, price lists, services, patients, doctors, employees, employee payments, clock-ins, vault, drug cards/shipments/transactions/usages, bills, and all eight report domains, plus the auth middleware and dashboard service, cron jobs, and route-level e2e specs.

### Renderer — Vitest (17 spec files)

```bash
npm run test:renderer
```

Covers route access rules, permission keys/grid, permission diffing, admin roles, command palette, i18n setup, date formatting, the patient schema, report parameters, chart table accessibility, and six report-export builders.

### Static checks

```bash
npm run lint
npm run typecheck
npm run check-i18n
```

---

## Security Model

| Concern | Implementation |
|---|---|
| **Credential storage** | bcrypt hashes (`bcryptjs`); account deactivation blocks login with 403 `ACCOUNT_DEACTIVATED` |
| **Session** | Signed JWT (`{userId, username, role, permissions}`), expiry **1 day**, delivered as the `auth` cookie; `verifyToken` accepts the cookie or an `Authorization: Bearer` header |
| **Live verification** | The middleware re-reads the user record from PostgreSQL on every request — deactivated or renamed accounts immediately receive 401 and the client ends the session |
| **Authorization** | Server-side permission helpers on every protected router; privileged `Admin`/`System` roles bypass checks by design |
| **Permission freshness** | Permissions are carried in the 1-day JWT (only the role is re-read live per request), so a newly granted `manage_settings` takes effect only after re-login; the Facility Settings page additionally sits in the admin route block, so in the UI it is effectively limited to Admin/System even though the API accepts any `manage_settings` holder |
| **Client guards** | Route-level `PrivateRoute` / `PermissionRoute` / `AdminRoute` plus per-user sidebar filtering — defense in depth, never the sole control |
| **Auditability** | `auditLogger` wraps all mutating routes into the `AuditLog` table; login and `last_login` events are recorded |
| **Surface hardening** | No CORS middleware (same-origin desktop traffic; Vite proxy in development), JSON 404s for unknown API paths, DevTools disabled in packaged builds |
| **Secrets** | All environment configuration lives in `src/app/.env` (never committed) and Electron config in `electron-store` |

**Permissions seeded on first run:** `view_dashboard`, `manage_patients`, `view_patients`, `manage_billing`, `manage_services`, `manage_prices`, `manage_pharmacy`, `manage_supplies`, `manage_shipments`, `manage_insurance`, `manage_employees`, `manage_clocking`, `manage_payments`, `manage_vault`, `view_vault`, `manage_reports`, `view_reports`, `manage_users`, `manage_settings`, `view_only`.

---

## Internationalization & RTL

- **Languages**: English (`en`) and Arabic (`ar`), with `en` as the fallback.
- **Structure**: 25 namespaces × 2 locales (50 JSON files) in `src/renderer/src/locales/`.
- **Loading strategy**: ten namespaces are baked on boot (`common`, `sidebar`, `navigation`, `topbar`, `breadcrumbs`, `breadcrumb`, `userMenu`, `errors`, `auth`, `success`); page namespaces (including `facility`) lazy-load through `lazyLoadWithNamespace`.
- **RTL**: a global `RTLSync` component mirrors the document direction; Arabic typography uses Noto Sans Arabic alongside Inter and JetBrains Mono.
- **Persistence**: the selected language is stored in `localStorage` and exposed in `uiStore`.
- **Tooling**: `npm run check-i18n` reports missing and unused keys (`--strict`, `--locale` filters supported).
- **PDFs**: report builders use `@digicole/pdfmake-rtl`, so exported documents are Arabic-ready as well.

---

## Project Structure

```
HMS/
├── src/
│   ├── app/                        # Express 5 API server
│   │   ├── index.ts                # Process bootstrap: env load, prod DB creation if missing, boot migrations (db-migrate up, fail-fast), createApp(), explicit cron .start(), listen
│   │   ├── app.ts                  # createApp(): middleware, /health + /api/health, API mounting, JSON 404, SPA fallback
│   │   ├── routes/                 # 26 mounted /api sub-routers
│   │   ├── controllers/            # Request handlers and business logic
│   │   ├── models/                 # Data access (pg pool in models/database/)
│   │   │   └── database/           # connection.ts
│   │   ├── migrations/             # db-migrate: <ts>-<name>.js CJS loaders + sqls/ (-up.sql/-down.sql pairs)
│   │   ├── middleware/             # auth.middleware, auditLogger, permission helpers
│   │   ├── cron/                   # Patient renewals, employee payments
│   │   ├── services/               # Dashboard aggregation
│   │   ├── utils/                  # setUpDatabase.ts, roles.ts, uploads.ts, helpers
│   │   └── tests/                  # Jasmine specs + db.helper.ts
│   ├── electron/                   # Desktop shell
│   │   ├── main.ts                 # Windows, IPC, serverUrl probe, shortcuts
│   │   ├── preload.cjs
│   │   ├── utils/                  # configStore, paths, dev helpers
│   │   ├── views/                  # config.html, connection-error.html (+ css/js)
│   │   └── assets/                 # Icons
│   └── renderer/                   # React 19 SPA
│       ├── index.html
│       ├── vite.config.ts
│       └── src/
│           ├── main.tsx            # Bootstrap
│           ├── App.tsx             # Routes
│           ├── pages/              # 16 feature pages (lazy-loaded)
│           ├── components/         # ui/ (~55 primitives), common/, layout/, charts/
│           ├── store/              # zustand: authStore, uiStore, breadcrumbStore, facilityStore
│           ├── lib/                # routes.ts, navigation.ts, pdf/, pdfmake, commandPalette
│           ├── locales/            # 25 namespaces × en/ar
│           └── test/               # Vitest specs
├── docs/
│   ├── images/                     # Banner, architecture.svg, data-flow.svg
│   └── screenshots/                # Drop real captures here (see guide)
├── design.md                       # UI/UX design principles (tokens, a11y, motion)
├── color_theme_redesign_plan.md    # Implemented palette fixes
├── AGENTS.md                       # Developer/agent guide for this repo
├── electron-builder.json           # MSI / DMG / AppImage packaging config
├── .ENV-EXAMPLE                    # Environment variable template
├── database.json                   # db-migrate config ({"ENV": ...} interpolation; dev/test blocks)
├── scripts/
│   ├── db-migrate.js               # ESM wrapper around the db-migrate CLI
│   └── test-bootstrap.js           # npm test pre-step: test-DB name guard + pending migrations (up-only)
└── package.json                    # HealthCore-HMS v0.5.2, scripts, dependencies
```

**Server boot split (index vs app):** `src/app/index.ts` is process bootstrap only — env loading, production database creation if missing, boot migrations (`db-migrate up`, fail-fast), `createApp()`, explicit cron `.start()`, and listen. `src/app/app.ts` (`createApp()`) is the pure app assembly — middleware, `/health` + `/api/health`, API mounting, JSON 404 for unknown `/api/*` paths, and the SPA fallback. Importing `EmployeePaymentCron` or calling `createApp()` starts **no** cron timers: timers begin only at the explicit `.start()` calls in `index.ts` (server-only behaviour, safe under supertest).

---

## Additional Documentation

| Document | Contents |
|---|---|
| [`design.md`](design.md) | UI/UX principles: token-driven palette, light/dark/true-dark parity, component specs, WCAG 2.1 AA accessibility, motion rules, responsive strategy |
| [`color_theme_redesign_plan.md`](color_theme_redesign_plan.md) | Implemented palette-consistency fixes and contrast corrections |
| [`AGENTS.md`](AGENTS.md) | Repository conventions: architecture, build commands, TypeScript configs, renderer patterns |
| [`docs/screenshots/README.md`](docs/screenshots/README.md) | Capture checklist and naming guide for the screenshot placeholders |

---

## License

Copyright © A* Software — **All Rights Reserved**.

This source code is protected under international copyright law. Redistribution, modification, or use outside the terms granted by the copyright holder is prohibited. See the [LICENSE](LICENSE) file for details.

---

<p align="center">
  <sub>HealthCore HMS v0.5.2 — built with Electron, React, Express, and PostgreSQL.</sub>
</p>
