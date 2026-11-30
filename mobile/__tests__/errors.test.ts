import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios';

import { AppError, parseFrappeErrorBody, stripHtml, toAppError } from '@/api/errors';

function axiosErr(status: number | null, data?: unknown, code?: string): AxiosError {
  const config = { headers: new AxiosHeaders() };
  const response = status
    ? ({ status, data, statusText: '', headers: {}, config } as AxiosResponse)
    : undefined;
  return new AxiosError('fail', code, config, {}, response);
}

describe('parseFrappeErrorBody', () => {
  it('parses v2 errors[] format', () => {
    const r = parseFrappeErrorBody({
      errors: [{ type: 'ValidationError', message: 'Customer Name is <b>required</b>' }],
    });
    expect(r.excType).toBe('ValidationError');
    expect(r.messages).toEqual(['Customer Name is required']);
  });

  it('parses v1 _server_messages (double-encoded JSON)', () => {
    const r = parseFrappeErrorBody({
      exc_type: 'LinkValidationError',
      _server_messages: JSON.stringify([
        JSON.stringify({ message: 'Could not find Territory: X' }),
      ]),
    });
    expect(r.excType).toBe('LinkValidationError');
    expect(r.messages).toEqual(['Could not find Territory: X']);
  });

  it('parses OAuth error format', () => {
    const r = parseFrappeErrorBody({ error: 'invalid_grant', error_description: 'Code expired' });
    expect(r.excType).toBe('OAuth:invalid_grant');
    expect(r.messages).toEqual(['Code expired']);
  });

  it('falls back to exception text', () => {
    const r = parseFrappeErrorBody({
      exception: 'frappe.exceptions.MandatoryError: [Sales Order, new]: delivery_date',
    });
    expect(r.excType).toBe('MandatoryError');
    expect(r.messages[0]).toContain('delivery_date');
  });

  it('dedupes messages and ignores HTML bodies', () => {
    expect(
      parseFrappeErrorBody({ errors: [{ message: 'A' }], messages: [{ message: 'A' }] }).messages,
    ).toEqual(['A']);
    expect(parseFrappeErrorBody('<html>' + 'x'.repeat(600)).messages).toEqual([]);
  });
});

describe('toAppError', () => {
  it.each([
    [401, {}, 'auth'],
    [403, { errors: [{ type: 'PermissionError', message: 'Not permitted' }] }, 'permission'],
    [404, {}, 'not_found'],
    [417, { errors: [{ type: 'ValidationError', message: 'x' }] }, 'validation'],
    [409, {}, 'conflict'],
    [500, { errors: [{ type: 'DuplicateEntryError', message: 'dup' }] }, 'conflict'],
    [417, { errors: [{ type: 'TimestampMismatchError', message: 'changed' }] }, 'conflict'],
    [429, {}, 'rate_limited'],
    [502, {}, 'server'],
    [400, { error: 'invalid_grant' }, 'auth'],
  ])('status %s → %s', (status, body, kind) => {
    expect(toAppError(axiosErr(status, body)).kind).toBe(kind);
  });

  it('maps no-response to network and timeouts to timeout', () => {
    expect(toAppError(axiosErr(null)).kind).toBe('network');
    expect(toAppError(axiosErr(null, undefined, 'ECONNABORTED')).kind).toBe('timeout');
    expect(toAppError(axiosErr(null, undefined, 'ERR_CANCELED')).kind).toBe('cancelled');
  });

  it('marks only transient errors as retryable', () => {
    expect(new AppError('network', '').isTransient).toBe(true);
    expect(new AppError('server', '', { status: 503 }).isTransient).toBe(true);
    expect(new AppError('server', '', { status: 500 }).isTransient).toBe(false);
    expect(new AppError('validation', '').isTransient).toBe(false);
    expect(new AppError('auth', '').isTransient).toBe(false);
  });

  it('passes AppError through unchanged', () => {
    const e = new AppError('permission', 'x');
    expect(toAppError(e)).toBe(e);
  });
});

describe('stripHtml', () => {
  it('removes tags and decodes entities', () => {
    expect(stripHtml('Row #1: <a href="/x">Item</a>&nbsp;&amp; more<br>next')).toBe(
      'Row #1: Item & more\nnext',
    );
  });
});
