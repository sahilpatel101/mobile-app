import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { searchLink, type Filter, type LinkOption } from '@/api/frappe';
import { EmptyView, ErrorView, SkeletonList } from '@/components/data/StateViews';
import { Button } from '@/components/ui/Button';
import { Divider, IconButton, ListRow } from '@/components/ui/Layout';
import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { formatDate, fromISODate, toISODate } from '@/lib/format';
import { useDebounced, useFormatPrefs, useOrigin } from '@/lib/hooks';
import { useTheme } from '@/theme/ThemeProvider';
import { HIT_SIZE } from '@/theme/tokens';

interface BaseFieldProps {
  label: string;
  required?: boolean;
  error?: string;
  disabled?: boolean;
  testID?: string;
}

/** Read-only-looking pressable used by Link/Select/Date fields. */
function FieldButton({
  label,
  required,
  error,
  disabled,
  display,
  placeholder,
  icon,
  onPress,
  testID,
}: BaseFieldProps & {
  display?: string;
  placeholder?: string;
  icon: 'search' | 'expand-more' | 'calendar-today';
  onPress: () => void;
}) {
  const { colors, radius, spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="label" tone="textMuted">
        {label}
        {required ? <Text tone="danger"> *</Text> : null}
      </Text>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}${display ? `: ${display}` : ''}`}
        accessibilityState={{ disabled }}
        accessibilityHint={error}
        disabled={disabled}
        onPress={onPress}
        style={[
          styles.fieldButton,
          {
            borderColor: error ? colors.danger : colors.border,
            backgroundColor: disabled ? colors.surfaceAlt : colors.surface,
            borderRadius: radius.md,
            paddingHorizontal: spacing.md,
          },
        ]}>
        <Text tone={display ? 'text' : 'textMuted'} style={{ flex: 1 }} numberOfLines={1}>
          {display || placeholder || ''}
        </Text>
        <Icon name={icon} tone="textMuted" size={18} />
      </Pressable>
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

// ---- Link field -------------------------------------------------------------

export interface LinkFieldProps extends BaseFieldProps {
  doctype: string;
  value: string | null;
  onChange: (value: string | null, option?: LinkOption) => void;
  filters?: Record<string, unknown> | Filter[];
  displayValue?: string | null;
}

export function LinkField({
  doctype,
  value,
  onChange,
  filters,
  displayValue,
  ...base
}: LinkFieldProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <FieldButton
        {...base}
        display={displayValue ?? value ?? undefined}
        icon="search"
        onPress={() => setOpen(true)}
      />
      {open ? (
        <LinkSearchModal
          title={base.label}
          doctype={doctype}
          filters={filters}
          onClose={() => setOpen(false)}
          onSelect={(opt) => {
            onChange(opt.value, opt);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

export function LinkSearchModal({
  title,
  doctype,
  filters,
  onClose,
  onSelect,
}: {
  title: string;
  doctype: string;
  filters?: Record<string, unknown> | Filter[];
  onClose: () => void;
  onSelect: (opt: LinkOption) => void;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const origin = useOrigin();
  const [txt, setTxt] = useState('');
  const q = useDebounced(txt, 300);

  const results = useQuery({
    queryKey: ['link', origin, doctype, q, filters],
    queryFn: ({ signal }) => searchLink(doctype, q, { filters, pageLength: 30, signal }),
    staleTime: 60_000,
  });

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView
        style={{ flex: 1, backgroundColor: colors.background }}
        edges={['top', 'bottom']}>
        <View
          style={[
            styles.modalHeader,
            { paddingHorizontal: spacing.lg, borderBottomColor: colors.border },
          ]}>
          <Text variant="heading" style={{ flex: 1 }} accessibilityRole="header">
            {title}
          </Text>
          <IconButton icon="close" label={t('common.close')} onPress={onClose} />
        </View>
        <View style={{ padding: spacing.lg }}>
          <TextField
            autoFocus
            value={txt}
            onChangeText={setTxt}
            placeholder={t('common.search')}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
          />
        </View>
        {results.isPending ? (
          <SkeletonList rows={6} />
        ) : results.isError ? (
          <ErrorView error={results.error} onRetry={() => void results.refetch()} />
        ) : (
          <FlatList
            data={results.data}
            keyExtractor={(o) => o.value}
            keyboardShouldPersistTaps="handled"
            ItemSeparatorComponent={() => <Divider inset={16} />}
            ListEmptyComponent={<EmptyView title={t('common.noResults')} />}
            renderItem={({ item }) => (
              <ListRow
                title={item.title}
                subtitle={[item.value !== item.title ? item.value : null, item.description]
                  .filter(Boolean)
                  .join(' · ')}
                chevron={false}
                onPress={() => onSelect(item)}
              />
            )}
            style={{ backgroundColor: colors.surface }}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

// ---- Select field -------------------------------------------------------------

export function SelectField<T extends string>({
  options,
  value,
  onChange,
  getLabel = (v) => v,
  ...base
}: BaseFieldProps & {
  options: readonly T[];
  value: T | null;
  onChange: (v: T) => void;
  getLabel?: (v: T) => string;
}) {
  const { t } = useTranslation();
  const { colors, spacing } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <FieldButton
        {...base}
        display={value ? getLabel(value) : undefined}
        icon="expand-more"
        onPress={() => setOpen(true)}
      />
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: colors.overlay }]}
          onPress={() => setOpen(false)}
          accessibilityLabel={t('common.close')}>
          <View
            style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: spacing.xl }]}>
            <Text variant="heading" style={{ padding: spacing.lg }} accessibilityRole="header">
              {base.label}
            </Text>
            {options.map((o) => (
              <ListRow
                key={o}
                title={getLabel(o)}
                chevron={false}
                right={o === value ? <Icon name="check" tone="primary" /> : null}
                onPress={() => {
                  onChange(o);
                  setOpen(false);
                }}
              />
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

// ---- Date field -------------------------------------------------------------

export function DateField({
  value,
  onChange,
  minimumDate,
  ...base
}: BaseFieldProps & {
  value: string | null;
  onChange: (iso: string) => void;
  minimumDate?: string;
}) {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const prefs = useFormatPrefs();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(fromISODate(value));

  const onPick = (e: DateTimePickerEvent, d?: Date) => {
    if (Platform.OS === 'android') {
      setOpen(false);
      if (e.type === 'set' && d) onChange(toISODate(d));
    } else if (d) setDraft(d);
  };

  if (Platform.OS === 'web') {
    // Browser preview: native <input type="date"> (the picker module has no web implementation).
    return (
      <View style={{ gap: 4 }}>
        <Text variant="label" tone="textMuted">
          {base.label}
          {base.required ? <Text tone="danger"> *</Text> : null}
        </Text>
        <input
          type="date"
          value={value ?? ''}
          min={minimumDate}
          aria-label={base.label}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          style={{
            minHeight: 48,
            borderRadius: 10,
            border: `1px solid ${base.error ? colors.danger : colors.border}`,
            background: colors.surface,
            color: colors.text,
            padding: '0 12px',
            font: 'inherit',
            colorScheme: scheme,
          }}
        />
        {base.error ? (
          <Text variant="caption" tone="danger">
            {base.error}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <>
      <FieldButton
        {...base}
        display={value ? formatDate(value, prefs) : undefined}
        icon="calendar-today"
        onPress={() => setOpen(true)}
      />
      {open && Platform.OS === 'android' ? (
        <DateTimePicker
          value={fromISODate(value)}
          mode="date"
          onChange={onPick}
          minimumDate={minimumDate ? fromISODate(minimumDate) : undefined}
        />
      ) : null}
      {Platform.OS === 'ios' ? (
        <Modal
          visible={open}
          transparent
          animationType="fade"
          onRequestClose={() => setOpen(false)}>
          <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
            <View style={[styles.iosSheet, { backgroundColor: colors.surface }]}>
              <DateTimePicker
                value={draft}
                mode="date"
                display="inline"
                themeVariant={scheme}
                onChange={onPick}
                minimumDate={minimumDate ? fromISODate(minimumDate) : undefined}
              />
              <Button
                title={t('common.done')}
                onPress={() => {
                  onChange(toISODate(draft));
                  setOpen(false);
                }}
              />
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fieldButton: {
    minHeight: HIT_SIZE + 4,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  iosSheet: { margin: 16, borderRadius: 16, padding: 16, gap: 12 },
});
