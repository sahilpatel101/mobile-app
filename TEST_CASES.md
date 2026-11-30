# Test Cases & Results

Only executed results are recorded as ✅/❌. ⏳ means the test is written but **not yet executed**. The usual blocker is that the dev site doesn't exist yet: `bench new-site` needs the MariaDB root password. ⬜ means planned and not yet automated.

## Summary (last run 2026-11-30)

| Suite | Command | Result |
|---|---|---|
| Mobile unit tests (Jest) | `cd mobile && npm test` | ✅ **77 / 77 passed** (6 suites, 2026-11-30) |
| TypeScript strict type check | `npm run typecheck` | ✅ 0 errors |
| ESLint (expo + prettier) | `npm run lint` | ✅ 0 problems |
| expo-doctor | `npx expo-doctor` | ⚠️ 19 / 20 (2026-11-27): newer Expo patch releases published upstream (expo 58.1.0 etc.); not upgraded without approval |
| Production Android JS bundle | `APP_ENV=production npx expo export -p android` | ✅ compiled (Hermes bytecode 4.3 MB) |
| Bundle secret scan | `strings bundle \| grep …` | ✅ no secrets / LAN IPs / emails (only library field name `client_secret`) |
| Backend compile + import (Python 3.14, bench env) | `py_compile` + import | ✅ |
| Backend lint | `ruff check .` | ✅ |
| npm audit (prod deps) | `npm audit --omit=dev` | ⚠️ 2 moderate (glob/minimatch via Jest/Expo CLI tooling; not in the app bundle) |
| Backend tests (Frappe) | `bench --site <test-site> run-tests --app erp_mobile_api` | ✅ 31/31 passed (2026-11-30, erpmobile.localhost with HRMS v16) |
| API integration (live v16 site) | `ERP_URL=… ERP_PASSWORD=… npm run test:integration` | ✅ 14/14 passed (2026-11-30, regression after HRMS + phase S2) |
| Web preview E2E (Sales360) | headless Chrome over CDP, demo users, 390×844 | ✅ W-01…W-06 (2026-11-27), W-07…W-16 (2026-11-30), see run logs |
| Device tests Android / iOS | EAS dev/preview build | ⏳ needs device + EAS account |

---

## 1. Unit tests (executed ✅)

| ID | Area | Case | File | Result |
|---|---|---|---|---|
| U-01 | Errors | v2 `errors[]`, v1 `_server_messages`, OAuth `error`, `exception` fallback parsed; HTML stripped; dedupe | `__tests__/errors.test.ts` | ✅ |
| U-02 | Errors | HTTP status / exc_type → kind (401 auth, 403 permission, 404, 417 validation, Duplicate/Timestamp → conflict, 429, 5xx, invalid_grant → auth) | errors.test.ts | ✅ |
| U-03 | Errors | Network / timeout / cancel mapping; only transient errors retryable | errors.test.ts | ✅ |
| U-04 | Security | Server URL normalisation: https added; http rejected unless dev; credentials, paths, ftp, `javascript:` rejected | `__tests__/security.test.ts` | ✅ |
| U-05 | Security | Logger redacts Authorization/tokens/code_verifier/password keys at depth, plus Bearer tokens, token query params and emails inside strings | security.test.ts | ✅ |
| U-06 | Auth | Token response parsing (expiry, default lifetime, missing token) | `__tests__/tokenManager.test.ts` | ✅ |
| U-07 | Auth | Proactive refresh inside 60 s margin; persisted to SecureStore | tokenManager.test.ts | ✅ |
| U-08 | Auth | **Single-flight**: concurrent callers trigger exactly one refresh | tokenManager.test.ts | ✅ |
| U-09 | Auth | No second refresh if another call already replaced the failed token | tokenManager.test.ts | ✅ |
| U-10 | Auth | Rejected refresh token, then session expired: tokens wiped, listener notified | tokenManager.test.ts | ✅ |
| U-11 | Auth | Network failure during refresh keeps tokens (no forced logout offline) | tokenManager.test.ts | ✅ |
| U-12 | Auth | Sign-out revokes access + refresh token and clears storage | tokenManager.test.ts | ✅ |
| U-13 | Lists | Company scoping only for company DocTypes; quick filters; base filters | `__tests__/logic.test.ts` | ✅ |
| U-14 | Lists | OR-search filters, LIKE wildcard escaping | logic.test.ts | ✅ |
| U-15 | Format | Western / Indian lakh grouping, EU separators, currency, compact (K/M, L/Cr) | logic.test.ts | ✅ |
| U-16 | Format | Site date formats; local date → ISO without UTC shift | logic.test.ts | ✅ |
| U-17 | Sales | Qty parsing (comma decimals, invalid); status from docstatus | logic.test.ts | ✅ |
| U-18 | Version | Minimum app version comparison (semver-ish) | logic.test.ts | ✅ |
| U-19 | A11y | Text tokens ≥ 4.5:1 contrast (light/dark); brand colour always gets a readable foreground | logic.test.ts | ✅ |
| U-20 | Collect | Oldest-due-first allocation, caps at outstanding, zero/negative/NaN, paise rounding | `__tests__/sales360.test.ts` | ✅ |
| U-21 | Cart | One customer per cart, request id renewed on customer switch / after order, qty floor/cap/remove, estimate | sales360.test.ts | ✅ |
| U-22 | Cart | Credit usage (outstanding + order vs limit, no limit → hidden), ratio clamping | sales360.test.ts | ✅ |
| U-23 | Orders | Order history tab → ERPNext filters | sales360.test.ts | ✅ |
| U-24 | A11y | Sales360 palette: muted text on surface2, status colours, primary-as-text ≥ 4.5:1 in light and dark for any brand | sales360.test.ts | ✅ |
| U-25 | Format | Compact lakh with 2 decimals (₹13.86L) | sales360.test.ts | ✅ |
| U-26 | HR | Monday-first month grid (padding, leap year), status counts, IN/OUT alternation | `__tests__/hr.test.ts` | ✅ |
| U-27 | Beat | Update payload keeps child names and never sends visit time; day strip across month end | hr.test.ts | ✅ |
| U-28 | Security/UI | Link search result → clean title + plain details (customer, item, fallbacks); markup detection doesn't touch "a < b" | security.test.ts | ✅ |

