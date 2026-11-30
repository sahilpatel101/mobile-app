"""Sales360 demo data (Aarav Paints & Coatings Ltd). Development / UAT only — NEVER production.

Usage (password supplied at run time only):
    bench --site <site> execute erp_mobile_api.tests.seed_sales360.seed --kwargs "{'password': '…'}"

Creates idempotently, all inside its own company so other demo data is untouched:
  - company "Aarav Paints & Coatings Ltd" (APCL) with an "Output GST 18%" default tax template,
    a bank ledger and Mode of Payment accounts (Cash, UPI, Cheque, NEFT)
  - users rohan.mehta@example.com (Sales User + Accounts User) and kavita.desai@example.com
    (Sales Manager + Accounts User), both limited to APCL; Employees + Sales Persons with a
    ₹18,00,000/month target for Rohan
  - 6 paint items in 6 item groups with prices and opening stock (Stock Reconciliation)
  - 6 dealer customers with credit limits, contacts and addresses
  - ~6 months of Sales Orders (some delivered and invoiced), unpaid and overdue Sales Invoices,
    and Payment Entries — so Home, Customer 360, Catalogue and Collect show realistic numbers.
"""

import calendar
import zlib

import frappe
from frappe.utils import add_days, add_months, get_first_day, getdate, nowdate

from erp_mobile_api.tests.seed import _guard

COMPANY = "Aarav Paints & Coatings Ltd"
ABBR = "APCL"
CUSTOMER_GROUP = "Dealer"
TERRITORY = "Ahmedabad West"
TAX_TEMPLATE_TITLE = "Output GST 18%"
DISTRIBUTION = "Aarav Equal Monthly"
MONTHLY_TARGET = 1_800_000

# Monthly targets per item group (the overall ₹18L row stays the headline target).
GROUP_TARGETS = [("Interior Emulsion", 700000), ("Exterior Emulsion", 400000), ("Primers", 250000)]
COMMISSION_RATE = 0.66  # % of achieved sales → incentive estimate (~₹10.9K on ₹16.5L)
HOLIDAY_LIST = "Aarav Holidays 2026-27"
HOLIDAYS = [
	("2026-08-15", "Independence Day"),
	("2026-10-02", "Gandhi Jayanti"),
	("2026-11-09", "Diwali"),
	("2026-11-10", "Gujarati New Year"),
	("2026-12-25", "Christmas"),
	("2027-01-14", "Uttarayan"),
	("2027-01-26", "Republic Day"),
	("2027-03-22", "Holi"),
]
NEHA = "neha.shah@example.com"

ROHAN = "rohan.mehta@example.com"
KAVITA = "kavita.desai@example.com"

ITEM_GROUPS = ["Interior Emulsion", "Exterior Emulsion", "Primers", "Enamels", "Putty", "Waterproofing"]

# code, name, group, rate, opening qty
ITEMS = [
	("AP-RME-20L", "Royale Matt Emulsion 20 L", "Interior Emulsion", 6840, 120),
	("AP-WCU-10L", "Weathercoat Ultra 10 L", "Exterior Emulsion", 4250, 64),
	("AP-AQP-20L", "Aqua Primer 20 L", "Primers", 2980, 85),
	("AP-SEN-04L", "Satin Enamel 4 L", "Enamels", 1420, 240),
	("AP-WPT-40K", "Wall Putty 40 kg", "Putty", 890, 400),
	("AP-DGD-20L", "DampGuard 20 L", "Waterproofing", 5600, 0),  # out of stock on purpose
]

# name, credit limit, mobile, address line, pincode
CUSTOMERS = [
	("Patel Hardware & Paints", 300000, "9824012345", "12 Shivranjani Cross Road, Satellite", "380015"),
	("Jay Ambe Hardware", 500000, "9825023456", "4 Bopal Circle, Bopal", "380058"),
	("Gujarat Home Decor", 600000, "9879034567", "Vastrapur Lake Road, Vastrapur", "380015"),
	("Shree Krishna Traders", 400000, "9898045678", "Naranpura Char Rasta, Naranpura", "380013"),
	("Om Sai Building Solutions", 1000000, "9909056789", "SG Highway, Gota", "382481"),
	("Mahalaxmi Colour House", 250000, "9737067890", "Jawahar Chowk, Maninagar", "380008"),
]

