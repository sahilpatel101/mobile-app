# Solution Architecture — ERPNext Mobile App

Status: **Approved 2026-11-25 · implemented (MVP)** · Target: **Frappe / ERPNext v16 only**

## 1. Goals and non-goals

**Goals**
- One React Native (Expo) codebase for Android and iOS.
- ERPNext is the only backend and the source of truth. No extra server, no extra database.
- Reusable across clients: server URL is configured at runtime, branding is configured per build and per server.
- All business logic (pricing, taxes, stock, accounting, workflows, validations, permissions) stays in ERPNext.

**Non-goals for the MVP**
- Offline writes (the architecture leaves room for them; see §9).
- Supporting Frappe v15 or older. The user decided on 2026-11-25 to target v16 only.

## 2. Environment findings (2026-11-25)

| Area | Finding | Impact |
|---|---|---|
| OS | Ubuntu 22.04, 15 GB RAM, 41 GB disk free | Linux development is possible. iOS builds must run in EAS cloud. |
| Node / npm / yarn | 24.15 / 11.12 / 1.22 | Works with Expo SDK 58. |
| Python | 3.14.4 (uv) | Required by Frappe v16 (`>=3.14,<3.15`). |
| MariaDB / Redis | 10.6.23 / 6.0.16 | Meets bench requirements. |
| bench CLI | 5.31.0 | OK. |
| Existing benches | SMK-ERPNext (v16.36 / 16.37, has unrelated custom apps), ERPNext-1 (v15) | The user asked for a **new, dedicated v16 bench**: `~/benches/erp-mobile-v16`, **Frappe 16.61.0 / ERPNext 16.60.0** (ports 8002 / 9002 / 11002 / 13002). |
| Java, Android SDK, adb, emulator | **Not installed** | We can't run a local Android emulator. Options are listed in IMPLEMENTATION_PLAN §Open decisions. |
| watchman | Not installed | Optional; Metro falls back to its own file watcher. |
| gh CLI, eas-cli | Not installed | eas-cli will be a project devDependency, so no global install is needed. gh is optional. |
| Latest stable stack | expo 58.0.26, react-native 0.88.1, react 19.3.1, expo-router 58, @tanstack/react-query 5.108, zustand 5.1, axios 1.21 | Versions are pinned with `npx expo install` so they match the SDK. |

## 3. Open-source evaluation

| Candidate | Verdict | Reason |
|---|---|---|
| `frappe-react-sdk` | Rejected | Built for web, uses SWR (would duplicate React Query), and assumes cookie sessions. |
| `frappe-js-sdk` | Rejected | Thin axios wrapper. A typed client of about 200 lines gives us interceptors, refresh handling and error normalisation without an extra dependency. |
| Frappe's own mobile apps (Frappe HR, CRM PWAs; Flutter "frappe/mobile") | Not reusable | Different stack (Vue PWA / Flutter). Their API usage was useful as reference only. |
| `expo-auth-session` + `expo-web-browser` | **Adopted** | Standard OAuth 2.0 PKCE support, uses the system browser (ASWebAuthenticationSession / Custom Tabs). |
| `@shopify/flash-list` | **Adopted** | Recycling list that handles large ERPNext datasets well. Supported by Expo. |
| `react-hook-form` + `zod` | **Adopted** | Small and well proven for transaction forms. |
| UI kits (Paper, Tamagui, NativeBase) | Rejected | Heavy and opinionated. We use a small token-based design system with `@expo/vector-icons`, which ships with Expo. |
| `i18next` + `react-i18next` | **Adopted** | Multilingual from day one. English first; Frappe translations can be added later. |
| Sentry or other paid monitoring | Deferred | Not needed for the MVP. The logger has a pluggable sink. |

## 4. High-level architecture

