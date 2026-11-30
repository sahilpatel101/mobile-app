import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LinkSearchModal } from '@/components/forms/Fields';

/**
 * Customer from route params, or a picker when the flow was started without one
 * (FAB / Home quick action). Closing the picker without a choice leaves the screen.
 */
export function useCustomerParam() {
  const params = useLocalSearchParams<{ customer?: string; customer_name?: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const [picked, setPicked] = useState<{ value: string; label: string } | null>(null);
  const customer = picked?.value ?? params.customer ?? null;
  const customerName = picked?.label ?? params.customer_name ?? params.customer ?? null;

  const picker = customer ? null : (
    <LinkSearchModal
      title={t('customers.pickCustomer')}
      doctype="Customer"
      filters={{ disabled: 0 }}
      onClose={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      onSelect={(opt) => setPicked({ value: opt.value, label: opt.title })}
    />
  );
  return { customer, customerName, picker, change: () => setPicked(null) };
}
