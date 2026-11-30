import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { z } from 'zod';

import { insertIdempotent, type DocBase } from '@/api/frappe';
import { useIsOnline } from '@/components/data/StateViews';
import { coerceFieldValue, DynamicField } from '@/components/forms/DynamicField';
import { LinkField, SelectField } from '@/components/forms/Fields';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { newRequestId } from '@/lib/id';
import { notify } from '@/lib/dialogs';
import { useErrorMessage } from '@/lib/useErrorMessage';
import { extraMandatoryFields, useDocMeta } from '@/modules/meta';
import { useCan, useSession } from '@/stores/session';

const CUSTOMER_TYPES = ['Company', 'Individual', 'Partnership'] as const;
const HANDLED = [
  'customer_name',
  'customer_type',
  'customer_group',
  'territory',
  'naming_series',
] as const;

export default function NewCustomerScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const canCreate = useCan('Customer', 'create');
  const defaults = useSession((s) => s.context?.defaults);
  const meta = useDocMeta('Customer');
  const extra = useMemo(() => extraMandatoryFields(meta.data, HANDLED), [meta.data]);

  // One idempotency key per form instance: a retry after a timeout re-uses it.
  const requestId = useRef(newRequestId()).current;
  const [extraValues, setExtraValues] = useState<Record<string, string>>({});
  const [extraErrors, setExtraErrors] = useState<Record<string, string>>({});

  const schema = useMemo(
    () =>
      z.object({
        customer_name: z
          .string()
          .trim()
          .min(1, t('common.required', { field: t('customers.fields.customer_name') }))
          .max(140),
        customer_type: z.enum(CUSTOMER_TYPES),
        customer_group: z.string().nullable(),
        territory: z.string().nullable(),
        mobile_no: z
          .string()
          .trim()
          .refine((v) => !v || /^\+?[0-9\s\-()]{6,20}$/.test(v), t('customers.invalidMobile')),
        email_id: z
          .string()
          .trim()
          .refine((v) => !v || z.email().safeParse(v).success, t('customers.invalidEmail')),
      }),
    [t],
  );
  type FormValues = z.infer<typeof schema>;

  const { control, handleSubmit, formState } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      customer_name: '',
      customer_type: 'Company',
      customer_group: defaults?.customer_group ?? null,
      territory: defaults?.territory ?? null,
      mobile_no: '',
      email_id: '',
    },
  });

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const doc: Record<string, unknown> & { mobile_request_id: string } = {
        customer_name: values.customer_name.trim(),
        customer_type: values.customer_type,
        mobile_request_id: requestId,
      };
      if (values.customer_group) doc.customer_group = values.customer_group;
      if (values.territory) doc.territory = values.territory;
      if (values.mobile_no) doc.mobile_no = values.mobile_no.trim();
      if (values.email_id) doc.email_id = values.email_id.trim();
      for (const f of extra) doc[f.fieldname] = coerceFieldValue(f, extraValues[f.fieldname] ?? '');
      return insertIdempotent<DocBase & { customer_name: string }>('Customer', doc);
    },
    onSuccess: async (doc) => {
      await qc.invalidateQueries({ queryKey: ['list'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
      router.replace({ pathname: '/customer/[name]', params: { name: doc.name } });
    },
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });

  const onSubmit = handleSubmit((values) => {
    const missing: Record<string, string> = {};
    for (const f of extra) {
      if (!extraValues[f.fieldname]?.trim())
        missing[f.fieldname] = t('common.required', { field: f.label ?? f.fieldname });
    }
    setExtraErrors(missing);
    if (Object.keys(missing).length) return;
    if (!mutation.isPending) mutation.mutate(values);
  });

  if (!canCreate) {
    return (
      <Screen edges={['bottom']}>
        <Text tone="textMuted">{t('common.notPermitted')}</Text>
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']} keyboard>
      <Controller
        control={control}
        name="customer_name"
        render={({ field, fieldState }) => (
          <TextField
            testID="customer-name"
            label={t('customers.fields.customer_name')}
            required
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            autoCapitalize="words"
            maxLength={140}
          />
        )}
      />
      <Controller
        control={control}
        name="customer_type"
        render={({ field }) => (
          <SelectField
            label={t('customers.fields.customer_type')}
            required
            options={CUSTOMER_TYPES}
            value={field.value}
            onChange={field.onChange}
            getLabel={(v) => t(`customers.types.${v}`)}
          />
        )}
      />
      <Controller
        control={control}
        name="customer_group"
        render={({ field }) => (
          <LinkField
            label={t('customers.fields.customer_group')}
            doctype="Customer Group"
            filters={{ is_group: 0 }}
            value={field.value}
            onChange={field.onChange}
          />
        )}
      />
      <Controller
        control={control}
        name="territory"
        render={({ field }) => (
          <LinkField
            label={t('customers.fields.territory')}
            doctype="Territory"
            filters={{ is_group: 0 }}
            value={field.value}
            onChange={field.onChange}
          />
        )}
      />
      <Controller
        control={control}
        name="mobile_no"
        render={({ field, fieldState }) => (
          <TextField
            label={t('customers.fields.mobile_no')}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            error={fieldState.error?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="email_id"
        render={({ field, fieldState }) => (
          <TextField
            label={t('customers.fields.email_id')}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            keyboardType="email-address"
            autoCapitalize="none"
            textContentType="emailAddress"
            error={fieldState.error?.message}
          />
        )}
      />
      {extra.map((f) => (
        <DynamicField
          key={f.fieldname}
          field={f}
          value={extraValues[f.fieldname] ?? ''}
          onChange={(v) => setExtraValues((s) => ({ ...s, [f.fieldname]: v }))}
          error={extraErrors[f.fieldname]}
        />
      ))}

      {!online ? (
        <Text variant="caption" tone="warning">
          {t('common.offlineAction')}
        </Text>
      ) : null}
      <Button
        testID="customer-save"
        title={t('common.save')}
        icon="check"
        onPress={() => void onSubmit()}
        loading={mutation.isPending || formState.isSubmitting}
        disabled={!online || mutation.isSuccess}
        fullWidth
      />
    </Screen>
  );
}
