import { isVersionAtLeast } from '@/api/server';
import { buildListFilters, buildSearchFilters } from '@/modules/filters';
import { osmEmbedUrl } from '@/components/location/osm';
import { initials } from '@/components/ui/Avatar';
import { formatAddress } from '@/lib/location';
import {
  formatCompact,
  formatCurrency,
  formatCurrencyCompact,
  formatDate,
  formatNumber,
  toISODate,
} from '@/lib/format';
import { salesOrdersModule, itemsModule } from '@/modules/registry';
import { parseQty, salesOrderStatus } from '@/modules/salesOrder';
import { buildPalette, contrastRatio, darkPalette, lightPalette } from '@/theme/tokens';

describe('list filters', () => {
  it('scopes company-scoped modules and applies quick filters', () => {
    const f = buildListFilters(salesOrdersModule, { quickFilter: 'draft', company: 'ACME' });
    expect(f).toContainEqual(['docstatus', '=', 0]);
    expect(f).toContainEqual(['company', '=', 'ACME']);
  });
  it('does not add company to non-company DocTypes and keeps base filters', () => {
    const f = buildListFilters(itemsModule, { company: 'ACME' });
    expect(f).toEqual([['disabled', '=', 0]]);
  });
  it('builds OR search filters and escapes LIKE wildcards', () => {
    expect(buildSearchFilters(['name', 'customer_name'], '  ')).toEqual([]);
    expect(buildSearchFilters(['name'], '50%_off')).toEqual([['name', 'like', '%50\\%\\_off%']]);
  });
});

describe('formatting', () => {
  it('formats numbers with western and Indian grouping', () => {
    expect(formatNumber(1234567.891, 2)).toBe('1,234,567.89');
    expect(formatNumber(1234567.891, 2, { number_format: '#,##,###.##' })).toBe('12,34,567.89');
    expect(formatNumber(-1500, 0, { number_format: '#.###,##' })).toBe('-1.500');
  });
  it('formats currency and compact values', () => {
    expect(formatCurrency(2500, 'INR')).toBe('₹2,500.00');
    expect(formatCurrency(-5, 'USD')).toBe('-$5.00');
    expect(formatCompact(1_250_000)).toBe('1.3M');
    expect(formatCompact(1_250_000, { number_format: '#,##,###.##' })).toBe('12.5L');
    expect(formatCompact(42)).toBe('42');
  });
  it('formats ERPNext dates per site format and avoids UTC shifts', () => {
    expect(formatDate('2026-11-05', { date_format: 'dd-mm-yyyy' })).toBe('05-11-2026');
    expect(formatDate('2026-11-05', { date_format: 'mm/dd/yyyy' })).toBe('11/05/2026');
    expect(toISODate(new Date(2026, 0, 31, 23, 59))).toBe('2026-01-31');
  });
});

describe('sales order helpers', () => {
  it('parses quantities', () => {
    expect(parseQty('2')).toBe(2);
    expect(parseQty('2,5')).toBe(2.5);
    expect(parseQty('')).toBeNaN();
    expect(parseQty('abc')).toBeNaN();
  });
  it('derives display status from docstatus', () => {
    expect(salesOrderStatus({ docstatus: 0, status: 'Draft' })).toBe('Draft');
    expect(salesOrderStatus({ docstatus: 2, status: 'Cancelled' })).toBe('Cancelled');
    expect(salesOrderStatus({ docstatus: 1, status: 'To Deliver and Bill' })).toBe(
      'To Deliver and Bill',
    );
  });
});

describe('version gate', () => {
  it.each([
    ['1.0.0', null, true],
    ['1.0.0', '1.0.0', true],
    ['1.2.0', '1.10.0', false],
    ['2.0', '1.9.9', true],
    ['1.0.0', '1.0.1', false],
  ])('%s >= %s → %s', (cur, min, ok) => {
    expect(isVersionAtLeast(cur, min)).toBe(ok);
  });
});

describe('theme accessibility', () => {
  it('text tokens meet WCAG AA (4.5:1) on background and surface', () => {
    for (const p of [lightPalette, darkPalette]) {
      for (const bg of [p.background, p.surface]) {
        expect(contrastRatio(p.text, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(p.textMuted, bg)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('picks a readable foreground for any brand colour', () => {
    for (const brand of ['#1F5FBF', '#FFD400', '#000000', '#FFFFFF', 'bad']) {
      const p = buildPalette('light', brand);
      expect(contrastRatio(p.primary, p.onPrimary)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('dashboard helpers', () => {
  it('formats compact currency with symbol and Indian units', () => {
    expect(formatCurrencyCompact(250000, 'INR', { number_format: '#,##,###.##' })).toBe('₹2.5L');
    expect(formatCurrencyCompact(-1500, 'INR', { number_format: '#,##,###.##' })).toBe('-₹1.5K');
    expect(formatCurrencyCompact(980, null)).toBe('980');
  });

  it('builds avatar initials', () => {
    expect(initials('Mobile Sales User')).toBe('MU');
    expect(initials('administrator')).toBe('A');
    expect(initials('  ')).toBe('?');
    expect(initials(undefined)).toBe('?');
  });
});

describe('location helpers', () => {
  it('builds an OpenStreetMap embed URL around the point', () => {
    const url = osmEmbedUrl(23.0225, 72.5714, 20);
    expect(url.startsWith('https://www.openstreetmap.org/export/embed.html?bbox=')).toBe(true);
    expect(url).toContain('marker=23.022500%2C72.571400');
    const bbox = decodeURIComponent(/bbox=([^&]+)/.exec(url)![1]!)
      .split(',')
      .map(Number);
    expect(bbox[0]!).toBeLessThan(72.5714);
    expect(bbox[2]!).toBeGreaterThan(72.5714);
    expect(bbox[1]!).toBeLessThan(23.0225);
    expect(bbox[3]!).toBeGreaterThan(23.0225);
  });

  it('formats reverse-geocoded addresses without blanks or duplicates', () => {
    expect(
      formatAddress({
        streetNumber: '12',
        street: 'CG Road',
        district: 'Navrangpura',
        city: 'Ahmedabad',
        region: 'Gujarat',
        postalCode: '380009',
        country: 'India',
      }),
    ).toEqual(['12 CG Road', 'Navrangpura, Ahmedabad', 'Gujarat 380009', 'India']);
    expect(formatAddress({ name: 'Ahmedabad', city: 'Ahmedabad', country: 'India' })).toEqual([
      'Ahmedabad',
      'India',
    ]);
    expect(formatAddress(undefined)).toEqual([]);
  });
});