## 2. Backend tests (`erp_mobile_api/tests/test_mobile_api.py`) ✅ 14/14 (2026-11-26)

| ID | Case | Expected |
|---|---|---|
| B-01 | Setup creates public OAuth client (auth method None, Auth Code, Code, redirect URIs) | pass |
| B-02 | Setup is idempotent (no duplicate OAuth clients) | pass |
| B-03 | `mobile_request_id` exists on Customer & Sales Order, unique, no_copy | pass |
| B-04 | Settings reject http:// and malformed redirect URIs | ValidationError |
| B-05 | Guest config exposes only public data (major version only, no secret) | pass |
| B-06 | Disabled settings hide client_id | pass |
| B-07 | `start_login` redirects only to the authorize endpoint | pass |
| B-08 | `start_login` rejects a foreign client, a foreign redirect, missing PKCE, and `plain` PKCE | PermissionError |
| B-09 | Sales User context: roles, perms, modules, **company restricted by User Permission** | pass |
| B-10 | Stock User has no sales module / SO read | pass |
| B-11 | No-role user: no modules, no dashboard tiles | pass |
| B-12 | Dashboard rejects a company outside the user's permissions | PermissionError |
| B-13 | Duplicate `mobile_request_id` rejected; empty IDs don't collide (desk-created docs) | pass |

### Sales360 backend tests (`erp_mobile_api/tests/test_sales360.py`) ✅ 12/12 (2026-11-27)

| ID | Test | Expected |
|---|---|---|
| B-14 | Home uses the user's own Sales Person and monthly target | target ≈ ₹18L, 6 week days |
| B-15 | Home rejects a company outside the user's permissions | PermissionError |
| B-16 | Home hides collections / receivables without permission (Stock User) | `null` |
| B-17 | Customer summary: credit limit, overdue, 6 months, ≤ 8 activity rows newest first | pass |
| B-18 | Customer summary for a customer of another company (User Permission) | PermissionError |
| B-19 | Balances ignore unknown names / non-strings; non-list input | ValidationError |
| B-20 | Catalogue: price, stock, out-of-stock 0, groups, item-group filter | pass |
| B-21 | Catalogue search + page size clamp; no groups while searching | pass |
| B-22 | Preview applies default tax template and saves nothing | no new SO |
| B-23 | Insert with preview `template_taxes` → grand total equals preview | pass |
| B-24 | Preview validation: no lines, qty 0, foreign company, no SO create | ValidationError / PermissionError |
| B-25 | Manager with a group Sales Person gets a home summary | pass |
| B-26 | Targets: month/FY, item-group rows, incentive = achieved × commission | pass |
| B-27 | Sales User can't read another Sales Person's targets | PermissionError |
| B-28 | Team: team lead sees members; Sales User refused | pass / PermissionError |
| B-29 | Approvals only list documents where the user is the approver | pass |
| B-30 | Sales Beat Plan: counts, visit time stamped once and kept, one plan per day, no duplicate customer, can't plan for another employee | pass / ValidationError / PermissionError |

## 3. API integration tests (`mobile/__tests__/integration`) ✅ 14/14 (2026-11-26)

These run the app's real API layer against the live v16 site. Only the browser login is simulated.

