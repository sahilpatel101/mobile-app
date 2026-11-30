import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'primary';

/** Status = coloured text only (design spec: no coloured pill backgrounds). */
export function Badge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const { colors } = useTheme();
  const fg = {
    success: colors.success,
    warning: colors.warning,
    danger: colors.danger,
    info: colors.info,
    neutral: colors.textMuted,
    primary: colors.primaryFg,
  }[tone];
  return (
    <Text
      variant="caption"
      style={{ color: fg, fontWeight: '600' }}
      numberOfLines={1}
      accessibilityLabel={label}>
      {label}
    </Text>
  );
}

/** ERPNext list-view indicator colours for Sales Order statuses (selling_controller / sales_order_list.js). */
const STATUS_TONES: Record<string, Tone> = {
  Draft: 'warning',
  'On Hold': 'warning',
  'To Deliver and Bill': 'warning',
  'To Bill': 'warning',
  'To Deliver': 'warning',
  'To Pay': 'warning',
  Completed: 'success',
  Closed: 'success',
  Cancelled: 'danger',
  Overdue: 'danger',
  Unpaid: 'warning',
  Paid: 'success',
  Enabled: 'success',
  Disabled: 'neutral',
};

export function statusTone(status: string | null | undefined): Tone {
  return (status && STATUS_TONES[status]) || 'info';
}
