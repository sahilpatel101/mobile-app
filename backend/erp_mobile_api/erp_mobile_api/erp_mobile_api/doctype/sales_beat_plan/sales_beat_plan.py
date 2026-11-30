import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import now_datetime


class SalesBeatPlan(Document):
	"""A day's customer visit plan for one sales executive (Sales360 beat plan)."""

	def validate(self):
		self._validate_employee()
		self._validate_duplicates()
		self._stamp_visits()
		self.planned_count = len(self.customers)
		self.visited_count = sum(1 for c in self.customers if c.status == "Visited")

	def _validate_employee(self):
		# Sales Users plan only their own day; managers may plan for their team.
		if "Sales Manager" in frappe.get_roles() or "System Manager" in frappe.get_roles():
			return
		own = frappe.db.get_value("Employee", {"user_id": frappe.session.user}, "name")
		if self.employee != own:
			frappe.throw(_("You can only plan your own beat."), frappe.PermissionError)

	def _validate_duplicates(self):
		seen = set()
		for row in self.customers:
			if row.customer in seen:
				frappe.throw(_("Row {0}: {1} is already in this beat.").format(row.idx, row.customer))
			seen.add(row.customer)
		other = frappe.db.exists(
			"Sales Beat Plan",
			{"employee": self.employee, "beat_date": self.beat_date, "name": ["!=", self.name or ""]},
		)
		if other:
			frappe.throw(
				_("{0} already has a beat plan for this date: {1}").format(
					self.employee_name or self.employee, other
				)
			)

	def _stamp_visits(self):
		"""Visit time is server-set when a row first becomes Visited and kept on later saves
		(clients never send it); rows that leave Visited lose it."""
		before = self.get_doc_before_save()
		prev = {r.name: r for r in before.customers} if before else {}
		for row in self.customers:
			old = prev.get(row.name)
			if row.status != "Visited":
				row.visit_time = None
			elif old and old.status == "Visited" and old.visit_time:
				row.visit_time = old.visit_time
				if not row.latitude and old.latitude:
					row.latitude, row.longitude = old.latitude, old.longitude
			elif not row.visit_time:
				row.visit_time = now_datetime()
