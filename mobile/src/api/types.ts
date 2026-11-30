/** Response of erp_mobile_api.api.session.get_session_context */
export type PermissionType = 'read' | 'create' | 'write' | 'submit' | 'cancel' | 'delete';
export type DocPermissions = Record<PermissionType, boolean>;

export interface CompanyInfo {
  name: string;
  abbr: string;
  default_currency: string;
}

export interface SessionContext {
  user: string;
  full_name: string;
  email: string | null;
  image: string | null;
  user_type: string;
  language: string;
  time_zone: string;
  roles: string[];
  companies: CompanyInfo[];
  default_company: string | null;
  permissions: Record<string, DocPermissions>;
  modules: string[];
  /** DocTypes with an active Workflow → use workflow actions instead of submit. */
  workflows: Record<string, { name: string; state_field: string }>;
  /** The user's own active Employee (HR self-service, beat plan, targets); null if none. */
  employee: OwnEmployee | null;
  defaults: {
    selling_price_list: string | null;
    customer_group: string | null;
    territory: string | null;
  };
  formats: {
    date_format: string;
    number_format: string;
    currency_precision: number;
    float_precision: number;
  };
}

export interface DashboardTile {
  key:
    | 'so_month'
    | 'so_today'
    | 'so_to_deliver'
    | 'so_to_bill'
    | 'so_draft'
    | 'customers_new'
    | 'items_active';
  doctype: string;
  count: number;
  value?: number;
  currency?: string | null;
  filters?: Record<string, unknown>;
}

export interface DashboardTrendPoint {
  /** First day of the month, YYYY-MM-DD. */
  month: string;
  count: number;
  value: number;
}

export interface DashboardSummary {
  company: string | null;
  currency?: string | null;
  period_start: string;
  as_of: string;
  tiles: DashboardTile[];
  /** Submitted Sales Order totals, oldest month first (empty without Sales Order read). */
  trend?: DashboardTrendPoint[];
}

export interface OwnEmployee {
  name: string;
  employee_name: string;
  company: string;
  designation: string | null;
  department: string | null;
  reports_to: string | null;
  leave_approver?: string | null;
  expense_approver?: string | null;
  holiday_list?: string | null;
  sales_person: string | null;
  /** Linked Sales Person is a group → has a team (manager workspace). */
  is_team_lead: boolean;
}
