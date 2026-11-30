# API Mapping — Mobile App ↔ ERPNext v16

Status: **Approved 2026-11-25 · implemented** (live verification pending, see TEST_CASES §3). Signatures marked ✅ were checked in the Frappe 16.36 / ERPNext 16.37 source on 2026-11-25. Items marked 🔍 are confirmed in the Phase 1 integration tests.

Conventions
- **All lists** go through `GET /api/v2/method/frappe.client.get_list` (`fields`, `filters`, `or_filters`, `order_by`, `limit_start`, `limit_page_length = limit+1` to detect the next page). We chose this over `/api/v2/document/<dt>` because it applies Frappe's full permission engine (User Permissions, sharing, `permission_query_conditions`) and supports `or_filters` for multi-field search. The `/api/v2/document/<dt>?…` rows below show the equivalent fields and filters.
- Base URL: `{server}`. All calls send `Authorization: Bearer <access_token>` unless they are marked *guest*.
- v2 REST returns `{ "data": ... }`. Lists also return `has_next_page`.
- Standard (S) APIs come first. Custom (C) APIs live in `erp_mobile_api` and are used only where the reason column justifies it.
- `<company>` is the company selected in the app.

## 1. Server discovery and configuration

| # | Feature | Method & endpoint | S/C | Notes |
|---|---|---|---|---|
| 1.1 | Reachability | `GET /api/method/frappe.ping` → `{message:"pong"}` | S ✅ | guest |
| 1.2 | Mobile bootstrap config | `GET /api/v2/method/erp_mobile_api.api.config.get_mobile_config` | **C** | guest, rate-limited. Returns `{api_version, frappe_major_version, erpnext_installed, enabled, oauth:{client_id, scopes, redirect_uris}, branding:{app_title, logo_url, primary_color}, privacy_policy_url, min_app_version, enabled_modules}`. Only the *major* Frappe version is disclosed to guests. **Why custom:** no standard endpoint exposes the OAuth client ID or branding to an unauthenticated app. |

## 2. Authentication (OAuth 2.0 Authorization Code + PKCE, public client)

| # | Feature | Method & endpoint | S/C | Notes |
|---|---|---|---|---|
| 2.0 | Fresh-login entry | `GET /api/method/erp_mobile_api.api.auth.start_login?<same params as 2.1>` | **C** | Ends any stale *browser* session, then redirects to 2.1. Only accepts the mobile client, its registered redirect URIs and S256 PKCE, so it can't act as an open redirect. **Why custom:** without it, a new sign-in after logout silently reuses the previous user's browser cookie (shared devices). |
| 2.1 | Authorise (system browser) | `GET /api/method/frappe.integrations.oauth2.authorize?client_id&response_type=code&redirect_uri&scope=all openid&state&code_challenge&code_challenge_method=S256` | S ✅ | Redirects to `/login` when the user has no session, so Frappe's own login page handles password, 2FA, LDAP and social login. |
| 2.2 | Exchange code | `POST /api/method/frappe.integrations.oauth2.get_token` (form: `grant_type=authorization_code, code, redirect_uri, client_id, code_verifier`) | S ✅ | Returns `access_token, refresh_token, expires_in, id_token`. |
| 2.3 | Refresh | same endpoint with `grant_type=refresh_token, refresh_token, client_id` | S ✅ 🔍 | Rotation behaviour confirmed in tests. |
| 2.4 | Logout | `POST /api/method/frappe.integrations.oauth2.revoke_token` (form: `token`) | S ✅ | Revokes the access and refresh tokens, then wipes SecureStore. |
| 2.5 | Identity | `GET /api/method/frappe.integrations.oauth2.openid_profile` | S ✅ | sub, name, email, picture, roles |
| 2.6 | Session context | `GET /api/v2/method/erp_mobile_api.api.session.get_session_context` | **C** | Returns `{user, full_name, email, image, language, time_zone, roles[], companies[{name, abbr, default_currency}], default_company, permissions:{doctype:{read,create,write,submit,cancel,delete}}, modules[], workflows:{doctype:{name, state_field}}, defaults:{selling_price_list, customer_group, territory}, formats:{date_format, number_format, currency_precision, float_precision}}`. **Why custom:** standard APIs would need 6–8 calls at startup (User, roles, User Permissions, per-DocType permissions, defaults). |

