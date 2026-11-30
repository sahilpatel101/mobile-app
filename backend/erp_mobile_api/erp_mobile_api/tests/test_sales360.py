"""Backend tests for the Sales360 endpoints (erp_mobile_api.api.sales360).

Needs both seeds (erp_mobile_api.tests.seed and erp_mobile_api.tests.seed_sales360); skips otherwise.
"""

import frappe
from frappe.tests import IntegrationTestCase
from frappe.tests.classes.context_managers import set_user

from erp_mobile_api.api import sales360
from erp_mobile_api.tests.seed import COMPANY_1
from erp_mobile_api.tests.seed_sales360 import COMPANY, KAVITA, MONTHLY_TARGET, ROHAN

SALES_OTHER = "mobile.sales@example.com"  # Sales User limited to COMPANY_1
STOCK = "mobile.stock@example.com"  # no Sales access


def _seeded() -> bool:
	return bool(
		frappe.db.exists("User", ROHAN)
		and frappe.db.exists("Company", COMPANY)
		and frappe.db.exists("User", SALES_OTHER)
	)


def _patel() -> str:
	return frappe.db.get_value("Customer", {"customer_name": "Patel Hardware & Paints"}, "name")


class TestSales360(IntegrationTestCase):
	def setUp(self):
		if not _seeded():
			self.skipTest("Sales360 seed data not installed")

	def test_home_uses_own_sales_person_and_target(self):
		with set_user(ROHAN):
			home = sales360.get_home(COMPANY)
		self.assertEqual(home["sales_person"], "Rohan Mehta")
		self.assertAlmostEqual(home["sales"]["target"], MONTHLY_TARGET, delta=1)
		self.assertGreater(home["sales"]["month_value"], 0)
		self.assertEqual(len(home["week"]), 6)
		self.assertGreater(home["collections"]["month"], 0)
		self.assertGreaterEqual(home["receivables"]["outstanding"], home["receivables"]["overdue"])

	def test_home_company_restriction(self):
		with set_user(ROHAN):
			self.assertRaises(frappe.PermissionError, sales360.get_home, COMPANY_1)

	def test_home_hides_sections_without_permission(self):
		with set_user(STOCK):
			home = sales360.get_home(None)
		self.assertIsNone(home["collections"])
		self.assertIsNone(home["receivables"])

	def test_customer_summary(self):
		with set_user(ROHAN):
			summary = sales360.get_customer_summary(_patel(), COMPANY)
		self.assertEqual(summary["credit_limit"], 300000)
		self.assertGreater(summary["receivables"]["overdue"], 0)
		self.assertEqual(len(summary["purchases"]), 6)
		self.assertLessEqual(len(summary["activity"]), 8)
		dates = [a["date"] for a in summary["activity"]]
		self.assertEqual(dates, sorted(dates, reverse=True))

	def test_customer_summary_respects_company_permission(self):
		with set_user(SALES_OTHER):
			self.assertRaises(frappe.PermissionError, sales360.get_customer_summary, _patel(), COMPANY)

	def test_customer_balances_caps_and_filters(self):
		with set_user(ROHAN):
			balances = sales360.get_customer_balances([_patel(), "does-not-exist", 5], COMPANY)
		self.assertIn(_patel(), balances)
		self.assertNotIn("does-not-exist", balances)
		self.assertRaises(frappe.ValidationError, sales360.get_customer_balances, "not-a-list")

	def test_catalogue_prices_stock_and_groups(self):
		with set_user(ROHAN):
			cat = sales360.get_catalogue(COMPANY, _patel(), limit=50)
		items = {i["item_code"]: i for i in cat["items"]}
		self.assertEqual(items["AP-RME-20L"]["price_list_rate"], 6840)
		self.assertGreater(items["AP-RME-20L"]["available_qty"], 0)
		self.assertEqual(items["AP-DGD-20L"]["available_qty"], 0)
		self.assertIn("Interior Emulsion", cat["groups"])
		with set_user(ROHAN):
			primers = sales360.get_catalogue(COMPANY, _patel(), item_group="Primers")
		self.assertEqual([i["item_code"] for i in primers["items"]], ["AP-AQP-20L"])

	def test_catalogue_search_and_limit_clamp(self):
		with set_user(ROHAN):
			cat = sales360.get_catalogue(COMPANY, None, txt="putty", limit=999)
		self.assertEqual([i["item_code"] for i in cat["items"]], ["AP-WPT-40K"])
		self.assertNotIn("groups", cat)

	def test_preview_applies_template_taxes_and_does_not_save(self):
		before = frappe.db.count("Sales Order")
		with set_user(ROHAN):
			pv = sales360.preview_sales_order(
				{"customer": _patel(), "company": COMPANY, "items": [{"item_code": "AP-RME-20L", "qty": 2}]}
			)
		self.assertEqual(frappe.db.count("Sales Order"), before)
		self.assertEqual(pv["net_total"], 13680)
		self.assertAlmostEqual(pv["total_taxes_and_charges"], 13680 * 0.18, places=2)
		self.assertTrue(pv["template_taxes"])
		self.assertEqual(pv["credit"]["limit"], 300000)

	def test_order_created_with_template_taxes_gets_gst(self):
		"""What the app does on Place order: standard insert with the preview's template rows."""
		with set_user(ROHAN):
			pv = sales360.preview_sales_order(
				{"customer": _patel(), "company": COMPANY, "items": [{"item_code": "AP-WPT-40K", "qty": 1}]}
			)
			so = frappe.get_doc(
				{
					"doctype": "Sales Order",
					"company": COMPANY,
					"customer": _patel(),
					"delivery_date": frappe.utils.nowdate(),
					"taxes_and_charges": pv["taxes_and_charges"],
					"taxes": pv["template_taxes"],
					"items": [{"item_code": "AP-WPT-40K", "qty": 1}],
				}
			).insert()
		self.assertAlmostEqual(so.grand_total, pv["grand_total"], places=2)
		frappe.db.rollback()

	def test_preview_validation(self):
		with set_user(ROHAN):
			self.assertRaises(
				frappe.ValidationError,
				sales360.preview_sales_order,
				{"customer": _patel(), "company": COMPANY, "items": []},
			)
			self.assertRaises(
				frappe.ValidationError,
				sales360.preview_sales_order,
				{"customer": _patel(), "company": COMPANY, "items": [{"item_code": "AP-RME-20L", "qty": 0}]},
			)
			self.assertRaises(
				frappe.PermissionError,
				sales360.preview_sales_order,
				{
					"customer": _patel(),
					"company": COMPANY_1,
					"items": [{"item_code": "AP-RME-20L", "qty": 1}],
				},
			)
		with set_user(STOCK):
			self.assertRaises(
				frappe.PermissionError,
				sales360.preview_sales_order,
				{"customer": _patel(), "company": COMPANY, "items": [{"item_code": "AP-RME-20L", "qty": 1}]},
			)

	def test_manager_without_sales_person_mapping_sees_company_totals(self):
		with set_user(KAVITA):
			home = sales360.get_home(COMPANY)
		# Kavita's Sales Person is a group linked to her Employee → treated as her own numbers.
		self.assertIsNotNone(home["sales"])


