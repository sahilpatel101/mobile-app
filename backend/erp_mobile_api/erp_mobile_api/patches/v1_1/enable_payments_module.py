import frappe

# Check fields added after the first install (default 1). Single DocType defaults aren't applied to
# an existing record, so switch each on once where the value has never been stored.
FLAGS = ("enable_payments", "enable_hr", "enable_beat_plan")


def execute():
	for field in FLAGS:
		if not frappe.db.exists("Singles", {"doctype": "Mobile App Settings", "field": field}):
			frappe.db.set_single_value("Mobile App Settings", field, 1)