## 3. Profile and dashboard

| # | Feature | Method & endpoint | S/C | Notes |
|---|---|---|---|---|
| 3.1 | Profile | from 2.6, plus `GET /api/v2/document/User/{user}` for details | S | Users can read their own User record. |
| 3.2 | Role-based KPIs | `GET /api/v2/method/erp_mobile_api.api.dashboard.get_summary?company=` | **C** | One call returns only the KPIs the user may see (e.g. SO this month: count/total, to deliver, to bill; customers added; items). Uses `frappe.get_list`, which enforces permissions. **Why custom:** about 6 standard aggregate calls replaced by 1, and permission-aware tile selection. |
| 3.3 | Recent documents | `GET /api/v2/document/Sales Order?fields=[...]&order_by=modified desc&limit=5` | S | |

## 4. Customers

| # | Feature | Method & endpoint | S/C | Notes |
|---|---|---|---|---|
| 4.1 | List / search / filter | `GET /api/v2/document/Customer?fields=["name","customer_name","customer_group","territory","customer_type","mobile_no","email_id","disabled","image"]&filters=[...]&order_by=modified desc&start=&limit=20` | S ✅ | Search: `customer_name like %q%`. Multi-field search through `frappe.client.get_list` with `or_filters` 🔍. |
| 4.2 | Count | `GET /api/v2/doctype/Customer/count?filters=` | S ✅ | |
| 4.3 | Detail | `GET /api/v2/document/Customer/{name}` | S ✅ | |
| 4.4 | Addresses / contacts | `GET /api/v2/document/Address?filters=[["Dynamic Link","link_name","=",name]]` (same for Contact) | S 🔍 | child-table filter |
| 4.5 | Create | `POST /api/v2/document/Customer` `{customer_name, customer_type, customer_group, territory, mobile_no?, email_id?, mobile_request_id}` | S ✅ | ERPNext creates the primary Contact/Address itself (`create_primary_contact`, verified). |
| 4.6 | Link pickers | `GET /api/v2/method/frappe.desk.search.search_link?doctype=Customer Group&txt=&page_length=20` | S ✅ | Also used for Territory, Customer, Item and Company pickers. |
| 4.7 | Form meta | `GET /api/v2/doctype/Customer/meta` | S ✅ | Finds site-specific mandatory fields. |

## 5. Items

| # | Feature | Method & endpoint | S/C | Notes |
|---|---|---|---|---|
| 5.1 | List / search / filter | `GET /api/v2/document/Item?fields=["name","item_code","item_name","item_group","stock_uom","image","is_stock_item","has_variants","disabled"]&filters=[["disabled","=",0]]...` | S ✅ | Filters: item group, stock item, sales item. |
| 5.2 | Detail | `GET /api/v2/document/Item/{name}` | S ✅ | |
| 5.3 | Stock by warehouse | `GET /api/v2/document/Bin?fields=["warehouse","actual_qty","reserved_qty","projected_qty"]&filters=[["item_code","=",x]]` | S | Hidden without Bin read permission. |
| 5.4 | Selling price | `GET /api/v2/document/Item Price?filters=[["item_code","=",x],["selling","=",1]]` | S | Display only. Final pricing is computed by ERPNext. |

## 6. Sales Orders

