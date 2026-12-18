# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary daily users** (confirmed):

- **Clinic front-desk / admin staff** — patient registration and admissions, billing, insurance, and cash-vault reconciliation; the operational hub of a clinic.
- **Pharmacist / inventory staff** — drug and medical-supply catalogs, shipments, warehouses, dispensing, low-stock and near-expiry monitoring.
- **Owner / manager** — revenue, payroll, attendance, and statistics reporting for oversight.

Role-gated modules also exist for doctors and nurses (clocking, patient assignments, staff-status board), but they were not confirmed as primary users. The market is Arabic-speaking clinics and hospitals (operations run on the Africa/Cairo timezone).

## Product Purpose

HealthCore HMS covers the daily operating loop of a clinic or hospital in one place: patient registration and admissions, service catalog and price lists, pharmacy and medical-supply inventory, insurance billing and ledgers, cash-vault reconciliation, employee and doctor management, shift clocking, automated payroll, financial reporting, and full audit logging — all in English and Arabic with first-class RTL support.

**Success measures:** undecided; no metrics have been confirmed.

## Positioning

**One complete operational loop.** The breadth is the claim: registration, pharmacy and supplies inventory, billing and insurance, cash vault, payroll and clocking, and reports live in one coherent system — not a billing tool with disconnected add-ons.

## Operating Context

- **Current model:** a multi-facility product; each deployment is a clinic or hospital, with its own facility identity (name, logo, PDF branding).
- **Direction:** moving to a **SaaS product serving multiple facilities**.
- **Client model (confirmed):** **web-first SaaS with Electron desktop app parity** — new surfaces target the web; the Electron shell can be used instead of a browser and must stay at parity.
- **Topology today:** Electron MSI client per workstation configured with a server URL, talking to a centrally hosted Express 5 / PostgreSQL server. Multi-workstation deployments share one server.
- **Market:** Arabic-speaking clinics and hospitals; 25 translation namespaces per language; database session timezone `Africa/Cairo`.

## Capabilities and Constraints

- **Modules:** Patients (registration wizard, admissions, billing, assigned services/drugs/supplies), Pharmacy (drug cards, shipments, warehouses, dispensing, low-stock/near-expiry), Medical Supplies (mirrored inventory flows, kept separate from drugs), Services & Price Lists, Insurance (companies, coverage, payment ledger, reports), Vault (cash management, KPIs, payment recording), Employees & Doctors (merged workspace, payments, clocking), Reports (six tabs: Patients, Doctors, Nurses, Statistics, Employee Payments, Clock-ins), Dashboard (role-routed: admin KPI/chart view vs permitted-module grid).
- **RBAC (durable commitment):** 20 granular permissions, custom roles, privileged `Admin` and `System` roles; client route guards mirror authoritative server checks.
- **Audit trail (durable commitment):** every mutating request is recorded to the audit log; login events and `last_login` tracked.
- **Per-facility branding (durable commitment):** bilingual facility name, phone, address, tax ID, single logo, and per-report-type PDF header/footer configuration, with a "Powered by HealthCore+" credit. Unconfigured facilities keep the legacy presentation.
- **Bilingual:** English and Arabic; lazy-loaded namespaces; RTL via logical properties; Arabic-ready PDF export (`@digicole/pdfmake-rtl`) plus CSV alternatives; all report exports generated client-side.
- **Scheduled operations:** patient service renewals, drug/supply administration due-checks, employee payments/deductions, daily staff assignments.
- **Migrations:** 51 db-migrate migrations are the single source of truth for schema and baseline seeds; server boot applies pending migrations fail-fast.

**Open / undecided:**

- Multi-tenancy and data-isolation design for the SaaS phase.
- Pricing, packaging, and licensing for SaaS.
- How Electron desktop parity ships alongside the SaaS web surface (packaging, release cadence).
- Success metrics.

## Brand Commitments

- **Product name:** HealthCore HMS (`HealthCore-HMS`, v0.5.2). Author: Ahmed G. Mohamed; copyright A* Software; proprietary license.
- **Branding credit:** "Powered by HealthCore+" appears in the sidebar/window title and on PDFs when facility branding is configured.
- **Language identity:** Arabic-first bilingual parity (English and Arabic are both first-class; RTL is not an afterthought).
- **Voice and visual identity:** not yet confirmed; `design.md` records the current interface system but is not a brand-voice commitment.

## Evidence on Hand

- **Real captures:** nine screenshots in `docs/screenshots/` — `login.png`, `dashboard-admin.png`, `patients-list.png`, `patient-billing.png`, `pharmacy.png`, `command-palette.png`, `reports-statistics.png`, `reports-statistics-2.png`, `reports-statistics-3.png`, `dark-rtl.png`. Capture checklist at `docs/screenshots/README.md`; the planned `electron-config.png` capture is not yet added.
- **Brand assets:** `docs/images/banner.png`, `docs/images/architecture.svg`, `docs/images/data-flow.svg`; Electron icon source at `src/electron/assets/desktopIcon.png`.
- **Tests:** 84 backend Jasmine spec files and 17 renderer Vitest spec files.
- **Absent — do not fabricate:** customer testimonials, case studies, pricing figures, benchmarks, or press coverage.

## Product Principles

1. **One complete operational loop** — modules must hand off to each other (registration → services → billing → insurance/vault → reporting); never strand a workflow in an isolated tool.
2. **Arabic-first bilingual parity** — both languages and both directions are equal citizens in every surface, including documents.
3. **Web-first SaaS with desktop parity** — new surfaces are designed for the web; the Electron shell remains a first-class alternative client, not a degraded one.
4. **Trust through granular access and audit** — every action is scoped by permissions and every mutation leaves a record.
5. **Facility identity leads** — each deployment's own name, logo, and document branding come first; HealthCore is the engine behind the clinic's identity.

## Accessibility & Inclusion

- **WCAG 2.1 AA** confirmed: contrast ratios, keyboard navigation, focus management, ARIA, and reduced motion (as already recorded in `design.md`).
- **Bilingual EN/AR with RTL** support in all interfaces and exported documents.
