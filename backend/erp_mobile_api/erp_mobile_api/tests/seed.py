"""Development / UAT seed data. NEVER run on a production site.

Usage (password is supplied at run time, never stored in code):
    bench --site <site> execute erp_mobile_api.tests.seed.seed --kwargs "{'password': '<choose one>'}"

Creates (idempotently):
  - completes the setup wizard if needed (demo company, INR, India)
  - a second company for multi-company testing
  - test users with distinct roles:
      mobile.sales@example.com    Sales User            (company 1 only, via User Permission)
      mobile.manager@example.com  Sales Manager + Stock User (all companies)
      mobile.stock@example.com    Stock User            (no Sales access)
      mobile.norole@example.com   no ERPNext roles      (Desk User only)
  - customer group / territory leaves, sample customers, sales items with Item Prices,
    opening stock is NOT posted (accounting stays untouched).
"""

import frappe
from frappe.utils import add_days, add_months, getdate, nowdate

COMPANY_1 = "Sanskar Demo Pvt Ltd"
COMPANY_2 = "Sanskar Demo Exports LLP"

USERS = {
	"mobile.sales@example.com": ("Mobile", "Sales", ["Sales User"], COMPANY_1),
	"mobile.manager@example.com": ("Mobile", "Manager", ["Sales Manager", "Sales User", "Stock User"], None),
	"mobile.stock@example.com": ("Mobile", "Stock", ["Stock User"], None),
	"mobile.norole@example.com": ("Mobile", "NoRole", [], None),
}

ITEMS = [
	("MOB-TEA-250", "Assam Tea 250g", 180.0),
	("MOB-TEA-1KG", "Assam Tea 1kg", 650.0),
	("MOB-COF-500", "Filter Coffee 500g", 420.0),
	("MOB-SUG-1KG", "Sugar 1kg", 55.0),
	("MOB-SRV-DEL", "Delivery Charges", 100.0),
]

CUSTOMERS = [
	"Mobile Test Traders",
	"Mobile Test Retail Mart",
	"Mobile Test Hotels Pvt Ltd",
]


def _guard():
	if not frappe.conf.developer_mode and not frappe.conf.allow_tests:
		frappe.throw("Seed data is only allowed on sites with developer_mode or allow_tests enabled.")


def _complete_setup():
	if frappe.is_setup_complete():
		return
	from frappe.desk.page.setup_wizard.setup_wizard import setup_complete

	today = getdate(nowdate())
	fy_start = getdate(f"{today.year if today.month >= 4 else today.year - 1}-04-01")
	setup_complete(
		{
			"language": "English",
			"country": "India",
			"timezone": "Asia/Kolkata",
			"currency": "INR",
			"full_name": "Administrator",
			"email": "admin@example.com",
			"company_name": COMPANY_1,
			"company_abbr": "SDPL",
			"chart_of_accounts": "Standard",
			"fy_start_date": str(fy_start),
			"fy_end_date": str(add_days(frappe.utils.add_years(fy_start, 1), -1)),
			"domain": "Distribution",
		}
	)
	frappe.db.commit()


def _ensure_company(name: str, abbr: str):
	if frappe.db.exists("Company", name):
		return
	frappe.get_doc(
		{
			"doctype": "Company",
			"company_name": name,
			"abbr": abbr,
			"default_currency": "INR",
			"country": "India",
			"create_chart_of_accounts_based_on": "Standard Template",
			"chart_of_accounts": "Standard",
		}
	).insert(ignore_permissions=True)


def _ensure_user(email: str, first: str, last: str, roles: list[str], company: str | None, password: str):
	if frappe.db.exists("User", email):
		user = frappe.get_doc("User", email)
	else:
		user = frappe.new_doc("User")
		user.email = email
		user.first_name = first
		user.last_name = last
		user.send_welcome_email = 0
		user.user_type = "System User"
		user.insert(ignore_permissions=True)
	user.new_password = password
	user.set("roles", [])
	for role in roles:
		user.append("roles", {"role": role})
	user.save(ignore_permissions=True)

	if company and not frappe.db.exists(
		"User Permission", {"user": email, "allow": "Company", "for_value": company}
	):
		frappe.get_doc(
			{"doctype": "User Permission", "user": email, "allow": "Company", "for_value": company}
		).insert(ignore_permissions=True)


def _ensure_price_lists():
	for name, selling, buying in (("Standard Selling", 1, 0), ("Standard Buying", 0, 1)):
		if not frappe.db.exists("Price List", name):
			frappe.get_doc(
				{
					"doctype": "Price List",
					"price_list_name": name,
					"enabled": 1,
					"selling": selling,
					"buying": buying,
					"currency": "INR",
				}
			).insert(ignore_permissions=True)


