"""Backend tests for erp_mobile_api.

Run:  bench --site <test-site> run-tests --app erp_mobile_api
Requires the seed (erp_mobile_api.tests.seed) for user/role scenarios; those tests skip otherwise.
"""

import frappe
from frappe.tests import IntegrationTestCase
from frappe.tests.classes.context_managers import set_user

from erp_mobile_api.api.auth import start_login
from erp_mobile_api.api.config import get_mobile_config
from erp_mobile_api.api.dashboard import get_summary
from erp_mobile_api.api.session import get_session_context
from erp_mobile_api.setup.install import installed_idempotent_doctypes, setup
from erp_mobile_api.tests.seed import COMPANY_1, COMPANY_2

SALES = "mobile.sales@example.com"
STOCK = "mobile.stock@example.com"
NOROLE = "mobile.norole@example.com"
REDIRECT = "sanskarerp://oauth/callback"


def _seeded() -> bool:
	return bool(frappe.db.exists("User", SALES) and frappe.db.exists("Company", COMPANY_2))


class TestSetup(IntegrationTestCase):
	def setUp(self):
		setup()

	def test_oauth_client_is_public_pkce_client(self):
		settings = frappe.get_single("Mobile App Settings")
		self.assertTrue(settings.oauth_client)
		client = frappe.get_doc("OAuth Client", settings.oauth_client)
		self.assertEqual(client.token_endpoint_auth_method, "None")
		self.assertEqual(client.grant_type, "Authorization Code")
		self.assertEqual(client.response_type, "Code")
		self.assertIn(REDIRECT, client.redirect_uris.split(" "))
		self.assertEqual(client.default_redirect_uri, settings.get_redirect_uris()[0])

	def test_setup_is_idempotent(self):
		before = frappe.db.count("OAuth Client")
		setup()
		setup()
		self.assertEqual(frappe.db.count("OAuth Client"), before)

	def test_request_id_fields_exist_and_are_not_copied(self):
		for doctype in installed_idempotent_doctypes():
			df = frappe.get_meta(doctype).get_field("mobile_request_id")
			self.assertIsNotNone(df, doctype)
			self.assertEqual(df.no_copy, 1)

	def test_settings_reject_http_and_bad_redirects(self):
		settings = frappe.get_single("Mobile App Settings")
		settings.redirect_uris = "http://evil.example.com/cb"
		self.assertRaises(frappe.ValidationError, settings.save)
		settings.reload()
		settings.redirect_uris = "not a uri"
		self.assertRaises(frappe.ValidationError, settings.save)


class TestConfig(IntegrationTestCase):
	def setUp(self):
		setup()

	def test_guest_config_exposes_only_public_data(self):
		with set_user("Guest"):
			cfg = get_mobile_config()
		self.assertEqual(cfg["api_version"], 1)
		self.assertEqual(cfg["frappe_major_version"], 16)
		self.assertTrue(cfg["erpnext_installed"])
		self.assertTrue(cfg["enabled"])
		self.assertTrue(cfg["oauth"]["client_id"])
		self.assertNotIn("client_secret", str(cfg))
		self.assertNotIn("frappe_version", cfg)

	def test_disabled_hides_client(self):
		settings = frappe.get_single("Mobile App Settings")
		settings.enabled = 0
		settings.save()
		try:
			frappe.clear_document_cache("Mobile App Settings", "Mobile App Settings")
			cfg = get_mobile_config()
			self.assertFalse(cfg["enabled"])
			self.assertIsNone(cfg["oauth"]["client_id"])
		finally:
			settings.enabled = 1
			settings.save()


