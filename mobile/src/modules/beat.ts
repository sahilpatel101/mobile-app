import type { DocBase } from '@/api/frappe';

/** Sales Beat Plan (custom DocType in erp_mobile_api — neither ERPNext nor HRMS has one). */
export type BeatStatus = 'Planned' | 'Visited' | 'Skipped';

export interface BeatCustomer {
  name?: string;
  idx?: number;
  customer: string;
  customer_name?: string;
  status: BeatStatus;
  visit_time?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
}

export interface BeatPlan extends DocBase {
  employee: string;
  employee_name?: string;
  company: string;
  beat_date: string;
  route?: string | null;
  customers: BeatCustomer[];
  planned_count: number;
  visited_count: number;
}

/** Rows sent back on update: child names keep the existing rows; the server stamps visit time. */
export function beatRowsPayload(rows: BeatCustomer[]) {
  return rows.map((r) => ({
    ...(r.name ? { name: r.name } : {}),
    customer: r.customer,
    status: r.status,
    latitude: r.latitude ?? null,
    longitude: r.longitude ?? null,
    notes: r.notes ?? null,
  }));
}

/** Day strip around today: yesterday … +5 days, as YYYY-MM-DD. */
export function dayStrip(today: Date): string[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
}
