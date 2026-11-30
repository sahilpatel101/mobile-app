import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Share, StyleSheet, View } from 'react-native';

import { getDoc, type DocBase } from '@/api/frappe';
import { ErrorView, SkeletonList } from '@/components/data/StateViews';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Divider, Field } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { formatCurrency, formatDate } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { useTheme } from '@/theme/ThemeProvider';

interface PaymentEntry extends DocBase {
  party: string;
  party_name?: string;
  company: string;
  posting_date: string;
  paid_amount: number;
  paid_from_account_currency?: string;
  mode_of_payment?: string;
  reference_no?: string;
  reference_date?: string;
  docstatus: 0 | 1 | 2;
  references: { reference_doctype: string; reference_name: string; allocated_amount: number }[];
}

export default function ReceiptScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();

  const doc = useQuery({
    queryKey: ['doc', origin, 'Payment Entry', name],
    queryFn: ({ signal }) => getDoc<PaymentEntry>('Payment Entry', name, signal),
  });

  if (doc.isPending) return <SkeletonList />;
  if (doc.isError) return <ErrorView error={doc.error} onRetry={() => void doc.refetch()} />;
  const pe = doc.data;
  const cur = pe.paid_from_account_currency ?? null;
  const amount = formatCurrency(pe.paid_amount, cur, prefs);

  const share = () =>
    void Share.share({
      message: t('receipt.shareText', {
        name: pe.name,
        party: pe.party_name ?? pe.party,
        amount,
        mode: pe.mode_of_payment ?? '—',
        date: formatDate(pe.posting_date, prefs),
        reference: pe.reference_no ? `\n${t('receipt.reference')}: ${pe.reference_no}` : '',
        company: pe.company,
      }),
    });

  return (
    <Screen edges={['bottom']} contentStyle={{ gap: spacing.section }}>
      <Stack.Screen options={{ title: t('receipt.title') }} />
      <View style={{ alignItems: 'center', gap: spacing.sm, paddingTop: spacing.md }}>
        <View style={[styles.icon, { backgroundColor: colors.surfaceAlt }]}>
          <Icon
            name="receipt"
            size={36}
            color={pe.docstatus === 1 ? colors.success : colors.primaryFg}
          />
        </View>
        <Text variant="hero">{amount}</Text>
        <Text variant="mono" selectable>
          {pe.name}
        </Text>
        <Text variant="caption" tone={pe.docstatus === 1 ? 'success' : 'warning'}>
          {pe.docstatus === 1 ? t('receipt.submitted') : t('receipt.draft')}
        </Text>
      </View>

      <View
        style={{
          backgroundColor: colors.surfaceAlt,
          borderRadius: radius.lg,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.sm,
        }}>
        <Field label={t('receipt.party')} value={pe.party_name ?? pe.party} />
        <Field label={t('receipt.mode')} value={pe.mode_of_payment} />
        <Field label={t('receipt.reference')} value={pe.reference_no} />
        <Field label={t('receipt.date')} value={formatDate(pe.posting_date, prefs)} />
      </View>

      {pe.references.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="heading">{t('receipt.against')}</Text>
          {pe.references.map((r, i) => (
            <View key={`${r.reference_name}-${i}`}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.ref}>
                <Text variant="mono" style={{ flex: 1 }}>
                  {r.reference_name}
                </Text>
                <Text variant="bodyStrong">{formatCurrency(r.allocated_amount, cur, prefs)}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ gap: spacing.md }}>
        <Button
          title={t('receipt.shareWhatsApp')}
          icon="share"
          size="lg"
          fullWidth
          onPress={share}
        />
        <Button
          title={t('receipt.done')}
          variant="ghost"
          fullWidth
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  icon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  ref: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
});
