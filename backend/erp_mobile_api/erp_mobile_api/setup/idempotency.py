import frappe
from frappe import _


def validate_request_id(doc, method=None):
	"""doc_events validate for DocTypes in setup.install.IDEMPOTENT_DOCTYPES.

	- blank → NULL so desk-created documents never collide on the unique index
	- a reused request id raises DuplicateEntryError (HTTP 409 → the app looks the
	  existing document up instead of creating a second one)
	"""
	rid = (doc.get("mobile_request_id") or "").strip() or None
	doc.mobile_request_id = rid
	if rid and frappe.db.exists(doc.doctype, {"mobile_request_id": rid, "name": ["!=", doc.name or ""]}):
		frappe.throw(
			_("This request was already processed (Mobile Request ID {0})").format(rid),
			frappe.DuplicateEntryError,
		)