| # | Feature | Method & endpoint | S/C | Notes |
|---|---|---|---|---|
| 6.1 | List / search / filter | `GET /api/v2/document/Sales Order?fields=["name","customer","customer_name","transaction_date","delivery_date","grand_total","currency","status","docstatus","per_delivered","per_billed","company"]&filters=[["company","=",<company>],...]` | S ✅ | Filters: status, customer, date range. |
| 6.2 | Detail | `GET /api/v2/document/Sales Order/{name}` | S ✅ | Items, taxes, totals |
| 6.3 | Line preview | `POST /api/v2/method/erpnext.stock.get_item_details.get_item_details` `{ctx:{item_code, customer, company, doctype:"Sales Order", selling_price_list, currency, conversion_rate, qty, transaction_date}}` | S ✅ | ctx-based signature verified in v16 |
| 6.4 | Save draft | `POST /api/v2/document/Sales Order` `{company, customer, transaction_date, delivery_date, items:[{item_code, qty, delivery_date, rate?}], mobile_request_id}` | S ✅ | ERPNext sets prices, discounts and totals. Taxes 🔍 (see risk in architecture §10). |
| 6.5 | Edit draft | `PUT /api/v2/document/Sales Order/{name}` | S ✅ | Only when docstatus is 0. Sends `modified` to detect conflicting edits. |
| 6.6 | Submit (no workflow) | `POST /api/v2/method/frappe.client.submit` `{doc}` | S ✅ | Sends the full loaded doc incl. `modified`, so a concurrent edit raises `TimestampMismatchError`. |
| 6.7 | Workflow actions | `POST /api/v2/method/frappe.model.workflow.get_transitions` `{doc:{doctype,name}}` → `apply_workflow` `{doc:{doctype,name}, action}` | S ✅ | Used instead of 6.6 when `session.workflows` lists an active Workflow (`get_transitions` throws if there is none). The server reloads the doc, so only the doctype and name are sent. |
| 6.8 | Cancel | `POST /api/v2/method/frappe.client.cancel` `{doctype, name}` | S ✅ | Requires cancel permission. |
| 6.9 | Find by request ID (idempotency) | `GET /api/v2/document/Sales Order?filters=[["mobile_request_id","=",id]]` | S | Same for Customer |

## 7. Custom app `erp_mobile_api` — full surface

| Component | Type | Purpose |
|---|---|---|
| `Mobile App Settings` | Single DocType | Enabled flag, OAuth Client link, app title, logo, primary colour, min app version, privacy policy URL, redirect URIs, module toggles |
| `after_install` | hook | Creates the public OAuth Client (`token_endpoint_auth_method=None`, Authorization Code + PKCE, redirect URIs) and custom fields. Idempotent. |
| `mobile_request_id` | Custom Field (Data, unique, read-only, no_copy, hidden in desk) | On Customer and Sales Order, for duplicate-submission prevention |
| `api.config.get_mobile_config` | guest GET | §1.2 |
| `api.session.get_session_context` | auth GET | §2.6 |
| `api.dashboard.get_summary` | auth GET | §3.2 |
| `api.auth.start_login` | guest GET (redirect) | §2.0 |
| `setup.security.enforce_pkce` | `before_request` hook | Rejects authorize/approve for the mobile client without S256 PKCE. Core Frappe only *verifies* PKCE when a challenge was sent. |
| `tests.seed.seed` | bench execute (dev/UAT only) | Demo company, test users per role, items, prices, customers. Refuses to run unless developer_mode/allow_tests is set. |
| `api.sales360.*` | auth GET / POST | §8 (Sales360 field-sales screens) |
| `mobile_request_id` on Payment Entry | Custom Field + unique index | Collect flow (§8.6); added 2026-11-27 |
| `enable_payments` | Mobile App Settings check | Module toggle for Collect / Payment Entry (patch `v1_1.enable_payments_module` switches it on for existing sites) |
| `tests.seed_sales360.seed` | bench execute (dev/UAT only) | Aarav Paints demo company (Sales360 design spec sample data); `reset=True` rebuilds its transactions |

Not in the custom app: anything ERPNext already provides. There are no overrides of core DocType classes and no monkey-patches.

## 8. Sales360 field-sales screens (phase S1, 2026-11-27)

Design: Sales360 AI design spec v3. All custom reads use `frappe.get_list` / `has_permission` as the session user (no `ignore_permissions`); sections a user can't read come back `null` and the app hides them.

