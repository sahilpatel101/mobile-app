"""Sales360 field-sales endpoints (API_MAPPING §3.3).

Why custom (CLAUDE.md rule 2): each Sales360 screen needs totals across several DocTypes
(Sales Order, Sales Invoice, Payment Entry, Bin, Item Price, Pricing Rule) in one round-trip,
and the cart needs ERPNext's own pricing + tax engine *without saving* (no standard API does a
dry run). Every read goes through frappe.get_list / has_permission as the session user — nothing
here uses ignore_permissions, so User Permissions and sharing apply exactly as in desk.
"""

import frappe
from frappe import _
from frappe.utils import add_days, add_months, cint, flt, get_first_day, get_last_day, getdate, nowdate

from erp_mobile_api.api.permissions import validate_company

MAX_PREVIEW_LINES = 100
MAX_BALANCE_CUSTOMERS = 100
CATALOGUE_PAGE_MAX = 50
SO_TO_DELIVER = ("To Deliver and Bill", "To Deliver")


# ---- helpers ----------------------------------------------------------------------------------


def _can(doctype: str, ptype: str = "read") -> bool:
	return bool(frappe.has_permission(doctype, ptype))


def _sum(doctype: str, filters: list, field: str) -> tuple[int, float]:
	rows = frappe.get_list(
		doctype, fields=[{"COUNT": "*", "as": "count"}, {"SUM": field, "as": "total"}], filters=filters
	)
	if not rows:
		return 0, 0.0
	return cint(rows[0].count), flt(rows[0].total)


def _default_company(company: str | None) -> str | None:
	company = validate_company(company)
	if company:
		return company
	default = frappe.defaults.get_user_default("Company")
	try:
		return validate_company(default)
	except frappe.PermissionError:
		return None


def _currency(company: str | None) -> str | None:
	return frappe.get_cached_value("Company", company, "default_currency") if company else None


def _check_customer(customer: str):
	if not customer or not frappe.db.exists("Customer", customer):
		frappe.throw(_("Customer {0} not found").format(customer or ""), frappe.DoesNotExistError)
	if not frappe.has_permission("Customer", "read", doc=customer):
		frappe.throw(_("Not permitted to access customer {0}").format(customer), frappe.PermissionError)


def get_my_sales_person() -> str | None:
	"""Sales Person linked to the session user's active Employee record (the user's own mapping)."""
	employee = frappe.db.get_value("Employee", {"user_id": frappe.session.user, "status": "Active"}, "name")
	if not employee:
		return None
	return frappe.db.get_value("Sales Person", {"employee": employee, "enabled": 1}, "name")


def _target_rows(sales_person: str, company: str | None, date) -> tuple[str | None, list]:
	"""Target Detail rows of the fiscal year containing `date`, each with its month share (0…1)."""
	from erpnext.accounts.utils import get_fiscal_year

	try:
		fiscal_year = get_fiscal_year(date, company=company)[0]
		rows = frappe.get_list(
			"Target Detail",
			parent_doctype="Sales Person",
			filters={"parent": sales_person, "parenttype": "Sales Person", "fiscal_year": fiscal_year},
			fields=["item_group", "target_amount", "target_qty", "distribution_id"],
		)
	except frappe.PermissionError, frappe.ValidationError:
		return None, []
	month = getdate(date).strftime("%B")
	for row in rows:
		row.month_share = 1 / 12
		if row.distribution_id:
			dist = frappe.get_cached_doc("Monthly Distribution", row.distribution_id)
			pct = next((flt(p.percentage_allocation) for p in dist.percentages if p.month == month), None)
			if pct is not None:
				row.month_share = pct / 100
	return fiscal_year, rows


def _overall(rows: list) -> list:
	"""Rows without an item group are the overall target; otherwise the item-group rows add up."""
	return [r for r in rows if not r.item_group] or rows


def _monthly_target(sales_person: str, company: str | None, date) -> float | None:
	"""Monthly share of the Sales Person's overall target (Target Detail + Monthly Distribution)."""
	_fy, rows = _target_rows(sales_person, company, date)
	if not rows:
		return None
	return flt(sum(flt(r.target_amount) * r.month_share for r in _overall(rows)), 2)


