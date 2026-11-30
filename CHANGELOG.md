# Changelog

All notable changes are recorded here, following [Keep a Changelog](https://keepachangelog.com/) and SemVer.

## [Unreleased] — mobile 1.0.0 / erp_mobile_api 1.0.0

### 2026-11-30 — Fix: raw HTML (`<br>`) in names
- Customer/item pickers showed Frappe's search description (`name, group, …<br>address`) as the name (cart, collect, beat plan, order form). Link search results are now normalised once in `api/frappe.ts`: `title` = the name desk shows first, `description` = plain one-line details.
- Safety net: the app `Text` component strips HTML tags/entities from any server string before rendering.

### 2026-11-30 — Phase S2: More menu modules
- **More menu** is now an accordion: tapping Targets / Attendance / Leave / Expenses / Beat plan / Manager workspace opens its options right below it.
- **Targets:** month and year-to-date achievement, per item group, incentive estimate from the Sales Person commission rate.
- **Attendance:** punch in/out with GPS (Employee Checkin), month calendar, Attendance Request. **Leave:** balances, my applications, apply, holidays. **Expenses:** summary, my claims, new Expense Claim (multi-line). All through HRMS's own API / standard documents — **requires Frappe HRMS v16** (installed on the dev bench).
- **Beat plan:** new custom DocType `Sales Beat Plan` (+ customer rows); today's beat with check-in (GPS), skip, visit notes, book order; plan a day.
- **Manager workspace:** Team (sales vs target, punch status per member) and Approvals (approve/reject Leave Applications and Expense Claims, approve Attendance Requests, submit draft Sales Orders) with a pending-count badge.
- Backend: `get_targets`, `get_team`, `get_approvals`; `employee` in session context; `hr` / `beat_plan` module flags (+ patch); `mobile_request_id` on Employee Checkin, Attendance Request, Leave Application, Expense Claim and Sales Beat Plan (skipped when HRMS is absent).
- Location permission text updated: location is attached to punch-in/out and customer check-ins (still never in background).
- Removed the "coming soon" placeholder route.

### 2026-11-27 — Sales360 phase S1
- **Design system** from the Sales360 AI spec v3: white/indigo palette with dark mode, Figtree + IBM Plex Mono (`@expo-google-fonts/figtree`, `@expo-google-fonts/ibm-plex-mono` — required by the spec), Material icons, status as coloured text, toast, bottom sheet, FAB, Sanskar logo on login and splash.
- **Navigation:** Home · Customers · Copilot · Orders · More (Items moved under More).
- **Screens:** Home (sales vs Sales Person target, quick actions, KPIs, week chart), Customers with receivables, Customer 360 (contact actions, credit bar, 6-month purchases, activity), Catalogue → Cart (ERPNext preview with GST, credit usage) → Order placed, Order history tabs, Collect payment → Receipt (share), More, Settings. AI, visits and HR rows show "Coming soon".
- **Backend:** `api.sales360` (`get_home`, `get_customer_balances`, `get_customer_summary`, `get_catalogue`, `preview_sales_order`); `mobile_request_id` on Payment Entry; `enable_payments` module flag + patch; Payment Entry / Sales Invoice / Mode of Payment in session permissions.
- **Fix:** orders created through the API now carry the default tax template rows (previously no taxes were applied); also applied to the existing Sales Order form.
- Dev seed `tests.seed_sales360` (Aarav Paints & Coatings Ltd sample data).

### 2026-11-26
- My Location screen (dashboard header + Profile): OpenStreetMap map (WebView native / iframe web, no API key), GPS accuracy badge, address (native reverse geocode), coordinates, refresh, open in Maps. Foreground permission only; background location blocked; location never sent to ERPNext. New deps: expo-location (GPS), react-native-webview (map).
- UI refresh: lighter palette (default theme Light), soft card shadows, dashboard with hero sales card, quick actions, colour number cards and a 6-month sales trend; redesigned Profile tab (avatar, stats, roles, settings rows, theme switch).
- `get_summary` now also returns `so_today`, amounts for To Deliver / To Bill, `currency` and a 6-month `trend` (all via frappe.get_list).
- Dev seed adds demo Sales Orders over 6 months (prices valid from 2020-01-01).
- Preview builds accept http LAN servers (expo-build-properties cleartext); production never.
- Dev site on private MariaDB (port 3307); `scripts/start-dev.sh`.
- First live test run: backend 14/14, integration 14/14; test expectations aligned with standard ERPNext v16 permissions.
- Integration Jest env restores Node fetch (jest-expo overrides it).
- Idempotency: unique index + validate hook (replaces unique custom field); SQLite not viable for ERPNext (MariaDB-only SQL).

### Added — backend (`erp_mobile_api`, Frappe/ERPNext v16)
- Mobile App Settings (Single DocType): kill switch, branding, minimum app version, privacy policy URL, redirect URIs, module toggles.
- Automatic, idempotent provisioning of a **public OAuth client** (Authorization Code + PKCE, no secret).
- `api.config.get_mobile_config` (guest, rate-limited, public data only).
- `api.auth.start_login`: fresh-login entry that never reuses a stale browser session; strict client/redirect/PKCE checks.
- `before_request` hook enforcing S256 PKCE for the mobile client.
- `api.session.get_session_context`: roles, permitted companies, DocType permissions, modules, active workflows, defaults, formats.
- `api.dashboard.get_summary`: permission-aware KPIs (v16 dict aggregates via `frappe.get_list`).
- Unique `mobile_request_id` custom field on Customer and Sales Order (duplicate-submission prevention).
- Dev/UAT seed script and a 13-case backend test suite.

### Added — mobile app (Expo SDK 58)
- White-label `app.config.ts` (`CLIENT`, `APP_ENV`) with separate dev/preview/prod IDs and URL schemes.
- Server setup with HTTPS enforcement and trusted-server checks; multiple server profiles.
- OAuth 2.0 PKCE sign-in through ERPNext's login page; tokens in SecureStore; proactive and single-flight refresh; revoke on logout; automatic sign-out on expiry.
- Central axios client, error normaliser (v1/v2/OAuth formats), redacting logger, React Query (offline-aware, transient-only retries, no write retries).
- Design system (light/dark, brand colour with automatic contrast), accessible components, i18n.
- Role-based dashboard, company switcher, profile/More screen.
- Customers, Items and Sales Orders modules (list/search/filter/paginate, details, create, draft edit, submit, workflow actions, cancel).
- `eas.json` profiles, GitHub CI and a manual EAS build workflow.
- 49 unit tests; 13 live API integration tests (written, pending a site).

### Notes
- 2026-11-25: scope set to Frappe/ERPNext **v16 only**. Fresh bench `~/benches/erp-mobile-v16` created (Frappe 16.61.0 / ERPNext 16.60.0).
