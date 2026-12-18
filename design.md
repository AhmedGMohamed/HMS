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

<!-- impeccable:design-map -->
Name: HealthCore HMS
Colors: primary: primary #075985; secondary: secondary #0F766E; neutral: background #F6F8FB; status: success #15803D; primary: primary-dark #064663; primary: primary-light #DCEBF5 (+10 more in the sidecar)
Fonts: Inter Variable (display, headline, title, body, label); JetBrains Mono (mono)
Type sizes: display 1.875rem, headline 1.5rem, title 1rem, body 0.875rem, label 0.75rem, mono 0.875rem
Spacing: xs 4px, sm 8px, md 16px, lg 24px, xl 32px
Radius: sm 4px, md 6px, lg 8px, xl 12px, 2xl 16px, full 9999px
North Star: "The Clinical Ledger"
Rules:
- The Status-Only Accent Rule. Harbor Blue and Clinical Teal carry navigation and primary intent; success, warning, danger, and info appear only for state, validation, or data encoding.
- The Trusted Contrast Rule. Text/background pairs meet WCAG 2.1 AA (about 4.5:1 or better) in all three themes, and status color is always paired with an icon, label, or pattern — never color alone.
- The Ledger Numerals Rule. Every KPI, money value, quantity, and table amount uses `tabular-nums` so columns stay aligned and live values do not jitter.
- The Arabic-First Stack Rule. RTL is not a fallback: `[dir="rtl"]` loads Noto Sans Arabic first and clears tracking, and layouts mirror through logical properties (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`) instead of hard-coded left/right values.
- The Layered-Not-Lifted Rule. Cards rest on the page with a hairline ring and `shadow-xs`; stronger elevation is reserved for things that truly float (dialogs, sheets, popovers, hovered KPI cards).
Don't:
- Don't use gradients, glassmorphism, neon glows, or decorative accent colors outside the semantic palette.
- Don't use playful consumer-app styling: oversized bubbly radii, illustration-heavy surfaces, emoji-led feedback, or casual ornament.
- Don't reproduce legacy hospital chrome: bevels, dense gridlined tables, or unlabelled icon toolbars.
- Don't use hard-coded directional classes (`ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`) where a logical equivalent exists.
- Don't hardcode hex values in components or override theme values outside `src/renderer/src/index.css`.
- Don't rely on color alone to signal success, warning, error, or trend direction.
- Don't remove the focus ring without an equally visible replacement, and never exceed a 200ms transition for micro-interactions.
Components (21): Shape, Colors, States, Variants, Card, StatCard, Editorial KPI card, Anatomy, Sidebar, TopBar, Behavior, Sheet, Toasts (Sonner), Primary Button, Outline Button, Destructive Button, Input, Editorial KPI Card, Status Badge, Sidebar Nav Item, Dialog
Map: src/renderer/src/index.css
Full: .impeccable/design-full.md (read a section when you need its detail)