```
┌──────────────────────── Mobile app (Expo / RN / TS) ───────────────────────┐
│ app/ (expo-router screens)                                                  │
│   └─ feature modules (customers, items, sales-orders, dashboard, profile)  │
│        └─ module registry (DocType descriptors → generic list/detail UI)    │
│ state:  React Query (server state, cache)  ·  Zustand (session, server, UI) │
│ api:    axios client → auth interceptor → error normaliser → logger         │
│ secure: expo-secure-store (tokens) · netinfo (connectivity)                 │
└───────────────┬─────────────────────────────────────────────────────────────┘
                │ HTTPS · OAuth2 Bearer token
┌───────────────▼──────────── ERPNext v16 site (per client) ─────────────────┐
│ Standard: /api/v2/document/*  /api/v2/method/*  oauth2.* endpoints          │
│ Custom app erp_mobile_api (only where needed):                              │
│   • Mobile App Settings (Single DocType): OAuth client, branding,           │
│     min app version, module toggles                                         │
│   • get_mobile_config (guest)  • get_session_context  • dashboard summary   │
│   • custom field mobile_request_id (idempotency) on Customer, Sales Order   │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Repository layout

```
Sanskar - Mobile App/            (git repo)
├── *.md                         project documentation (10 deliverables)
├── mobile/                      Expo app
│   ├── src/app/                 expo-router routes (SDK 58 template location)
│   │   ├── _layout.tsx          providers (Query, Theme, i18n, auth gate)
│   │   ├── (auth)/server.tsx    server URL setup
│   │   ├── (auth)/login.tsx     OAuth sign-in
│   │   └── (app)/(tabs)/        Home · Sales · Customers · Items · More
│   ├── src/
│   │   ├── api/                 client.ts, frappe.ts (generic doc API), auth.ts, errors.ts
│   │   ├── modules/             registry.ts + per-module hooks, types, field config
│   │   ├── components/ui/       Button, TextField, Card, ListRow, Badge, Sheet, LinkPicker…
│   │   ├── components/data/     DocList (infinite + search + filters), StateViews
│   │   ├── stores/              session, server, preferences (zustand)
│   │   ├── theme/               tokens, light/dark, brand overrides
│   │   ├── i18n/                en.json, setup
│   │   └── lib/                 logger, idempotency, format, env
│   ├── clients/<client>/        white-label build config (name, ids, icons, colours)
│   ├── app.config.ts · eas.json
│   └── __tests__/
└── backend/erp_mobile_api/      Frappe app (published as its own GitHub repo for bench get-app)
```

## 5. Key design decisions

### 5.1 Dynamic server configuration and multiple clients
1. The user enters a server URL. The app normalises it (adds `https://`, strips trailing slashes).
2. The app calls `GET /api/method/frappe.ping`, then `GET /api/v2/method/erp_mobile_api.api.config.get_mobile_config`. This returns the OAuth `client_id`, scopes, branding, the minimum app version and the API version. It also confirms that this is a supported v16 server with `erp_mobile_api` installed.
3. Server profiles are kept in a list, so one install can switch between client sites. Tokens are stored per server.
4. **Build-time white-label:** `clients/<client>/config.ts` sets the app name, bundle ID, URL scheme, icons, splash screen and an optional locked server URL. `app.config.ts` reads it through `CLIENT=<client>`.
5. **Runtime branding:** the logo, primary colour and app title come from the server's Mobile App Settings.

### 5.2 Multiple companies
- `get_session_context` returns the companies the user may access (User Permissions on Company, or all companies if there are none) and their default company.
- The selected company is stored in the session store. List queries add a `company` filter for DocTypes that have a company field, and new transactions default to it.
- ERPNext still enforces access on the server. The client-side filter only improves the experience.

### 5.3 Role-based module visibility
- Visibility comes from **real DocType permissions**, not a parallel role matrix. `get_session_context` returns `{doctype: {read, create, write, submit, cancel, delete}}` for every DocType in the module registry (it uses `frappe.has_permission` / `frappe.permissions.get_doc_permissions`).
- A module is shown when the user has `read` on its main DocType. Buttons such as "New", "Submit" and "Cancel" are gated by the matching permission. An administrator can also switch a module off globally in Mobile App Settings.

### 5.4 Extending to new DocTypes
Each module is a **descriptor** in `src/modules/registry.ts`:
```ts
{ key, doctype, title, icon, route, listFields, titleField, subtitleFields,
  statusField, searchFields, defaultFilters, filterDefs, companyScoped, detailSections }
```
Generic `DocList` and `DocDetail` components render any descriptor. Adding a read-only module for a standard or custom DocType means adding one descriptor. Create and edit flows can be added per module when needed. This is the extension point for CRM, Purchase, Inventory, Manufacturing, Accounts, HRMS and DMS.

### 5.5 Centralised API layer
- One axios instance per active server. Its interceptors:
  - attach the Bearer token;
  - refresh the token before it expires;
  - on a 401, run a **single-flight refresh**, retry once, then sign the user out;
  - normalise errors.
- `frappe.ts` exposes `getList`, `getCount`, `getDoc`, `insert`, `update`, `submit`, `cancel`, `call(method, args)`, `searchLink` and `getTransitions`/`applyWorkflow`. Feature code never calls axios directly.
- The error normaliser turns Frappe responses (`exc_type`, `_server_messages`, `exception`, HTTP status) into `AppError {kind: network|timeout|auth|permission|validation|not_found|conflict|server, message, details}`. Validation messages from ERPNext reach the user unchanged, which keeps ERPNext's wording.

### 5.6 State management
- **React Query** holds all server data. Masters have `staleTime` of 5 minutes, transactions 30 seconds. Lists use `useInfiniteQuery` (start/limit), and queries pause while offline through `onlineManager` + NetInfo.
- **Zustand** holds client state: the active server, session context, selected company and preferences such as theme and language. Only non-secret data is persisted (to AsyncStorage). Tokens are stored **only** in SecureStore.

