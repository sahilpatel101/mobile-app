import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { getDoc, getList, updateDoc } from '@/api/frappe';
import { EmptyView, ErrorView, SkeletonList, useIsOnline } from '@/components/data/StateViews';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, type Tone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Screen } from '@/components/ui/Screen';
import { Sheet } from '@/components/ui/Sheet';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { toast } from '@/components/ui/Toast';
import { notify } from '@/lib/dialogs';
import { toISODate } from '@/lib/format';
import { useOrigin } from '@/lib/hooks';
import { getCurrentLocation } from '@/lib/location';
import { useErrorMessage } from '@/lib/useErrorMessage';
import {
  beatRowsPayload,
  dayStrip,
  type BeatCustomer,
  type BeatPlan,
  type BeatStatus,
} from '@/modules/beat';
import { ratio } from '@/modules/sales360';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

const TONE: Record<BeatStatus, Tone> = {
  Planned: 'neutral',
  Visited: 'success',
  Skipped: 'warning',
};

export default function BeatScreen() {
  const params = useLocalSearchParams<{ date?: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors, spacing, radius } = useTheme();
  const origin = useOrigin();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const employee = useSession((s) => s.context?.employee);
  const today = toISODate(new Date());
  const [date, setDate] = useState(params.date ?? today);
  const [notesFor, setNotesFor] = useState<BeatCustomer | null>(null);
  const [notes, setNotes] = useState('');

  const plan = useQuery({
    queryKey: ['doc', origin, 'Sales Beat Plan', employee?.name, date],
    queryFn: async ({ signal }) => {
      const page = await getList<{ name: string }>('Sales Beat Plan', {
        fields: ['name'],
        filters: [
          ['employee', '=', employee!.name],
          ['beat_date', '=', date],
        ],
        limit: 1,
        signal,
      });
      const first = page.data[0];
      return first ? getDoc<BeatPlan>('Sales Beat Plan', first.name, signal) : null;
    },
    enabled: !!employee,
  });

  const update = useMutation({
    mutationFn: async ({ row, patch }: { row: BeatCustomer; patch: Partial<BeatCustomer> }) => {
      const p = plan.data!;
      let extra: Partial<BeatCustomer> = {};
      if (patch.status === 'Visited') {
        const loc = await getCurrentLocation().catch(() => null);
        if (loc) extra = { latitude: loc.latitude, longitude: loc.longitude };
      }
      const rows = p.customers.map((r) => (r.name === row.name ? { ...r, ...patch, ...extra } : r));
      // Standard document update; `modified` makes ERPNext reject a stale write instead of overwriting.
      return updateDoc<BeatPlan>('Sales Beat Plan', p.name, {
        customers: beatRowsPayload(rows),
        modified: p.modified,
      });
    },
    onSuccess: (doc, { row, patch }) => {
      qc.setQueryData(['doc', origin, 'Sales Beat Plan', employee?.name, date], doc);
      if (patch.status)
        toast(
          t('beat.marked', {
            customer: row.customer_name ?? row.customer,
            status: t(`beat.status.${patch.status}`),
          }),
        );
      setNotesFor(null);
    },
    onError: (e) => {
      notify(t('errors.title'), errorMessage(e));
      void plan.refetch();
    },
  });

  if (!employee) return <EmptyView title={t('moreMenu.noEmployee')} icon="badge" />;
  const label = (d: string, opts: Intl.DateTimeFormatOptions) => {
    const [y, m, day] = d.split('-').map(Number) as [number, number, number];
    try {
      return new Date(y, m - 1, day).toLocaleDateString(i18n.language, opts);
    } catch {
      return d.slice(8);
    }
  };
  const p = plan.data;
  const busy = update.isPending;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Screen
        edges={['bottom']}
        refreshing={plan.isRefetching}
        onRefresh={() => void plan.refetch()}
        contentStyle={{ gap: spacing.section }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.sm }}>
          {dayStrip(new Date()).map((d) => {
            const sel = d === date;
            return (
              <Pressable
                key={d}
                onPress={() => setDate(d)}
                accessibilityRole="button"
                accessibilityState={{ selected: sel }}
                accessibilityLabel={label(d, { dateStyle: 'full' })}
                style={[
                  styles.day,
                  {
                    borderRadius: radius.lg,
                    backgroundColor: sel ? colors.primary : colors.surfaceAlt,
                  },
                ]}>
                <Text variant="caption" tone={sel ? 'onPrimary' : 'textMuted'}>
                  {d === today ? t('beat.today') : label(d, { weekday: 'short' })}
                </Text>
                <Text variant="heading" tone={sel ? 'onPrimary' : 'text'}>
                  {d.slice(8)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {plan.isPending ? (
          <SkeletonList rows={4} />
        ) : plan.isError ? (
          <ErrorView error={plan.error} onRetry={() => void plan.refetch()} />
        ) : !p ? (
          <EmptyView
            title={t('beat.none')}
            icon="route"
            action={
              <Button
                title={t('beat.plan')}
                icon="add-location-alt"
                onPress={() => router.push({ pathname: '/beat/new', params: { date } })}
              />
            }
          />
        ) : (
          <>
            <View style={{ gap: 8 }}>
              <View style={styles.between}>
                <Text variant="heading" style={{ flex: 1 }} numberOfLines={1}>
                  {p.route || p.name}
                </Text>
                <Text variant="caption" tone="textMuted">
                  {t('beat.progress', { visited: p.visited_count, planned: p.planned_count })}
                </Text>
              </View>
              <ProgressBar value={ratio(p.visited_count, p.planned_count)} color={colors.success} />
            </View>

            {/* Timeline of stops */}
            <View>
              {p.customers.map((r, i) => {
                const last = i === p.customers.length - 1;
                return (
                  <View key={r.name ?? r.customer} style={styles.stop}>
                    <View style={styles.rail}>
                      <View
                        style={[
                          styles.node,
                          {
                            backgroundColor:
                              r.status === 'Visited'
                                ? colors.success
                                : r.status === 'Skipped'
                                  ? colors.warning
                                  : colors.surfaceStrong,
                          },
                        ]}>
                        <Text
                          variant="caption"
                          style={{
                            color: r.status === 'Planned' ? colors.text : '#FFFFFF',
                            fontWeight: '700',
                          }}>
                          {i + 1}
                        </Text>
                      </View>
                      {!last ? (
                        <View style={[styles.line, { backgroundColor: colors.border }]} />
                      ) : null}
                    </View>
                    <View
                      style={[
                        styles.card,
                        { borderColor: colors.border, borderRadius: radius.lg },
                      ]}>
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: '/customer/[name]',
                            params: { name: r.customer },
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`${r.customer_name ?? r.customer}, ${t(`beat.status.${r.status}`)}. ${t('beat.open360')}`}
                        style={styles.cardHead}>
                        <Avatar name={r.customer_name ?? r.customer} size={36} />
                        <View style={{ flex: 1 }}>
                          <Text variant="bodyStrong" numberOfLines={1}>
                            {r.customer_name ?? r.customer}
                          </Text>
                          <Badge
                            label={
                              r.status === 'Visited' && r.visit_time
                                ? t('beat.checkedIn', { time: r.visit_time.slice(11, 16) })
                                : t(`beat.status.${r.status}`)
                            }
                            tone={TONE[r.status]}
                          />
                        </View>
                        <Icon name="chevron-right" tone="textMuted" size={20} />
                      </Pressable>
                      {r.notes ? (
                        <Text variant="caption" tone="textMuted" numberOfLines={2}>
                          {r.notes}
                        </Text>
                      ) : null}
                      <View style={styles.actions}>
                        {r.status === 'Planned' ? (
                          <>
                            <Button
                              title={t('beat.checkIn')}
                              icon="where-to-vote"
                              disabled={!online || busy}
                              onPress={() =>
                                update.mutate({ row: r, patch: { status: 'Visited' } })
                              }
                              style={{ flex: 1 }}
                            />
                            <Button
                              title={t('beat.skip')}
                              variant="secondary"
                              disabled={!online || busy}
                              onPress={() =>
                                update.mutate({ row: r, patch: { status: 'Skipped' } })
                              }
                            />
                          </>
                        ) : (
                          <View style={{ flex: 1, gap: 4 }}>
                            <View style={styles.actions}>
                              <Button
                                title={t('beat.order')}
                                icon="add-shopping-cart"
                                variant="secondary"
                                onPress={() =>
                                  router.push({
                                    pathname: '/order/catalogue',
                                    params: {
                                      customer: r.customer,
                                      customer_name: r.customer_name ?? r.customer,
                                    },
                                  })
                                }
                                style={{ flex: 1, paddingHorizontal: 8 }}
                              />
                              <Button
                                title={t('beat.visitNotes')}
                                icon="edit-note"
                                variant="secondary"
                                onPress={() => {
                                  setNotes(r.notes ?? '');
                                  setNotesFor(r);
                                }}
                                style={{ flex: 1, paddingHorizontal: 8 }}
                              />
                            </View>
                            <Button
                              title={t('beat.undo')}
                              variant="ghost"
                              disabled={!online || busy}
                              onPress={() =>
                                update.mutate({ row: r, patch: { status: 'Planned' } })
                              }
                              style={{ alignSelf: 'flex-end', minHeight: 44 }}
                            />
                          </View>
                        )}
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        )}
      </Screen>

      <Sheet visible={!!notesFor} onClose={() => setNotesFor(null)} title={t('beat.visitNotes')}>
        <Text tone="textMuted">{notesFor?.customer_name ?? notesFor?.customer}</Text>
        <TextField
          value={notes}
          onChangeText={setNotes}
          multiline
          maxLength={1000}
          style={{ minHeight: 120, textAlignVertical: 'top' }}
          accessibilityLabel={t('beat.visitNotes')}
        />
        <Button
          title={t('beat.saveNotes')}
          size="lg"
          fullWidth
          loading={busy}
          disabled={!online}
          onPress={() =>
            notesFor && update.mutate({ row: notesFor, patch: { notes: notes.trim() || null } })
          }
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  day: { width: 56, height: 64, alignItems: 'center', justifyContent: 'center', gap: 2 },
  between: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stop: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center', width: 28 },
  node: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  line: { width: 2, flex: 1, marginVertical: 2 },
  card: { flex: 1, borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 10, marginBottom: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});