# ---- Home -------------------------------------------------------------------------------------


@frappe.whitelist(methods=["GET"])
def get_home(company: str | None = None) -> dict:
	"""Field-sales home: month sales vs target, today's orders/collections, overdue, week chart.

	A user with a linked Sales Person sees their own numbers (Sales Team / own Payment Entries);
	everyone else sees whatever their permissions allow for the company.
	"""
	company = _default_company(company)
	today = getdate(nowdate())
	month_start = get_first_day(today)
	week_start = add_days(today, -today.weekday())  # Monday
	sales_person = get_my_sales_person()
	out: dict = {
		"company": company,
		"currency": _currency(company),
		"as_of": str(today),
		"sales_person": sales_person,
		"sales": None,
		"collections": None,
		"receivables": None,
		"week": [],
	}
	base = [["company", "=", company]] if company else []

	if _can("Sales Order"):
		so = [*base, ["docstatus", "=", 1]]
		if sales_person:
			so.append(["Sales Team", "sales_person", "=", sales_person])
		month_count, month_value = _sum(
			"Sales Order", [*so, ["transaction_date", "between", [month_start, today]]], "base_grand_total"
		)
		today_count, today_value = _sum(
			"Sales Order", [*so, ["transaction_date", "=", today]], "base_grand_total"
		)
		to_deliver, _v = _sum("Sales Order", [*so, ["status", "in", SO_TO_DELIVER]], "base_grand_total")
		drafts = [*base, ["docstatus", "=", 0]]
		if sales_person:
			drafts.append(["owner", "=", frappe.session.user])
		draft_count, _v = _sum("Sales Order", drafts, "base_grand_total")
		out["sales"] = {
			"month_value": month_value,
			"month_count": month_count,
			"target": _monthly_target(sales_person, company, today) if sales_person else None,
			"today_value": today_value,
			"today_count": today_count,
			"to_deliver_count": to_deliver,
			"draft_count": draft_count,
		}
		by_day = frappe.get_list(
			"Sales Order",
			fields=["transaction_date", {"SUM": "base_grand_total", "as": "total"}],
			filters=[*so, ["transaction_date", "between", [week_start, add_days(week_start, 5)]]],
			group_by="transaction_date",
		)
		totals = {str(r.transaction_date): flt(r.total) for r in by_day}
		out["week"] = [
			{"date": str(add_days(week_start, i)), "value": totals.get(str(add_days(week_start, i)), 0.0)}
			for i in range(6)
		]

	if _can("Payment Entry"):
		# Drafts count too: reps collect, Accounts verifies and submits.
		pe = [*base, ["payment_type", "=", "Receive"], ["docstatus", "!=", 2]]
		if sales_person:
			pe.append(["owner", "=", frappe.session.user])
		_c, collected_today = _sum(
			"Payment Entry", [*pe, ["posting_date", "=", today]], "base_received_amount"
		)
		_c, collected_month = _sum(
			"Payment Entry", [*pe, ["posting_date", "between", [month_start, today]]], "base_received_amount"
		)
		out["collections"] = {"today": collected_today, "month": collected_month}

	if _can("Sales Invoice"):
		si = [*base, ["docstatus", "=", 1], ["outstanding_amount", ">", 0]]
		if sales_person:
			si.append(["Sales Team", "sales_person", "=", sales_person])
		_c, outstanding = _sum("Sales Invoice", si, "outstanding_amount")
		_c, overdue = _sum("Sales Invoice", [*si, ["due_date", "<", today]], "outstanding_amount")
		out["receivables"] = {"outstanding": outstanding, "overdue": overdue}

	return out


# ---- Customers --------------------------------------------------------------------------------


