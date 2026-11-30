import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { getDoc, submitDoc, updateDoc, type DocBase } from '@/api/frappe';
import { EmptyView, ErrorView, SkeletonList, useIsOnline } from '@/components/data/StateViews';
import { Button } from '@/components/ui/Button';
import { Divider } from '@/components/ui/Layout';
import { Screen } from '@/components/ui/Screen';
import { Text } from '@/components/ui/Text';
import { toast } from '@/components/ui/Toast';
import { confirmAsync, notify } from '@/lib/dialogs';
import { formatCurrency, formatDate } from '@/lib/format';
import { useFormatPrefs, useOrigin } from '@/lib/hooks';
import { useErrorMessage } from '@/lib/useErrorMessage';
import { sales360Api, type Approvals } from '@/modules/sales360';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';

type Section = Exclude<keyof Approvals, 'count'>;
type Decision = 'approve' | 'reject' | 'submit';

const DOCTYPE: Record<Section, string> = {
  sales_orders: 'Sales Order',
  leave_applications: 'Leave Application',
  expense_claims: 'Expense Claim',
  attendance_requests: 'Attendance Request',
};

/**
 * Standard document APIs only: set the approval field ERPNext/HRMS expects, then submit.
 * Each step is an explicit POST/PUT (never retried automatically).
 */
async function decide(section: Section, name: string, decision: Decision) {
  const doctype = DOCTYPE[section];
  let doc = await getDoc<DocBase>(doctype, name);
  if (section === 'leave_applications') {
    doc = await updateDoc(doctype, name, {
      status: decision === 'reject' ? 'Rejected' : 'Approved',
      modified: doc.modified,
    });
  } else if (section === 'expense_claims') {
    doc = await updateDoc(doctype, name, {
      approval_status: decision === 'reject' ? 'Rejected' : 'Approved',
      modified: doc.modified,
    });
  }
  return submitDoc(doc);
}

