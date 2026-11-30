# Deployment Guide

Store and Expo requirements were checked against the official sources on **2026-11-25** (Google Play Console Help / developer.android.com, developer.apple.com, docs.expo.dev). Items marked ⚠️ could not be fully verified or are interpretations, so re-check them before submission. **Nothing gets published without explicit approval.**

---

## 1. Deploy the backend app `erp_mobile_api` to an ERPNext v16 site

Prerequisites: Frappe/ERPNext **v16** (the app checks `frappe_major_version == 16`), bench access, a site served over **HTTPS** with a valid certificate (production and preview app builds refuse plain http).

### 1.1 Publish the app repository (one time)
The app lives in `backend/erp_mobile_api` of this monorepo. `bench get-app` needs a repository whose root is the app, so split it out:
```bash
git subtree split --prefix backend/erp_mobile_api -b erp_mobile_api-release
git push git@github.com:<org>/erp_mobile_api.git erp_mobile_api-release:main
```

### 1.2 Install on a site
```bash
cd ~/frappe-bench
bench get-app https://github.com/<org>/erp_mobile_api.git --branch main
bench --site <site> install-app erp_mobile_api
bench --site <site> migrate
bench restart            # production (supervisor/systemd)
```

**HR self-service (Attendance, Leave, Expenses, Holidays, approvals) needs Frappe HRMS** on the same site — ERPNext v16 itself has no Employee Checkin / Attendance / Leave Application / Expense Claim. Install it *before* `erp_mobile_api` (or run `bench migrate` afterwards so the HR idempotency fields are added):
```bash
bench get-app hrms --branch version-16
bench --site <site> install-app hrms
```
Without HRMS the app simply hides those modules (Targets, Beat plan and the sales screens still work). Per client, also set up in ERPNext: Employee ↔ User link (`user_id`), Leave/Expense approvers on the Employee, Holiday List Assignment, Leave Allocations, Expense Claim Type accounts + company *Default Expense Claim Payable Account*, Sales Person ↔ Employee + Targets (and *Commission Rate* for the incentive estimate). Give field users the **Employee** role and approvers **Leave Approver / Expense Approver** (and HR User to approve Attendance Requests). Restart all bench processes after installing HRMS (`bench restart` / restart `bench start`), otherwise the old scheduler/worker processes crash with `No module named 'hrms'`.
`after_install` / `after_migrate` (idempotent) does the following:
- creates the **Mobile App Settings** single DocType defaults;
- creates a **public OAuth Client** ("ERP Mobile App": Authorization Code, `token_endpoint_auth_method=None`, redirect URIs);
- adds the unique `mobile_request_id` custom field to Customer and Sales Order;
- registers the `before_request` hook that requires PKCE (S256) for that client.

No ERPNext/Frappe core files are modified.

### 1.3 Configure (Desk → Mobile App Settings, System Manager)
| Setting | Notes |
|---|---|
| Enable Mobile App | Kill switch. When off, the app refuses to sign in. |
| App Title / Logo / Primary Color | Runtime branding on the sign-in screen and theme |
| Minimum App Version | Forces older builds to update (e.g. `1.2.0`) |
| Redirect URIs | One per line. They must match the app builds: `sanskarerp://oauth/callback` (production), `sanskarerp-preview://…`, `sanskarerp-dev://…`. For another white-label client, use that client's scheme. |
| Skip Consent Screen | First-party app, so it's on by default |
| Modules | Global on/off. Users additionally need DocType read permission. |

Also check:
- **OAuth Client → Allowed Roles** decides who may use the app at all (default: Desk User).
- **Selling Settings** should have a default Customer Group, Territory and Selling Price List, because the app uses them as form defaults.
- **System Settings → Allow Error Traceback** should be off in production.
- Users need normal ERPNext roles (Sales User etc.). **User Permissions** on Company restrict company access in the app automatically.

### 1.4 Verify
```bash
curl -s https://<site>/api/method/ping
curl -s https://<site>/api/v2/method/erp_mobile_api.api.config.get_mobile_config
# expect: "frappe_major_version": 16, "enabled": true, "oauth": {"client_id": "...", ...}
bench --site <test-site> run-tests --app erp_mobile_api      # test/UAT sites only
```

### 1.5 Updates
`bench update --apps erp_mobile_api` (or `git pull` + `bench --site <site> migrate`). Contract changes bump `API_VERSION` in `api/config.py`. Older app builds then show "please update the app".

---

## 2. Expo / EAS cloud build setup

Docs: docs.expo.dev/build/setup, /build/eas-json, /app-signing/managed-credentials.