@frappe.whitelist(methods=["GET"])
def get_customer_balances(customers: list | str, company: str | None = None) -> dict:
	"""Outstanding and overdue (submitted Sales Invoices) per customer, for list rows."""
	if isinstance(customers, str):
		try:
			customers = frappe.parse_json(customers)
		except ValueError:
			customers = None
	if not isinstance(customers, list):
		frappe.throw(_("customers must be a list"))
	customers = [c for c in customers if isinstance(c, str)][:MAX_BALANCE_CUSTOMERS]
	company = validate_company(company)
	if not customers or not _can("Sales Invoice"):
		return {}
	base = [["customer", "in", customers], ["docstatus", "=", 1], ["outstanding_amount", ">", 0]]
	if company:
		base.append(["company", "=", company])
	fields = ["customer", {"SUM": "outstanding_amount", "as": "total"}]
	out = {
		r.customer: {"outstanding": flt(r.total), "overdue": 0.0}
		for r in frappe.get_list("Sales Invoice", fields=fields, filters=base, group_by="customer")
	}
	overdue = [*base, ["due_date", "<", getdate(nowdate())]]
	for r in frappe.get_list("Sales Invoice", fields=fields, filters=overdue, group_by="customer"):
		out.setdefault(r.customer, {"outstanding": 0.0, "overdue": 0.0})["overdue"] = flt(r.total)
	return out


@frappe.whitelist(methods=["GET"])
def get_customer_summary(customer: str, company: str | None = None) -> dict:
	"""Customer 360 numbers: receivables vs credit limit, 6-month purchases, recent activity."""
	from erpnext.selling.doctype.customer.customer import get_credit_limit

	_check_customer(customer)
	company = _default_company(company)
	today = getdate(nowdate())
	base = [["customer", "=", customer]]
	if company:
		base.append(["company", "=", company])
	out: dict = {
		"customer": customer,
		"company": company,
		"currency": _currency(company),
		"credit_limit": flt(get_credit_limit(customer, company)) if company else 0.0,
		"receivables": None,
		"purchases": [],
		"last_order_date": None,
		"activity": [],
	}
	activity: list[dict] = []

	if _can("Sales Invoice"):
		unpaid = [*base, ["docstatus", "=", 1], ["outstanding_amount", ">", 0]]
		count, outstanding = _sum("Sales Invoice", unpaid, "outstanding_amount")
		_c, overdue = _sum("Sales Invoice", [*unpaid, ["due_date", "<", today]], "outstanding_amount")
		oldest = frappe.get_list(
			"Sales Invoice",
			filters=[*unpaid, ["due_date", "<", today]],
			fields=["due_date"],
			order_by="due_date asc",
			limit_page_length=1,
		)
		out["receivables"] = {
			"outstanding": outstanding,
			"overdue": overdue,
			"unpaid_invoices": count,
			"oldest_overdue_days": (today - getdate(oldest[0].due_date)).days if oldest else 0,
		}
		for r in frappe.get_list(
			"Sales Invoice",
			filters=[*base, ["docstatus", "=", 1]],
			fields=["name", "posting_date", "grand_total", "outstanding_amount", "status", "modified"],
			order_by="posting_date desc, modified desc",
			limit_page_length=5,
		):
			activity.append(
				{
					"doctype": "Sales Invoice",
					"name": r.name,
					"date": str(r.posting_date),
					"amount": flt(r.grand_total),
					"status": r.status,
					"modified": str(r.modified),
				}
			)

	if _can("Sales Order"):
		month_start = get_first_day(today)
		for offset in range(5, -1, -1):
			start = add_months(month_start, -offset)
			_c, total = _sum(
				"Sales Order",
				[*base, ["docstatus", "=", 1], ["transaction_date", "between", [start, get_last_day(start)]]],
				"base_grand_total",
			)
			out["purchases"].append({"month": str(start), "value": total})
		for r in frappe.get_list(
			"Sales Order",
			filters=[*base, ["docstatus", "<", 2]],
			fields=["name", "transaction_date", "grand_total", "status", "docstatus", "modified"],
			order_by="transaction_date desc, modified desc",
			limit_page_length=5,
		):
			out["last_order_date"] = out["last_order_date"] or str(r.transaction_date)
			activity.append(
				{
					"doctype": "Sales Order",
					"name": r.name,
					"date": str(r.transaction_date),
					"amount": flt(r.grand_total),
					"status": "Draft" if r.docstatus == 0 else r.status,
					"modified": str(r.modified),
				}
			)

	if _can("Payment Entry"):
		pe = [
			["party_type", "=", "Customer"],
			["party", "=", customer],
			["payment_type", "=", "Receive"],
			["docstatus", "<", 2],
		]
		if company:
			pe.append(["company", "=", company])
		for r in frappe.get_list(
			"Payment Entry",
			filters=pe,
			fields=["name", "posting_date", "paid_amount", "mode_of_payment", "docstatus", "modified"],
			order_by="posting_date desc, modified desc",
			limit_page_length=5,
		):
			activity.append(
				{
					"doctype": "Payment Entry",
					"name": r.name,
					"date": str(r.posting_date),
					"amount": flt(r.paid_amount),
					"status": "Draft" if r.docstatus == 0 else "Submitted",
					"mode_of_payment": r.mode_of_payment,
					"modified": str(r.modified),
				}
			)

	activity.sort(key=lambda a: (a["date"], a["modified"]), reverse=True)
	out["activity"] = [{k: v for k, v in a.items() if k != "modified"} for a in activity[:8]]
	return out


