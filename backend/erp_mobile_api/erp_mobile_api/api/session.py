"""Everything the app needs after sign-in, in one round-trip (API_MAPPING §2.6)."""

import frappe
from frappe.model.workflow import get_workflow_name, get_workflow_state_field
from frappe.utils import get_system_timezone, get_url

from erp_mobile_api.api.permissions import get_allowed_companies, get_doctype_permissions

# Module key → main DocType. A module is usable when enabled in settings AND readable.
MODULE_DOCTYPES = {
	"customers": "Customer",
	"items": "Item",
	"sales_orders": "Sales Order",
	"payments": "Payment Entry",
	"hr": "Leave Application",  # HRMS; absent → module hidden
	"beat_plan": "Sales Beat Plan",
}


def _get_workflows() -> dict[str, dict]:
	"""Active workflows for module DocTypes → app shows workflow actions instead of Submit."""
	out = {}
	for doctype in MODULE_DOCTYPES.values():
		if name := get_workflow_name(doctype):
			out[doctype] = {"name": name, "state_field": get_workflow_state_field(name) or "workflow_state"}
	return out


def _get_own_employee(user: str) -> dict | None:
	"""The session user's own active Employee record (HR self-service, beat plan, targets)."""
	name = frappe.db.get_value("Employee", {"user_id": user, "status": "Active"}, "name")
	if not name:
		return None
	fields = ["name", "employee_name", "company", "designation", "department", "reports_to"]
	meta = frappe.get_meta("Employee")
	fields += [f for f in ("leave_approver", "expense_approver", "holiday_list") if meta.has_field(f)]
	emp = frappe.db.get_value("Employee", name, fields, as_dict=True)
	emp["sales_person"] = frappe.db.get_value("Sales Person", {"employee": name, "enabled": 1}, "name")
	emp["is_team_lead"] = bool(
		emp["sales_person"] and frappe.db.get_value("Sales Person", emp["sales_person"], "is_group")
	)
	return emp


@frappe.whitelist(methods=["GET"])
def get_session_context() -> dict:
	user = frappe.session.user
	if user == "Guest":
		frappe.throw("Not logged in", frappe.AuthenticationError)

	user_doc = frappe.get_cached_value(
		"User", user, ["full_name", "user_image", "language", "time_zone", "email", "user_type"], as_dict=True
	)
	permissions = get_doctype_permissions()
	settings = frappe.get_cached_doc("Mobile App Settings")
	enabled = set(settings.get_enabled_modules())
	modules = [
		key
		for key, doctype in MODULE_DOCTYPES.items()
		if key in enabled and permissions.get(doctype, {}).get("read")
	]

	companies = get_allowed_companies()
	employee = _get_own_employee(user)
	company_names = {c.name for c in companies}
	default_company = frappe.defaults.get_user_default("Company") or frappe.db.get_single_value(
		"Global Defaults", "default_company"
	)
	if default_company not in company_names:
		default_company = companies[0].name if companies else None

	system = frappe.get_cached_doc("System Settings")
	selling = frappe.get_cached_doc("Selling Settings")

	return {
		"user": user,
		"full_name": user_doc.full_name or user,
		"email": user_doc.email,
		"image": get_url(user_doc.user_image) if user_doc.user_image else None,
		"user_type": user_doc.user_type,
		"language": user_doc.language or system.language or "en",
		"time_zone": user_doc.time_zone or get_system_timezone(),
		"roles": sorted(r for r in frappe.get_roles(user) if r not in ("All", "Guest")),
		"companies": companies,
		"default_company": default_company,
		"permissions": permissions,
		"modules": modules,
		"workflows": _get_workflows(),
		"employee": employee,
		"defaults": {
			"selling_price_list": selling.selling_price_list,
			"customer_group": selling.customer_group,
			"territory": selling.territory,
		},
		"formats": {
			"date_format": system.date_format or "dd-mm-yyyy",
			"number_format": system.number_format or "#,###.##",
			"currency_precision": int(system.currency_precision or 2),
			"float_precision": int(system.float_precision or 3),
		},
	}
