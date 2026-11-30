# Implementation Plan

Status: **Approved 2026-11-25** (live status in PROGRESS_TRACKER.md). S = standard ERPNext/Frappe, C = custom (`erp_mobile_api`), M = mobile app code.

## Phase 0 — Environment and project setup
| Task | Description | Technical approach | S/C | Dependencies | Acceptance criteria |
|---|---|---|---|---|---|
| 0.1 | Fresh v16 bench | `bench init --frappe-branch version-16`, ERPNext version-16, ports 8002/9002/11002/13002 at `~/benches/erp-mobile-v16` | S | Python 3.14, MariaDB | `bench start` serves the site, `/api/method/ping` returns pong |
| 0.2 | Dev site + demo data | `bench new-site`, install ERPNext, setup wizard, test users with different roles (Sales User, Sales Manager, Stock User, no-role user), 2 companies | S | 0.1, **MariaDB root password (user)** | Site reachable from the LAN, test users exist |
| 0.3 | Git repo | `git init`, `.gitignore`, `.editorconfig`, conventional commits | — | — | First commit |
| 0.4 | Expo app scaffold | `create-expo-app` (SDK 58, TS, expo-router) in `mobile/`, deps through `npx expo install` | M | Node 24 | `npx expo start` builds, `tsc --noEmit` passes |
| 0.5 | Coding standards | ESLint (expo config) + Prettier, strict TS, path aliases, `npm run check` (lint + type check + tests) | M | 0.4 | `npm run check` passes |
| 0.6 | Env config | `app.config.ts` with `APP_ENV`, `CLIENT`; `.env.example` | M | 0.4 | dev/preview/prod configs resolve |

## Phase 1 — `erp_mobile_api` custom app
| Task | Description | Technical approach | S/C | Dependencies | Acceptance criteria |
|---|---|---|---|---|---|
| 1.1 | App scaffold | `bench new-app erp_mobile_api` in `backend/`, symlinked into the bench | C | 0.1 | Installs on the site |
| 1.2 | Mobile App Settings | Single DocType (§API 7) | C | 1.1 | Editable by System Manager only |
| 1.3 | OAuth client provisioning | `after_install` + "Regenerate" button: public client, Auth Code, PKCE, redirect URIs | C | 1.2 | Client exists, `token_endpoint_auth_method=None` |
| 1.4 | Idempotency custom fields | `mobile_request_id` (unique) on Customer and Sales Order through `create_custom_fields` | C | 1.1 | Duplicate value raises a duplicate-entry error |
| 1.5 | `get_mobile_config` | guest, rate-limited | C | 1.2 | Returns the schema in API_MAPPING 1.2 |
| 1.6 | `get_session_context` | roles, companies, perms, defaults | C | 1.1 | Matches desk permissions for 4 test users |
| 1.7 | `dashboard.get_summary` | permission-aware KPIs | C | 1.6 | Users without a role get no tiles |
| 1.8 | Backend tests | `bench run-tests --app erp_mobile_api` | C | 1.2–1.7 | All tests pass |
| 1.9 | Verify open points | Refresh-token rotation, taxes on API insert, `or_filters`, child-table filters | S | 0.2 | Results recorded in API_MAPPING |

## Phase 2 — Mobile core: connectivity and authentication
| Task | Description | Technical approach | S/C | Dependencies | Acceptance criteria |
|---|---|---|---|---|---|
| 2.1 | Theme + UI kit | tokens, light/dark, base components | M | 0.4 | Storybook-free demo screen renders in both themes |
| 2.2 | i18n | i18next, `en.json`, no hard-coded strings | M | 0.4 | All UI strings come from i18n |
| 2.3 | API client | axios factory, interceptors, error normaliser, logger with redaction | M | 0.4 | Unit tests for error mapping and redaction |
| 2.4 | Server setup screen | URL normalise, https enforcement, ping + config check, server profiles | M | 1.5, 2.3 | Invalid, http (prod) and non-ERPNext URLs are rejected with clear messages |
| 2.5 | OAuth login | expo-auth-session PKCE, SecureStore | M | 1.3, 2.4 | Login works on device. Wrong state or cancel is handled. |
| 2.6 | Refresh + logout | single-flight refresh, revoke, wipe | M | 2.5 | Integration test: expired token is refreshed transparently. Logout revokes the token on the server. |
| 2.7 | Network handling | NetInfo, onlineManager, offline banner, retry/backoff for GETs | M | 2.3 | Airplane-mode test passes |

