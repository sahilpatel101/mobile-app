import { getConnection } from './client';
import { AppError } from './errors';
import { plainText } from '@/lib/text';

/**
 * Typed wrapper over standard Frappe v16 APIs. The ONLY place feature code calls the server.
 * See API_MAPPING.md for the endpoint behind each function.
 */

export type FilterOp =
  '=' | '!=' | '>' | '<' | '>=' | '<=' | 'like' | 'not like' | 'in' | 'not in' | 'between' | 'is';
export type FilterValue = string | number | boolean | null | (string | number)[];
/** [field, op, value] or [doctype, field, op, value] for child-table filters. */
export type Filter = [string, FilterOp, FilterValue] | [string, string, FilterOp, FilterValue];

export interface ListParams {
  fields: string[];
  filters?: Filter[];
  orFilters?: Filter[];
  orderBy?: string;
  start?: number;
  limit?: number;
  signal?: AbortSignal;
}

export interface ListPage<T> {
  data: T[];
  hasNextPage: boolean;
  start: number;
}

export interface DocBase {
  name: string;
  doctype?: string;
  docstatus?: 0 | 1 | 2;
  modified?: string;
  owner?: string;
}

const json = (v: unknown) => JSON.stringify(v);
const enc = encodeURIComponent;

/**
 * List documents through frappe.client.get_list (full permission engine incl. User Permissions
 * and permission_query_conditions; supports or_filters). Fetches limit+1 to detect next page.
 */
export async function getList<T>(doctype: string, p: ListParams): Promise<ListPage<T>> {
  const limit = p.limit ?? 20;
  const start = p.start ?? 0;
  const { http } = getConnection();
  const res = await http.get<{ data: T[] }>('/api/v2/method/frappe.client.get_list', {
    params: {
      doctype,
      fields: json(p.fields),
      filters: p.filters?.length ? json(p.filters) : undefined,
      or_filters: p.orFilters?.length ? json(p.orFilters) : undefined,
      order_by: p.orderBy ?? 'modified desc',
      limit_start: start,
      limit_page_length: limit + 1,
    },
    signal: p.signal,
  });
  const rows = res.data.data ?? [];
  return { data: rows.slice(0, limit), hasNextPage: rows.length > limit, start };
}

export async function getCount(doctype: string, filters?: Filter[]): Promise<number> {
  const { http } = getConnection();
  const res = await http.get<{ data: number }>('/api/v2/method/frappe.client.get_count', {
    params: { doctype, filters: filters?.length ? json(filters) : undefined },
  });
  return res.data.data;
}

export async function getDoc<T extends DocBase>(
  doctype: string,
  name: string,
  signal?: AbortSignal,
): Promise<T> {
  const { http } = getConnection();
  const res = await http.get<{ data: T }>(`/api/v2/document/${enc(doctype)}/${enc(name)}`, {
    signal,
  });
  return res.data.data;
}

/** Insert a document (docstatus 0). Callers must pass mobile_request_id for idempotency. */
export async function insertDoc<T extends DocBase>(
  doctype: string,
  doc: Record<string, unknown>,
): Promise<T> {
  const { http } = getConnection();
  const res = await http.post<{ data: T }>(`/api/v2/document/${enc(doctype)}`, doc);
  return res.data.data;
}

/** Update a draft. Pass `modified` from the loaded doc so ERPNext detects concurrent edits. */
export async function updateDoc<T extends DocBase>(
  doctype: string,
  name: string,
  patch: Record<string, unknown>,
): Promise<T> {
  const { http } = getConnection();
  const res = await http.put<{ data: T }>(`/api/v2/document/${enc(doctype)}/${enc(name)}`, patch);
  return res.data.data;
}

