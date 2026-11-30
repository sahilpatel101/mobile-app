"""Unauthenticated bootstrap config for the mobile app (API_MAPPING §1.2).

Returns only public information: the public OAuth client id (not a secret for a PKCE
public client), redirect URIs, branding and version gates.
"""

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils import get_url

API_VERSION = 1


@frappe.whitelist(allow_guest=True, methods=["GET"])
@rate_limit(limit=60, seconds=60)
def get_mobile_config() -> dict:
	settings = frappe.get_cached_doc("Mobile App Settings")
	client_id = settings.oauth_client if settings.oauth_client else None
	enabled = bool(settings.enabled and client_id)

	return {
		"api_version": API_VERSION,
		# Only the major version is disclosed to unauthenticated callers.
		"frappe_major_version": int(frappe.__version__.split(".")[0]),
		"erpnext_installed": "erpnext" in frappe.get_installed_apps(),
		"enabled": enabled,
		"oauth": {
			"client_id": client_id if enabled else None,
			"scopes": ["all", "openid"],
			"redirect_uris": settings.get_redirect_uris() if enabled else [],
		},
		"branding": {
			"app_title": settings.app_title or None,
			"logo_url": get_url(settings.logo) if settings.logo else None,
			"primary_color": settings.primary_color or None,
		},
		"privacy_policy_url": settings.privacy_policy_url or None,
		"min_app_version": (settings.min_app_version or "").strip() or None,
		"enabled_modules": settings.get_enabled_modules(),
	}
