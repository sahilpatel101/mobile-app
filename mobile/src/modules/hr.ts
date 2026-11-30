import { callMethod } from '@/api/frappe';

/**
 * HR self-service through HRMS's own whitelisted API (`hrms.api`, the same endpoints the Frappe HR
 * app uses) plus standard document APIs. Requires the HRMS app on the site.
 */
const H = 'hrms.api';

export type AttendanceStatus =
  'Present' | 'Absent' | 'Half Day' | 'On Leave' | 'Work From Home' | 'Holiday';

export interface LeaveBalance {
  allocated_leaves: number;
  balance_leaves: number;
}

export interface Holiday {
  name: string;
  holiday_date: string;
  description: string;
}

export interface ExpenseSummary {
  total_pending_amount: number;
  total_approved_amount: number;
  total_rejected_amount: number;
  currency: string | null;
}

export interface ExpenseClaimRow {
  name: string;
  posting_date: string;
  approval_status: 'Draft' | 'Approved' | 'Rejected';
  status: string;
  total_claimed_amount: number;
  currency: string;
  expense_type: string;
  total_expenses: number;
}

export interface LeaveApplicationRow {
  name: string;
  leave_type: string;
  from_date: string;
  to_date: string;
  total_leave_days: number;
  status: 'Open' | 'Approved' | 'Rejected' | 'Cancelled';
  docstatus: 0 | 1 | 2;
}

const get = <T>(m: string, args: Record<string, unknown> = {}, signal?: AbortSignal) =>
  callMethod<T>(`${H}.${m}`, args, { httpMethod: 'GET', signal });

export const hrApi = {
  attendanceCalendar: (from: string, to: string, signal?: AbortSignal) =>
    get<Record<string, AttendanceStatus>>(
      'get_attendance_calendar_events',
      { from_date: from, to_date: to },
      signal,
    ),
  leaveBalances: (signal?: AbortSignal) =>
    get<Record<string, LeaveBalance>>('get_leave_balance_map', {}, signal),
  leaveTypes: (employee: string, date: string, signal?: AbortSignal) =>
    get<string[]>('get_leave_types', { employee, date }, signal),
  leaveApplications: (employee: string, signal?: AbortSignal) =>
    get<LeaveApplicationRow[]>('get_leave_applications', { employee, limit: 20 }, signal),
  holidays: (employee: string, signal?: AbortSignal) =>
    get<Holiday[]>('get_holidays_for_employee', { employee }, signal),
  expenseSummary: (signal?: AbortSignal) =>
    get<ExpenseSummary>('get_expense_claim_summary', {}, signal),
  expenseClaims: (employee: string, signal?: AbortSignal) =>
    get<ExpenseClaimRow[]>('get_expense_claims', { employee, limit: 20 }, signal),
  expenseTypes: (signal?: AbortSignal) =>
    get<{ name: string }[]>('get_expense_claim_types', {}, signal),
  companyCostCenter: (company: string, signal?: AbortSignal) =>
    get<{ cost_center: string | null }>(
      'get_company_cost_center_and_expense_account',
      { company },
      signal,
    ),
};

/** Month grid (Monday first) for the attendance calendar: null = padding before the 1st. */
export function monthGrid(year: number, month0: number): (string | null)[] {
  const first = new Date(year, month0, 1);
  const days = new Date(year, month0 + 1, 0).getDate();
  const pad = (first.getDay() + 6) % 7;
  const cells: (string | null)[] = Array.from({ length: pad }, () => null);
  for (let d = 1; d <= days; d++) {
    cells.push(`${year}-${String(month0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** Counts per status for the calendar legend. */
export function attendanceCounts(events: Record<string, AttendanceStatus>) {
  const out: Partial<Record<AttendanceStatus, number>> = {};
  for (const s of Object.values(events)) out[s] = (out[s] ?? 0) + 1;
  return out;
}

/** Next punch: IN when no log today or the last one was OUT. */
export function nextLogType(logs: { log_type: 'IN' | 'OUT' }[]): 'IN' | 'OUT' {
  return logs.length && logs[logs.length - 1]!.log_type === 'IN' ? 'OUT' : 'IN';
}
