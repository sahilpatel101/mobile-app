import type { Filter } from '@/api/frappe';
import type { ModuleDescriptor } from './registry';

export function buildListFilters(
  m: Pick<ModuleDescriptor, 'baseFilters' | 'quickFilters' | 'companyScoped'>,
  opts: { quickFilter?: string | null; company?: string | null; extra?: Filter[] },
): Filter[] {
  const filters: Filter[] = [...(m.baseFilters ?? []), ...(opts.extra ?? [])];
  const qf = m.quickFilters?.find((q) => q.key === opts.quickFilter);
  if (qf) filters.push(...qf.filters);
  if (m.companyScoped && opts.company) filters.push(['company', '=', opts.company]);
  return filters;
}

export function buildSearchFilters(searchFields: string[], search: string): Filter[] {
  const q = search.trim();
  if (!q) return [];
  // Escape LIKE wildcards typed by the user.
  const safe = q.replace(/[%_\\]/g, (c) => `\\${c}`);
  return searchFields.map((f) => [f, 'like', `%${safe}%`] as Filter);
}
