import { create } from 'zustand';

import { newRequestId } from '@/lib/id';

export interface CartLine {
  item_code: string;
  item_name: string;
  uom: string;
  qty: number;
  /** List price shown in the catalogue (indicative; ERPNext prices the order). */
  price: number | null;
}

interface CartState {
  customer: string | null;
  customerName: string | null;
  company: string | null;
  lines: Record<string, CartLine>;
  /** Idempotency key for the order this cart becomes; renewed only after a successful order. */
  requestId: string;
  start: (customer: string, customerName: string, company: string | null) => void;
  setQty: (item: Omit<CartLine, 'qty'>, qty: number) => void;
  remove: (itemCode: string) => void;
  /** After the order is created: empty cart, fresh request id. */
  reset: () => void;
}

const MAX_QTY = 100000;

/** In-memory cart for one customer at a time (switching customer clears it). */
export const useCart = create<CartState>((set, get) => ({
  customer: null,
  customerName: null,
  company: null,
  lines: {},
  requestId: newRequestId(),
  start: (customer, customerName, company) => {
    const s = get();
    if (s.customer === customer && s.company === company) {
      if (s.customerName !== customerName) set({ customerName });
      return;
    }
    set({ customer, customerName, company, lines: {}, requestId: newRequestId() });
  },
  setQty: (item, qty) =>
    set((s) => {
      const q = Math.min(MAX_QTY, Math.max(0, Math.floor(Number.isFinite(qty) ? qty : 0)));
      const lines = { ...s.lines };
      if (q <= 0) delete lines[item.item_code];
      else lines[item.item_code] = { ...item, qty: q };
      return { lines };
    }),
  remove: (itemCode) =>
    set((s) => {
      const lines = { ...s.lines };
      delete lines[itemCode];
      return { lines };
    }),
  reset: () => set({ lines: {}, requestId: newRequestId() }),
}));

export function cartSummary(lines: Record<string, CartLine>) {
  const all = Object.values(lines);
  return {
    lines: all,
    count: all.length,
    units: all.reduce((n, l) => n + l.qty, 0),
    /** Indicative list-price total; the real total comes from the ERPNext preview. */
    estimate: all.reduce((n, l) => n + (l.price ?? 0) * l.qty, 0),
  };
}
