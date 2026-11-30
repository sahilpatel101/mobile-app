"""Permission-aware dashboard KPIs (API_MAPPING §3.2).

All queries use frappe.get_list (never get_all / ignore_permissions), so User Permissions,
sharing and permission_query_conditions apply exactly as in desk.
"""

import frappe
from frappe.utils import add_months, flt, get_first_day, get_last_day, getdate, nowdate

from erp_mobile_api.api.permissions import validate_company

SO_TO_DELIVER = ("To Deliver and Bill", "To Deliver")
SO_TO_BILL = ("To Deliver and Bill", "To Bill")
TREND_MONTHS = 6


def _count(doctype: str, filters: list) -> int:
	rows = frappe.get_list(doctype, fields=[{"COUNT": "*", "as": "count"}], filters=filters)
	return int(rows[0].count) if rows else 0


def _count_and_sum(doctype: str, filters: list, field: str) -> tuple[int, float]:
	rows = frappe.get_list(
		doctype,
		fields=[{"COUNT": "*", "as": "count"}, {"SUM": field, "as": "total"}],
		filters=filters,
	)
	if not rows:
		return 0, 0.0
	return int(rows[0].count or 0), flt(rows[0].total)


@frappe.whitelist(methods=["GET"])
def get_summary(company: str | None = None) -> dict:
	company = validate_company(company)
	today = getdate(nowdate())
	month_start = get_first_day(today)
	tiles: list[dict] = []
	trend: list[dict] = []
	currency = None

	if frappe.has_permission("Sales Order", "read"):
		base = [["company", "=", company]] if company else []
		count, total = _count_and_sum(
			"Sales Order",
			[*base, ["docstatus", "=", 1], ["transaction_date", "between", [month_start, today]]],
			"base_grand_total",
		)
		currency = frappe.get_cached_value("Company", company, "default_currency") if company else None
		today_count, today_total = _count_and_sum(
			"Sales Order",
			[*base, ["docstatus", "=", 1], ["transaction_date", "=", today]],
			"base_grand_total",
		)
		deliver_count, deliver_total = _count_and_sum(
			"Sales Order", [*base, ["docstatus", "=", 1], ["status", "in", SO_TO_DELIVER]], "base_grand_total"
		)
		bill_count, bill_total = _count_and_sum(
			"Sales Order", [*base, ["docstatus", "=", 1], ["status", "in", SO_TO_BILL]], "base_grand_total"
		)
		tiles += [
			{
				"key": "so_month",
				"doctype": "Sales Order",
				"count": count,
				"value": total,
				"currency": currency,
			},
			{
				"key": "so_today",
				"doctype": "Sales Order",
				"count": today_count,
				"value": today_total,
				"currency": currency,
			},
			{
				"key": "so_to_deliver",
				"doctype": "Sales Order",
				"count": deliver_count,
				"value": deliver_total,
				"currency": currency,
				"filters": {"status": list(SO_TO_DELIVER)},
			},
			{
				"key": "so_to_bill",
				"doctype": "Sales Order",
				"count": bill_count,
				"value": bill_total,
				"currency": currency,
				"filters": {"status": list(SO_TO_BILL)},
			},
			{
				"key": "so_draft",
				"doctype": "Sales Order",
				"count": _count("Sales Order", [*base, ["docstatus", "=", 0]]),
				"filters": {"docstatus": 0},
			},
		]
		trend = _sales_trend(base, month_start)

	if frappe.has_permission("Customer", "read"):
		tiles.append(
			{
				"key": "customers_new",
				"doctype": "Customer",
				"count": _count("Customer", [["creation", ">=", month_start]]),
			}
		)

	if frappe.has_permission("Item", "read"):
		tiles.append(
			{
				"key": "items_active",
				"doctype": "Item",
				"count": _count("Item", [["disabled", "=", 0], ["is_sales_item", "=", 1]]),
			}
		)

	return {
		"company": company,
		"currency": currency,
		"period_start": str(month_start),
		"as_of": str(today),
		"tiles": tiles,
		"trend": trend,
	}


def _sales_trend(base: list, month_start) -> list[dict]:
	"""Submitted Sales Order totals for the last TREND_MONTHS months (oldest first)."""
	out = []
	for offset in range(TREND_MONTHS - 1, -1, -1):
		start = add_months(month_start, -offset)
		count, total = _count_and_sum(
			"Sales Order",
			[*base, ["docstatus", "=", 1], ["transaction_date", "between", [start, get_last_day(start)]]],
			"base_grand_total",
		)
		out.append({"month": str(start), "count": count, "value": total})
	return out