class TestStartLogin(IntegrationTestCase):
	def setUp(self):
		setup()
		self.client_id = frappe.db.get_single_value("Mobile App Settings", "oauth_client")
		self.ok = {
			"client_id": self.client_id,
			"redirect_uri": REDIRECT,
			"response_type": "code",
			"scope": "all openid",
			"state": "abc",
			"code_challenge": "x" * 43,
			"code_challenge_method": "S256",
		}

	def test_redirects_only_to_authorize(self):
		with set_user("Guest"):
			start_login(**self.ok)
		self.assertEqual(frappe.local.response["type"], "redirect")
		loc = frappe.local.response["location"]
		self.assertTrue(loc.startswith("/api/method/frappe.integrations.oauth2.authorize?"))
		self.assertIn("code_challenge_method=S256", loc)

	def test_rejects_foreign_client_redirect_and_missing_pkce(self):
		with set_user("Guest"):
			for override in (
				{"client_id": "someone-else"},
				{"redirect_uri": "https://evil.example.com/cb"},
				{"code_challenge": ""},
				{"code_challenge_method": "plain"},
			):
				with self.assertRaises(frappe.PermissionError, msg=str(override)):
					start_login(**{**self.ok, **override})


class TestSessionAndDashboard(IntegrationTestCase):
	def setUp(self):
		if not _seeded():
			self.skipTest("seed data not installed")
		setup()

	def test_sales_user_context(self):
		with set_user(SALES):
			ctx = get_session_context()
		self.assertIn("Sales User", ctx["roles"])
		self.assertTrue(ctx["permissions"]["Sales Order"]["read"])
		self.assertTrue(ctx["permissions"]["Customer"]["create"])
		self.assertIn("sales_orders", ctx["modules"])
		# User Permission restricts to COMPANY_1
		self.assertEqual([c["name"] for c in ctx["companies"]], [COMPANY_1])
		self.assertEqual(ctx["default_company"], COMPANY_1)
		self.assertNotIn("client_secret", str(ctx))

	def test_stock_user_gets_read_only_sales_orders(self):
		# Standard ERPNext v16: Stock User can read Sales Orders but not create them.
		with set_user(STOCK):
			ctx = get_session_context()
		self.assertTrue(ctx["permissions"]["Sales Order"]["read"])
		self.assertFalse(ctx["permissions"]["Sales Order"]["create"])
		self.assertIn("items", ctx["modules"])

	def test_norole_user_gets_nothing(self):
		with set_user(NOROLE):
			ctx = get_session_context()
			summary = get_summary()
		self.assertEqual(ctx["modules"], [])
		self.assertEqual(summary["tiles"], [])

	def test_dashboard_company_restriction(self):
		with set_user(SALES):
			summary = get_summary(company=COMPANY_1)
			keys = [t["key"] for t in summary["tiles"]]
			self.assertIn("so_month", keys)
			self.assertIn("so_today", keys)
			self.assertEqual(len(summary["trend"]), 6)
			self.assertEqual(summary["trend"][-1]["month"], summary["period_start"])
			with self.assertRaises(frappe.PermissionError):
				get_summary(company=COMPANY_2)


class TestIdempotency(IntegrationTestCase):
	def setUp(self):
		setup()
		self.cg = frappe.db.get_value("Customer Group", {"is_group": 0}, "name")
		self.terr = frappe.db.get_value("Territory", {"is_group": 0}, "name")

	def _customer(self, name, request_id=None):
		doc = {
			"doctype": "Customer",
			"customer_name": name,
			"customer_type": "Company",
			"customer_group": self.cg,
			"territory": self.terr,
		}
		if request_id is not None:
			doc["mobile_request_id"] = request_id
		return frappe.get_doc(doc).insert()

	def test_duplicate_request_id_is_rejected(self):
		rid = frappe.generate_hash(length=32)
		self._customer("Idem Test A " + rid[:6], rid)
		with self.assertRaises((frappe.DuplicateEntryError, frappe.UniqueValidationError)):
			self._customer("Idem Test B " + rid[:6], rid)

	def test_empty_request_ids_do_not_collide(self):
		suffix = frappe.generate_hash(length=6)
		self._customer("Desk Customer 1 " + suffix)
		self._customer("Desk Customer 2 " + suffix, "")
		self._customer("Desk Customer 3 " + suffix, "")