# ---- Catalogue --------------------------------------------------------------------------------


def _price_list_for(customer: str | None) -> str | None:
	if customer:
		_check_customer(customer)
		if pl := frappe.db.get_value("Customer", customer, "default_price_list"):
			return pl
	return frappe.db.get_single_value("Selling Settings", "selling_price_list")


def _valid_on(row, today) -> bool:
	return (not row.valid_from or getdate(row.valid_from) <= today) and (
		not row.valid_upto or getdate(row.valid_upto) >= today
	)


def _prices(codes: list[str], price_list: str | None, customer: str | None, today) -> dict[str, float]:
	"""Stock-UOM list price per item, using ERPNext's own Item Price ranking (customer-specific
	first, validity dates). Shown to users who can read Item Price *or* create Sales Orders —
	the same rates the desk Sales Order form shows them via get_item_details."""
	from erpnext.stock.get_item_details import get_item_prices_for_stock_uom

	if not price_list or not codes or not (_can("Item Price") or _can("Sales Order", "create")):
		return {}
	ctx = frappe._dict(price_list=price_list, customer=customer, transaction_date=today)
	return {code: flt(p.price_list_rate) for code, p in get_item_prices_for_stock_uom(ctx, codes).items()}


def _stock(codes: list[str], company: str | None) -> dict[str, float] | None:
	"""Available qty (actual - reserved) in the company's warehouses; None if not visible."""
	if not codes or not company or not _can("Bin") or not _can("Warehouse"):
		return None
	warehouses = frappe.get_list(
		"Warehouse", filters={"company": company, "is_group": 0}, pluck="name", limit_page_length=0
	)
	if not warehouses:
		return {}
	rows = frappe.get_list(
		"Bin",
		filters=[["item_code", "in", codes], ["warehouse", "in", warehouses]],
		fields=[
			"item_code",
			{"SUM": "actual_qty", "as": "actual"},
			{"SUM": "reserved_qty", "as": "reserved"},
		],
		group_by="item_code",
	)
	return {r.item_code: flt(r.actual) - flt(r.reserved) for r in rows}


def _schemes(items: list[dict], company: str | None, today) -> dict[str, str]:
	"""Active selling Pricing Rules per item (by item code or item group); label = rule title."""
	if not items or not _can("Pricing Rule"):
		return {}
	rules = frappe.get_list(
		"Pricing Rule",
		filters=[["selling", "=", 1], ["disable", "=", 0], ["apply_on", "in", ["Item Code", "Item Group"]]],
		fields=["name", "title", "company", "valid_from", "valid_upto", "apply_on", "priority"],
		order_by="priority desc",
		limit_page_length=200,
	)
	rules = [r for r in rules if _valid_on(r, today) and (not r.company or r.company == company)]
	if not rules:
		return {}
	names = [r.name for r in rules]
	by_code: dict[str, str] = {}
	by_group: dict[str, str] = {}
	title = {r.name: r.title or r.name for r in rules}
	for child, field, target in (
		("Pricing Rule Item Code", "item_code", by_code),
		("Pricing Rule Item Group", "item_group", by_group),
	):
		for r in frappe.get_list(
			child,
			parent_doctype="Pricing Rule",
			filters=[["parent", "in", names]],
			fields=["parent", field],
			limit_page_length=0,
		):
			target.setdefault(r[field], title[r.parent])
	out = {}
	for it in items:
		if label := by_code.get(it["item_code"]) or by_group.get(it["item_group"]):
			out[it["item_code"]] = label
	return out