### 5.7 Transaction safety (no duplicate submissions)
1. The submit button is disabled while a request is running, and the mutation itself guards against re-entry.
2. Each create form generates a UUID `mobile_request_id` when it opens. The value is stored in a **unique** custom field on the document.
3. A retry after a timeout sends the same ID. If the server already created the document, the unique constraint rejects the second insert. The app then fetches the existing document by `mobile_request_id` and shows it.
4. GET requests are retried automatically with exponential backoff. POST, PUT and DELETE requests are **never** retried automatically.

### 5.8 Sales Order flow (logic stays in ERPNext)
1. Pick a customer (search_link), set the date and delivery date (company comes from the selection).
2. Add items. The preview rate comes from `erpnext.stock.get_item_details.get_item_details`.
3. **Save draft:** insert with docstatus 0. ERPNext fills prices, discounts, taxes and totals. The app shows what the server returns.
4. **Submit:** if a Workflow is active, the app shows the actions from `frappe.model.workflow.get_transitions` and applies them with `apply_workflow`. Otherwise it submits normally, when the user has permission.

### 5.9 Network handling
- NetInfo feeds a global offline banner and React Query's online manager.
- Axios timeout: 20 s. After that the user sees a "Retry" action.
- While offline, cached screens stay readable and create actions are disabled with an explanation.

## 6. Environments

| Env | Build profile | Server | HTTP allowed |
|---|---|---|---|
| development | `development` (dev client) | local bench on the LAN, e.g. `http://192.168.x.x:8002` | yes (dev only) |
| staging | `preview` (APK / internal TestFlight) | client UAT site | no |
| production | `production` (AAB / App Store) | client production site | no |

`APP_ENV` is set in `eas.json` and read in `app.config.ts`. No secrets are needed in the app. The OAuth client is public and uses PKCE.

## 7. UI/UX
- Bottom tabs: **Home** (role dashboard) · **Sales** · **Customers** · **Items** · **More** (profile, company switch, server, settings, future modules). Tabs are hidden when the user lacks permission.
- Design tokens cover colour, spacing, radius and typography. Light and dark themes follow the system setting, with a manual override. The brand colour is overridable.
- Shared building blocks: Screen, Header, ListRow, Card, KPI tile, Badge (ERPNext status colours), form fields (text, number, date, select, link picker), bottom sheet filters, skeleton/empty/error states.
- Accessibility: minimum 44 pt touch targets, `accessibilityLabel`s, dynamic font scaling, WCAG AA contrast for tokens.
- Field labels and status names use ERPNext terminology.

## 8. Performance
- Lists request only the columns they display, 20 rows per page, rendered with FlashList.
- Search is debounced by 300 ms.
- Detail screens are pre-filled from list data while the full document loads.
- Startup: tokens and the cached session context are restored first, and the context is revalidated in the background. Screens are lazy-loaded by expo-router.
- Builds use Hermes, keep dependencies to a minimum, and EAS produces App Bundles.

## 9. Future readiness
| Capability | Prepared by |
|---|---|
| Offline sync | React Query persister (cache), idempotent `mobile_request_id`, mutation-queue design in place |
| Barcode scanning | `expo-camera` (barcode scanning built in), item lookup by `barcode` field |
| GPS | `expo-location`, stored in custom fields on visits or orders |
| Push notifications | `expo-notifications` + a token registry DocType in `erp_mobile_api`. Delivery through the free Expo push service. |
| More modules | Registry descriptors (§5.4) and per-module create flows |

## 10. Architectural risks

| Risk | Mitigation |
|---|---|
| v16 `authenticate_client` never checks the client secret at the token endpoint (verified in source) | We treat the client as public on purpose and require PKCE. Authorisation codes issued with a `code_challenge` can't be exchanged without the verifier (verified in `validate_code`). |
| Another app could register the same custom URL scheme on Android | PKCE makes a stolen code useless. Android App Links / iOS Universal Links can be added per client later. |
| Default access-token lifetime is 1 hour (oauthlib default); refresh-token rotation **verify** in Phase 1 | Proactive refresh plus single-flight refresh on 401 (integration-tested). |
| ERPNext taxes may not be applied when a Sales Order is inserted through the API (**verify**) | Fallback: fetch `taxes_and_charges` server-side in `erp_mobile_api` (no core change). |
| No local Android emulator | Use a physical device with an EAS development build, or install the SDK (see plan). |
| Customer and site-specific customisations (mandatory custom fields) | Create forms read `/api/v2/doctype/<dt>/meta` to find extra mandatory fields and show validation errors from the server unchanged. |