# key, (anchor, offset days), customer idx, lines [(item, qty)], flow
# anchor: "m" = days after 1st of month N months ago (offset = (months_ago, day)); "w" = day of
# this week (0 = Monday, only if not in the future); flow: draft | order | deliver | bill | bill_old
ORDERS = [
	("o01", ("m", (5, 4)), 0, [("AP-RME-20L", 10), ("AP-AQP-20L", 10)], "bill"),
	("o02", ("m", (5, 18)), 4, [("AP-WCU-10L", 20), ("AP-WPT-40K", 40)], "bill"),
	("o03", ("m", (4, 6)), 1, [("AP-SEN-04L", 30), ("AP-WPT-40K", 20)], "bill"),
	("o04", ("m", (4, 21)), 5, [("AP-RME-20L", 6), ("AP-SEN-04L", 12)], "bill"),
	("o05", ("m", (3, 9)), 2, [("AP-RME-20L", 12), ("AP-WCU-10L", 8)], "bill"),
	("o06", ("m", (3, 23)), 5, [("AP-AQP-20L", 15)], "bill"),
	("o07", ("m", (2, 5)), 3, [("AP-WPT-40K", 60), ("AP-AQP-20L", 10)], "bill"),
	("o08", ("m", (2, 17)), 4, [("AP-RME-20L", 25), ("AP-AQP-20L", 20)], "bill"),
	("o09", ("m", (1, 3)), 1, [("AP-WCU-10L", 15), ("AP-SEN-04L", 20)], "bill"),
	("o10", ("d", 50), 0, [("AP-WCU-10L", 10), ("AP-WPT-40K", 10)], "bill_old"),
	("o11", ("m", (1, 20)), 2, [("AP-RME-20L", 15)], "bill"),
	("o12", ("d", 10), 0, [("AP-RME-20L", 12), ("AP-AQP-20L", 6)], "bill"),
	("o13", ("m", (0, 2)), 4, [("AP-RME-20L", 30), ("AP-WCU-10L", 20)], "deliver"),
	("o14", ("m", (0, 5)), 2, [("AP-RME-20L", 20), ("AP-AQP-20L", 15)], "deliver"),
	("o15", ("m", (0, 9)), 3, [("AP-SEN-04L", 40), ("AP-WPT-40K", 50)], "order"),
	("o16", ("m", (0, 12)), 1, [("AP-WCU-10L", 30)], "order"),
	("o17", ("m", (0, 16)), 4, [("AP-RME-20L", 25), ("AP-AQP-20L", 25)], "order"),
	("o18", ("w", 0), 0, [("AP-RME-20L", 8), ("AP-SEN-04L", 10)], "order"),
	("o19", ("w", 1), 2, [("AP-WCU-10L", 12)], "order"),
	("o20", ("w", 2), 1, [("AP-RME-20L", 10), ("AP-WPT-40K", 25)], "order"),
	("o21", ("w", 3), 3, [("AP-AQP-20L", 12), ("AP-SEN-04L", 15)], "order"),
	("o22", ("w", 4), 4, [("AP-RME-20L", 9), ("AP-WCU-10L", 6)], "order"),
	("o23", ("w", 4), 0, [("AP-SEN-04L", 6)], "draft"),
]

# key, order key whose invoice is paid, amount, mode, days ago (0 = today)
PAYMENTS = [
	("p01", "o01", None, "NEFT", 120),
	("p02", "o02", None, "Cheque", 100),
	("p03", "o03", None, "UPI", 90),
	("p04", "o04", None, "Cash", 70),
	("p05", "o05", None, "NEFT", 60),
	("p06", "o06", None, "UPI", 45),
	("p07", "o07", None, "Cheque", 30),
	("p08", "o08", None, "NEFT", 20),
	("p09", "o09", None, "UPI", 12),
	("p10", "o11", 120000, "NEFT", 6),
	("p11", "o12", 25000, "Cash", 0),
]


def _acc(name: str) -> str:
	return f"{name} - {ABBR}"


# ---- masters ----------------------------------------------------------------------------------


def _ensure_company():
	if not frappe.db.exists("Company", COMPANY):
		frappe.get_doc(
			{
				"doctype": "Company",
				"company_name": COMPANY,
				"abbr": ABBR,
				"default_currency": "INR",
				"country": "India",
				"create_chart_of_accounts_based_on": "Standard Template",
				"chart_of_accounts": "Standard",
			}
		).insert(ignore_permissions=True)


def _ensure_account(name: str, parent: str, account_type: str, **extra):
	if not frappe.db.exists("Account", _acc(name)):
		frappe.get_doc(
			{
				"doctype": "Account",
				"account_name": name,
				"parent_account": _acc(parent),
				"company": COMPANY,
				"account_type": account_type,
				**extra,
			}
		).insert(ignore_permissions=True)


