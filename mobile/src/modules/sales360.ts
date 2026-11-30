import { callMethod, type Filter } from '@/api/frappe';

/**
 * Sales360 field-sales API (erp_mobile_api.api.sales360 — see API_MAPPING.md §3.3) and the pure
 * helpers the screens use. Server values are already calculated by ERPNext; nothing here prices,
 * taxes or totals anything.
 */
const M = 'erp_mobile_api.api.sales360';

export interface HomeSummary {
  company: string | null;
  currency: string | null;
  as_of: string;
  sales_person: string | null;
  sales: {
    month_value: number;
    month_count: number;
    target: number | null;
    today_value: number;
    today_count: number;
    to_deliver_count: number;
    draft_count: number;
  } | null;
  collections: { today: number; month: number } | null;
  receivables: { outstanding: number; overdue: number } | null;
  week: { date: string; value: number }[];
}

export interface Balance {
  outstanding: number;
  overdue: number;
}

export interface ActivityRow {
  doctype: 'Sales Order' | 'Sales Invoice' | 'Payment Entry';
  name: string;
  date: string;
  amount: number;
  status: string;
  mode_of_payment?: string | null;
}

export interface CustomerSummary {
  customer: string;
  company: string | null;
  currency: string | null;
  credit_limit: number;
  receivables: {
    outstanding: number;
    overdue: number;
    unpaid_invoices: number;
    oldest_overdue_days: number;
  } | null;
  purchases: { month: string; value: number }[];
  last_order_date: string | null;
  activity: ActivityRow[];
}

export interface CatalogueItem {
  item_code: string;
  item_name: string;
  item_group: string;
  stock_uom: string;
  image: string | null;
  price_list_rate: number | null;
  /** null = not a stock item, or stock not visible to this user. */
  available_qty: number | null;
  scheme: string | null;
}

export interface CataloguePage {
  company: string | null;
  price_list: string | null;
  currency: string | null;
  items: CatalogueItem[];
  has_more: boolean;
  start: number;
  groups?: string[];
}

export interface TemplateTax {
  charge_type: string;
  account_head: string;
  description: string;
  rate: number;
  [key: string]: unknown;
}

export interface OrderPreview {
  currency: string;
  taxes_and_charges: string | null;
  template_taxes: TemplateTax[];
  items: {
    item_code: string;
    item_name: string;
    qty: number;
    uom: string;
    price_list_rate: number;
    discount_percentage: number;
    rate: number;
    amount: number;
    pricing_rules: string | null;
  }[];
  taxes: { description: string; rate: number; tax_amount: number }[];
  net_total: number;
  total_taxes_and_charges: number;
  discount_amount: number;
  grand_total: number;
  rounded_total: number;
  credit: { limit: number; outstanding: number };
}

export interface PreviewLine {
  item_code: string;
  qty: number;
  uom?: string;
}

export interface TargetSummary {
  sales_person: string | null;
  company?: string | null;
  currency?: string | null;
  fiscal_year?: string | null;
  commission_rate?: number;
  month?: { target: number; achieved: number };
  year?: { target: number; achieved: number };
  by_group?: {
    item_group: string;
    month_target: number;
    month_achieved: number;
    year_target: number;
    year_achieved: number;
  }[];
  incentive_estimate?: number;
}

export interface TeamMember {
  sales_person: string;
  employee: string | null;
  employee_name: string | null;
  month_value: number;
  month_count: number;
  target: number | null;
  today_value: number;
  today_count: number;
  first_in: string | null;
  last_log: 'IN' | 'OUT' | null;
}

export interface TeamSummary {
  company: string | null;
  currency: string | null;
  members: TeamMember[];
  totals: { month_value: number; target: number; today_value: number; checked_in: number };
}

export interface Approvals {
  sales_orders: {
    name: string;
    customer: string;
    customer_name?: string;
    transaction_date: string;
    grand_total: number;
    currency: string;
    owner: string;
  }[];
  leave_applications: {
    name: string;
    employee: string;
    employee_name: string;
    leave_type: string;
    from_date: string;
    to_date: string;
    total_leave_days: number;
    description?: string | null;
  }[];
  expense_claims: {
    name: string;
    employee: string;
    employee_name: string;
    posting_date: string;
    total_claimed_amount: number;
    currency?: string | null;
  }[];
  attendance_requests: {
    name: string;
    employee: string;
    employee_name: string;
    from_date: string;
    to_date: string;
    reason: string;
    explanation?: string | null;
  }[];
  count: number;
}

