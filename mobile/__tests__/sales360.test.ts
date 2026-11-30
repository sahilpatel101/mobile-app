import { formatCurrencyCompact } from '@/lib/format';
import {
  allocateOldestFirst,
  creditUsage,
  ORDER_TABS,
  orderTabFilters,
  ratio,
} from '@/modules/sales360';
import { cartSummary, useCart } from '@/stores/cart';
import { buildPalette, contrastRatio, darkPalette, lightPalette } from '@/theme/tokens';

jest.mock('expo-crypto', () => {
  let n = 0;
  return { randomUUID: () => `uuid-${++n}` };
});

describe('allocateOldestFirst', () => {
  const invoices = [
    { name: 'SINV-2', due_date: '2026-12-19', outstanding_amount: 92953 },
    { name: 'SINV-1', due_date: '2026-11-09', outstanding_amount: 60652 },
  ];
  it('pays the oldest due invoice first and splits the rest', () => {
    expect(allocateOldestFirst(80000, invoices)).toEqual({ 'SINV-1': 60652, 'SINV-2': 19348 });
  });
  it('never allocates more than outstanding; remainder stays unallocated', () => {
    const a = allocateOldestFirst(200000, invoices);
    expect(a).toEqual({ 'SINV-1': 60652, 'SINV-2': 92953 });
  });
  it('handles zero, negative and NaN amounts', () => {
    expect(allocateOldestFirst(0, invoices)).toEqual({});
    expect(allocateOldestFirst(-5, invoices)).toEqual({});
    expect(allocateOldestFirst(NaN, invoices)).toEqual({});
  });
  it('rounds to paise without drift', () => {
    const a = allocateOldestFirst(0.3, [
      { name: 'A', due_date: '2026-01-01', outstanding_amount: 0.1 },
      { name: 'B', due_date: '2026-01-02', outstanding_amount: 0.2 },
    ]);
    expect(a).toEqual({ A: 0.1, B: 0.2 });
  });
});

describe('credit and ratio helpers', () => {
  it('ratio is clamped and safe for missing targets', () => {
    expect(ratio(50, 100)).toBe(0.5);
    expect(ratio(150, 100)).toBe(1);
    expect(ratio(10, 0)).toBe(0);
    expect(ratio(10, null)).toBe(0);
  });
  it('creditUsage adds the order to outstanding and flags excess', () => {
    expect(creditUsage({ limit: 300000, outstanding: 234930.6 }, 21393)).toEqual({
      used: 256323.6,
      limit: 300000,
      share: 256323.6 / 300000,
      exceeds: false,
    });
    expect(creditUsage({ limit: 100, outstanding: 90 }, 20)?.exceeds).toBe(true);
    expect(creditUsage({ limit: 0, outstanding: 90 }, 20)).toBeNull();
    expect(creditUsage(null, 20)).toBeNull();
  });
});

describe('order history tabs', () => {
  it('maps each tab to ERPNext filters', () => {
    expect(ORDER_TABS).toEqual(['all', 'draft', 'to_deliver', 'delivered']);
    expect(orderTabFilters('draft')).toEqual([['docstatus', '=', 0]]);
    expect(orderTabFilters('delivered')).toContainEqual(['per_delivered', '>=', 100]);
    expect(orderTabFilters('all')).toEqual([['docstatus', '<', 2]]);
  });
});

describe('cart store', () => {
  const item = { item_code: 'AP-RME-20L', item_name: 'Royale', uom: 'Nos', price: 6840 };
  beforeEach(() => useCart.setState({ customer: null, company: null, lines: {} }));

  it('keeps one customer per cart and renews the request id on switch', () => {
    const { start, setQty } = useCart.getState();
    start('CUST-1', 'Patel', 'APCL');
    const rid = useCart.getState().requestId;
    setQty(item, 2);
    start('CUST-1', 'Patel', 'APCL');
    expect(useCart.getState().lines[item.item_code]?.qty).toBe(2);
    expect(useCart.getState().requestId).toBe(rid);
    start('CUST-2', 'Jay Ambe', 'APCL');
    expect(useCart.getState().lines).toEqual({});
    expect(useCart.getState().requestId).not.toBe(rid);
  });
  it('removes lines at qty 0, floors and caps quantities', () => {
    const { start, setQty } = useCart.getState();
    start('CUST-1', 'Patel', 'APCL');
    setQty(item, 2.7);
    expect(useCart.getState().lines[item.item_code]?.qty).toBe(2);
    setQty(item, 0);
    expect(useCart.getState().lines[item.item_code]).toBeUndefined();
    setQty(item, 1e9);
    expect(useCart.getState().lines[item.item_code]?.qty).toBe(100000);
  });
  it('reset empties the cart and gives a fresh idempotency key', () => {
    const { start, setQty, reset } = useCart.getState();
    start('CUST-1', 'Patel', 'APCL');
    setQty(item, 3);
    const rid = useCart.getState().requestId;
    reset();
    expect(useCart.getState().lines).toEqual({});
    expect(useCart.getState().requestId).not.toBe(rid);
  });
  it('summarises lines with an indicative estimate', () => {
    const s = cartSummary({
      a: { ...item, qty: 2 },
      b: { item_code: 'b', item_name: 'B', uom: 'Nos', price: null, qty: 5 },
    });
    expect(s).toMatchObject({ count: 2, units: 7, estimate: 13680 });
  });
});

describe('design tokens', () => {
  it('muted text stays AA on the soft card colour (surface2)', () => {
    for (const p of [lightPalette, darkPalette]) {
      expect(contrastRatio(p.textMuted, p.surfaceAlt)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.warning, p.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.danger, p.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.success, p.background)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('primary used as text/icons is AA in both modes (spec indigo pair and any brand)', () => {
    for (const [brand, dark] of [
      ['#1E0D4B', '#4B3A8F'],
      ['#1F5FBF', undefined],
      ['#0E7F7F', undefined],
    ] as const) {
      const l = buildPalette('light', brand, dark);
      const d = buildPalette('dark', brand, dark);
      expect(contrastRatio(l.primaryFg, l.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(d.primaryFg, d.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(d.primary, d.onPrimary)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('compact currency supports 2 decimals for lakh amounts', () => {
    expect(formatCurrencyCompact(1386000, 'INR', { number_format: '#,##,###.##' }, 2)).toBe(
      '₹13.86L',
    );
    expect(formatCurrencyCompact(1800000, 'INR', { number_format: '#,##,###.##' }, 2)).toBe('₹18L');
  });
});