def _ensure_tax_template():
	_ensure_account("Output Tax GST", "Duties and Taxes", "Tax", tax_rate=18)
	name = f"{TAX_TEMPLATE_TITLE} - {ABBR}"
	if not frappe.db.exists("Sales Taxes and Charges Template", name):
		frappe.get_doc(
			{
				"doctype": "Sales Taxes and Charges Template",
				"title": TAX_TEMPLATE_TITLE,
				"company": COMPANY,
				"is_default": 1,
				"taxes": [
					{
						"charge_type": "On Net Total",
						"account_head": _acc("Output Tax GST"),
						"description": "GST @ 18%",
						"rate": 18,
					}
				],
			}
		).insert(ignore_permissions=True)
	return name


def _ensure_modes_of_payment():
	_ensure_account("HDFC Bank", "Bank Accounts", "Bank")
	for mode, mtype, account in (
		("Cash", "Cash", "Cash"),
		("UPI", "Bank", "HDFC Bank"),
		("Cheque", "Bank", "HDFC Bank"),
		("NEFT", "Bank", "HDFC Bank"),
	):
		if frappe.db.exists("Mode of Payment", mode):
			doc = frappe.get_doc("Mode of Payment", mode)
		else:
			doc = frappe.get_doc(
				{"doctype": "Mode of Payment", "mode_of_payment": mode, "type": mtype, "enabled": 1}
			)
		if not any(a.company == COMPANY for a in doc.accounts):
			doc.append("accounts", {"company": COMPANY, "default_account": _acc(account)})
		doc.save(ignore_permissions=True)


def _ensure_tree(doctype: str, name: str, parent: str, name_field: str, is_group: int = 0):
	if not frappe.db.exists(doctype, name):
		parent_field = "parent_" + frappe.scrub(doctype)
		frappe.get_doc(
			{"doctype": doctype, name_field: name, parent_field: parent, "is_group": is_group}
		).insert(ignore_permissions=True)


def _ensure_items():
	root_group = (
		frappe.db.get_value("Item Group", {"is_group": 1, "parent_item_group": ["in", ["", None]]}, "name")
		or "All Item Groups"
	)
	_ensure_tree("Item Group", "Paints", root_group, "item_group_name", is_group=1)
	for group in ITEM_GROUPS:
		_ensure_tree("Item Group", group, "Paints", "item_group_name")
	for code, name, group, rate, _qty in ITEMS:
		if not frappe.db.exists("Item", code):
			frappe.get_doc(
				{
					"doctype": "Item",
					"item_code": code,
					"item_name": name,
					"item_group": group,
					"stock_uom": "Nos",
					"is_stock_item": 1,
					"is_sales_item": 1,
					"item_defaults": [{"company": COMPANY, "default_warehouse": _acc("Stores")}],
				}
			).insert(ignore_permissions=True)
		if not frappe.db.exists("Item Price", {"item_code": code, "price_list": "Standard Selling"}):
			frappe.get_doc(
				{
					"doctype": "Item Price",
					"item_code": code,
					"price_list": "Standard Selling",
					"price_list_rate": rate,
					"valid_from": "2020-01-01",
				}
			).insert(ignore_permissions=True)


def _ensure_opening_stock(posting_date):
	if frappe.db.exists(
		"Stock Reconciliation", {"company": COMPANY, "purpose": "Opening Stock", "docstatus": 1}
	):
		return
	rec = frappe.get_doc(
		{
			"doctype": "Stock Reconciliation",
			"company": COMPANY,
			"purpose": "Opening Stock",
			"posting_date": posting_date,
			"set_posting_time": 1,
			"expense_account": _acc("Temporary Opening"),
			"items": [
				{
					"item_code": code,
					"warehouse": _acc("Stores"),
					"qty": qty + 200,
					"valuation_rate": round(rate * 0.6, 2),
				}
				for code, _n, _g, rate, qty in ITEMS
				if qty
			],
		}
	)
	rec.insert(ignore_permissions=True)
	rec.submit()


def _ensure_customers():
	root_cg = (
		frappe.db.get_value(
			"Customer Group", {"is_group": 1, "parent_customer_group": ["in", ["", None]]}, "name"
		)
		or "All Customer Groups"
	)
	_ensure_tree("Customer Group", CUSTOMER_GROUP, root_cg, "customer_group_name")
	parent_terr = "India" if frappe.db.exists("Territory", "India") else "All Territories"
	if not frappe.db.get_value("Territory", parent_terr, "is_group"):
		parent_terr = "All Territories"
	_ensure_tree("Territory", TERRITORY, parent_terr, "territory_name")
	out = []
	for name, limit, mobile, line1, pin in CUSTOMERS:
		existing = frappe.db.get_value("Customer", {"customer_name": name}, "name")
		if existing:
			doc = frappe.get_doc("Customer", existing)
			row = next((r for r in doc.credit_limits if r.company == COMPANY), None)
			if row and row.credit_limit != limit:
				row.credit_limit = limit
				doc.save(ignore_permissions=True)
			out.append(existing)
			continue
		doc = frappe.get_doc(
			{
				"doctype": "Customer",
				"customer_name": name,
				"customer_type": "Company",
				"customer_group": CUSTOMER_GROUP,
				"territory": TERRITORY,
				"mobile_no": mobile,
				"email_id": f"accounts@{''.join(ch for ch in name.lower() if ch.isalnum())[:20]}.example.com",
				"address_line1": line1,
				"city": "Ahmedabad",
				"state": "Gujarat",
				"pincode": pin,
				"country": "India",
				"credit_limits": [{"company": COMPANY, "credit_limit": limit}],
			}
		)
		doc.insert(ignore_permissions=True)
		out.append(doc.name)
	return out


