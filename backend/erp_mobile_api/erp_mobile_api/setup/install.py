import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

from erp_mobile_api.setup.oauth import ensure_oauth_client

# Idempotency key written by the mobile app on create. A unique *index* (added separately,
# works on MariaDB and SQLite — SQLite can't ALTER TABLE ADD a UNIQUE column) means a retried
# request can't create a second document. Empty values are normalised to NULL by the
# validate hook (setup/idempotency.py), so documents created from desk never collide.
REQUEST_ID_FIELD = {
	"fieldname": "mobile_request_id",
	"label": "Mobile Request ID",
	"fieldtype": "Data",
	"unique": 0,  # uniqueness comes from UNIQUE_INDEX below (explicit 0 also fixes older installs)
	"read_only": 1,
	"no_copy": 1,
	"hidden": 1,
	"print_hide": 1,
	"report_hide": 1,
	"length": 64,
}

IDEMPOTENT_DOCTYPES = {
	"Customer": "customer_name",
	"Sales Order": "customer",
	"Payment Entry": "party",
	# HRMS (optional app): only set up when HRMS is installed on the site.
	"Employee Checkin": "log_type",
	"Attendance Request": "employee",
	"Leave Application": "leave_type",
	"Expense Claim": "employee",
}


def installed_idempotent_doctypes() -> list[str]:
	return [dt for dt in IDEMPOTENT_DOCTYPES if frappe.db.exists("DocType", dt)]


def get_custom_fields() -> dict:
	return {
		doctype: [{**REQUEST_ID_FIELD, "insert_after": IDEMPOTENT_DOCTYPES[doctype]}]
		for doctype in installed_idempotent_doctypes()
	}


def after_install():
	setup()


def after_migrate():
	setup()


UNIQUE_INDEX = "unique_mobile_request_id"


def setup():
	create_custom_fields(get_custom_fields(), ignore_validate=True, update=True)
	for doctype in installed_idempotent_doctypes():
		# Make sure the column exists (self-heals a previously interrupted install), then index it.
		frappe.db.updatedb(doctype)
		frappe.db.add_unique(doctype, ["mobile_request_id"], constraint_name=UNIQUE_INDEX)
	settings = frappe.get_single("Mobile App Settings")
	if not settings.redirect_uris:
		# Single DocType defaults are not applied until first save
		settings.enabled = 1
		settings.skip_authorization = 1
		settings.enable_customers = settings.enable_items = settings.enable_sales_orders = 1
		settings.enable_payments = settings.enable_hr = settings.enable_beat_plan = 1
		settings.redirect_uris = frappe.get_meta("Mobile App Settings").get_field("redirect_uris").default
		settings.save(ignore_permissions=True)  # on_update → ensure_oauth_client
	else:
		ensure_oauth_client(settings)