@frappe.whitelist(methods=["GET"])
def get_catalogue(
	company: str | None = None,
	customer: str | None = None,
	item_group: str | None = None,
	txt: str | None = None,
	start: int = 0,
	limit: int = 20,
) -> dict:
	"""Sales items with the customer's list price, available stock and active schemes.

	Prices shown are list prices; the final rate (pricing rules, discounts, taxes) comes from
	preview_sales_order / ERPNext on save.
	"""
	frappe.has_permission("Item", "read", throw=True)
	company = _default_company(company)
	start, limit = max(cint(start), 0), min(max(cint(limit), 1), CATALOGUE_PAGE_MAX)
	today = getdate(nowdate())
	filters = [["disabled", "=", 0], ["is_sales_item", "=", 1], ["has_variants", "=", 0]]
	if item_group:
		filters.append(["item_group", "descendants of (inclusive)", item_group])
	or_filters = None
	if txt and txt.strip():
		like = f"%{txt.strip()}%"
		or_filters = [["item_name", "like", like], ["item_code", "like", like]]
	rows = frappe.get_list(
		"Item",
		filters=filters,
		or_filters=or_filters,
		fields=["item_code", "item_name", "item_group", "stock_uom", "image", "is_stock_item"],
		order_by="item_name asc",
		limit_start=start,
		limit_page_length=limit + 1,
	)
	has_more = len(rows) > limit
	rows = rows[:limit]
	codes = [r.item_code for r in rows]
	price_list = _price_list_for(customer)
	prices = _prices(codes, price_list, customer, today)
	stock = _stock(codes, company)
	schemes = _schemes(rows, company, today)
	items = [
		{
			"item_code": r.item_code,
			"item_name": r.item_name,
			"item_group": r.item_group,
			"stock_uom": r.stock_uom,
			"image": r.image,
			"price_list_rate": prices.get(r.item_code),
			"available_qty": (stock.get(r.item_code, 0.0) if r.is_stock_item else None)
			if stock is not None
			else None,
			"scheme": schemes.get(r.item_code),
		}
		for r in rows
	]
	out = {
		"company": company,
		"price_list": price_list,
		"currency": frappe.db.get_value("Price List", price_list, "currency")
		if price_list
		else _currency(company),
		"items": items,
		"has_more": has_more,
		"start": start,
	}
	if start == 0 and not txt:
		out["groups"] = [
			r.item_group
			for r in frappe.get_list(
				"Item",
				filters=[f for f in filters if f[0] != "item_group"],
				fields=["item_group"],
				group_by="item_group",
				order_by="item_group asc",
				limit_page_length=50,
			)
		]
	return out


# ---- Order preview ----------------------------------------------------------------------------


def _clean_lines(items) -> list[dict]:
	if not isinstance(items, list) or not items:
		frappe.throw(_("Add at least one item"))
	if len(items) > MAX_PREVIEW_LINES:
		frappe.throw(_("Too many lines (max {0})").format(MAX_PREVIEW_LINES))
	lines = []
	for it in items:
		if not isinstance(it, dict) or not it.get("item_code") or flt(it.get("qty")) <= 0:
			frappe.throw(_("Each line needs an item and a quantity above zero"))
		line = {"item_code": str(it["item_code"]), "qty": flt(it["qty"])}
		if it.get("uom"):
			line["uom"] = str(it["uom"])
		lines.append(line)
	return lines