### 2.1 One-time
```bash
cd mobile
npx eas-cli@latest login                 # Expo account (free tier is enough to start)
npx eas-cli@latest build:configure       # links project, writes projectId
```
- Put the resulting project ID into the EAS environment as `EAS_PROJECT_ID`, or into `app.config.ts` `extra.eas.projectId` (it is not a secret).
- `eas.json` is already configured:

| Profile | APP_ENV | Output | Distribution | IDs / scheme |
|---|---|---|---|---|
| `development` | development | APK (dev client) | internal | `com.sanskartechnolab.erp.dev`, `sanskarerp-dev` (allows http LAN servers) |
| `preview` | preview | **APK** for internal testing; iOS ad-hoc | internal | `…erp.preview`, `sanskarerp-preview` |
| `production` | production | **AAB** for Play; iOS App Store build | store | `com.sanskartechnolab.erp`, `sanskarerp` |

- Versioning: `appVersionSource: "remote"` + `autoIncrement` lets EAS own versionCode / buildNumber. The user-facing `version` is set in `app.config.ts`, so bump it for each store release.
- White-label client: add `clients/<name>/client.json` (+ icons), then build with `CLIENT=<name>`. Use a separate EAS profile or environment per client.

### 2.2 Builds (all run in Expo's cloud, so no Mac is needed for iOS)
```bash
npx eas-cli@latest build --profile development --platform android   # dev client APK for phones
npx eas-cli@latest build --profile preview     --platform android   # internal-testing APK
npx eas-cli@latest build --profile production  --platform android   # Play Store AAB
npx eas-cli@latest build --profile production  --platform ios       # App Store / TestFlight
```

### 2.3 Signing and credentials
- **Android:** on the first build, let EAS generate the upload keystore. It is stored on Expo servers, and you can back it up with `eas credentials -p android`. Play App Signing holds the app signing key ⚠️ (default for new apps; the official page returned 404 during verification).
- **iOS:** EAS creates the distribution certificate and provisioning profile after you sign in with an Apple Developer account (paid). No Mac is required.
- Never commit keystores, `.p8` or `.p12` files, or service-account JSON (they are git-ignored).

### 2.4 CI (GitHub)
- `.github/workflows/ci.yml` runs on push/PR. It runs mobile lint, type check and unit tests, a production bundle export, and backend ruff + compile.
- `.github/workflows/eas-build.yml` is a manual (`workflow_dispatch`) EAS cloud build. It needs the repository secret `EXPO_TOKEN` (an Expo personal access token) and submits nothing.

### 2.5 Over-the-air updates (optional, later)
`npx expo install expo-updates`, then `npx eas-cli@latest update:configure`, then add `channel` to the preview/production profiles. Publish with `eas update --channel production --environment production --message "..."` (`--environment` is required since SDK 55). `runtimeVersion` already uses the `appVersion` policy, so JS-only fixes ship OTA and native changes need a new store build.

---

## 3. Google Play

### 3.1 Account
- Create a Play Console developer account: **Personal** or **Organization**.
  - Organization requires a **D-U-N-S number** (free from Dun & Bradstreet) plus official organisation documents.
  - Personal requires a government ID and device verification with the Play Console app.
  - Registration fee: one-time; the amount is shown at sign-up ⚠️ (not stated on the page checked).
- **Personal accounts created after 13 Nov 2023** must run a **closed test with ≥ 12 testers opted in continuously for ≥ 14 days** before applying for production access. The rule is documented for personal accounts only; an organisation account avoids it ⚠️ (implied, not explicitly stated). **We recommend an Organization account in the company's name.**

### 3.2 Technical requirements (checked 2026-11-25)
| Requirement | Status |
|---|---|
| New apps/updates must **target Android 16 (API 36)** (since 31 Aug 2026) | Confirm `targetSdkVersion` in the first EAS build log (Expo SDK 58 / RN 0.88 defaults). If lower, set it via `expo-build-properties`. |
| **AAB** required for new apps | `production` profile builds `app-bundle` |
| **16 KB memory page size** support on 64-bit devices for apps with native code; **updates without it are blocked from 1 Feb 2027** | Expo SDK 58 native libraries are expected to comply. Verify with APK Analyzer / Play Console's pre-launch report on the first AAB. ⚠️ |

### 3.3 Store listing and policy
1. Create the app (default language, name, app/free).
2. **App content:**
   - **Privacy policy URL:** a public web page (not a PDF, no login). It must also be linked inside the app (add a link on the More screen before release).
   - **Data safety:** see §5.
   - **App access → Sign-in details:** provide reusable demo credentials, in English and valid from any location, on a **publicly reachable demo ERPNext site**. Include the server URL in the instructions. If the site uses 2FA, give a demo user that bypasses it.
   - Ads (none), content rating questionnaire, target audience (18+ / business), news app (no).
   - **Account deletion:** the policy triggers when "your app allows users to create an account from within your app". This app has **no in-app sign-up**; accounts are created by the customer's ERPNext administrator. ⚠️ Interpretation: the policy may not apply, but the Data safety deletion questions must still be answered. Describe deletion as "contact your organisation's ERPNext administrator". Confirm with Play policy support if challenged.