| ID | Type | Case |
|---|---|---|
| I-01 | Integration | Server discovery: v16, enabled, client_id, redirect URI registered |
| I-02 | Security | Authorize **without PKCE** for the mobile client → 403 (`enforce_pkce` hook) |
| I-03 | Security | Unregistered redirect URI → no redirect |
| I-04 | Security | Wrong `code_verifier` rejected; auth code cannot be reused |
| I-05 | Auth | Full sign-in → session context → refresh → (records refresh-token rotation behaviour) → revoke → 401 |
| I-06 | Auth | Invalid access token → HTTP client refreshes transparently on 401 and retries |
| I-07 | Authz | Stock User → `getList('Sales Order')` returns **permission** error from the server |
| I-08 | Authz | Sales User sees only their permitted Company |
| I-09 | Functional | Dashboard summary tiles for the role |
| I-10 | Functional | Customer list pagination, OR search, link search |
| I-11 | Functional + duplicate prevention | Create customer; retry with the same request ID returns the **same** document (1 record). Records whether the primary contact is created. |
| I-12 | E2E transaction | Item price preview = 180; SO draft with ERPNext-computed rates/net total (2×180+420); retry → same SO; submit; cancel blocked for Sales User. Records tax behaviour. |
| I-13 | Validation | Invalid customer → `validation` error with ERPNext's message |

## 4. Manual / device test checklist (UAT) ⬜

Run on a **development** build first, then on a **preview** build (Android APK + iOS TestFlight internal).

| ID | Area | Steps | Expected |
|---|---|---|---|
| M-01 | Server setup | Enter `erp.example.com` (non-ERPNext), a wrong host, `http://` (preview build) | Clear errors; http refused in preview/prod |
| M-02 | Login | Sign in via ERPNext page (incl. 2FA user) | Returns to app, dashboard shows |
| M-03 | Login | Cancel the browser | "Sign-in was cancelled", app usable |
| M-04 | Login | Log out, sign in as a different user | Fresh login page (no silent reuse of the previous browser session) |
| M-05 | Session | Disable user in desk while signed in | Next action → signed out with message |
| M-06 | Roles | Stock User / no-role user | Sales tab hidden / empty dashboard message |
| M-07 | Company | Multi-company manager switches company | Lists + dashboard re-filter |
| M-08 | Lists | Scroll 200+ customers, search, quick filters, pull to refresh | Smooth, correct, end-of-list shown |
| M-09 | Customer | Create with invalid email, then valid; double-tap Save | Inline error; exactly one customer |
| M-10 | Sales Order | Create (2 items), edit draft, submit; compare totals with desk | Identical to desk |
| M-11 | Workflow | Activate SO workflow on site, re-login | Workflow actions instead of Submit |
| M-12 | Network | Airplane mode on lists/detail/create | Offline banner, cached data, create disabled |
| M-13 | Slow network | Throttle (3G) during Save, kill network mid-request, retry | No duplicate document |
| M-14 | Theme | Light/dark/system; large font size (accessibility) | Readable, no clipped buttons |
| M-15 | Screen reader | TalkBack / VoiceOver on login, list, form | All controls labelled |
| M-16 | Version gate | Set Minimum App Version above the build | "Please update" and sign-in blocked |
| M-17 | Platforms | Android 10–16 phones, small screen; iPhone + iPad | Layout OK |
| M-18 | Sales360 Home | Sales user with/without Sales Person + target; manager | Hero shows target only when set; sections hidden without permission |
| M-19 | Book order | Catalogue → cart → place order above the credit limit | Draft kept, reason shown; no duplicate on retry |
| M-20 | Collect | Cash (no ref), UPI/Cheque (ref required), partial / over-payment (advance), double-tap Save | One draft Payment Entry; allocations match desk |
| M-21 | Receipt | Share to WhatsApp | Text receipt in chat |
| M-22 | Dark mode | All Sales360 screens | Readable (primary icons lightened), logo white on splash |

## 5. Security test register

