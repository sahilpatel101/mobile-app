import { useTranslation } from 'react-i18next';

import { fallbackMessageKey, toAppError } from '@/api/errors';

/**
 * User-facing text for any error. Server validation messages are shown as-is
 * (they carry ERPNext's own wording); otherwise a translated fallback is used.
 */
export function useErrorMessage() {
  const { t } = useTranslation();
  return (err: unknown): string => {
    if (!err) return '';
    const e = toAppError(err);
    const serverText = e.messages.join('\n').trim();
    if (
      serverText &&
      (e.kind === 'validation' || e.kind === 'permission' || e.kind === 'conflict')
    ) {
      return serverText;
    }
    if (serverText && e.kind === 'server' && serverText.length < 300) return serverText;
    return t(fallbackMessageKey(e.kind));
  };
}