/** Call any whitelisted method. GET for reads, POST for writes. */
export async function callMethod<T>(
  method: string,
  args: Record<string, unknown> = {},
  opts: { httpMethod?: 'GET' | 'POST'; signal?: AbortSignal } = {},
): Promise<T> {
  const { http } = getConnection();
  const url = `/api/v2/method/${method}`;
  if ((opts.httpMethod ?? 'POST') === 'GET') {
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(args)) {
      if (v === undefined) continue;
      params[k] = typeof v === 'string' ? v : json(v);
    }
    const res = await http.get<{ data: T }>(url, { params, signal: opts.signal });
    return res.data.data;
  }
  const res = await http.post<{ data: T }>(url, args, { signal: opts.signal });
  return res.data.data;
}

export async function submitDoc<T extends DocBase>(doc: T): Promise<T> {
  return callMethod<T>('frappe.client.submit', { doc });
}

export async function cancelDoc<T extends DocBase>(doctype: string, name: string): Promise<T> {
  return callMethod<T>('frappe.client.cancel', { doctype, name });
}

export interface WorkflowTransition {
  action: string;
  next_state: string;
  allowed: string;
  allow_self_approval?: 0 | 1;
}

export async function getWorkflowTransitions(doc: DocBase): Promise<WorkflowTransition[]> {
  return callMethod<WorkflowTransition[]>('frappe.model.workflow.get_transitions', { doc });
}

export async function applyWorkflow<T extends DocBase>(doc: T, action: string): Promise<T> {
  return callMethod<T>('frappe.model.workflow.apply_workflow', { doc, action });
}

export interface LinkOption {
  value: string;
  /** Plain-text details (HTML removed, one line). */
  description?: string;
  label?: string;
  /** Display name: what desk shows first (e.g. customer / item name), never HTML. */
  title: string;
}

/** Link-field search using the DocType's configured search fields and permissions. */
export async function searchLink(
  doctype: string,
  txt: string,
  opts: {
    filters?: Record<string, unknown> | Filter[];
    pageLength?: number;
    signal?: AbortSignal;
  } = {},
): Promise<LinkOption[]> {
  const raw = await callMethod<Omit<LinkOption, 'title'>[]>(
    'frappe.desk.search.search_link',
    {
      doctype,
      txt,
      filters: opts.filters,
      page_length: opts.pageLength ?? 20,
    },
    { httpMethod: 'GET', signal: opts.signal },
  );
  return raw.map(toLinkOption);
}

/**
 * Frappe's search_link description is "<title field>, <search fields…><br>address…" (HTML).
 * Its first part is the human name (customer_name, item_name); the rest becomes plain details.
 */
export function toLinkOption(o: Omit<LinkOption, 'title'>): LinkOption {
  const details = plainText(o.description, { singleLine: true });
  const first = details.split(', ')[0] ?? '';
  const title = first || plainText(o.label) || o.value;
  const rest = details
    .split(', ')
    .slice(first ? 1 : 0)
    .join(', ');
  return { value: o.value, label: o.label, title, description: rest || undefined };
}

/** Find a previously created document by its idempotency key (after a timeout/retry). */
export async function findByRequestId<T extends DocBase>(
  doctype: string,
  requestId: string,
): Promise<T | null> {
  const page = await getList<{ name: string }>(doctype, {
    fields: ['name'],
    filters: [['mobile_request_id', '=', requestId]],
    limit: 1,
  });
  const first = page.data[0];
  return first ? getDoc<T>(doctype, first.name) : null;
}

/**
 * Insert with duplicate-submission protection: if the request timed out or hit a
 * unique-constraint conflict, look the document up by its mobile_request_id.
 */
export async function insertIdempotent<T extends DocBase>(
  doctype: string,
  doc: Record<string, unknown> & { mobile_request_id: string },
): Promise<T> {
  try {
    return await insertDoc<T>(doctype, doc);
  } catch (e) {
    const err = e instanceof AppError ? e : null;
    if (err && (err.kind === 'conflict' || err.kind === 'timeout' || err.kind === 'network')) {
      const existing = await findByRequestId<T>(doctype, doc.mobile_request_id).catch(() => null);
      if (existing) return existing;
    }
    throw e;
  }
}
