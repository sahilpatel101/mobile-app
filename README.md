# Sanskar ERP Mobile

Cross-platform (Android + iOS) mobile app for **ERPNext v16**, built with Expo / React Native / TypeScript. It is a white-label framework that can be reused across ERPNext clients.

- **ERPNext is the backend and the source of truth.** There is no extra server or database.
- **Secure login:** OAuth 2.0 Authorization Code + PKCE through the site's own ERPNext login page, so 2FA, LDAP and social login all work. Tokens are kept in the device keystore.
- **MVP modules:** server setup, login/logout, profile and permissions, role-based dashboard, Customers (list/detail/create), Items (list/detail with stock and prices), Sales Orders (list/detail/create/edit draft/submit/workflow/cancel), search, filters, pagination, and offline/error/empty states.

| Doc | What's in it |
|---|---|
| [SOLUTION_ARCHITECTURE.md](SOLUTION_ARCHITECTURE.md) | Architecture, decisions, risks |
| [API_MAPPING.md](API_MAPPING.md) | Every screen → ERPNext endpoint |
| [SECURITY_ARCHITECTURE.md](SECURITY_ARCHITECTURE.md) | Auth, tokens, transport, permissions |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) · [PROGRESS_TRACKER.md](PROGRESS_TRACKER.md) | Phases and status |
| [TEST_CASES.md](TEST_CASES.md) | Test cases with actual results |
| [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) | Backend install, EAS builds, Play Store, App Store |
| [CHANGELOG.md](CHANGELOG.md) · [CLAUDE.md](CLAUDE.md) | History · development rules |

## Repository layout
```
mobile/                    Expo app (SDK 58, expo-router, TypeScript strict)
  src/app/                 screens (file-based routes)
  src/api/                 HTTP client, OAuth, tokens, Frappe API wrapper, errors
  src/modules/             module registry (extension point for new DocTypes)
  src/components/          design system, lists, forms
  clients/<client>/        white-label build config
backend/erp_mobile_api/    Frappe app (config, session context, dashboard, PKCE enforcement, idempotency)
.github/workflows/         CI + manual EAS build
```

## Quick start (developers, Ubuntu)

### Backend (local ERPNext v16 bench)
```bash
cd ~/benches/erp-mobile-v16                    # Frappe 16 + ERPNext 16, ports 8002/9002/11002/13002
bench new-site erpmobile.localhost --install-app erpnext      # asks for MariaDB root password
bench --site erpmobile.localhost install-app erp_mobile_api   # symlinked from ./backend
bench --site erpmobile.localhost set-config developer_mode 1
bench --site erpmobile.localhost execute erp_mobile_api.tests.seed.seed --kwargs "{'password': '<choose>'}"
bench use erpmobile.localhost && bench start
```

### Mobile app
```bash
cd mobile
npm install
npm run check                      # lint + typecheck + unit tests
npx eas-cli@latest build --profile development --platform android   # one-time dev-client APK
npx expo start --dev-client        # then open the dev build on the phone (same Wi-Fi)
```
In the app, enter `http://<your-LAN-IP>:8002` (http is accepted in development builds only).

### Integration tests against the bench
```bash
ERP_URL=http://127.0.0.1:8002 ERP_PASSWORD='<seed password>' npm run test:integration
bench --site erpmobile.localhost run-tests --app erp_mobile_api
```

## Adding a module (e.g. Quotation, Item-wise stock, a custom DocType)
1. Add a descriptor in `mobile/src/modules/registry.ts`: DocType, list fields, search fields, filters, row rendering.
2. Add the module key to `MODULE_DOCTYPES` in `backend/erp_mobile_api/erp_mobile_api/api/session.py` and a toggle in Mobile App Settings.
3. Add a tab or entry point and a detail screen in `src/app/(app)/`. Use `DocList` for the list.
4. Add the endpoint mapping to `API_MAPPING.md`.

## Tech stack
Expo SDK 58 · React Native 0.88 · React 19.3 · expo-router · TanStack Query 5 · Zustand 5 · axios · expo-auth-session · expo-secure-store · FlashList · react-hook-form + zod · i18next · Jest 30.