@frappe.whitelist(methods=["POST"])
def preview_sales_order(doc: dict | str) -> dict:
	"""Dry run of a Sales Order through ERPNext's own engine (prices, pricing rules, default
	tax template, totals) without saving, plus the customer's credit position.

	The app creates the real order with the standard document API afterwards, sending
	`taxes_and_charges` + `template_taxes` (the template rows, exactly as the desk form loads
	them — validate() does not add template rows by itself). ERPNext recalculates every amount,
	so this preview is informational only.
	"""
	from erpnext.controllers.accounts_controller import get_default_taxes_and_charges
	from erpnext.selling.doctype.customer.customer import get_credit_limit, get_customer_outstanding

	frappe.has_permission("Sales Order", "create", throw=True)
	data = frappe.parse_json(doc) if isinstance(doc, str) else (doc or {})
	customer = data.get("customer")
	_check_customer(customer)
	company = validate_company(data.get("company"))
	if not company:
		frappe.throw(_("Company is required"))
	today = nowdate()
	transaction_date = data.get("transaction_date") or today
	delivery_date = data.get("delivery_date") or transaction_date

	so = frappe.new_doc("Sales Order")
	so.update(
		{
			"company": company,
			"customer": customer,
			"transaction_date": transaction_date,
			"delivery_date": delivery_date,
			"order_type": "Sales",
		}
	)
	for line in _clean_lines(data.get("items")):
		so.append("items", {**line, "delivery_date": delivery_date})
	default_tax = get_default_taxes_and_charges("Sales Taxes and Charges Template", company=company)
	so.taxes_and_charges = default_tax.get("taxes_and_charges")

	frappe.db.savepoint("mobile_so_preview")
	try:
		so.set_missing_values()
		so.calculate_taxes_and_totals()
	finally:
		frappe.db.rollback(save_point="mobile_so_preview")

	limit = flt(get_credit_limit(customer, company))
	template_taxes = []
	if so.taxes_and_charges:
		from erpnext.controllers.accounts_controller import get_taxes_and_charges

		keep = (
			"charge_type",
			"account_head",
			"description",
			"rate",
			"row_id",
			"cost_center",
			"included_in_print_rate",
		)
		template_taxes = [
			{k: t.get(k) for k in keep if t.get(k) is not None}
			for t in get_taxes_and_charges("Sales Taxes and Charges Template", so.taxes_and_charges)
		]
	return {
		"currency": so.currency,
		"taxes_and_charges": so.taxes_and_charges,
		"template_taxes": template_taxes,
		"items": [
			{
				"item_code": it.item_code,
				"item_name": it.item_name,
				"qty": flt(it.qty),
				"uom": it.uom,
				"price_list_rate": flt(it.price_list_rate),
				"discount_percentage": flt(it.discount_percentage),
				"rate": flt(it.rate),
				"amount": flt(it.amount),
				"pricing_rules": it.pricing_rules or None,
			}
			for it in so.items
		],
		"taxes": [
			{"description": t.description, "rate": flt(t.rate), "tax_amount": flt(t.tax_amount)}
			for t in so.taxes
		],
		"net_total": flt(so.net_total),
		"total_taxes_and_charges": flt(so.total_taxes_and_charges),
		"discount_amount": flt(so.discount_amount),
		"grand_total": flt(so.grand_total),
		"rounded_total": flt(so.rounded_total) or flt(so.grand_total),
		"credit": {
			"limit": limit,
			# Unpaid invoices + unbilled Sales Orders, as ERPNext's own credit check counts it.
			"outstanding": flt(get_customer_outstanding(customer, company)),
		},
	}


# ---- Targets ----------------------------------------------------------------------------------


def _can_view_sales_person(sales_person: str) -> bool:
	"""Own Sales Person, anyone below the user's own (team lead), or any for Sales/System Managers."""
	roles = set(frappe.get_roles())
	if roles & {"Sales Manager", "System Manager"}:
		return True
	own = get_my_sales_person()
	if not own:
		return False
	if own == sales_person:
		return True
	lft, rgt = frappe.db.get_value("Sales Person", own, ["lft", "rgt"])
	t_lft, t_rgt = frappe.db.get_value("Sales Person", sales_person, ["lft", "rgt"]) or (0, 0)
	return lft < t_lft and t_rgt < rgt


def _sales_by_item_group(sales_person: str, company: str | None, start, end) -> list:
	"""Submitted Sales Order lines (net amount, stock qty) of a Sales Person between two dates."""
	filters = [
		["docstatus", "=", 1],
		["transaction_date", "between", [start, end]],
		["Sales Team", "sales_person", "=", sales_person],
	]
	if company:
		filters.append(["company", "=", company])
	return frappe.get_list(
		"Sales Order",
		filters=filters,
		fields=[
			"transaction_date",
			"`tabSales Order Item`.item_group as item_group",
			"`tabSales Order Item`.base_net_amount as amount",
			"`tabSales Order Item`.stock_qty as qty",
		],
		limit_page_length=0,
	)


