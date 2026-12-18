---
name: HealthCore HMS
description: One complete operational loop for clinic and hospital teams — Arabic-first, bilingual, and audit-backed.
colors:
  primary: "#075985"
  primary-dark: "#064663"
  primary-light: "#DCEBF5"
  secondary: "#0F766E"
  secondary-light: "#E7F5F3"
  background: "#F6F8FB"
  surface: "#FFFFFF"
  surface-muted: "#F1F5F9"
  foreground: "#0F172A"
  muted-foreground: "#475569"
  border: "#E2E8F0"
  border-strong: "#CBD5E1"
  success: "#15803D"
  warning: "#B45309"
  danger: "#B91C1C"
  info: "#0369A1"
typography:
  display:
    fontFamily: "Inter Variable, Noto Sans Arabic, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: "1.1"
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Inter Variable, Noto Sans Arabic, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "1.3"
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Inter Variable, Noto Sans Arabic, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: "1.5"
  body:
    fontFamily: "Inter Variable, Noto Sans Arabic, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.5"
  label:
    fontFamily: "Inter Variable, Noto Sans Arabic, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: "1.4"
    letterSpacing: "0.025em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.5"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#FFFFFF"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "36px"
  input:
    backgroundColor: "transparent"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    padding: "4px 10px"
    height: "36px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.xl}"
    padding: "24px"
  kpi-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    padding: "16px 20px 16px 28px"
  badge-status:
    backgroundColor: "{colors.primary}"
    textColor: "#FFFFFF"
    rounded: "{rounded.full}"
    padding: "0 8px"
    height: "20px"
  nav-item-active:
    backgroundColor: "{colors.primary-light}"
    textColor: "{colors.primary-dark}"
    rounded: "{rounded.md}"
    padding: "8px"
    height: "32px"
---

# Design System: HealthCore HMS

## Overview

**Creative North Star: "The Clinical Ledger"**

HealthCore HMS should feel like a well-kept clinical ledger: deep harbor blue and clinical teal set on calm paper-mist surfaces, with navy-ink text and generous white space around the numbers that run the clinic. Every KPI, invoice total, stock count, and audit entry reads like a clean entry in a register — exact, aligned, and instantly accountable. The interface is an operating tool for long shifts, so restraint earns trust: no noise, no ornament, and no color that does not carry a role.

The system rejects generic SaaS purple gradients and glassmorphism, playful consumer-app styling, legacy hospital chrome (bevels, dated teal-grey, dense unlabelled toolbars), and neon dark dashboards. Depth comes from tonal layering and hairline rings rather than heavy shadows; motion is short, purposeful, and disabled for reduced-motion users. Arabic-first parity is a visual commitment as much as a copy one: the RTL stack uses Noto Sans Arabic first, layouts mirror through logical properties, and charts keep a left-to-right time axis inside an RTL page.

**Key Characteristics:**

