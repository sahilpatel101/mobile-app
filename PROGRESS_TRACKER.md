# Progress Tracker

Legend: ⬜ not started · 🟨 in progress · ✅ done · ⛔ blocked · ⏳ written, not yet executed
Last updated: 2026-11-30

| Phase | Task | Approach (S = standard, C = custom) | Implementation | Testing | Notes |
|---|---|---|---|---|---|
| Pre | Environment inspection, architecture, plan, API mapping, security | — | ✅ | n/a | Approved by user 2026-11-25. v16 only. |
| 0.1 | Fresh v16 bench `~/benches/erp-mobile-v16` | S | ✅ | ⬜ | Frappe 16.61.0 / ERPNext 16.60.0 / Py 3.14.4. Ports 8002/9002/11002/13002 |
| 0.2 | Dev site + seed data | S + C (seed) | ⛔ | ⬜ | **Needs user:** `bench new-site` (MariaDB root password). Seed script ready. |
| 0.3 | Git repo, `.gitignore` | — | ✅ | n/a | `main` branch; no commit yet (awaiting user OK) |
| 0.4 | Expo scaffold (SDK 58, RN 0.88, TS strict, expo-router) | — | ✅ | ✅ expo-doctor 20/20 | Template demo code removed |
| 0.5 | Coding standards (ESLint flat + Prettier, strict TS, `npm run check`) | — | ✅ | ✅ 0 lint / 0 TS errors | |
| 0.6 | Env / white-label config (`app.config.ts`, `clients/sanskar`) | — | ✅ | ✅ `expo config` (prod) | dev/preview/prod IDs + schemes |
| 1.1–1.2 | `erp_mobile_api` app + Mobile App Settings | C | ✅ | ⏳ B-04 | Symlinked into bench |
| 1.3 | Public OAuth client provisioning | C | ✅ | ⏳ B-01/02 | |
| 1.4 | `mobile_request_id` unique custom fields | C | ✅ | ⏳ B-03/13 | |
| 1.5 | `get_mobile_config` (guest, rate-limited) | C | ✅ | ⏳ B-05/06 | |
| 1.5b | `start_login` (fresh login) + `enforce_pkce` hook | C | ✅ | ⏳ B-07/08, I-02 | Added after review of browser cookie reuse |
| 1.6 | `get_session_context` (roles, companies, perms, workflows, formats) | C | ✅ | ⏳ B-09…11 | |
| 1.7 | `dashboard.get_summary` | C | ✅ | ⏳ B-11/12 | v16 dict aggregates |
| 1.8 | Backend tests | — | ✅ | ✅ 14/14 (2026-11-26) | |
| 1.9 | Verify open points (refresh rotation, taxes on API insert, primary contact) | S | ⬜ | ⏳ I-05/11/12 | Integration tests log the actual behaviour |
| 2.1 | Theme + UI kit (light/dark, brand colour, a11y contrast) | — | ✅ | ✅ U-19 | |
| 2.2 | i18n | — | ✅ | n/a | English. All strings in `en.json` |
| 2.3 | API client, error normaliser, logger with redaction | S | ✅ | ✅ U-01…05 | |
| 2.4 | Server setup screen | S + C | ✅ | ⏳ M-01 | |
| 2.5 | OAuth PKCE login | S | ✅ | ⏳ I-05, M-02…04 | |
| 2.6 | Refresh (single-flight) + logout (revoke) | S | ✅ | ✅ U-06…12, ⏳ I-05/06 | |
| 2.7 | Network handling (NetInfo, offline banner, transient-only retry) | — | ✅ | ⏳ M-12/13 | |
| 3.1 | Session context + company switcher | C | ✅ | ⏳ M-07 | |
| 3.2 | Module registry + permission-gated tabs/actions | — | ✅ | ⏳ M-06 | |
| 3.3 | Profile / More screen (theme, version, privacy link, sign out) | — | ✅ | ⬜ | |
| 3.4 | Role-based dashboard (KPIs, quick actions, recent SOs) | C | ✅ | ⏳ I-09 | |
| 4 | Customers: list/search/filters, detail (contacts, addresses, SOs), create (meta-driven extra mandatory fields, idempotent) | S | ✅ | ⏳ I-10/11, M-08/09 | |
| 5 | Items: list/filters, detail (stock by warehouse, selling prices) | S | ✅ | ⬜ | |
| 6 | Sales Orders: list/filters, detail, create/edit draft, submit / workflow / cancel | S | ✅ | ⏳ I-12/13, M-10/11 | Prices & taxes computed by ERPNext |
| 7 | Testing & QA | — | 🟨 | ✅ 49 unit · ✅ 14 backend · ✅ 14 integration · ⏳ device | See TEST_CASES.md |
| 8.1 | `eas.json` (dev APK, preview APK, prod AAB / iOS), remote versioning | — | ✅ | ⬜ | First EAS build needs the user's Expo account |
| 8.2 | GitHub CI (lint, typecheck, tests, bundle, ruff) + manual EAS build workflow | — | ✅ | ⬜ | Runs once pushed to GitHub |
| 8.3 | Deployment guide (backend, EAS, Play, App Store, privacy) | — | ✅ | n/a | Store rules checked 2026-11-25 |
| 8.4 | Icons / splash with client branding | — | 🟨 | ⬜ | Splash now uses the Sanskar wordmark (white variant in dark). **Still needs a square app icon** (1024×1024 + adaptive foreground) |
| S1.0 | Sales360 design system: spec tokens (light/dark), Figtree + IBM Plex Mono, Material icons, text-only status, toast, bottom sheet, FAB | — | ✅ | ✅ U-24/25, screenshots | Spec asks for Material Symbols Rounded; Expo bundles Material Icons (closest, no new dep) |
| S1.1 | Navigation: Home · Customers · Copilot · Orders · More; FAB on Customers & Orders | — | ✅ | ✅ W-01…W-03 | Copilot tab = coming soon |
| S1.2 | Home dashboard (target hero, quick actions, KPIs, week chart) | C `get_home` | ✅ | ✅ B-14…16, W-01 | Visits/AI rows = coming soon |
| S1.3 | Customers list with receivables; Customer 360 | C `get_customer_balances`, `get_customer_summary` | ✅ | ✅ B-17…19, W-02/03 | AI insights = coming soon |
| S1.4 | Catalogue → Cart → Order placed | C `get_catalogue`, `preview_sales_order` + S insert/submit | ✅ | ✅ B-20…24, U-21/22, W-04/05 | Discount approval & AI add-on → later |
| S1.5 | Order history tabs | S | ✅ | ✅ U-23 | ERPNext terms (Draft / To Deliver / Delivered) |
| S1.6 | Collect payment → Receipt (share) | S (Payment Entry draft) | ✅ | ✅ U-20, W-06 | Needs Payment Entry create (Accounts User) |
| S1.7 | More + Settings | — | ✅ | ✅ screenshots | Modules completed in S2 |
| S1.8 | Sales360 demo seed (Aarav Paints) | — | ✅ | ✅ | `tests.seed_sales360.seed` (reset option) |
| S2.0 | HRMS v16 on the dev bench; session `employee`; `hr` / `beat_plan` module flags + patch; HR idempotency fields | S (HRMS) | ✅ | ✅ B-tests | User approved HRMS install 2026-11-30 |
| S2.1 | More menu accordion (tap module → options below) | — | ✅ | ✅ W-07 | |
| S2.2 | Targets (month / FY / item group / incentive) | C `get_targets` | ✅ | ✅ B-26/27, W-08 | |
| S2.3 | Attendance: punch in/out (GPS), calendar, Attendance Request | S (HRMS) | ✅ | ✅ U-26, W-09/10/16 | |
| S2.4 | Leave: balances, applications, apply, holidays | S (HRMS) | ✅ | ✅ W-11/13/16 | |
| S2.5 | Expenses: summary, claims, new claim | S (HRMS) | ✅ | ✅ W-14/16 | Sanctioned amount + cost center sent like desk |
| S2.6 | Beat plan: today (check-in/skip/notes/order), plan a day | C DocType `Sales Beat Plan` + S REST | ✅ | ✅ B-30, U-27, W-12 | |
| S2.7 | Manager workspace: Team, Approvals (leave / expense / attendance request / draft SO) | C `get_team`, `get_approvals` + S submit | ✅ | ✅ B-28/29, W-15/16 | |
| S2.8 | Start / End My Day (selfie), visit timer, geofence, GPS mileage, bill scan | — | ⬜ | ⬜ | Not requested yet; selfie needs expo-camera (new dep) |
| S3 | AI (briefing, copilot, voice order, bill scan, insights) + OTP login | — | ⬜ | ⬜ | **Decision needed:** LLM provider & SMS provider |

