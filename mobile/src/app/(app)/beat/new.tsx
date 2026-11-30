import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { insertIdempotent } from '@/api/frappe';
import { EmptyView, useIsOnline } from '@/components/data/StateViews';
import { DateField, LinkSearchModal } from '@/components/forms/Fields';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Divider, IconButton } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { toast } from '@/components/ui/Toast';
import { notify } from '@/lib/dialogs';
import { toISODate } from '@/lib/format';
import { newRequestId } from '@/lib/id';
import { useErrorMessage } from '@/lib/useErrorMessage';
import type { BeatPlan } from '@/modules/beat';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

export default function BeatNewScreen() {
  const params = useLocalSearchParams<{ date?: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors, spacing } = useTheme();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const employee = useSession((s) => s.context?.employee);
  const requestId = useRef(newRequestId()).current;
  const today = toISODate(new Date());
  const [date, setDate] = useState(params.date && params.date >= today ? params.date : today);
  const [route, setRoute] = useState('');
  const [customers, setCustomers] = useState<{ customer: string; label: string }[]>([]);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');

  const save = useMutation({
    mutationFn: () =>
      insertIdempotent<BeatPlan>('Sales Beat Plan', {
        employee: employee!.name,
        company: employee!.company,
        beat_date: date,
        route: route.trim() || undefined,
        customers: customers.map((c) => ({ customer: c.customer, status: 'Planned' })),
        mobile_request_id: requestId,
      }),
    onSuccess: async (doc) => {
      toast(t('beat.created', { name: doc.name }));
      await qc.invalidateQueries({ queryKey: ['doc'] });
      router.replace({ pathname: '/beat', params: { date: doc.beat_date } });
    },
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });

  if (!employee) return <EmptyView title={t('moreMenu.noEmployee')} icon="badge" />;

  const move = (i: number) =>
    setCustomers((cs) => {
      const n = [...cs];
      [n[i - 1], n[i]] = [n[i]!, n[i - 1]!];
      return n;
    });

  return (
    <Screen edges={['bottom']} keyboard contentStyle={{ gap: spacing.section }}>
      <DateField
        label={t('beat.date')}
        required
        value={date}
        minimumDate={today}
        onChange={setDate}
      />
      <TextField
        label={t('beat.route')}
        value={route}
        onChangeText={setRoute}
        placeholder={t('beat.routePlaceholder')}
        maxLength={140}
      />

      <View style={{ gap: spacing.sm }}>
        <Text variant="heading" accessibilityRole="header">
          {t('beat.customers')} ({customers.length})
        </Text>
        {customers.map((c, i) => (
          <View key={c.customer}>
            {i > 0 ? <Divider inset={52} /> : null}
            <View style={styles.row}>
              <Avatar name={c.label} size={36} />
              <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                {i + 1}. {c.label}
              </Text>
              {i > 0 ? (
                <IconButton
                  icon="arrow-upward"
                  tone="textMuted"
                  label={t('beat.moveUp', { name: c.label })}
                  onPress={() => move(i)}
                />
              ) : null}
              <IconButton
                icon="close"
                tone="danger"
                label={t('beat.removeCustomer', { name: c.label })}
                onPress={() => setCustomers((cs) => cs.filter((x) => x.customer !== c.customer))}
              />
            </View>
          </View>
        ))}
        <Pressable
          onPress={() => setPicking(true)}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.add,
            { backgroundColor: pressed ? colors.surfaceStrong : colors.surfaceAlt },
          ]}>
          <Text tone="primary" variant="bodyStrong">
            + {t('beat.addCustomer')}
          </Text>
        </Pressable>
        {error ? (
          <Text variant="caption" tone="danger">
            {error}
          </Text>
        ) : null}
      </View>

      <Button
        title={t('beat.save')}
        icon="save"
        size="lg"
        fullWidth
        loading={save.isPending}
        disabled={!online || save.isSuccess}
        onPress={() => {
          if (!customers.length) return setError(t('beat.noCustomers'));
          setError('');
          if (!save.isPending) save.mutate();
        }}
      />

      {picking ? (
        <LinkSearchModal
          title={t('beat.addCustomer')}
          doctype="Customer"
          filters={{ disabled: 0 }}
          onClose={() => setPicking(false)}
          onSelect={(opt) => {
            setPicking(false);
            setCustomers((cs) =>
              cs.some((x) => x.customer === opt.value)
                ? cs
                : [...cs, { customer: opt.value, label: opt.title }],
            );
            setError('');
          }}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 },
  add: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