def _ensure_user(email: str, first: str, last: str, roles: list[str], password: str):
	if frappe.db.exists("User", email):
		user = frappe.get_doc("User", email)
	else:
		user = frappe.get_doc(
			{
				"doctype": "User",
				"email": email,
				"first_name": first,
				"last_name": last,
				"send_welcome_email": 0,
				"user_type": "System User",
				"mobile_no": None,
			}
		)
		user.insert(ignore_permissions=True)
	user.new_password = password
	user.set("roles", [{"role": r} for r in roles])
	user.save(ignore_permissions=True)
	if not frappe.db.exists("User Permission", {"user": email, "allow": "Company", "for_value": COMPANY}):
		frappe.get_doc(
			{
				"doctype": "User Permission",
				"user": email,
				"allow": "Company",
				"for_value": COMPANY,
				"is_default": 1,
			}
		).insert(ignore_permissions=True)
	frappe.defaults.set_user_default("Company", COMPANY, email)


def _ensure_employee(
	email: str, first: str, last: str, gender: str, dob: str, reports_to: str | None = None
) -> str:
	name = frappe.db.get_value("Employee", {"user_id": email}, "name")
	if name:
		return name
	if not frappe.db.exists("Gender", gender):
		frappe.get_doc({"doctype": "Gender", "gender": gender}).insert(ignore_permissions=True)
	doc = frappe.get_doc(
		{
			"doctype": "Employee",
			"first_name": first,
			"last_name": last,
			"company": COMPANY,
			"status": "Active",
			"gender": gender,
			"date_of_birth": dob,
			"date_of_joining": "2023-04-01",
			"user_id": email,
			"create_user_permission": 0,
			"reports_to": reports_to,
		}
	)
	doc.insert(ignore_permissions=True)
	return doc.name


def _ensure_distribution():
	if frappe.db.exists("Monthly Distribution", DISTRIBUTION):
		return
	frappe.get_doc(
		{
			"doctype": "Monthly Distribution",
			"distribution_id": DISTRIBUTION,
			"percentages": [
				{"month": calendar.month_name[m], "percentage_allocation": 100 / 12}
				for m in (4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3)
			],
		}
	).insert(ignore_permissions=True)


def _ensure_sales_persons(rohan_emp: str, kavita_emp: str) -> str:
	from erpnext.accounts.utils import get_fiscal_year

	root = (
		frappe.db.get_value(
			"Sales Person", {"is_group": 1, "parent_sales_person": ["in", ["", None]]}, "name"
		)
		or "Sales Team"
	)
	if not frappe.db.exists("Sales Person", "Kavita Desai"):
		frappe.get_doc(
			{
				"doctype": "Sales Person",
				"sales_person_name": "Kavita Desai",
				"parent_sales_person": root,
				"is_group": 1,
				"employee": kavita_emp,
			}
		).insert(ignore_permissions=True)
	if not frappe.db.exists("Sales Person", "Rohan Mehta"):
		frappe.get_doc(
			{
				"doctype": "Sales Person",
				"sales_person_name": "Rohan Mehta",
				"parent_sales_person": "Kavita Desai",
				"is_group": 0,
				"employee": rohan_emp,
			}
		).insert(ignore_permissions=True)
	sp = frappe.get_doc("Sales Person", "Rohan Mehta")
	fy = get_fiscal_year(nowdate(), company=COMPANY)[0]
	have = {(t.fiscal_year, t.item_group or "") for t in sp.targets}
	for group, monthly in [("", MONTHLY_TARGET), *GROUP_TARGETS]:
		if (fy, group) not in have:
			sp.append(
				"targets",
				{
					"fiscal_year": fy,
					"item_group": group or None,
					"target_amount": monthly * 12,
					"distribution_id": DISTRIBUTION,
				},
			)
	sp.commission_rate = COMMISSION_RATE
	sp.save(ignore_permissions=True)
	return sp.name


