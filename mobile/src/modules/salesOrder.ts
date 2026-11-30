import type { DocBase } from '@/api/frappe';

export interface SalesOrderItem {
  name?: string;
  idx?: number;
  item_code: string;
  item_name?: string;
  qty: number;
  uom?: string;
  rate?: number;
  amount?: number;
  delivery_date?: string;
  warehouse?: string;
}

export interface SalesOrderTax {
  name: string;
  description: string;
  tax_amount: number;
  total: number;
  rate?: number;
}

export interface SalesOrder extends DocBase {
  customer: string;
  customer_name?: string;
  company: string;
  transaction_date: string;
  delivery_date?: string;
  po_no?: string;
  currency: string;
  selling_price_list?: string;
  status: string;
  docstatus: 0 | 1 | 2;
  items: SalesOrderItem[];
  taxes?: SalesOrderTax[];
  net_total: number;
  total_taxes_and_charges: number;
  discount_amount?: number;
  grand_total: number;
  rounded_total?: number;
  per_delivered?: number;
  per_billed?: number;
  workflow_state?: string;
  mobile_request_id?: string;
  [key: string]: unknown;
}

/** Subset of erpnext.stock.get_item_details.get_item_details response used for preview. */
export interface ItemDetailsPreview {
  item_name?: string;
  uom?: string;
  stock_uom?: string;
  price_list_rate?: number;
  rate?: number;
  discount_percentage?: number;
}

export function salesOrderStatus(so: Pick<SalesOrder, 'docstatus' | 'status'>): string {
  if (so.docstatus === 0) return 'Draft';
  if (so.docstatus === 2) return 'Cancelled';
  return so.status;
}

/** Parse a user-typed quantity ("2", "2.5", "2,5"). Returns NaN when invalid. */
export function parseQty(v: string): number {
  const trimmed = v.trim();
  if (!trimmed) return NaN;
  const n = Number(trimmed.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}
