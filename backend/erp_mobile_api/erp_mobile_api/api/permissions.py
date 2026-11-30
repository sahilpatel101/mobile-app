"""Permission helpers shared by mobile endpoints. Everything runs as the session user."""

import frappe
from frappe import _

# DocTypes the app needs to know permissions for (module registry + link pickers).
REGISTRY_DOCTYPES = (
	"Customer",
	"Item",
	"Sales Order",
	"Address",
	"Contact",
	"Bin",
	"Item Price",
	"Customer Group",
	"Territory",
	"Item Group",
	"Warehouse",
	"Company",
	"Payment Entry",
	"Sales Invoice",
	"Mode of Payment",
	"Sales Person",
	"Sales Beat Plan",
	# HRMS (skipped when not installed)
	"Employee Checkin",
	"Attendance",
	"Attendance Request",
	"Leave Application",
	"Expense Claim",
)
PTYPES = ("read", "create", "write", "submit", "cancel", "delete")


def get_doctype_permissions(doctypes=REGISTRY_DOCTYPES) -> dict[str, dict[str, bool]]:
	out = {}
	for doctype in doctypes:
		if not frappe.db.exists("DocType", doctype):
			continue
		out[doctype] = {ptype: bool(frappe.has_permission(doctype, ptype)) for ptype in PTYPES}
	return out


def get_allowed_companies() -> list[dict]:
	"""Companies visible to the user — frappe.get_list applies User Permissions."""
	if not frappe.has_permission("Company", "read"):
		return []
	return frappe.get_list(
		"Company",
		fields=["name", "abbr", "default_currency"],
		order_by="name asc",
		limit_page_length=0,
	)


def validate_company(company: str | None) -> str | None:
	"""Raise PermissionError if the user may not access `company`."""
	if not company:
		return None
	allowed = {c.name for c in get_allowed_companies()}
	if company not in allowed:
		frappe.throw(_("Not permitted to access company {0}").format(company), frappe.PermissionError)
	return company