| # | Feature | Method & endpoint | S/C | Notes |
|---|---|---|---|---|
| 8.1 | Home (month sales vs target, orders/collections today, overdue, week chart) | `GET erp_mobile_api.api.sales360.get_home?company=` | **C** | Users linked to a Sales Person (Employee.user_id → Sales Person.employee) see their own numbers: Sales Team filter on SO/SI, own Payment Entries (drafts included: reps collect, Accounts submits). Target = Sales Person Target Detail × Monthly Distribution share. **Why custom:** ~12 aggregates across 4 DocTypes in one call. |
| 8.2 | Customer list receivables | `GET …sales360.get_customer_balances?customers=[…]&company=` | **C** | Outstanding / overdue per customer from submitted Sales Invoices, max 100 names. **Why custom:** grouped SUM per customer for a page of rows in one call. |
| 8.3 | Customer 360 | `GET …sales360.get_customer_summary?customer=&company=` + `GET /api/v2/document/Customer/{name}` + Address list (S) | **C** | Credit limit via ERPNext `get_credit_limit`, receivables, 6-month purchases (submitted SO), last 8 activity rows (SO / SI / PE). Requires read on the Customer document. |
| 8.4 | Catalogue | `GET …sales360.get_catalogue?company=&customer=&item_group=&txt=&start=` | **C** | Sales items (`descendants of (inclusive)` item group), list price via ERPNext `get_item_prices_for_stock_uom` (customer price list → Selling Settings; customer-specific prices first), available qty = Σ(actual − reserved) in the company's warehouses (needs Bin + Warehouse read), active Pricing Rule titles (needs Pricing Rule read). Prices are shown to users who can read Item Price **or create Sales Orders** — the same rates the desk SO form shows a Sales User via `get_item_details`. **Why custom:** item + price + stock + scheme in one paged call. |
| 8.5 | Cart totals | `POST …sales360.preview_sales_order {doc}` | **C** | Dry run: `set_missing_values()` + `calculate_taxes_and_totals()` inside a rolled-back savepoint; returns ERPNext rates/discounts, taxes from the company's default Sales Taxes and Charges Template, totals, and credit position (`get_customer_outstanding`, i.e. unpaid invoices + unbilled SOs, as ERPNext's own credit check counts). Needs SO create + Customer read. **Why custom:** no standard API prices a document without saving it. |
| 8.5a | Place order | `POST /api/v2/document/Sales Order` (+ `taxes_and_charges`, `taxes` = preview `template_taxes`, `mobile_request_id`) then `frappe.client.submit` | S | 🔍 **Taxes on API insert (open point I-12 resolved):** `validate()` calls `set_missing_values(for_validate=True)`, which does **not** add template rows; the desk form loads them client-side. The app sends the template rows exactly like desk; ERPNext computes the amounts. Submit is a separate POST, never retried; if it is refused (credit limit, workflow, no submit right) the order stays a Draft and the result screen says why. Verified 2026-11-27: SAL-ORD-2026-00040 created from the web preview, GST 18 % applied, submitted. |
| 8.6 | Collect payment | `GET /api/v2/document/Sales Invoice` (unpaid), `GET /api/v2/document/Mode of Payment` (filtered by `Mode of Payment Account.company`), `GET erpnext.accounts.doctype.sales_invoice.sales_invoice.get_bank_cash_account`, `GET erpnext.accounts.party.get_party_account` (advance only), `POST /api/v2/document/Payment Entry` | S | Saved as **Draft** (Accounts verifies and submits). Allocation oldest-due first in the app; ERPNext validates allocations. Requires Payment Entry create (standard: Accounts User). Verified 2026-11-27: ACC-PAY-2026-00012 (UPI, ref no) allocated to the overdue invoice. |
| 8.7 | Receipt | `GET /api/v2/document/Payment Entry/{name}` + OS share sheet | S | WhatsApp via the share sheet (no WhatsApp API, no PII sent anywhere by the app). |
| 8.8 | Order history tabs | `frappe.client.get_list` on Sales Order | S | ERPNext terms instead of the spec's labels: All · Draft (docstatus 0) · To Deliver (To Deliver and Bill / To Deliver / On Hold) · Delivered (per_delivered ≥ 100). |

Deferred (later phase, needs a decision): AI features (LLM provider + server endpoints) and OTP login (SMS provider). Attendance, leave, expenses, beat plan, targets and manager approvals were added in phase S2 (§9).

## 9. More menu modules — HR, targets, beat plan, manager workspace (phase S2, 2026-11-30)

