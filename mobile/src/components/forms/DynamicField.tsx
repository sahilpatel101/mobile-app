import { TextField } from '@/components/ui/TextField';
import type { DocField } from '@/modules/meta';
import { DateField, LinkField, SelectField } from './Fields';

/** Renders a simple ERPNext field from DocType meta (used for site-specific mandatory fields). */
export function DynamicField({
  field,
  value,
  onChange,
  error,
}: {
  field: DocField;
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  const label = field.label ?? field.fieldname;
  switch (field.fieldtype) {
    case 'Link':
      return (
        <LinkField
          label={label}
          required
          doctype={field.options ?? ''}
          value={value || null}
          onChange={(v) => onChange(v ?? '')}
          error={error}
        />
      );
    case 'Select': {
      const options = (field.options ?? '').split('\n').filter(Boolean);
      return (
        <SelectField
          label={label}
          required
          options={options}
          value={value || null}
          onChange={onChange}
          error={error}
        />
      );
    }
    case 'Date':
      return (
        <DateField label={label} required value={value || null} onChange={onChange} error={error} />
      );
    case 'Int':
    case 'Float':
    case 'Currency':
      return (
        <TextField
          label={label}
          required
          value={value}
          onChangeText={onChange}
          keyboardType="decimal-pad"
          error={error}
        />
      );
    default:
      return (
        <TextField
          label={label}
          required
          value={value}
          onChangeText={onChange}
          multiline={field.fieldtype === 'Text' || field.fieldtype === 'Small Text'}
          error={error}
        />
      );
  }
}

/** Convert a string form value to the type ERPNext expects. */
export function coerceFieldValue(field: DocField, value: string): string | number {
  if (field.fieldtype === 'Int') return parseInt(value, 10) || 0;
  if (field.fieldtype === 'Float' || field.fieldtype === 'Currency') return parseFloat(value) || 0;
  return value;
}
