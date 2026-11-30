# CLAUDE.md — ERPNext Mobile App

## Project
Cross-platform (Android/iOS) ERPNext mobile app built with Expo + React Native + TypeScript. It is a reusable, white-label framework for multiple ERPNext clients.
**Backend target: Frappe / ERPNext v16 ONLY** (user decision, 2026-11-25). Don't add v15 compatibility code.

## Layout
- `mobile/` — Expo SDK 58 app. Routes live in `src/app/` (expo-router). Read `mobile/AGENTS.md`: don't trust remembered Expo APIs, check the v58 docs. Feature descriptors are in `src/modules/registry.ts`. HTTP goes only through `src/api/frappe.ts` (lists via `frappe.client.get_list`).
- `backend/erp_mobile_api/` — Frappe custom app (published separately for `bench get-app`).
- Root `*.md` — architecture, plan, API mapping, security, tests, deployment, progress, changelog.

## Local dev environment
- Dedicated bench: `~/benches/erp-mobile-v16` (Frappe + ERPNext `version-16`, Python 3.14 via uv).
  Ports: web 8002, socketio 9002, redis cache 13002, redis queue 11002, file watcher 6789. Other benches on this machine use 8000/8001, so don't change these ports.
- Other benches (SMK-ERPNext v16, ERPNext-1 v15) belong to other projects. **Don't modify them.**
- No Android SDK/Java locally (as of 2026-11-25). iOS builds go through EAS cloud.

## Hard rules
1. ERPNext is the source of truth. Pricing, taxes, stock, accounting, workflows and validation stay server-side.
2. Never modify Frappe/ERPNext core. Customisations go in `erp_mobile_api` only, and only when a standard API can't do the job (document the reason in API_MAPPING.md).
3. No credentials, secrets or admin tokens in code, config or EAS env. The OAuth client is public with PKCE.
4. Tokens go only in expo-secure-store. Never log tokens or PII (use `logger`, which redacts).
5. Never auto-retry POST/PUT/DELETE. Every create sends a `mobile_request_id` (UUID) for idempotency.
6. Permission gating in the UI is for usability only. Custom endpoints must enforce permissions server-side (`frappe.get_list`, `has_permission`; never `ignore_permissions` for user data).
7. Install mobile deps with `npx expo install` so they match the SDK. Add a dependency only with a stated reason.
8. All UI strings go through i18n. Use ERPNext terminology for labels.
9. Never claim tests passed without running them, and record real results in TEST_CASES.md / PROGRESS_TRACKER.md.
10. Nothing gets published (stores, EAS submit, public repos) without explicit user approval.

## Commands
- Mobile: `cd mobile && npm run check` (lint + type check + unit tests) · `npm run test:integration` (needs `ERP_URL`, `ERP_PASSWORD`) · `npx expo start --dev-client`
- Backend: `cd ~/benches/erp-mobile-v16 && bench start` · `bench --site <site> run-tests --app erp_mobile_api` · `ruff check backend/erp_mobile_api`
- Backend app source is `backend/erp_mobile_api`, **symlinked** into `~/benches/erp-mobile-v16/apps/`. Edit it in the project, not in the bench.
- Seed dev data: `bench --site <site> execute erp_mobile_api.tests.seed.seed --kwargs "{'password': '…'}"` (password at run time only).
- Sales360 demo data (Aarav Paints): `… execute erp_mobile_api.tests.seed_sales360.seed --kwargs "{'password': '…'}"` (`'reset': True` rebuilds its transactions). Design spec: Sales360 AI v3; endpoints in API_MAPPING §8.

## Progress
See PROGRESS_TRACKER.md (single source of status). Update it and CHANGELOG.md at the end of each phase.