3. **Upload:**
   - `eas submit -p android --profile production` uploads to the **internal** track as a **draft** (configured in `eas.json`). It needs a Google Cloud service-account key with Play Console access, uploaded via `eas credentials -p android`.
   - Alternatively, upload the AAB manually.
4. **Test path:** internal testing, then closed testing (if required, 12 testers × 14 days), then production with a staged rollout.
5. **Private alternative:** if the app is only for one company's staff, publish it as a **private app via Managed Google Play**. Permanently private apps are exempt from target-API, Data safety and account-deletion requirements.

---

## 4. Apple App Store / TestFlight

### 4.1 Account
- **Apple Developer Program:** USD 99 per year.
  - **Organization** enrollment requires a legal entity (no DBAs), a **D-U-N-S number**, a domain email and website, and a signer with legal authority.
  - Individual enrollment is possible, but the seller name will be the person's.
  - **Recommended: Organization.**
- In App Store Connect, create the app with bundle ID `com.sanskartechnolab.erp` and SKU, primary language and name.

### 4.2 Build and upload (no Mac needed)
```bash
npx eas-cli@latest build  --profile production --platform ios
npx eas-cli@latest submit --profile production --platform ios     # prompts for Apple ID / ASC API key on first run
```
- Uploads must be **built with Xcode 26 / iOS 26 SDK** (since 28 Apr 2026), and the deployment target must be **≥ iOS 13** (since 9 Sep 2026). EAS build images provide current Xcode. Confirm the Xcode version in the build log.
- **Export compliance:** `ios.config.usesNonExemptEncryption: false` is set in `app.config.ts`. The app only uses HTTPS/OS cryptography ⚠️ (verify Apple's "Complying with encryption export regulations" article and answer accordingly).
- **Privacy manifest:** Expo SDK modules ship their required-reason API declarations. Review the generated manifest on the first build ⚠️.

### 4.3 TestFlight
- **Internal testers:** up to 100 team members, no review needed.
- **External testers:** up to 10,000. The first build needs **Beta App Review** (beta description + review info + demo account required).
- Builds are available to testers for 90 days ⚠️.

### 4.4 App Review
- **Guideline 2.1(a):** "include demo account info (and turn on your back-end service!) if your app includes a login". Provide the demo server URL plus user/password in *App Review Information*. The demo ERPNext site must be reachable from Apple's network during review, with no VPN or IP allow-list.
- **App Privacy** ("nutrition label") answers are required. See §5.
- **Privacy Policy URL** is required.
- **Account deletion (5.1.1(v)):** required for apps that "support account creation". This app has no in-app account creation. ⚠️ Explain this in the review notes ("accounts are provisioned by the customer organisation's ERPNext administrator; users request deletion from their administrator"). Apple reads the rule broadly, so be ready to add an in-app "request account deletion" link that opens the organisation's process if asked.
- **Private enterprise distribution:** Apple Business Manager *Custom Apps* (unlisted) can be considered for single-customer deployments ⚠️ (not verified in this pass).

---

## 5. Privacy and data-safety answers (draft for both stores)

| Data | Collected? | Purpose | Notes |
|---|---|---|---|
| Name, email, user ID | Yes (shown in app, from the user's ERPNext profile) | App functionality, account management | Sent to and stored on the **customer's own ERPNext server**, not to the app publisher |
| Customer/business records (customers, items, orders) | Processed | App functionality | Stored on the customer's ERPNext server |
| Authentication tokens | Stored on the device in Keychain/Keystore | Authentication | Never sent to third parties |
| Location, contacts, photos, analytics, ads IDs | **No** | — | No analytics or ads SDKs |
| Data shared with third parties | **No** | — | |
| Encryption in transit | **Yes** (HTTPS enforced in store builds) | | |

The privacy policy must name the data controller (the customer organisation running ERPNext) and the publisher. **The publisher must supply its legal text.**

---

## 6. Releasing updates
1. Bump `version` in `mobile/app.config.ts` (SemVer). Build numbers auto-increment remotely.
2. Update `CHANGELOG.md`.
3. Run `npm run check` locally and confirm CI is green.
4. Run the integration tests against UAT (`npm run test:integration`).
5. Build `preview` and do a smoke test on devices (TEST_CASES §UAT).
6. Build `production`, submit to the internal track / TestFlight, then promote after sign-off.
7. If the backend API contract changed: deploy `erp_mobile_api` **first** (it stays backward compatible within `API_VERSION`). Then raise **Minimum App Version** in Mobile App Settings only when old builds must stop working.