export const sales360Api = {
  targets: (company: string | null, signal?: AbortSignal) =>
    callMethod<TargetSummary>(
      `${M}.get_targets`,
      { company: company ?? undefined },
      { httpMethod: 'GET', signal },
    ),
  team: (company: string | null, signal?: AbortSignal) =>
    callMethod<TeamSummary>(
      `${M}.get_team`,
      { company: company ?? undefined },
      { httpMethod: 'GET', signal },
    ),
  approvals: (company: string | null, signal?: AbortSignal) =>
    callMethod<Approvals>(
      `${M}.get_approvals`,
      { company: company ?? undefined },
      { httpMethod: 'GET', signal },
    ),
  home: (company: string | null, signal?: AbortSignal) =>
    callMethod<HomeSummary>(
      `${M}.get_home`,
      { company: company ?? undefined },
      { httpMethod: 'GET', signal },
    ),
  balances: (customers: string[], company: string | null, signal?: AbortSignal) =>
    callMethod<Record<string, Balance>>(
      `${M}.get_customer_balances`,
      { customers, company: company ?? undefined },
      { httpMethod: 'GET', signal },
    ),
  customerSummary: (customer: string, company: string | null, signal?: AbortSignal) =>
    callMethod<CustomerSummary>(
      `${M}.get_customer_summary`,
      { customer, company: company ?? undefined },
      { httpMethod: 'GET', signal },
    ),
  catalogue: (
    p: {
      company: string | null;
      customer: string | null;
      itemGroup?: string | null;
      txt?: string;
      start?: number;
    },
    signal?: AbortSignal,
  ) =>
    callMethod<CataloguePage>(
      `${M}.get_catalogue`,
      {
        company: p.company ?? undefined,
        customer: p.customer ?? undefined,
        item_group: p.itemGroup ?? undefined,
        txt: p.txt || undefined,
        start: p.start ?? 0,
        limit: 20,
      },
      { httpMethod: 'GET', signal },
    ),
  /** Read-only dry run, safe to repeat (POST only because the body is a document). */
  previewOrder: (
    doc: { customer: string; company: string; delivery_date?: string; items: PreviewLine[] },
    signal?: AbortSignal,
  ) => callMethod<OrderPreview>(`${M}.preview_sales_order`, { doc }, { signal }),
};

// ---- order history tabs -------------------------------------------------------------------------

export type OrderTab = 'all' | 'draft' | 'to_deliver' | 'delivered';
export const ORDER_TABS: OrderTab[] = ['all', 'draft', 'to_deliver', 'delivered'];

/** ERPNext terms for the spec's All / Pending / Dispatched / Delivered tabs. */
export function orderTabFilters(tab: OrderTab): Filter[] {
  switch (tab) {
    case 'draft':
      return [['docstatus', '=', 0]];
    case 'to_deliver':
      return [
        ['docstatus', '=', 1],
        ['status', 'in', ['To Deliver and Bill', 'To Deliver', 'On Hold']],
      ];
    case 'delivered':
      return [
        ['docstatus', '=', 1],
        ['per_delivered', '>=', 100],
      ];
    default:
      return [['docstatus', '<', 2]];
  }
}

// ---- small pure helpers -------------------------------------------------------------------------

/** 0…1 share, safe for zero / missing targets. */
export function ratio(value: number, of: number | null | undefined): number {
  if (!of || of <= 0 || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value / of));
}

/** Credit position after this order: used = outstanding + order; null when no limit is set. */
export function creditUsage(
  credit: { limit: number; outstanding: number } | null | undefined,
  orderTotal: number,
): { used: number; limit: number; share: number; exceeds: boolean } | null {
  if (!credit || !(credit.limit > 0)) return null;
  const used = credit.outstanding + orderTotal;
  return {
    used,
    limit: credit.limit,
    share: ratio(used, credit.limit),
    exceeds: used > credit.limit,
  };
}

/**
 * Allocate a received amount to invoices oldest-due first (what an accountant does by default).
 * Returns allocated amount per invoice name; the remainder stays unallocated (advance).
 */
export function allocateOldestFirst(
  amount: number,
  invoices: {
    name: string;
    due_date?: string | null;
    posting_date?: string | null;
    outstanding_amount: number;
  }[],
): Record<string, number> {
  const out: Record<string, number> = {};
  let left = Math.max(0, Number.isFinite(amount) ? amount : 0);
  const sorted = [...invoices].sort((a, b) =>
    (a.due_date ?? a.posting_date ?? '').localeCompare(b.due_date ?? b.posting_date ?? ''),
  );
  for (const inv of sorted) {
    if (left <= 0) break;
    const take = Math.min(left, Math.max(0, inv.outstanding_amount));
    if (take > 0) {
      out[inv.name] = Math.round(take * 100) / 100;
      left = Math.round((left - take) * 100) / 100;
    }
  }
  return out;
}

/** Monday-first day labels for the week chart, in the user's locale. */
export function weekdayLabel(isoDate: string, locale: string): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  try {
    return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'short' });
  } catch {
    return isoDate.slice(8);
  }
}

export function monthLabel(isoDate: string, locale: string): string {
  const [y, m] = isoDate.split('-').map(Number) as [number, number];
  try {
    return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'short' });
  } catch {
    return String(m);
  }
}