## Phase 3 — Profile, permissions, dashboard
| 3.1 | Session context + company switcher | Zustand store, revalidated at startup | M | 1.6 | Switching company refilters lists |
|---|---|---|---|---|---|
| 3.2 | Module registry + tab gating | descriptors, permission-gated tabs and actions | M | 3.1 | A Stock User sees no Sales tab |
| 3.3 | Profile screen | user info, roles, server, app version, logout | M | 3.1 | — |
| 3.4 | Role-based dashboard | KPI tiles, recent documents, pull-to-refresh | M | 1.7 | Tiles match the user's permissions |

## Phase 4 — Customers · Phase 5 — Items · Phase 6 — Sales Orders
| Task | Description | Technical approach | S/C | Acceptance criteria |
|---|---|---|---|---|
| 4.1 | Customer list | DocList: infinite scroll, search, filters (group, territory, type, disabled) | S+M | 10k records scroll smoothly. Empty, error and loading states shown. |
| 4.2 | Customer detail | info, contacts, addresses, recent Sales Orders | S+M | — |
| 4.3 | Customer create | RHF + zod, link pickers, meta-driven mandatory fields, idempotency | S+M | Double tap or a retry after timeout creates exactly 1 customer |
| 5.1 | Item list | search, group filter, image thumbnails | S+M | — |
| 5.2 | Item detail | info, stock by warehouse (if permitted), selling prices | S+M | — |
| 6.1 | SO list | status badges with ERPNext colours, filters (status, customer, dates) | S+M | — |
| 6.2 | SO detail | items, taxes, totals, delivery/billing progress, actions | S+M | — |
| 6.3 | SO create/edit draft | customer → items (search + qty) → server-computed totals → save draft | S+M | Prices and taxes match the desk for the same input |
| 6.4 | Submit / workflow / cancel | `submit` or `apply_workflow` by configuration, permission-gated | S+M | Workflow-enabled site shows the workflow actions |

## Phase 7 — Testing and QA (see TEST_CASES.md)
Unit (Jest + RNTL), API integration against the local bench (scripted OAuth via test users), backend tests, security tests, performance (list with 10k records, cold-start time), device tests on Android (physical device or emulator) and iOS (EAS internal build on a device), end-to-end transaction tests, UAT checklist. Results are recorded with real output.

## Phase 8 — Build and deployment
`app.config.ts` white-label, `eas.json` (development / preview APK / production AAB + iOS), icons and splash, versioning (`appVersionSource: remote`, `autoIncrement`), GitHub Actions (lint, type check, test; optional EAS build on tag), DEPLOYMENT_GUIDE covering the backend app, EAS, Play Console, Apple Developer, TestFlight, store listings, privacy/data safety, OTA updates (`expo-updates`). **Nothing is published without the user's approval.**

## Open decisions (need the user)
1. **Dev site creation:** needs the MariaDB root password. Either you run `bench new-site` yourself (command will be provided), or you share the password for this local machine only.
2. **App identity:** display name, Android package / iOS bundle ID, URL scheme. Proposed: `Sanskar ERP`, `com.sanskartechnolab.erp`, `sanskarerp`.
3. **Android device testing:** physical Android phone on the same Wi-Fi with an EAS development build, or install Android Studio + emulator locally (about 10 GB disk; RAM is tight at 15 GB).
4. **Accounts (needed by Phase 8, not blocking now):** Expo account, GitHub repository, Google Play Console, Apple Developer Program.