# ---- transactions -----------------------------------------------------------------------------


def _order_date(anchor, today):
	kind, value = anchor
	if kind == "m":
		months_ago, day = value
		date = add_days(add_months(get_first_day(today), -months_ago), day)
	elif kind == "d":
		date = add_days(today, -value)
	else:
		date = add_days(today, value - today.weekday())
	return min(getdate(date), today)


def _ensure_orders(customers: list[str], tax_template: str, sales_person: str, today) -> dict[str, str]:
	from erpnext.controllers.accounts_controller import get_taxes_and_charges
	from erpnext.selling.doctype.sales_order.sales_order import make_delivery_note, make_sales_invoice

	taxes = get_taxes_and_charges("Sales Taxes and Charges Template", tax_template)
	made: dict[str, str] = {}
	for key, anchor, cust, lines, flow in ORDERS:
		rid = f"s360-seed-{key}"
		existing = frappe.db.get_value("Sales Order", {"mobile_request_id": rid}, "name")
		if existing:
			made[key] = existing
			continue
		if anchor[0] == "w" and anchor[1] > today.weekday():
			continue  # this weekday is still in the future
		date = _order_date(anchor, today)
		so = frappe.get_doc(
			{
				"doctype": "Sales Order",
				"company": COMPANY,
				"customer": customers[cust],
				"transaction_date": date,
				"delivery_date": add_days(date, 5),
				"taxes_and_charges": tax_template,
				"set_warehouse": _acc("Stores"),
				"mobile_request_id": rid,
				# Same as desk / the app: template rows are sent with the order (validate does
				# not add them on its own), ERPNext computes the amounts.
				"taxes": taxes,
				"sales_team": [{"sales_person": sales_person, "allocated_percentage": 100}],
				"items": [
					{"item_code": code, "qty": qty, "delivery_date": add_days(date, 5)} for code, qty in lines
				],
			}
		)
		so.flags.ignore_permissions = True
		so.insert()
		made[key] = so.name
		if flow == "draft":
			continue
		so.submit()
		if flow in ("deliver", "bill", "bill_old"):
			dn = make_delivery_note(so.name)
			dn.posting_date = min(add_days(date, 2), today)
			dn.set_posting_time = 1
			dn.flags.ignore_permissions = True
			dn.insert()
			dn.submit()
		if flow in ("bill", "bill_old"):
			si = make_sales_invoice(so.name)
			si.posting_date = min(add_days(date, 2), today)
			si.set_posting_time = 1
			si.due_date = add_days(si.posting_date, 30)
			si.payment_schedule = []
			si.flags.ignore_permissions = True
			si.insert()
			si.submit()
		_ensure_payments(made, today)  # pay as we go so later orders pass ERPNext's credit check
	return made


def _ensure_payments(orders: dict[str, str], today):
	from erpnext.accounts.doctype.payment_entry.payment_entry import get_payment_entry
	from erpnext.accounts.doctype.sales_invoice.sales_invoice import get_bank_cash_account

	for key, order_key, amount, mode, days_ago in PAYMENTS:
		rid = f"s360-seed-{key}"
		if frappe.db.exists("Payment Entry", {"mobile_request_id": rid}) or order_key not in orders:
			continue
		invoice = frappe.db.get_value(
			"Sales Invoice Item", {"sales_order": orders[order_key], "docstatus": 1}, "parent"
		)
		if not invoice or not frappe.db.get_value("Sales Invoice", invoice, "outstanding_amount"):
			continue
		posting = max(
			getdate(add_days(today, -days_ago)),
			getdate(frappe.db.get_value("Sales Invoice", invoice, "posting_date")),
		)
		pe = get_payment_entry("Sales Invoice", invoice, party_amount=amount)
		pe.posting_date = posting
		pe.mode_of_payment = mode
		pe.paid_to = get_bank_cash_account(mode, COMPANY)["account"]
		if mode != "Cash":
			pe.reference_no = f"{mode[:3].upper()}{zlib.crc32(rid.encode()) % 10**8:08d}"
			pe.reference_date = posting
		pe.mobile_request_id = rid
		pe.flags.ignore_permissions = True
		pe.insert()
		pe.submit()


# ---- HRMS (optional app) + beat plan ---------------------------------------------------------


def _hrms() -> bool:
	return bool(frappe.db.exists("DocType", "Leave Application"))