HR modules need **Frappe HRMS v16** on the site (installed on the dev bench 2026-11-30 at the user's request); the app hides them when HRMS is absent (`modules` has no `hr`). Session context now returns the user's own `employee` (name, company, approvers, linked Sales Person, `is_team_lead`).

| # | Feature | Method & endpoint | S/C | Notes |
|---|---|---|---|---|
| 9.1 | Targets (month / FY, by item group, incentive estimate) | `GET erp_mobile_api.api.sales360.get_targets?company=` | **C** | Target Detail rows × Monthly Distribution; achievement = net amount of submitted SO lines where the person is in the Sales Team (ERPNext's target-variance basis), rolled up by Item Group tree; incentive = achieved × Sales Person *Commission Rate*. Own Sales Person, team members (team lead) or Sales/System Manager only. **Why custom:** per-group roll-up over SO lines in one call. |
| 9.2 | Punch in / out | `POST /api/v2/document/Employee Checkin` (`employee`, `log_type`, `latitude`, `longitude`, `mobile_request_id`); today's log via `frappe.client.get_list` | S | HRMS. Time is server-set. Location attached when available (never blocks). |
| 9.3 | Attendance calendar | `GET hrms.api.get_attendance_calendar_events?from_date&to_date` | S (HRMS) | Attendance + holidays of the current employee. |
| 9.4 | Attendance Request | `POST /api/v2/document/Attendance Request` | S | Reason On Duty / Work From Home; approver submits (HR User). |
| 9.5 | Leave balance & applications | `GET hrms.api.get_leave_balance_map`, `GET hrms.api.get_leave_applications?employee` | S (HRMS) | |
| 9.6 | Apply for leave | `GET hrms.api.get_leave_types?employee&date` + `POST /api/v2/document/Leave Application` (`status: Open`, `leave_approver` from Employee) | S | HRMS validates balance, overlaps, holidays. |
| 9.7 | Holidays | `GET hrms.api.get_holidays_for_employee?employee` | S (HRMS) | Holiday List via Holiday List Assignment (HRMS v16). |
| 9.8 | Expense summary & claims | `GET hrms.api.get_expense_claim_summary`, `GET hrms.api.get_expense_claims?employee` | S (HRMS) | |
| 9.9 | New Expense Claim | `GET hrms.api.get_expense_claim_types`, `GET hrms.api.get_company_cost_center_and_expense_account?company`, `POST /api/v2/document/Expense Claim` | S | 🔍 Like the desk form, each row sends `sanctioned_amount = amount` and the company `cost_center`; without them an approved claim books ₹0 or is refused ("Cost Center is required…"). Found in E2E 2026-11-30. |
| 9.10 | Beat plan (today, check-in / skip / notes, plan a day) | `GET/POST/PUT /api/v2/document/Sales Beat Plan` | S on a **custom DocType** | `Sales Beat Plan` + child `Sales Beat Plan Customer` in erp_mobile_api — **why custom:** neither ERPNext nor HRMS has a beat/route plan. Server rules: own employee only (managers may plan for others), one plan per employee per day, no duplicate customers, visit time server-stamped and kept. Perms: Sales User (own documents), Sales Manager (all). Updates send `modified` (stale writes rejected). |
| 9.11 | Team | `GET …sales360.get_team?company=` | **C** | Leaf Sales Persons under the user's group Sales Person (or all for Sales/System Manager): month sales vs target, today's orders, first punch-in / last log (HRMS). **Why custom:** per-member aggregates in one call. |
| 9.12 | Approvals inbox | `GET …sales360.get_approvals?company=` | **C** | Draft Sales Orders (if user can submit), draft Leave Applications / Expense Claims where the user is the approver, draft Attendance Requests (if user can submit). **Why custom:** four DocTypes in one call. |
| 9.13 | Approve / reject | Leave: `PUT` `status` Approved/Rejected → `frappe.client.submit`; Expense: `PUT` `approval_status` → submit; Attendance Request / Sales Order: submit | S | Each step explicit, never auto-retried. A half-finished approval (field set, submit refused) stays in the inbox so it can be retried. |
