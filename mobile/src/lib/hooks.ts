import { useEffect, useMemo, useState } from 'react';

import { hasConnection, getConnection } from '@/api/client';
import type { FormatPrefs } from '@/lib/format';
import { useSession } from '@/stores/session';

export function useDebounced<T>(value: T, delayMs = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return v;
}

/** Origin of the active connection; part of every query key so caches never mix servers. */
export function useOrigin(): string {
  useSession((s) => s.status);
  return hasConnection() ? getConnection().origin : 'none';
}

export function useFormatPrefs(): FormatPrefs {
  const f = useSession((s) => s.context?.formats);
  return useMemo(
    () => ({
      date_format: f?.date_format ?? 'dd-mm-yyyy',
      number_format: f?.number_format ?? '#,###.##',
      currency_precision: f?.currency_precision ?? 2,
    }),
    [f],
  );
}