- Cool clinical paper palette: Harbor Blue (#075985) and Clinical Teal (#0F766E) on Paper Mist (#F6F8FB) with Navy Ink (#0F172A) text.
- Ledger-grade numerals: `tabular-nums` across KPIs, money, quantities, and end-aligned table columns.
- Layered, not lifted: hairline rings plus `shadow-xs` on cards; stronger shadows only for overlays that truly float.
- Semantic status only: success, warning, danger, and info colors always pair with an icon, label, or pattern.
- Three coordinated themes: light, deep-navy dark, and OLED true-dark share one CSS token bridge.
- RTL parity: logical spacing, mirrored sidebar and rail, and a Noto Sans Arabic-first RTL stack.

## Colors

A cool, clinical, trust-led palette anchored by deep ocean blue and teal against a paper-mist canvas.

### Primary

- **Harbor Blue** (#075985): primary buttons, focus rings, links, active controls, and the sidebar active rail. Hover uses 80% opacity; pressed states deepen to **Deeper Harbor** (#064663).
- **Harbor Tint** (#DCEBF5): selected rows, active navigation backgrounds, menu/select highlights, and quiet brand washes (`--primary-light`).

### Secondary

- **Clinical Teal** (#0F766E): secondary actions, chart series 2, and health-positive accents distinct from primary action blue.
- **Teal Tint** (#E7F5F3): light secondary surfaces and supporting badges (`--secondary-light`).

### Neutral

- **Paper Mist** (#F6F8FB): application background (`--background`); slightly cool, never saturated.
- **Clinic White** (#FFFFFF): cards, popovers, sidebar, and top bar (`--surface`).
- **Mist Muted** (#F1F5F9): table headers, hover fills, muted surfaces, and disabled backgrounds (`--surface-muted` / `--muted`).
- **Navy Ink** (#0F172A): primary text (`--foreground`).
- **Slate Secondary** (#475569): descriptions, metadata, and inactive icons (`--muted-foreground`).
- **Hairline** (#E2E8F0): borders and separators (`--border`); **Strong Hairline** (#CBD5E1) is the input border (`--border-strong` / `--input`).
- **Disabled Slate** (#94A3B8): disabled text and icons (`--disabled`).

### Status

- **Vital Green** (#15803D): success, positive trend, in-stock/paid states (`--success`, tint `--success-light` #DCFCE7, deep text `--success-dark` #166534).
- **Amber Caution** (#B45309): warnings, near-expiry and low-stock alerts (`--warning`, tint `--warning-light` #FEF3C7, copy `--warning-foreground` #7C2D12).
- **Alert Brick** (#B91C1C): destructive actions, errors, overdue and negative trends (`--danger`, tint `--danger-light` #FEE2E2; `--destructive` aliases it).
- **Clinical Sky** (#0369A1): informational notices (`--info`, tint `--info-light` #E0F2FE).

### Charts

Five categorical hues that stay distinguishable without relying on red/green alone: `--chart-1` Harbor Blue, `--chart-2` Clinical Teal, `--chart-3` violet (#7C3AED), `--chart-4` Amber Caution, `--chart-5` rose (#BE123C). Chart axes and ticks stay muted; labels come from the active locale.

### Dark themes

Themes switch only inside `src/renderer/src/index.css` by re-declaring raw tokens; components consume semantic utilities. `.dark` is a deep-navy dark theme (primary #7CC7EA, secondary #4FD1C5, background #0B1220, surface #111A2B, foreground #E6EDF6, border #243244; status hues brighten to #4ADE80 / #FBBF24 / #F87171 / #60A5FA). `.true-dark` layers on top of `.dark` for OLED screens (primary #38BDF8, secondary #60A5FA, background #000000, surface #070B0F, foreground #E8F2FA, border #1A2732).

### Named Rules

**The Status-Only Accent Rule.** Harbor Blue and Clinical Teal carry navigation and primary intent; success, warning, danger, and info appear only for state, validation, or data encoding. Never introduce a decorative accent hue.

**The Trusted Contrast Rule.** Text/background pairs meet WCAG 2.1 AA (about 4.5:1 or better) in all three themes, and status color is always paired with an icon, label, or pattern — never color alone.

## Typography

**Display / Body / Label-Mono Fonts:** Inter Variable for Latin text and tabular numerals, Noto Sans Arabic (400–700) for Arabic and the RTL-first stack, and JetBrains Mono for IDs, codes, and shortcuts. In `[dir="rtl"]` the stack becomes `Noto Sans Arabic, Inter Variable, system-ui, sans-serif` and letter-spacing is reset to 0.

### Hierarchy

- **Display** (700, 1.875rem/30px, line-height 1.1, tracking -0.025em): KPI hero values in stat cards with `tabular-nums`; editorial KPI cards use a lighter 1.75rem extralight variant.
- **Headline** (600, 1.5rem/24px, line-height 1.3, tracking -0.025em): page `<h1>` in the shared `PageHeader`.
- **Title** (500, 1rem/16px, line-height 1.5): card titles (`CardTitle`) and dialog/section headings.
- **Body** (400, 0.875rem/14px, line-height 1.5): table cells, form values, and descriptions; text inputs use 1rem (16px) on small screens to prevent iOS zoom, stepping down at `md`.
- **Label** (500, 0.75rem/12px, uppercase, wide tracking): eyebrows, KPI captions, table column headers, and metadata; compact eyebrows in editorial cards use 11px with 0.14em tracking.
- **Mono** (400, 0.875rem): IDs, codes, keyboard hints (`Ctrl K`), and numeric tokens.

### Named Rules

**The Ledger Numerals Rule.** Every KPI, money value, quantity, and table amount uses `tabular-nums` so columns stay aligned and live values do not jitter. Numeric table columns end-align by default.

**The Arabic-First Stack Rule.** RTL is not a fallback: `[dir="rtl"]` loads Noto Sans Arabic first and clears tracking, and layouts mirror through logical properties (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`) instead of hard-coded left/right values.

## Layout

- **App shell:** a 16rem sidebar (18rem mobile drawer, 3rem icon rail) beside a fluid inset column. A sticky 64px (`h-16`) TopBar sits above a scrollable `<main>` with 24px padding on mobile and 32px at `md+` (`px-6 py-8 md:px-8`). The main column is the only scroll container and owns the page direction.
- **Page rhythm:** page sections stack with 24px gaps (`gap-6`); card/KPI grids use 16px gutters (`gap-4`). Cards carry 24px internal spacing by default (16px in `size="sm"` cards). Mobile page padding is 24px.
- **Header blocks:** `PageHeader` places an optional uppercase eyebrow, a 24px `<h1>`, and a muted subtitle above a bottom hairline, with page-level actions aligned to the inline end.
- **Forms and dialogs:** login and single-purpose form cards are capped at 28rem (`max-w-md`) with 32px padding; dialogs are capped at `sm:max-w-md` and inset by 16px on small screens.
- **Breakpoints:** Tailwind defaults — `sm` 640px, `md` 768px, `lg` 1024px, `xl` 1280px, `2xl` 1536px. `md` is the sidebar/hamburger switch; `lg` splits the dashboard charts 3:2.
- **Density:** tables use 48px rows by default and 40px in compact mode, with a sticky surface-muted header. The spacing base is a 4px grid (`xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 32px).
- **RTL mirroring:** sidebar side swaps left↔right in Arabic, the active rail moves from `inset-inline-start`, and chevrons/arrows use logical or mirrored utilities. Charts keep a left-to-right time/value axis inside an RTL page.

## Elevation & Depth

**Direction: Layered, not lifted.** Surfaces are tonal planes separated by hairline rings and quiet shadows; cards sit on the page rather than floating above it.

**Shadow Vocabulary**

- `shadow-xs` — `0 1px 2px rgba(0, 0, 0, 0.05)`: cards, inputs, outline buttons.
- `shadow-sm` — `0 1px 3px rgba(15, 23, 42, 0.06), 0 1px 2px rgba(15, 23, 42, 0.04)`: small resting controls and active tab thumbs.
- `shadow-md` — `0 4px 6px -1px rgba(15, 23, 42, 0.06), 0 2px 4px -2px rgba(15, 23, 42, 0.04)`: hovered KPI cards and select/dropdown popovers.
- `shadow-lg` — `0 10px 15px -3px rgba(15, 23, 42, 0.08), 0 4px 6px -4px rgba(15, 23, 42, 0.04)`: the login card and side sheets.
- `shadow-xl` / `shadow-2xl` — reserved for rare high-emphasis overlays (`0 20px 25px -5px rgba(15, 23, 42, 0.10), 0 8px 10px -6px rgba(15, 23, 42, 0.04)`; `0 25px 50px -12px rgba(15, 23, 42, 0.25)`).
- `shadow-focus` — `0 0 0 2px var(--surface), 0 0 0 4px var(--primary)`: programmatic/off-surface focus cue.

**Focus and overlay treatment:** interactive controls show a 3px Harbor Blue ring at 50% opacity plus a ring-colored border on `:focus-visible` (`ring-3 ring-ring/50`). Dialog, alert-dialog, and sheet scrims use `bg-black/10` with `backdrop-blur-xs`; cards use `ring-1 ring-foreground/10` rather than a border for their edge.

### Named Rules

**The Layered-Not-Lifted Rule.** Cards rest on the page with a hairline ring and `shadow-xs`; stronger elevation is reserved for things that truly float (dialogs, sheets, popovers, hovered KPI cards).

## Shapes

- **Radius scale:** 4px (`sm`), 6px (`md` — buttons, inputs, selects, nav items, editorial KPI cards), 8px (`lg`), 12px (`xl` — cards, dialogs, login card), 16px (`2xl`), and full pill (`full` — badges and status chips).
- **Borders:** 1px hairlines. Standard edges use `--border` (#E2E8F0); inputs and strong dividers use `--border-strong` (#CBD5E1). Empty states use a dashed hairline border; overlays and inputs use `ring-1 ring-foreground/10` or `shadow-xs` instead of heavy strokes.
- **Clipping:** cards clip overflow (`overflow-hidden`); tables and dialogs follow their own scroll containers with horizontal overflow allowed on the table wrapper.
- **Form language:** calm, rectilinear surfaces with softly rounded corners. The one signature directional mark is the 2px Harbor Blue rail on the inline-start edge of the active sidebar item (3px on active editorial KPI cards).

## Components

**Buttons** — precise, quiet controls in six variants and seven sizes.

- Shape: 6px radius (`rounded-md`), 1px transparent border, `shadow-xs` only on outline/surface variants. Default height 36px (`h-9`), small 32px (`h-8`), extra-small 24px (`h-6`), large 40px (`h-10`); icon buttons mirror those sizes (36/32/24/40px). Horizontal padding is 10px (`px-2.5`), with gap 6px for icon+label.
- Colors: primary (Harbor Blue #075985 background, white text; hover 80% opacity); secondary (Clinical Teal #0F766E; hover 5% foreground mix); outline (Paper Mist/transparent background, Hairline border, hover Mist Muted); ghost (transparent, hover Mist Muted); destructive (Alert Brick text on 10% Alert Brick tint, hover 20% tint); link (Harbor Blue text, underline on hover).
- States: hover tint or 80% primary; active pushes down 1px (`translate-y-px`); focus-visible shows ring-3 Harbor Blue/50 plus border ring; disabled is 50% opacity with no pointer events; invalid fields get a destructive border and 20% destructive ring.

**Badges & Status Chips** — compact 20px-tall labels for status and metadata.

- Shape: pill (`rounded-4xl`), 1px transparent border, `text-xs` (12px) medium, 8px horizontal padding, 2px vertical padding, 12px icons.
- Variants: primary (Harbor Blue on white), secondary (Clinical Teal on white), destructive (Alert Brick text on 10% Alert Brick tint), outline (Hairline border, foreground text), ghost, link. Status treatments pair the semantic token with an icon (for example an up/down arrow alongside a delta pill).

**Cards & KPI Tiles** — the primary container and the clinical readout.

- Card: Clinic White surface, 12px radius, 24px internal spacing, `ring-1 ring-foreground/10` plus `shadow-xs`; title 16px medium, description 14px muted; optional `CardAction` slots into the top-right (top-left in RTL). Small cards drop spacing to 16px.
- StatCard: same card chrome plus label eyebrow (12px uppercase, wide tracking), 30px bold `tabular-nums` value, optional delta badge with directional arrow, optional footer hint. Interactive cards use `href` (link) or `onClick` (button) with hover `shadow-md` and a visible focus ring; emphasis rings use warning/success at 40%.
- Editorial KPI card: 6px radius, 1px Hairline border, 16px/20px/16px/28px padding, an inline-start color rail (`::before`, 3px wide, 12px inset), 11px uppercase eyebrow, light 28px tabular value, a 1px hairline rule, and a 12px muted hint. Tones are neutral, primary, warning, and danger; active state swaps the rail/rule to the saturated tone and adds a 40% Harbor Blue tint ring.

**Inputs & Forms** — calm fields that make validation unmistakable.

- Shape: 36px height, 6px radius, 1px `--input` (#CBD5E1) border, transparent (light) / 30% input background (dark), 4px × 10px padding, 16px font on mobile stepping to 14px at `md`, `shadow-xs`.
- States: placeholder in Slate Secondary; focus-visible switches border to Harbor Blue and adds a 3px Harbor Blue/50 ring; disabled is 50% opacity; invalid shows an Alert Brick border plus a 3px 20% destructive ring and destructive error text.
- Anatomy: the shared `Field` wrapper mints ids for label, description, and error; labels are 14px medium with a destructive asterisk for required; errors render as small destructive text in a live region, and textareas/selects share the input shape (selects add a muted chevron and 36px/32px sizes).

**Navigation & App Shell** — a persistent clinical rail that mirrors for Arabic.

- Sidebar: Clinic White surface, 16rem wide (18rem mobile drawer; 3rem collapsed icon rail), full-height with hairline border. Items are 32px tall, 6px radius, 8px padding, 8px gap, 16px Lucide icons, 14px labels (collapsed items show tooltips).
- States: hover uses Harbor Tint background; active uses Harbor Tint with Deeper Harbor text, weight 600, and a 2px Harbor Blue inset rail on the inline-start edge (mirrored with `inset-inline-end`/negative inset in RTL). Focus-visible shows a 2px ring.
- TopBar: sticky 64px bar on Clinic White with a bottom Hairline, breadcrumb trail at the start, and search trigger (`Ctrl K`) plus language toggle at the inline end. Sidebar footer carries the user profile and menu.
- Page-level actions live in `PageHeader` on the inline end; command palette, modals, and sheets reuse the same overlay tokens.

**Data Tables** — the ledger itself.

- Shape: wrapped in a card-like surface, 1px Hairline row separators, 14px cells, 8px cell padding; header `h-10` on Mist Muted, medium 14px foreground text, sticky by default. Rows are 48px (default) or 40px (compact); numeric columns end-align and use `tabular-nums`.
- Behavior: presentation-only component — callers supply data, sorting, pagination, and search. Rows animate in with a 150ms `row-in` fade/translate only under `motion-safe`; hover uses 50% Mist Muted; expanded rows inherit full-width sub-row styling. Empty, loading (skeleton rows), and mobile horizontal scroll states are built in.

**Overlays: Dialogs, Sheets, Popovers & Toasts** — restrained floating layers.

- Dialog / AlertDialog: 12px radius, `bg-popover` surface, 1px `ring-foreground/10`, `shadow-lg`-class elevation, 24px padding, max-width 28rem at `sm+`, 16px inset on mobile; scrim is 10% black with `backdrop-blur-xs`. Focus returns to the opener on close.
- Sheet: side-anchored panel with square anchored edges, `bg-popover`, 16px section padding, `shadow-lg`, a 200ms ease-in-out slide/fade, and the same 10% black / `backdrop-blur-xs` scrim as dialogs.
- Select/Popover/Dropdown: 6px–12px radius, `bg-popover`, `shadow-md`, 1px foreground/10 ring, 100ms fade/zoom; highlighted items use Harbor Tint background and Deeper Harbor text.
- Toasts (Sonner): `--popover` background, `--popover-foreground` text, `--border` edge, `--radius` (8px) corners, 16px status icons in semantic colors; success/info/warning/error icons are always accompanied by message text.

**Charts & Data Readouts** — reports treat visualizations as evidence, not decoration.

- Chart cards use the standard card chrome; charts keep a left-to-right axis (`dir="ltr"`) even in RTL, with localized labels and legends.
- Category colors follow the five chart tokens; gridlines stay Hairline, axes/labels use Slate Secondary, and tooltips use the popover surface with shadow.
- Every chart ships with a screen-reader-only data table carrying the same values, and an empty-data state built on `EmptyState` instead of a blank axis frame.

## Do's and Don'ts

### Do:

- **Do** use semantic tokens (`bg-primary`, `text-muted-foreground`, `border-border`, `bg-card`, `bg-surface`) instead of raw hexes so light, dark, and true-dark themes stay in sync.
- **Do** use logical utilities (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`) for every directional offset, margin, and icon so Arabic RTL mirrors automatically.
- **Do** pair status color with an icon, label, or pattern and keep text contrast at WCAG 2.1 AA (≈4.5:1) or better in all three themes.
- **Do** apply `tabular-nums` to KPIs, currency, quantities, counts, and table amounts, and end-align numeric columns.
- **Do** use 36px default buttons/inputs (32px small, 24px extra-small) and preserve the visible 3px Harbor Blue/50 focus ring.
- **Do** wrap entrance motion in `motion-safe:` and rely on the global `prefers-reduced-motion` guard; keep transitions at 100–200ms with ease-out/ease-in-out.
- **Do** preserve the layered-not-lifted hierarchy: `ring-1 ring-foreground/10` + `shadow-xs` on cards, stronger shadows only on overlays and hover states.

### Don't:

- **Don't** use gradients, glassmorphism, neon glows, or decorative accent colors outside the semantic palette.
- **Don't** use playful consumer-app styling: oversized bubbly radii, illustration-heavy surfaces, emoji-led feedback, or casual ornament.
- **Don't** reproduce legacy hospital chrome: bevels, dense gridlined tables, or unlabelled icon toolbars.
- **Don't** use hard-coded directional classes (`ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`) where a logical equivalent exists.
- **Don't** hardcode hex values in components or override theme values outside `src/renderer/src/index.css`.
- **Don't** rely on color alone to signal success, warning, error, or trend direction.
- **Don't** remove the focus ring without an equally visible replacement, and never exceed a 200ms transition for micro-interactions.
