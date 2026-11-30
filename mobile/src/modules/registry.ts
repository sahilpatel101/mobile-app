import type { Href } from 'expo-router';

import type { Filter } from '@/api/frappe';
import type { SessionContext } from '@/api/types';
import { statusTone, type Tone } from '@/components/ui/Badge';
import type { IconName } from '@/components/ui/Icon';
import { formatCurrency, formatDate, type FormatPrefs } from '@/lib/format';
import { STALE } from '@/providers/queryClient';

/**
 * Module descriptors — the extension point for new DocTypes (standard or custom).
 * Adding a read-only list for any DocType = adding one descriptor here.
 * See SOLUTION_ARCHITECTURE.md §5.4.
 */
export interface RowView {
  title: string;
  subtitle?: string;
  meta?: string;
  badge?: { label: string; tone: Tone };
  amount?: string;
}

export interface QuickFilter {
  key: string;
  labelKey: string; // i18n key
  filters: Filter[];
}

export interface ModuleDescriptor<
  T extends { name: string } = { name: string } & Record<string, unknown>,
> {
  key: string;
  doctype: string;
  titleKey: string;
  tabKey?: string;
  icon: IconName;
  listFields: string[];
  searchFields: string[];
  orderBy: string;
  baseFilters?: Filter[];
  quickFilters?: QuickFilter[];
  /** Adds ["company","=",selected] to list queries. */
  companyScoped: boolean;
  staleTime: number;
  searchPlaceholderKey: string;
  emptyKey: string;
  toRow: (doc: T, prefs: FormatPrefs) => RowView;
  detailHref: (name: string) => Href;
  createHref?: Href;
}

// ---- Customer -------------------------------------------------------------
export interface CustomerRow {
  name: string;
  customer_name: string;
  customer_group?: string;
  territory?: string;
  customer_type?: string;
  mobile_no?: string;
  email_id?: string;
  disabled?: 0 | 1;
}

export const customersModule: ModuleDescriptor<CustomerRow> = {
  key: 'customers',
  doctype: 'Customer',
  titleKey: 'customers.title',
  tabKey: 'tabs.customers',
  icon: 'people-outline',
  listFields: [
    'name',
    'customer_name',
    'customer_group',
    'territory',
    'customer_type',
    'mobile_no',
    'email_id',
    'disabled',
  ],
  searchFields: ['name', 'customer_name', 'mobile_no', 'email_id'],
  orderBy: 'modified desc',
  companyScoped: false,
  staleTime: STALE.master,
  searchPlaceholderKey: 'customers.searchPlaceholder',
  emptyKey: 'customers.empty',
  toRow: (c) => ({
    title: c.customer_name || c.name,
    subtitle: [c.customer_group, c.territory].filter(Boolean).join(' · '),
    meta: c.mobile_no || c.email_id || undefined,
    badge: c.disabled ? { label: 'Disabled', tone: 'neutral' } : undefined,
  }),
  detailHref: (name) => ({ pathname: '/customer/[name]', params: { name } }),
  createHref: '/customer/new',
};

// ---- Item -----------------------------------------------------------------
export interface ItemRow {
  name: string;
  item_code: string;
  item_name: string;
  item_group?: string;
  stock_uom?: string;
  is_stock_item?: 0 | 1;
  has_variants?: 0 | 1;
  disabled?: 0 | 1;
}

export const itemsModule: ModuleDescriptor<ItemRow> = {
  key: 'items',
  doctype: 'Item',
  titleKey: 'items.title',
  tabKey: 'tabs.items',
  icon: 'inventory-2',
  listFields: [
    'name',
    'item_code',
    'item_name',
    'item_group',
    'stock_uom',
    'is_stock_item',
    'has_variants',
    'disabled',
  ],
  searchFields: ['name', 'item_name', 'item_code'],
  orderBy: 'modified desc',
  baseFilters: [['disabled', '=', 0]],
  quickFilters: [
    { key: 'stock', labelKey: 'items.filters.stockItems', filters: [['is_stock_item', '=', 1]] },
    { key: 'templates', labelKey: 'items.filters.variants', filters: [['has_variants', '=', 1]] },
  ],
  companyScoped: false,
  staleTime: STALE.master,
  searchPlaceholderKey: 'items.searchPlaceholder',
  emptyKey: 'items.empty',
  toRow: (i) => ({
    title: i.item_name || i.item_code,
    subtitle: i.item_name && i.item_name !== i.item_code ? i.item_code : undefined,
    meta: [i.item_group, i.stock_uom].filter(Boolean).join(' · '),
    badge: i.has_variants ? { label: 'Template', tone: 'info' } : undefined,
  }),
  detailHref: (name) => ({ pathname: '/item/[name]', params: { name } }),
};

// ---- Sales Order ------------------------------------------------------------
export interface SalesOrderRow {
  name: string;
  customer: string;
  customer_name?: string;
  transaction_date: string;
  delivery_date?: string;
  grand_total: number;
  currency: string;
  status: string;
  docstatus: 0 | 1 | 2;
  per_delivered?: number;
  per_billed?: number;
  company?: string;
}

export const salesOrdersModule: ModuleDescriptor<SalesOrderRow> = {
  key: 'sales_orders',
  doctype: 'Sales Order',
  titleKey: 'salesOrders.title',
  tabKey: 'tabs.sales',
  icon: 'receipt-long',
  listFields: [
    'name',
    'customer',
    'customer_name',
    'transaction_date',
    'delivery_date',
    'grand_total',
    'currency',
    'status',
    'docstatus',
    'per_delivered',
    'per_billed',
    'company',
  ],
  searchFields: ['name', 'customer', 'customer_name'],
  orderBy: 'transaction_date desc, modified desc',
  quickFilters: [
    { key: 'draft', labelKey: 'salesOrders.filters.draft', filters: [['docstatus', '=', 0]] },
    {
      key: 'to_deliver',
      labelKey: 'salesOrders.filters.toDeliver',
      filters: [
        ['docstatus', '=', 1],
        ['status', 'in', ['To Deliver and Bill', 'To Deliver']],
      ],
    },
    {
      key: 'to_bill',
      labelKey: 'salesOrders.filters.toBill',
      filters: [
        ['docstatus', '=', 1],
        ['status', 'in', ['To Deliver and Bill', 'To Bill']],
      ],
    },
    {
      key: 'completed',
      labelKey: 'salesOrders.filters.completed',
      filters: [['status', 'in', ['Completed', 'Closed']]],
    },
  ],
  companyScoped: true,
  staleTime: STALE.transaction,
  searchPlaceholderKey: 'salesOrders.searchPlaceholder',
  emptyKey: 'salesOrders.empty',
  toRow: (so, prefs) => ({
    title: so.customer_name || so.customer,
    subtitle: `${so.name} · ${formatDate(so.transaction_date, prefs)}`,
    badge: (() => {
      const label = so.docstatus === 0 ? 'Draft' : so.status;
      return { label, tone: statusTone(label) };
    })(),
    amount: formatCurrency(so.grand_total, so.currency, prefs),
  }),
  detailHref: (name) => ({ pathname: '/sales-order/[name]', params: { name } }),
  createHref: '/sales-order/new',
};

export const MODULES = {
  sales_orders: salesOrdersModule,
  customers: customersModule,
  items: itemsModule,
} as const;

export type ModuleKey = keyof typeof MODULES;

/** Module visible = enabled on server AND user has read permission (computed server-side). */
export function isModuleVisible(ctx: SessionContext | null, key: ModuleKey): boolean {
  return !!ctx && ctx.modules.includes(key);
}
