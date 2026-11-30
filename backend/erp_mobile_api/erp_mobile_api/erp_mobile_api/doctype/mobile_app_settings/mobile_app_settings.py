# Copyright (c) 2026, Sanskar Technolab and contributors
# For license information, please see license.txt

import re

import frappe
from frappe import _
from frappe.model.document import Document

# scheme://host/path — custom schemes for native apps, or https for universal/app links
_REDIRECT_RE = re.compile(r"^[a-z][a-z0-9+.-]*://[^\s]+$")
_VERSION_RE = re.compile(r"^\d+(\.\d+){0,2}$")

_DEV_LOCAL_RE = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d+)?/")


def _is_dev_local(uri: str) -> bool:
	"""Browser preview of the app (expo web) on the developer's machine; developer_mode sites only."""
	return bool(frappe.conf.developer_mode) and bool(_DEV_LOCAL_RE.match(uri))


MODULE_FLAGS = {
	"customers": "enable_customers",
	"items": "enable_items",
	"sales_orders": "enable_sales_orders",
	"payments": "enable_payments",
	"hr": "enable_hr",
	"beat_plan": "enable_beat_plan",
}


class MobileAppSettings(Document):
	def validate(self):
		uris = self.get_redirect_uris()
		if not uris:
			frappe.throw(_("At least one Redirect URI is required"))
		for uri in uris:
			if not _REDIRECT_RE.match(uri):
				frappe.throw(_("Invalid Redirect URI: {0}").format(frappe.bold(uri)))
			if uri.startswith("http://") and not _is_dev_local(uri):
				frappe.throw(_("Redirect URIs must not use plain http: {0}").format(frappe.bold(uri)))
		self.redirect_uris = "\n".join(uris)

		if self.privacy_policy_url and not self.privacy_policy_url.startswith("https://"):
			frappe.throw(_("Privacy Policy URL must start with https://"))

		if self.min_app_version and not _VERSION_RE.match(self.min_app_version.strip()):
			frappe.throw(_("Minimum App Version must look like 1.2.0"))

	def on_update(self):
		from erp_mobile_api.setup.oauth import ensure_oauth_client

		ensure_oauth_client(self)

	def get_redirect_uris(self) -> list[str]:
		return [u.strip() for u in (self.redirect_uris or "").splitlines() if u.strip()]

	def get_enabled_modules(self) -> list[str]:
		return [key for key, field in MODULE_FLAGS.items() if self.get(field)]
