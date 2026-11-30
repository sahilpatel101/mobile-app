import { stripHtml } from '@/api/errors';

/** Matches real HTML tags (`<br>`, `</b>`, `<a href=…>`), not plain text like "a < b". */
const TAG = /<\/?[a-z][a-z0-9]*(\s[^<>]*)?\/?>/i;
const ENTITY = /&(nbsp|amp|lt|gt|quot|#39);/;

export function hasMarkup(s: string): boolean {
  return TAG.test(s) || ENTITY.test(s);
}

/**
 * Server text → plain text. Frappe puts HTML in many strings (search descriptions with `<br>`,
 * addresses, messages). `singleLine` joins lines with ", " and drops empty / repeated parts.
 */
export function plainText(
  input: string | null | undefined,
  opts: { singleLine?: boolean } = {},
): string {
  if (!input) return '';
  const text = stripHtml(input);
  if (!opts.singleLine) return text.replace(/\n{2,}/g, '\n').trim();
  const parts = text
    .split(/\n|,/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.filter((p, i) => parts.indexOf(p) === i).join(', ');
}