def _ensure_masters():
	_ensure_price_lists()
	cg = frappe.db.get_value("Customer Group", {"is_group": 0}, "name") or "Commercial"
	terr = frappe.db.get_value("Territory", {"is_group": 0}, "name") or "India"
	selling = frappe.get_single("Selling Settings")
	selling.customer_group = selling.customer_group or cg
	selling.territory = selling.territory or terr
	selling.selling_price_list = selling.selling_price_list or "Standard Selling"
	selling.save(ignore_permissions=True)

	item_group = frappe.db.get_value("Item Group", {"is_group": 0}, "name") or "Products"
	for code, name, rate in ITEMS:
		if not frappe.db.exists("Item", code):
			frappe.get_doc(
				{
					"doctype": "Item",
					"item_code": code,
					"item_name": name,
					"item_group": item_group,
					"stock_uom": "Nos",
					"is_stock_item": 0 if code.startswith("MOB-SRV") else 1,
					"is_sales_item": 1,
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
		# Backdated demo orders need prices that were already valid in the past.
		for price in frappe.get_all(
			"Item Price",
			filters={"item_code": code, "price_list": "Standard Selling", "valid_from": [">", "2020-01-01"]},
			pluck="name",
		):
			frappe.db.set_value("Item Price", price, "valid_from", "2020-01-01")

	for name in CUSTOMERS:
		if not frappe.db.exists("Customer", {"customer_name": name}):
			frappe.get_doc(
				{
					"doctype": "Customer",
					"customer_name": name,
					"customer_type": "Company",
					"customer_group": cg,
					"territory": terr,
				}
			).insert(ignore_permissions=True)


# (months ago, day offset in month, customer index, [(item, qty)], submit)
DEMO_ORDERS = [
	(5, 3, 0, [("MOB-TEA-1KG", 12), ("MOB-SUG-1KG", 40)], True),
	(4, 10, 1, [("MOB-COF-500", 15), ("MOB-TEA-250", 30)], True),
	(3, 6, 2, [("MOB-TEA-1KG", 25), ("MOB-COF-500", 10)], True),
	(2, 14, 0, [("MOB-TEA-250", 60), ("MOB-SRV-DEL", 2)], True),
	(1, 8, 1, [("MOB-TEA-1KG", 30), ("MOB-COF-500", 20)], True),
	(1, 20, 2, [("MOB-SUG-1KG", 120)], True),
	(0, 0, 0, [("MOB-TEA-1KG", 18), ("MOB-COF-500", 12)], True),
	(0, 0, 1, [("MOB-TEA-250", 24)], True),
	(0, 0, 2, [("MOB-COF-500", 6)], False),
]


def _ensure_demo_orders():
	"""A few Sales Orders over the last 6 months so the dashboard has something to show."""
	existing = frappe.get_all(
		"Sales Order",
		filters={"mobile_request_id": ["like", "seed-demo-%"]},
		fields=["name", "docstatus", "grand_total"],
	)
	if existing and all(d.grand_total for d in existing):
		return
	# Rebuild (e.g. older seeds priced backdated orders at 0).
	for d in existing:
		doc = frappe.get_doc("Sales Order", d.name)
		if doc.docstatus == 1:
			doc.cancel()
		frappe.delete_doc("Sales Order", d.name, force=True, ignore_permissions=True)
	today = getdate(nowdate())
	for i, (months_ago, day, cust, lines, submit) in enumerate(DEMO_ORDERS):
		date = today if months_ago == 0 else add_days(add_months(today.replace(day=1), -months_ago), day)
		customer = frappe.db.get_value("Customer", {"customer_name": CUSTOMERS[cust]}, "name")
		so = frappe.get_doc(
			{
				"doctype": "Sales Order",
				"company": COMPANY_1,
				"customer": customer,
				"transaction_date": date,
				"delivery_date": add_days(date, 7),
				"mobile_request_id": f"seed-demo-{i}",
				"items": [
					{"item_code": code, "qty": qty, "delivery_date": add_days(date, 7)} for code, qty in lines
				],
			}
		)
		so.insert(ignore_permissions=True)
		if submit:
			so.submit()


def _allow_web_preview(redirect: str):
	"""Developer machines only: let the browser preview of the app (expo web) sign in."""
	if not frappe.conf.developer_mode or not redirect:
		return
	settings = frappe.get_single("Mobile App Settings")
	uris = settings.get_redirect_uris()
	if redirect not in uris:
		settings.redirect_uris = "\n".join([*uris, redirect])
		settings.save(ignore_permissions=True)


def seed(password: str, web_redirect: str = "http://localhost:8081/oauth/callback"):
	_guard()
	if not password or len(password) < 10:
		frappe.throw("Pass a password of at least 10 characters via --kwargs.")
	_complete_setup()
	_ensure_company(COMPANY_2, "SDEL")
	for email, (first, last, roles, company) in USERS.items():
		_ensure_user(email, first, last, roles, company, password)
	_ensure_masters()
	_ensure_demo_orders()

	from erp_mobile_api.setup.install import setup

	setup()
	_allow_web_preview(web_redirect)
	frappe.db.commit()
	print("Seed complete:", ", ".join(USERS))
