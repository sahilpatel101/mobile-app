import { useQuery } from '@tanstack/react-query';

import { getConnection } from '@/api/client';
import { useOrigin } from '@/lib/hooks';
import { STALE } from '@/providers/queryClient';

export interface DocField {
  fieldname: string;
  label?: string;
  fieldtype: string;
  options?: string;
  reqd?: 0 | 1;
  default?: string | null;
  hidden?: 0 | 1;
  read_only?: 0 | 1;
  fetch_from?: string | null;
  depends_on?: string | null;
  mandatory_depends_on?: string | null;
}

export interface DocMeta {
  name: string;
  fields: DocField[];
  is_submittable?: 0 | 1;
}

const INPUT_TYPES = new Set([
  'Data',
  'Int',
  'Float',
  'Currency',
  'Link',
  'Select',
  'Date',
  'Small Text',
  'Text',
  'Phone',
]);

export async function fetchMeta(doctype: string): Promise<DocMeta> {
  const { http } = getConnection();
  const res = await http.get<{ data: DocMeta }>(
    `/api/v2/doctype/${encodeURIComponent(doctype)}/meta`,
  );
  return res.data.data;
}

export function useDocMeta(doctype: string) {
  const origin = useOrigin();
  return useQuery({
    queryKey: ['meta', origin, doctype],
    queryFn: () => fetchMeta(doctype),
    staleTime: STALE.master * 6,
  });
}

/**
 * Mandatory fields the mobile form doesn't cover (site-specific customisations).
 * Only simple, unconditional, user-editable fields are returned; anything else is left
 * to ERPNext validation, whose message is shown to the user as-is.
 */
export function extraMandatoryFields(
  meta: DocMeta | undefined,
  handled: readonly string[],
): DocField[] {
  if (!meta) return [];
  return meta.fields.filter(
    (f) =>
      f.reqd === 1 &&
      !handled.includes(f.fieldname) &&
      !f.hidden &&
      !f.read_only &&
      !f.default &&
      !f.fetch_from &&
      !f.depends_on &&
      !f.mandatory_depends_on &&
      INPUT_TYPES.has(f.fieldtype),
  );
}