export default function ApprovalsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { colors, spacing, radius } = useTheme();
  const prefs = useFormatPrefs();
  const origin = useOrigin();
  const online = useIsOnline();
  const errorMessage = useErrorMessage();
  const company = useSession((s) => s.company);

  const q = useQuery({
    queryKey: ['sales360', 'approvals', origin, company],
    queryFn: ({ signal }) => sales360Api.approvals(company, signal),
  });
  const act = useMutation({
    mutationFn: ({
      section,
      name,
      decision,
    }: {
      section: Section;
      name: string;
      decision: Decision;
    }) => decide(section, name, decision),
    onSuccess: async (_doc, { name, decision }) => {
      toast(
        t(
          decision === 'reject'
            ? 'manager.rejected'
            : decision === 'submit'
              ? 'manager.submitted'
              : 'manager.approved',
          { name },
        ),
      );
      await qc.invalidateQueries({ queryKey: ['sales360'] });
      await qc.invalidateQueries({ queryKey: ['list'] });
      await qc.invalidateQueries({ queryKey: ['hr'] });
    },
    onError: (e) => notify(t('errors.title'), errorMessage(e)),
  });

  const run = async (section: Section, name: string, decision: Decision) => {
    if (act.isPending) return;
    if (decision === 'reject') {
      const ok = await confirmAsync({
        title: t('manager.reject'),
        message: t('manager.confirmReject', { name }),
        okText: t('manager.reject'),
        cancelText: t('common.cancel'),
        destructive: true,
      });
      if (!ok) return;
    }
    act.mutate({ section, name, decision });
  };

  if (q.isPending) return <SkeletonList />;
  if (q.isError) return <ErrorView error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (!d.count) return <EmptyView title={t('manager.empty')} icon="task-alt" />;
  const busy = (name: string) => act.isPending && act.variables?.name === name;

  const card = (
    key: string,
    title: string,
    lines: string[],
    actions: React.ReactNode,
    onOpen?: () => void,
  ) => (
    <View
      key={key}
      style={[
        styles.card,
        { backgroundColor: colors.surfaceAlt, borderRadius: radius.lg, padding: spacing.lg },
      ]}>
      <Text variant="bodyStrong" onPress={onOpen} accessibilityRole={onOpen ? 'link' : undefined}>
        {title}
      </Text>
      {lines.filter(Boolean).map((l, i) => (
        <Text key={i} variant="caption" tone="textMuted">
          {l}
        </Text>
      ))}
      <View style={styles.actions}>{actions}</View>
    </View>
  );
  const approveReject = (section: Section, name: string) => (
    <>
      <Button
        title={t('manager.approve')}
        icon="check"
        loading={busy(name)}
        disabled={!online || act.isPending}
        onPress={() => void run(section, name, 'approve')}
        style={{ flex: 1 }}
      />
      <Button
        title={t('manager.reject')}
        variant="secondary"
        disabled={!online || act.isPending}
        onPress={() => void run(section, name, 'reject')}
        style={{ flex: 1 }}
      />
    </>
  );
  const sections: { key: Section; items: React.ReactNode[] }[] = [
    {
      key: 'leave_applications',
      items: d.leave_applications.map((l) =>
        card(
          l.name,
          `${l.employee_name} · ${l.leave_type}`,
          [
            `${formatDate(l.from_date, prefs)}${l.to_date !== l.from_date ? ` – ${formatDate(l.to_date, prefs)}` : ''} · ${t('hr.leave.days', { count: l.total_leave_days })}`,
            l.description ?? '',
          ],
          approveReject('leave_applications', l.name),
        ),
      ),
    },
    {
      key: 'expense_claims',
      items: d.expense_claims.map((c) =>
        card(
          c.name,
          `${c.employee_name} · ${formatCurrency(c.total_claimed_amount, c.currency ?? null, prefs)}`,
          [`${c.name} · ${formatDate(c.posting_date, prefs)}`],
          approveReject('expense_claims', c.name),
        ),
      ),
    },
    {
      key: 'attendance_requests',
      items: d.attendance_requests.map((a) =>
        card(
          a.name,
          `${a.employee_name} · ${a.reason}`,
          [
            `${formatDate(a.from_date, prefs)}${a.to_date !== a.from_date ? ` – ${formatDate(a.to_date, prefs)}` : ''}`,
            a.explanation ?? '',
          ],
          <Button
            title={t('manager.approve')}
            icon="check"
            loading={busy(a.name)}
            disabled={!online || act.isPending}
            onPress={() => void run('attendance_requests', a.name, 'submit')}
            style={{ flex: 1 }}
          />,
        ),
      ),
    },
    {
      key: 'sales_orders',
      items: d.sales_orders.map((so) =>
        card(
          so.name,
          `${so.customer_name ?? so.customer} · ${formatCurrency(so.grand_total, so.currency, prefs)}`,
          [
            `${so.name} · ${formatDate(so.transaction_date, prefs)} · ${t('manager.by', { name: so.owner })}`,
          ],
          <>
            <Button
              title={t('manager.submit')}
              icon="check"
              loading={busy(so.name)}
              disabled={!online || act.isPending}
              onPress={() => void run('sales_orders', so.name, 'submit')}
              style={{ flex: 1 }}
            />
            <Button
              title={t('orderPlaced.viewOrder')}
              variant="secondary"
              onPress={() =>
                router.push({ pathname: '/sales-order/[name]', params: { name: so.name } })
              }
              style={{ flex: 1 }}
            />
          </>,
        ),
      ),
    },
  ];

  return (
    <Screen
      edges={['bottom']}
      refreshing={q.isRefetching}
      onRefresh={() => void q.refetch()}
      contentStyle={{ gap: spacing.section }}>
      {sections
        .filter((s) => s.items.length)
        .map((s, i) => (
          <View key={s.key} style={{ gap: spacing.md }}>
            {i > 0 ? <Divider /> : null}
            <Text variant="heading" accessibilityRole="header">
              {t(`manager.sections.${s.key}`)} ({s.items.length})
            </Text>
            {s.items}
          </View>
        ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 4 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 8 },
});
