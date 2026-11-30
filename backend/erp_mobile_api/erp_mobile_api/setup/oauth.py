import frappe

OAUTH_APP_NAME = "ERP Mobile App"
OAUTH_SCOPES = ("all", "openid")


def ensure_oauth_client(settings=None) -> str:
	"""Create or update the public OAuth Client used by the mobile app. Idempotent.

	Public client (token_endpoint_auth_method = "None"): the app holds no secret;
	Authorization Code + PKCE (S256) protects the code exchange.
	"""
	settings = settings or frappe.get_single("Mobile App Settings")
	redirect_uris = settings.get_redirect_uris()
	if not redirect_uris:
		return settings.oauth_client or ""

	name = settings.oauth_client
	if name and frappe.db.exists("OAuth Client", name):
		client = frappe.get_doc("OAuth Client", name)
	else:
		client = frappe.new_doc("OAuth Client")

	client.app_name = OAUTH_APP_NAME
	client.scopes = " ".join(OAUTH_SCOPES)
	# Frappe splits redirect_uris on a single space (frappe.oauth.get_url_delimiter)
	client.redirect_uris = " ".join(redirect_uris)
	client.default_redirect_uri = redirect_uris[0]
	client.grant_type = "Authorization Code"
	client.response_type = "Code"
	client.token_endpoint_auth_method = "None"
	client.skip_authorization = 1 if settings.skip_authorization else 0
	client.save(ignore_permissions=True)

	if settings.oauth_client != client.name:
		settings.db_set("oauth_client", client.name, update_modified=False)
	return client.name
