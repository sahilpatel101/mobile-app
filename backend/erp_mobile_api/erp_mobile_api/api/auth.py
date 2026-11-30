"""Fresh-login entry point for the mobile OAuth flow.

The system browser (Android Custom Tabs / iOS auth session) may still hold a Frappe session
cookie from an earlier sign-in. Without this endpoint, a new sign-in after logout would
silently reuse the previous user's browser session (a problem on shared devices).

This endpoint ends any existing *browser* session and redirects to the standard
frappe.integrations.oauth2.authorize endpoint — only for the mobile app's own OAuth client,
so it cannot be used as an open redirect.
"""

from urllib.parse import urlencode

import frappe
from frappe import _

AUTHORIZE_PATH = "/api/method/frappe.integrations.oauth2.authorize"
ALLOWED_PARAMS = (
	"client_id",
	"response_type",
	"redirect_uri",
	"scope",
	"state",
	"code_challenge",
	"code_challenge_method",
	"nonce",
)


@frappe.whitelist(allow_guest=True, methods=["GET"])
def start_login(**kwargs):
	settings = frappe.get_cached_doc("Mobile App Settings")
	client_id = kwargs.get("client_id")

	if not settings.enabled or not settings.oauth_client or client_id != settings.oauth_client:
		frappe.throw(_("Invalid client"), frappe.PermissionError)
	if kwargs.get("redirect_uri") not in settings.get_redirect_uris():
		frappe.throw(_("Invalid redirect URI"), frappe.PermissionError)
	# PKCE is mandatory for the mobile client.
	if not kwargs.get("code_challenge") or (kwargs.get("code_challenge_method") or "").upper() != "S256":
		frappe.throw(_("PKCE (S256) is required"), frappe.PermissionError)

	if frappe.session.user != "Guest":
		frappe.local.login_manager.logout()
		frappe.db.commit()

	params = {k: kwargs[k] for k in ALLOWED_PARAMS if kwargs.get(k)}
	frappe.local.response["type"] = "redirect"
	frappe.local.response["location"] = f"{AUTHORIZE_PATH}?{urlencode(params)}"