@frappe.whitelist(methods=["GET"])
def get_targets(company: str | None = None, sales_person: str | None = None) -> dict:
	"""Target vs achievement (month and fiscal year to date), per item group, plus an incentive
	estimate from the Sales Person's commission rate. Achievement = net amount of submitted
	Sales Orders where the person is in the Sales Team (ERPNext's own target-variance basis)."""
	from erpnext.accounts.utils import get_fiscal_year

	frappe.has_permission("Sales Order", "read", throw=True)
	company = _default_company(company)
	sales_person = sales_person or get_my_sales_person()
	if not sales_person:
		return {"sales_person": None}
	if not _can_view_sales_person(sales_person):
		frappe.throw(_("Not permitted to view targets of {0}").format(sales_person), frappe.PermissionError)
	today = getdate(nowdate())
	month_start = get_first_day(today)
	fiscal_year, rows = _target_rows(sales_person, company, today)
	fy_start = get_fiscal_year(today, company=company)[1] if fiscal_year else month_start
	lines = _sales_by_item_group(sales_person, company, fy_start, today)

	groups = {
		g.name: (g.lft, g.rgt)
		for g in frappe.get_all("Item Group", fields=["name", "lft", "rgt"])  # tree shape only, no user data
	}

	def achieved(group: str | None, start) -> float:
		total = 0.0
		g = groups.get(group) if group else None
		for line in lines:
			if getdate(line.transaction_date) < getdate(start):
				continue
			if g:
				lg = groups.get(line.item_group)
				if not lg or not (g[0] <= lg[0] and lg[1] <= g[1]):
					continue
			total += flt(line.amount)
		return total

	overall = _overall(rows)
	commission = flt(frappe.db.get_value("Sales Person", sales_person, "commission_rate"))
	month_achieved = achieved(None, month_start)
	out = {
		"sales_person": sales_person,
		"company": company,
		"currency": _currency(company),
		"fiscal_year": fiscal_year,
		"commission_rate": commission,
		"month": {
			"target": flt(sum(flt(r.target_amount) * r.month_share for r in overall), 2),
			"achieved": month_achieved,
		},
		"year": {
			"target": flt(sum(flt(r.target_amount) for r in overall), 2),
			"achieved": achieved(None, fy_start),
		},
		"by_group": [
			{
				"item_group": r.item_group,
				"month_target": flt(flt(r.target_amount) * r.month_share, 2),
				"month_achieved": achieved(r.item_group, month_start),
				"year_target": flt(r.target_amount),
				"year_achieved": achieved(r.item_group, fy_start),
			}
			for r in rows
			if r.item_group
		],
		"incentive_estimate": flt(month_achieved * commission / 100, 2),
	}
	return out


# ---- Team (manager workspace) -----------------------------------------------------------------


def _team_members(company: str | None) -> list:
	own = get_my_sales_person()
	roles = set(frappe.get_roles())
	filters = [["is_group", "=", 0], ["enabled", "=", 1]]
	if own and frappe.db.get_value("Sales Person", own, "is_group"):
		lft, rgt = frappe.db.get_value("Sales Person", own, ["lft", "rgt"])
		filters += [["lft", ">", lft], ["rgt", "<", rgt]]
	elif not roles & {"Sales Manager", "System Manager"}:
		frappe.throw(
			_("The manager workspace needs a team (a group Sales Person linked to you)."),
			frappe.PermissionError,
		)
	return frappe.get_list(
		"Sales Person",
		filters=filters,
		fields=["name", "employee"],
		order_by="name asc",
		limit_page_length=100,
	)