def _ensure_holiday_list(fy_start, fy_end) -> str:
	if not frappe.db.exists("Holiday List", HOLIDAY_LIST):
		hl = frappe.get_doc(
			{
				"doctype": "Holiday List",
				"holiday_list_name": HOLIDAY_LIST,
				"from_date": fy_start,
				"to_date": fy_end,
				"weekly_off": "Sunday",
			}
		)
		hl.get_weekly_off_dates()
		for date, label in HOLIDAYS:
			if getdate(fy_start) <= getdate(date) <= getdate(fy_end):
				hl.append("holidays", {"holiday_date": date, "description": label, "weekly_off": 0})
		hl.insert(ignore_permissions=True)
	frappe.db.set_value("Company", COMPANY, "default_holiday_list", HOLIDAY_LIST)
	# HRMS v16 resolves holidays through Holiday List Assignment (company-wide here).
	if frappe.db.exists("DocType", "Holiday List Assignment") and not frappe.db.exists(
		"Holiday List Assignment", {"assigned_to": COMPANY, "holiday_list": HOLIDAY_LIST, "docstatus": 1}
	):
		hla = frappe.get_doc(
			{
				"doctype": "Holiday List Assignment",
				"applicable_for": "Company",
				"assigned_to": COMPANY,
				"holiday_list": HOLIDAY_LIST,
				"from_date": fy_start,
			}
		)
		hla.insert(ignore_permissions=True)
		hla.submit()
	return HOLIDAY_LIST


def _is_holiday(date) -> bool:
	return bool(frappe.db.exists("Holiday", {"parent": HOLIDAY_LIST, "holiday_date": date}))


def _ensure_neha(kavita_emp: str) -> str:
	"""Second team member for the manager workspace (no app login needed)."""
	emp = frappe.db.get_value(
		"Employee", {"first_name": "Neha", "last_name": "Shah", "company": COMPANY}, "name"
	)
	if not emp:
		doc = frappe.get_doc(
			{
				"doctype": "Employee",
				"first_name": "Neha",
				"last_name": "Shah",
				"company": COMPANY,
				"status": "Active",
				"gender": "Female",
				"date_of_birth": "1996-08-09",
				"date_of_joining": "2024-06-01",
				"reports_to": kavita_emp,
				"create_user_permission": 0,
			}
		)
		doc.insert(ignore_permissions=True)
		emp = doc.name
	if not frappe.db.exists("Sales Person", "Neha Shah"):
		frappe.get_doc(
			{
				"doctype": "Sales Person",
				"sales_person_name": "Neha Shah",
				"parent_sales_person": "Kavita Desai",
				"is_group": 0,
				"employee": emp,
				"targets": [
					{
						"fiscal_year": _fiscal_year(),
						"target_amount": 1_200_000 * 12,
						"distribution_id": DISTRIBUTION,
					}
				],
			}
		).insert(ignore_permissions=True)
	return emp


def _fiscal_year() -> str:
	from erpnext.accounts.utils import get_fiscal_year

	return get_fiscal_year(nowdate(), company=COMPANY)[0]


def _ensure_neha_orders(customers: list[str], tax_template: str, today):
	from erpnext.controllers.accounts_controller import get_taxes_and_charges

	taxes = get_taxes_and_charges("Sales Taxes and Charges Template", tax_template)
	for i, (days_ago, cust, lines) in enumerate(
		[
			(20, 3, [("AP-RME-20L", 10)]),
			(8, 5, [("AP-WCU-10L", 30), ("AP-AQP-20L", 20)]),
			(0, 1, [("AP-SEN-04L", 50)]),
		]
	):
		rid = f"s360-seed-neha-{i}"
		if frappe.db.exists("Sales Order", {"mobile_request_id": rid}):
			continue
		date = max(getdate(add_days(today, -days_ago)), get_first_day(today))
		so = frappe.get_doc(
			{
				"doctype": "Sales Order",
				"company": COMPANY,
				"customer": customers[cust],
				"transaction_date": date,
				"delivery_date": add_days(date, 5),
				"taxes_and_charges": tax_template,
				"taxes": taxes,
				"set_warehouse": _acc("Stores"),
				"mobile_request_id": rid,
				"sales_team": [{"sales_person": "Neha Shah", "allocated_percentage": 100}],
				"items": [{"item_code": c, "qty": q, "delivery_date": add_days(date, 5)} for c, q in lines],
			}
		)
		so.flags.ignore_permissions = True
		so.insert()
		so.submit()


