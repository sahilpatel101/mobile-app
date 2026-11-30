/**
 * Display formatting. Values are already calculated by ERPNext; this only formats them.
 * Uses the site's number/date format from session context where available.
 */

export interface FormatPrefs {
  date_format: string; // e.g. dd-mm-yyyy
  number_format: string; // e.g. #,###.## or #,##,###.##
  currency_precision: number;
}

const DEFAULT_PREFS: FormatPrefs = {
  date_format: 'dd-mm-yyyy',
  number_format: '#,###.##',
  currency_precision: 2,
};

/** Map Frappe number_format to a separator style (Indian lakh grouping supported). */
function numberParts(fmt: string) {
  switch (fmt) {
    case '#.###,##':
      return { group: '.', decimal: ',', indian: false };
    case '# ###.##':
      return { group: ' ', decimal: '.', indian: false };
    case '# ###,##':
      return { group: ' ', decimal: ',', indian: false };
    case "#'###.##":
      return { group: "'", decimal: '.', indian: false };
    case '#, ###.##':
      return { group: ', ', decimal: '.', indian: false };
    case '#,##,###.##':
      return { group: ',', decimal: '.', indian: true };
    case '#.########':
      return { group: '', decimal: '.', indian: false };
    default:
      return { group: ',', decimal: '.', indian: false };
  }
}

export function formatNumber(
  value: number | null | undefined,
  precision = 2,
  prefs: Partial<FormatPrefs> = {},
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '';
  const { group, decimal, indian } = numberParts(
    prefs.number_format ?? DEFAULT_PREFS.number_format,
  );
  const negative = value < 0;
  const fixed = Math.abs(value).toFixed(precision);
  const [intPart = '0', frac] = fixed.split('.');

  let grouped: string;
  if (!group) grouped = intPart;
  else if (indian && intPart.length > 3) {
    const last3 = intPart.slice(-3);
    const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, group);
    grouped = `${rest}${group}${last3}`;
  } else grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, group);

  return `${negative ? '-' : ''}${grouped}${frac ? decimal + frac : ''}`;
}

const SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  AED: 'AED ',
  JPY: '¥',
};

export function formatCurrency(
  value: number | null | undefined,
  currency?: string | null,
  prefs: Partial<FormatPrefs> = {},
): string {
  if (value === null || value === undefined) return '';
  const precision = prefs.currency_precision ?? DEFAULT_PREFS.currency_precision;
  const symbol = currency ? (SYMBOLS[currency] ?? `${currency} `) : '';
  const n = formatNumber(value, precision, prefs);
  return n.startsWith('-') ? `-${symbol}${n.slice(1)}` : `${symbol}${n}`;
}

/** Compact amounts for KPI tiles: 1.2K, 3.4M, or Indian 1.2L / 3.4Cr. */
export function formatCompact(value: number, prefs: Partial<FormatPrefs> = {}, digits = 1): string {
  const indian = numberParts(prefs.number_format ?? DEFAULT_PREFS.number_format).indian;
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const units: [number, string][] = indian
    ? [
        [1e7, 'Cr'],
        [1e5, 'L'],
        [1e3, 'K'],
      ]
    : [
        [1e9, 'B'],
        [1e6, 'M'],
        [1e3, 'K'],
      ];
  for (const [n, suffix] of units) {
    if (abs >= n)
      return `${sign}${(abs / n).toFixed(abs / n >= 100 ? 0 : digits).replace(/\.0+$/, '')}${suffix}`;
  }
  return `${sign}${Math.round(abs)}`;
}

/** Format an ERPNext date string (YYYY-MM-DD) using the site's date_format. */
export function formatDate(
  value: string | null | undefined,
  prefs: Partial<FormatPrefs> = {},
): string {
  if (!value) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return value;
  const [, yyyy, mm, dd] = m as unknown as [string, string, string, string];
  const fmt = (prefs.date_format ?? DEFAULT_PREFS.date_format).toLowerCase();
  return fmt.replace('yyyy', yyyy).replace('mm', mm).replace('dd', dd);
}

/** Local date → YYYY-MM-DD (ERPNext date field format), without UTC shifting. */
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromISODate(s: string | null | undefined): Date {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})/.exec(s) : null;
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/** Compact currency for KPI cards: ₹1.2L, $3.4M. */
export function formatCurrencyCompact(
  value: number,
  currency: string | null | undefined,
  prefs: Partial<FormatPrefs> = {},
  digits = 1,
): string {
  const symbol = currency ? (SYMBOLS[currency] ?? `${currency} `) : '';
  const c = formatCompact(value, prefs, digits);
  return c.startsWith('-') ? `-${symbol}${c.slice(1)}` : `${symbol}${c}`;
}