## Blockers / needs from user
0. Sales360 phase 3 decisions: LLM provider for AI? Keep OAuth or add OTP (SMS provider)? Client sites need HRMS for the HR modules (DEPLOYMENT_GUIDE §1.2).
1. Run `bench new-site` (MariaDB root password). Everything backend-side is ready to test.
2. Brand assets (app icon 1024×1024, adaptive icon foreground, splash logo).
3. Expo account (for EAS builds) and the Android test phone. Later: GitHub repo, Play Console, Apple Developer (Organization accounts recommended).

### 2026-11-26 — Live dev site
- ERPNext v16 site `erpmobile.localhost` created on a **private MariaDB instance** for this bench (`~/benches/erp-mobile-v16/mariadb`, port 3307) — no system DB root password needed, other benches untouched.
- Logins generated into `~/benches/erp-mobile-v16/dev-credentials.txt` (chmod 600, outside repo).
- After reboot: `bash scripts/start-dev.sh`.

### 2026-11-27 — Sales360 phase S1
- Design spec v3 (Sales360 AI handoff) applied: tokens, fonts, icons, 5-tab navigation, Home, Customers, Customer 360, Catalogue/Cart/Order placed, Orders, Collect/Receipt, More, Settings.
- New custom endpoints `erp_mobile_api.api.sales360` (reasons in API_MAPPING §8); Payment Entry idempotency; `enable_payments` module flag.
- Aarav Paints demo data seeded on erpmobile.localhost; logins appended to `~/benches/erp-mobile-v16/dev-credentials.txt`.
- Tests: unit 67/67, backend 26/26, integration 14/14, web E2E W-01…W-06 (TEST_CASES run log).

### 2026-11-30 — Phase S2 (More menu modules)
- HRMS version-16 installed on the dev bench/site; all bench processes must be restarted after installing it (scheduler crashed with "No module named 'hrms'" until restart).
- More menu: Targets, Attendance, Leave, Expenses, Beat plan, Manager workspace are live, each opening its options below on tap.
- Demo data extended (holidays, leave allocations, attendance, pending approvals, beat plans, item-group targets, second team member Neha Shah).
- Tests: unit 73/73, backend 31/31, integration 14/14, web E2E W-07…W-16.
