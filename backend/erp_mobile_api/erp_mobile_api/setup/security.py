import frappe

_OAUTH_CODE_PATHS = (
	"/api/method/frappe.integrations.oauth2.authorize",
	"/api/method/frappe.integrations.oauth2.approve",
)


def enforce_pkce():
	"""before_request hook: require PKCE (S256) for the mobile app's public OAuth client.

	Frappe core only *verifies* PKCE when a code_challenge was supplied; for a public client
	(no secret) that would allow a code to be redeemed without a verifier. Cheap path check
	first so this costs nothing on normal requests.
	"""
	request = getattr(frappe, "request", None)
	if not request or request.path not in _OAUTH_CODE_PATHS:
		return

	values = request.values
	client_id = values.get("client_id")
	if not client_id:
		return
	mobile_client = frappe.db.get_single_value("Mobile App Settings", "oauth_client")
	if not mobile_client or client_id != mobile_client:
		return

	if not values.get("code_challenge") or (values.get("code_challenge_method") or "").upper() != "S256":
		frappe.throw("PKCE (S256) is required for this client", frappe.PermissionError)
