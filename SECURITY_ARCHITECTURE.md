# Security Architecture

Status: **Approved 2026-11-25 · implemented** · Target: Frappe/ERPNext v16

## 1. Authentication: OAuth 2.0 Authorization Code + PKCE

**Compatibility (verified in the Frappe 16.36 source)**
- `frappe/oauth.py` stores `code_challenge` and `code_challenge_method` with the authorisation code. `validate_code` rejects an exchange that has no `code_verifier` and supports `S256`.
- The v16 `OAuth Client` has `token_endpoint_auth_method` with an option `"None"` (`is_public_client()`), which is a proper public client for native apps.
- `/authorize` sends a user without a session to Frappe's `/login`. Every login method the site has configured (password, 2FA/OTP, LDAP, social) therefore works without app changes.

**Flow**
1. The app generates `code_verifier` (random, 64 chars), `code_challenge = BASE64URL(SHA256(verifier))` and a random `state`.
2. It opens the system browser (ASWebAuthenticationSession on iOS with an ephemeral session, Custom Tabs on Android) at `erp_mobile_api.api.auth.start_login`. That endpoint ends any stale browser session and redirects to the standard `/authorize`, so every sign-in is fresh and a shared device never silently reuses the previous user. The user signs in on the ERPNext page, and **the app never sees the password**.
3. The browser redirects to `<scheme>://oauth/callback?code&state`. The app checks `state`.
4. The app sends `POST get_token` with the code and verifier and receives access, refresh and ID tokens.
5. Tokens go to SecureStore: Keychain on iOS with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`; Android Keystore-backed storage.

**Finding:** the v16 token endpoint (`authenticate_client`) never checks `client_secret`. A secret embedded in the app would add no security and could be extracted. So we register a **public** client on purpose, and PKCE is the control that protects the code exchange.

**Hardening (implemented):** core Frappe only *checks* PKCE when a `code_challenge` was sent. The `erp_mobile_api` `before_request` hook (`setup/security.py::enforce_pkce`) rejects any `authorize`/`approve` request for the mobile client that lacks an S256 challenge. A code for the mobile client can therefore never be redeemed without a verifier.

**Fallback if OAuth is unavailable on a site:** none is planned. OAuth is built into every v16 site, and `erp_mobile_api` provisions the client automatically. We deliberately do **not** use per-user API key/secret pairs (they are long-lived and can't be scoped) or cookie sessions (CSRF and cookie-jar handling problems on React Native).

## 2. Session management
| Event | Behaviour |
|---|---|
| Access token close to expiry (< 60 s) | Refreshed before the request is sent |
| 401 from the API | One single-flight refresh, then the original request is retried **once** |
| Refresh fails | Local sign-out: tokens wiped, query cache cleared, user sent to the login screen |
| Logout | `revoke_token` for the access and refresh tokens (best effort), then SecureStore and the cache are wiped |
| Switching server | Each server has its own token set. Caches are cleared on switch. |
| Disabled user / revoked token on the server | Next call returns 401, refresh fails, user is signed out |
| App in background > N min (optional, configurable) | Biometric or device-PIN re-unlock (future, `expo-local-authentication`) |

## 3. Transport
- **Production and staging:** only `https://` URLs are accepted. The app refuses `http://` in the URL validator, and the platform also blocks it: Android has `usesCleartextTraffic=false`, iOS ATS is left at its default.
- **Development builds only:** `http://` is allowed for LAN or localhost benches.
- Certificates are validated by the OS trust store. Certificate pinning is **not** enabled by default because servers differ per client and certificates rotate (Let's Encrypt). It can be enabled per client in white-label builds that lock the server URL.
- **Trusted server check:** before sign-in, the server must answer `frappe.ping` **and** `get_mobile_config` with a supported `api_version`. The user is shown the server's host and title before the browser opens.

## 4. Authorisation and data restrictions
- Every data call uses the user's own token, so ERPNext enforces role permissions, User Permissions (company, territory, customer…), sharing and `permission_query_conditions` on the server.
- Custom endpoints use `frappe.get_list` / `frappe.has_permission`, **never** `ignore_permissions=True` for user data, and validate the `company` argument against the user's allowed companies.
- Hiding things in the client (tabs, buttons) is only for usability and is never treated as a security control.
- OAuth Client `allowed_roles` controls which users may use the mobile app at all.

## 5. Secrets and credentials
- No credentials, API keys or admin tokens are in source, `app.config.ts` or EAS environment variables. A public OAuth client needs no secret.
- `.env*` files are git-ignored. `.env.example` lists variable names only.
- EAS credentials (keystore, Apple certificates) are managed by EAS and never committed.

## 6. Data protection on the device
- Only tokens are stored in SecureStore. The query cache lives in memory (not persisted in the MVP).
- The logger redacts `Authorization`, `access_token`, `refresh_token`, `code`, `code_verifier`, passwords and email/phone in production builds. Debug logs are only active in development.
- Optional screenshot protection for sensitive screens (`expo-screen-capture`) is configurable for each client.

### 6a. Location data (added 2026-11-30)
- Foreground permission only; background location is disabled in config (`expo-location` plugin) and never requested.
- Coordinates leave the device **only** with an explicit user action: punch in/out (Employee Checkin `latitude/longitude`) and a customer check-in on the beat plan (Sales Beat Plan row). If location is unavailable the action still saves, without coordinates.
- The OS permission text says this ("attached to punch-in/out and customer check-ins you record"); the store privacy declarations must list *precise location — app functionality, linked to the user* (DEPLOYMENT_GUIDE §store listing).
- Coordinates are stored in standard ERPNext/HRMS fields, so ERPNext role permissions govern who can read them.

## 7. API abuse and integrity
- The guest endpoint `get_mobile_config` is rate-limited (`@rate_limit`) and only returns public data.
- Duplicate submissions are prevented by a unique `mobile_request_id` (see Architecture §5.7).
- POST, PUT and DELETE requests are never retried automatically.
- Optimistic concurrency: edits send `modified`, and ERPNext raises `TimestampMismatchError`, which the app shows as a "reload" prompt.

## 8. Security test plan (summary — details in TEST_CASES.md)
PKCE required (exchange without verifier fails) · invalid state is rejected · redirect URI mismatch is rejected · expired or revoked token gives 401 then logout · a user without a role cannot see a module or get data from the API · data outside the user's User Permissions is not returned · http is refused in production builds · no secrets in the bundle (grep the built JS) · log redaction · duplicate-insert handling · `npm audit` / `pip-audit`.