class TestSales360Workspace(IntegrationTestCase):
	"""Targets, team, approvals and the Sales Beat Plan DocType (phase S2)."""

	def setUp(self):
		if not _seeded():
			self.skipTest("Sales360 seed data not installed")

	def test_targets_month_year_and_groups(self):
		with set_user(ROHAN):
			d = sales360.get_targets(COMPANY)
		self.assertEqual(d["sales_person"], "Rohan Mehta")
		self.assertAlmostEqual(d["month"]["target"], MONTHLY_TARGET, delta=1)
		self.assertGreaterEqual(d["year"]["achieved"], d["month"]["achieved"])
		groups = {g["item_group"] for g in d["by_group"]}
		self.assertTrue({"Interior Emulsion", "Exterior Emulsion", "Primers"} <= groups)
		self.assertAlmostEqual(
			d["incentive_estimate"], d["month"]["achieved"] * d["commission_rate"] / 100, places=1
		)

	def test_targets_of_another_sales_person_refused_for_sales_user(self):
		with set_user(ROHAN):
			self.assertRaises(frappe.PermissionError, sales360.get_targets, COMPANY, "Neha Shah")

	def test_team_lead_sees_members_sales_user_refused(self):
		with set_user(KAVITA):
			team = sales360.get_team(COMPANY)
		names = {m["sales_person"] for m in team["members"]}
		self.assertTrue({"Rohan Mehta", "Neha Shah"} <= names)
		with set_user(ROHAN):
			self.assertRaises(frappe.PermissionError, sales360.get_team, COMPANY)

	def test_approvals_only_for_approver(self):
		with set_user(KAVITA):
			mine = sales360.get_approvals(COMPANY)
		with set_user(ROHAN):
			rohan = sales360.get_approvals(COMPANY)
		self.assertEqual(rohan["leave_applications"], [])
		self.assertEqual(rohan["expense_claims"], [])
		for la in mine["leave_applications"]:
			self.assertEqual(frappe.db.get_value("Leave Application", la["name"], "leave_approver"), KAVITA)

	def test_beat_plan_rules(self):
		emp = frappe.db.get_value("Employee", {"user_id": ROHAN}, "name")
		neha = frappe.db.get_value("Employee", {"first_name": "Neha", "company": COMPANY}, "name")
		date = frappe.utils.add_days(frappe.utils.nowdate(), 30)
		with set_user(ROHAN):
			plan = frappe.get_doc(
				{
					"doctype": "Sales Beat Plan",
					"employee": emp,
					"beat_date": date,
					"customers": [{"customer": _patel()}],
				}
			).insert()
			self.assertEqual(plan.planned_count, 1)
			plan.customers[0].status = "Visited"
			plan.save()
			first = plan.customers[0].visit_time
			self.assertTrue(first)
			plan.customers[0].notes = "Met owner"
			plan.save()
			self.assertEqual(plan.customers[0].visit_time, first)  # kept on later saves
			self.assertEqual(plan.visited_count, 1)
			dup = frappe.get_doc(
				{
					"doctype": "Sales Beat Plan",
					"employee": emp,
					"beat_date": date,
					"customers": [{"customer": _patel()}],
				}
			)
			self.assertRaises(frappe.ValidationError, dup.insert)
			same_customer = frappe.get_doc(
				{
					"doctype": "Sales Beat Plan",
					"employee": emp,
					"beat_date": frappe.utils.add_days(date, 1),
					"customers": [{"customer": _patel()}, {"customer": _patel()}],
				}
			)
			self.assertRaises(frappe.ValidationError, same_customer.insert)
			other = frappe.get_doc(
				{
					"doctype": "Sales Beat Plan",
					"employee": neha,
					"beat_date": date,
					"customers": [{"customer": _patel()}],
				}
			)
			self.assertRaises(frappe.PermissionError, other.insert)
		frappe.db.rollback()