def _ensure_hr(rohan_emp: str, kavita_emp: str, today):
	"""HR self-service demo: holidays, leave balances, attendance, approvals waiting for Kavita."""
	from erpnext.accounts.utils import get_fiscal_year

	_fy, fy_start, fy_end = get_fiscal_year(today, company=COMPANY)
	_ensure_holiday_list(fy_start, fy_end)
	hr = frappe.get_single("HR Settings")
	if frappe.get_meta("HR Settings").has_field("allow_geolocation_tracking"):
		hr.allow_geolocation_tracking = 1
	hr.save(ignore_permissions=True)

	for emp in (rohan_emp, kavita_emp):
		frappe.db.set_value("Employee", emp, "holiday_list", HOLIDAY_LIST)
	frappe.db.set_value("Employee", rohan_emp, {"leave_approver": KAVITA, "expense_approver": KAVITA})
	# Standard HRMS self-service scoping: the employee sees only their own HR records.
	if not frappe.db.exists("User Permission", {"user": ROHAN, "allow": "Employee", "for_value": rohan_emp}):
		frappe.get_doc(
			{
				"doctype": "User Permission",
				"user": ROHAN,
				"allow": "Employee",
				"for_value": rohan_emp,
				"apply_to_all_doctypes": 1,
			}
		).insert(ignore_permissions=True)

	# Expense Claim accounts
	frappe.db.set_value("Company", COMPANY, "default_expense_claim_payable_account", _acc("Creditors"))
	for claim_type, account in (
		("Travel", "Travel Expenses"),
		("Food", "Entertainment Expenses"),
		("Calls", "Telephone Expenses"),
		("Others", "Miscellaneous Expenses"),
	):
		if not frappe.db.exists("Account", _acc(account)):
			continue
		ct = frappe.get_doc("Expense Claim Type", claim_type)
		if not any(a.company == COMPANY for a in ct.accounts):
			ct.append("accounts", {"company": COMPANY, "default_account": _acc(account)})
			ct.save(ignore_permissions=True)

	# Leave allocations for the fiscal year
	for leave_type, days in (("Casual Leave", 12), ("Sick Leave", 6), ("Privilege Leave", 15)):
		if frappe.db.exists(
			"Leave Allocation",
			{"employee": rohan_emp, "leave_type": leave_type, "docstatus": 1, "from_date": fy_start},
		):
			continue
		la = frappe.get_doc(
			{
				"doctype": "Leave Allocation",
				"employee": rohan_emp,
				"leave_type": leave_type,
				"from_date": fy_start,
				"to_date": fy_end,
				"new_leaves_allocated": days,
			}
		)
		la.insert(ignore_permissions=True)
		la.submit()

	# Attendance for this month's working days so far (one absent day, one half day)
	month_start = get_first_day(today)
	date = getdate(month_start)
	while date < today:
		if (
			date.weekday() != 6
			and not _is_holiday(date)
			and not frappe.db.exists(
				"Attendance", {"employee": rohan_emp, "attendance_date": date, "docstatus": ["!=", 2]}
			)
		):
			status = "Absent" if date.day == 13 else "Half Day" if date.day == 19 else "Present"
			att = frappe.get_doc(
				{
					"doctype": "Attendance",
					"employee": rohan_emp,
					"attendance_date": date,
					"status": status,
					"company": COMPANY,
				}
			)
			att.flags.ignore_permissions = True
			att.insert()
			att.submit()
		date = add_days(date, 1)

	frappe.set_user(ROHAN)
	try:
		# Today's punch-in
		if not frappe.db.exists(
			"Employee Checkin", {"employee": rohan_emp, "time": [">=", f"{today} 00:00:00"]}
		):
			frappe.get_doc(
				{
					"doctype": "Employee Checkin",
					"employee": rohan_emp,
					"log_type": "IN",
					"time": f"{today} 09:02:00",
					"latitude": 23.0258,
					"longitude": 72.5873,
				}
			).insert()
		# Pending for Kavita: leave, expense claim, attendance request (for the absent day)
		leave_from = add_days(today, 4)
		while leave_from.weekday() == 6 or _is_holiday(leave_from):
			leave_from = add_days(leave_from, 1)
		if not frappe.db.exists("Leave Application", {"employee": rohan_emp, "docstatus": 0}):
			frappe.get_doc(
				{
					"doctype": "Leave Application",
					"employee": rohan_emp,
					"leave_type": "Casual Leave",
					"from_date": leave_from,
					"to_date": leave_from,
					"description": "Family function",
					"leave_approver": KAVITA,
					"mobile_request_id": "s360-seed-leave-1",
				}
			).insert()
		if not frappe.db.exists("Expense Claim", {"employee": rohan_emp, "docstatus": 0}):
			frappe.get_doc(
				{
					"doctype": "Expense Claim",
					"employee": rohan_emp,
					"company": COMPANY,
					"expense_approver": KAVITA,
					"posting_date": today,
					"mobile_request_id": "s360-seed-exp-1",
					"expenses": [
						{
							"expense_date": add_days(today, -2),
							"expense_type": "Travel",
							"description": "Auto + fuel, Bopal beat",
							"amount": 850,
							"sanctioned_amount": 850,
							"cost_center": _acc("Main"),
						},
						{
							"expense_date": add_days(today, -1),
							"expense_type": "Food",
							"description": "Dealer meet lunch",
							"amount": 320,
							"sanctioned_amount": 320,
							"cost_center": _acc("Main"),
						},
					],
				}
			).insert()
		absent = month_start.replace(day=13) if today.day > 13 else None
		if absent and not frappe.db.exists(
			"Attendance Request", {"employee": rohan_emp, "from_date": absent}
		):
			frappe.get_doc(
				{
					"doctype": "Attendance Request",
					"employee": rohan_emp,
					"company": COMPANY,
					"from_date": absent,
					"to_date": absent,
					"reason": "On Duty",
					"explanation": "Customer visits in Sanand, forgot to punch in",
					"mobile_request_id": "s360-seed-ar-1",
				}
			).insert()
	finally:
		frappe.set_user("Administrator")


