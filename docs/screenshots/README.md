# Screenshots

Real captures from the running HMS application. These files are embedded in the **Screenshots** section of the root [`README.md`](../../README.md) — keep the filenames below unchanged so the gallery keeps resolving.

## Captured

| File | Screen | Notes |
|---|---|---|
| `login.png` | Login | Arabic RTL with language switcher |
| `dashboard-admin.png` | Admin dashboard | KPI tiles, revenue/profit chart, distribution donut, recent activity |
| `patients-list.png` | Patients | Searchable, paginated DataTable |
| `patient-billing.png` | Patient detail → Billing | Charges, discount/VAT scopes, printable bill |
| `pharmacy.png` | Pharmacy | Drug cards, low-stock / near-expiry monitoring |
| `reports-statistics.png` | Reports → Statistics | Chart-driven analytics |
| `reports-statistics-2.png` | Reports → Statistics | Additional chart views |
| `reports-statistics-3.png` | Reports → Statistics | Further report breakdowns |
| `command-palette.png` | Command palette | Keyboard-first navigation (Ctrl/Cmd-K) |
| `dark-rtl.png` | Patient detail | True-dark theme, Arabic RTL |

## Still to capture

| File | Screen | Must show |
|---|---|---|
| `electron-config.png` | Electron first launch | Server URL form with a successful `/api/health` probe result |

Once captured, add it to the Screenshots section of the root README (and remove the "still to capture" note there).

## Tips for consistent captures

- **Window size**: 1440×900 (or 1920×1080) for in-app screens; the Electron config window is 700×900.
- **Data**: realistic but non-sensitive demo data (fictional patients, drugs, employees).
- **Privacy**: blur or replace personal data, real names, phone numbers, or internal server addresses.
- **Format**: PNG, optimized (e.g. pngquant / TinyPNG) to keep the repository light.
- **Clean UI**: dismiss toasts and close hover popovers unless they are the subject of the shot.