@frappe.whitelist(methods=["GET"])
def get_team(company: str | None = None) -> dict:
	"""Per team member: month sales vs target, today's orders, and today's first check-in (HRMS)."""
	frappe.has_permission("Sales Order", "read", throw=True)
	company = _default_company(company)
	today = getdate(nowdate())
	month_start = get_first_day(today)
	base = [["company", "=", company]] if company else []
	checkins = frappe.db.exists("DocType", "Employee Checkin") and _can("Employee Checkin")
	members = []
	for m in _team_members(company):
		so = [*base, ["docstatus", "=", 1], ["Sales Team", "sales_person", "=", m.name]]
		month_count, month_value = _sum(
			"Sales Order", [*so, ["transaction_date", "between", [month_start, today]]], "base_grand_total"
		)
		today_count, today_value = _sum(
			"Sales Order", [*so, ["transaction_date", "=", today]], "base_grand_total"
		)
		row = {
			"sales_person": m.name,
			"employee": m.employee,
			"employee_name": frappe.db.get_value("Employee", m.employee, "employee_name")
			if m.employee
			else None,
			"month_value": month_value,
			"month_count": month_count,
			"target": _monthly_target(m.name, company, today),
			"today_value": today_value,
			"today_count": today_count,
			"first_in": None,
			"last_log": None,
		}
		if checkins and m.employee:
			logs = frappe.get_list(
				"Employee Checkin",
				filters=[
					["employee", "=", m.employee],
					["time", "between", [f"{today} 00:00:00", f"{today} 23:59:59"]],
				],
				fields=["time", "log_type"],
				order_by="time asc",
			)
			if logs:
				first_in = next((log for log in logs if log.log_type == "IN"), None)
				row["first_in"] = str(first_in.time) if first_in else None
				row["last_log"] = logs[-1].log_type
		members.append(row)
	return {
		"company": company,
		"currency": _currency(company),
		"members": members,
		"totals": {
			"month_value": sum(m["month_value"] for m in members),
			"target": sum(m["target"] or 0 for m in members),
			"today_value": sum(m["today_value"] for m in members),
			"checked_in": sum(1 for m in members if m["first_in"]),
		},
	}


# ---- Approvals inbox --------------------------------------------------------------------------


@frappe.whitelist(methods=["GET"])
def get_approvals(company: str | None = None) -> dict:
	"""Everything waiting for the session user: draft Sales Orders (if they can submit), and — with
	HRMS — draft Leave Applications / Expense Claims where they are the approver (whatever the
	approval field says, so an approval whose submit was refused can be retried) and draft
	Attendance Requests they can submit. The app approves through the standard document APIs."""
	company = _default_company(company)
	base = [["company", "=", company]] if company else []
	user = frappe.session.user
	out: dict = {
		"sales_orders": [],
		"leave_applications": [],
		"expense_claims": [],
		"attendance_requests": [],
	}

	if _can("Sales Order", "submit"):
		out["sales_orders"] = frappe.get_list(
			"Sales Order",
			filters=[*base, ["docstatus", "=", 0]],
			fields=[
				"name",
				"customer",
				"customer_name",
				"transaction_date",
				"grand_total",
				"currency",
				"owner",
				"modified",
			],
			order_by="modified desc",
			limit_page_length=30,
		)
	if frappe.db.exists("DocType", "Leave Application") and _can("Leave Application"):
		out["leave_applications"] = frappe.get_list(
			"Leave Application",
			filters=[*base, ["docstatus", "=", 0], ["leave_approver", "=", user]],
			fields=[
				"name",
				"employee",
				"employee_name",
				"leave_type",
				"from_date",
				"to_date",
				"total_leave_days",
				"description",
				"status",
				"modified",
			],
			order_by="from_date asc",
			limit_page_length=30,
		)
	if frappe.db.exists("DocType", "Expense Claim") and _can("Expense Claim"):
		out["expense_claims"] = frappe.get_list(
			"Expense Claim",
			filters=[*base, ["docstatus", "=", 0], ["expense_approver", "=", user]],
			fields=[
				"name",
				"employee",
				"employee_name",
				"posting_date",
				"total_claimed_amount",
				"currency",
				"approval_status",
				"modified",
			],
			order_by="posting_date asc",
			limit_page_length=30,
		)
	if frappe.db.exists("DocType", "Attendance Request") and _can("Attendance Request", "submit"):
		out["attendance_requests"] = frappe.get_list(
			"Attendance Request",
			filters=[*base, ["docstatus", "=", 0], ["owner", "!=", user]],
			fields=[
				"name",
				"employee",
				"employee_name",
				"from_date",
				"to_date",
				"reason",
				"explanation",
				"modified",
			],
			order_by="from_date asc",
			limit_page_length=30,
		)
	out["count"] = sum(len(v) for v in out.values() if isinstance(v, list))
	return out