def _ensure_beat_plans(rohan_emp: str, customers: list[str], today):
	"""Today's beat (2 visited) and tomorrow's plan for Rohan."""
	frappe.set_user(ROHAN)
	try:
		for offset, route, idxs, visited in (
			(0, "Satellite - Bopal", [0, 1, 2, 3, 5], 2),
			(1, "Vastrapur - Gota", [2, 4, 5], 0),
		):
			date = add_days(today, offset)
			if frappe.db.exists("Sales Beat Plan", {"employee": rohan_emp, "beat_date": date}):
				continue
			frappe.get_doc(
				{
					"doctype": "Sales Beat Plan",
					"employee": rohan_emp,
					"beat_date": date,
					"route": route,
					"mobile_request_id": f"s360-seed-beat-{offset}",
					"customers": [
						{"customer": customers[i], "status": "Visited" if n < visited else "Planned"}
						for n, i in enumerate(idxs)
					],
				}
			).insert()
	finally:
		frappe.set_user("Administrator")


def _reset_transactions():
	"""Cancel and delete every Sales Order / Delivery Note / Sales Invoice / Payment Entry of the
	demo company (and only that company), newest first."""
	for doctype in ("Payment Entry", "Sales Invoice", "Delivery Note", "Sales Order"):
		for name in frappe.get_all(
			doctype, filters={"company": COMPANY}, pluck="name", order_by="creation desc"
		):
			doc = frappe.get_doc(doctype, name)
			if doc.docstatus == 1:
				doc.flags.ignore_permissions = True
				doc.cancel()
			frappe.delete_doc(doctype, name, force=True, ignore_permissions=True)


def seed(password: str, reset: bool = False):
	_guard()
	if not password or len(password) < 10:
		frappe.throw("Pass a password of at least 10 characters via --kwargs.")
	from erp_mobile_api.setup.install import setup

	setup()  # mobile_request_id on Payment Entry etc.
	today = getdate(nowdate())
	_ensure_company()
	tax_template = _ensure_tax_template()
	_ensure_modes_of_payment()
	_ensure_items()
	_ensure_opening_stock(add_days(add_months(get_first_day(today), -6), 0))
	customers = _ensure_customers()
	hr_roles = ["Employee"] if _hrms() else []
	approver_roles = ["Leave Approver", "Expense Approver", "HR User"] if _hrms() else []
	_ensure_user(ROHAN, "Rohan", "Mehta", ["Sales User", "Accounts User", *hr_roles], password)
	_ensure_user(
		KAVITA,
		"Kavita",
		"Desai",
		["Sales Manager", "Sales User", "Accounts User", *hr_roles, *approver_roles],
		password,
	)
	kavita_emp = _ensure_employee(KAVITA, "Kavita", "Desai", "Female", "1988-02-20")
	rohan_emp = _ensure_employee(ROHAN, "Rohan", "Mehta", "Male", "1994-05-12", reports_to=kavita_emp)
	_ensure_distribution()
	sales_person = _ensure_sales_persons(rohan_emp, kavita_emp)
	if reset:
		_reset_transactions()
	# Transactions are created *as* the demo sales executive so "my orders / my collections"
	# filters (owner, Sales Team) have data; insert() always stamps the session user as owner.
	frappe.set_user(ROHAN)
	try:
		orders = _ensure_orders(customers, tax_template, sales_person, today)
		_ensure_payments(orders, today)
	finally:
		frappe.set_user("Administrator")
	_ensure_neha(kavita_emp)
	_ensure_neha_orders(customers, tax_template, today)
	if _hrms():
		_ensure_hr(rohan_emp, kavita_emp, today)
	_ensure_beat_plans(rohan_emp, customers, today)
	frappe.db.commit()
	print(f"Sales360 seed complete: {COMPANY}; users {ROHAN}, {KAVITA}; {len(orders)} sales orders")