| ID | Check | Status |
|---|---|---|
| S-01 | No credentials/secrets in repo (`git grep`) or bundle | ✅ bundle scan; repo has no secrets (`.env*` ignored) |
| S-02 | Tokens only in SecureStore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`); AsyncStorage holds non-secret state only | ✅ code review + U-07/U-12 |
| S-03 | PKCE mandatory, code reuse/wrong verifier rejected | ⏳ I-02, I-04, B-08 |
| S-04 | HTTPS enforced in non-dev builds | ✅ U-04 + config (`allowInsecureHttp=false` in production config verified via `expo config`) |
| S-05 | Server-side permission enforcement (not UI-only) | ⏳ I-07, I-08, B-09…B-12 |
| S-06 | Log redaction | ✅ U-05 |
| S-07 | POST/PUT never auto-retried; idempotent creates | ✅ code (React Query `mutations.retry=false`) + ⏳ I-11/I-12 |
| S-08 | Dependency audit | ⚠️ 2 moderate in dev tooling only |

## 6. Performance (planned) ⬜
- List of 10,000 customers: first page < 1.5 s on 4G and smooth scroll (FlashList, 20/page, only list columns).
- Cold start to dashboard with cached session: target < 2.5 s on a mid-range Android device.
- Bundle size: JS 4.3 MB Hermes bytecode (baseline recorded 2026-11-25).

## Run log — 2026-11-26 (first live run, ERPNext v16 on erpmobile.localhost)
- Backend: 14/14 ✅. Integration: 14/14 ✅ (after the corrections below).
- First integration run: 10/13. All 3 failures were **wrong test assumptions**, not app bugs; tests corrected to standard ERPNext v16 behaviour:
  - Stock User *can read* Sales Orders (read-only; no create). Backend test renamed `test_stock_user_gets_read_only_sales_orders`.
  - Sales User *can cancel* submitted Sales Orders (standard DocPerm).
  - `revoke_token` with an unknown token returns 403 → `revokeToken` resolves `false` (never throws).
  - A user with no ERPNext roles becomes a Website User and is refused at OAuth authorize (400) — OAuth Client `allowed_roles` defaults to System User. New test.
- jest-expo replaces global `fetch` with expo/fetch; integration config now uses `jest.integration.env.js` + `jest.integration.setup.js` to restore Node's fetch.
- Observed open points: refresh rotation → old refresh token **still valid** after refresh; taxes on API insert → none applied (no default tax template in seed); customer primary contact → created with mobile_no.

## Run log — 2026-11-27 (Sales360 phase S1)
- Unit 67/67 ✅ (18 new). Lint 0 / TypeScript 0 errors. Backend 26/26 ✅ (12 new). Integration 14/14 ✅ (regression).
- Web preview E2E (headless Chrome via CDP, signed in as rohan.mehta@example.com through real OAuth PKCE, 390×844):
  - W-01 Home: ₹16.53L of ₹18L (92 %), orders today, collected today, overdue, week chart ✅
  - W-02 Customers: receivables per row ✅ · W-03 Customer 360: credit bar, overdue, purchases, activity ✅
  - W-04 Catalogue → cart: ERPNext preview with GST 18 % ✅ · W-05 Place order → SAL-ORD-2026-00040 submitted, taxes applied, owner = user, mobile_request_id stored ✅
  - W-06 Collect (UPI + reference) → ACC-PAY-2026-00012 Draft, allocated to the overdue invoice; receipt screen ✅
  - Light and dark mode screenshots reviewed. Found and fixed: indigo primary as text/icon failed contrast in dark mode (now lightened `primaryFg`, test U-24).
- Open point resolved: taxes on API insert — template rows must be sent with the document (API_MAPPING §8.5a).
- Not run: device builds (no Android SDK locally; EAS needs the user's account).

## Run log — 2026-11-30 (phase S2: More menu modules, HRMS installed)
- HRMS version-16 installed on erpmobile.localhost (user decision). Unit 73/73 ✅ · backend 31/31 ✅ · integration 14/14 ✅ · ruff ✅ · lint/TS 0.
- Web preview E2E (rohan.mehta = Sales User + Employee; kavita.desai = Sales Manager + approvers):
  - W-07 More: modules open their options below on tap (accordion, one open at a time), light + dark ✅
  - W-08 Targets: 78 % month, item groups, incentive ✅ · W-09 Punch out with GPS (15 m) → Employee Checkin OUT ✅
  - W-10 Attendance calendar (present/half day/absent/holidays) ✅ · W-11 Leave balances + applications, Holidays ✅
  - W-12 Beat plan: check-in with GPS on a stop ✅ — **bug found & fixed:** saving re-stamped visit time of earlier visits (server now keeps it; B-30)
  - W-13 Apply for leave → HR-LAP-2026-00002 (Open, approver Kavita, mobile_request_id) ✅
  - W-14 New Expense Claim → saved ✅ — **bugs found & fixed:** sanctioned amount 0 and missing Cost Center made approval book ₹0 / fail; app now sends both like the desk form (re-tested: HR-EXP-2026-00001 approved → Submitted/Unpaid ₹1,170; HR-EXP-2026-00002 created with cost center)
  - W-15 Team (Neha, Rohan: sales vs target, punch status) ✅ · W-16 Approvals: Attendance Request submitted (13 Nov → Present), two Leave Applications approved + submitted, Expense Claim approved ✅
- UI fixes from screenshots: beat "Book order" button truncated; forms now return to their list after saving; "no orders this week" note on Home.
- W-17 (HTML fix): Book order without customer → picker shows clean names → cart header "Gujarat Home Decor" (was name + address with `<br>`) ✅
