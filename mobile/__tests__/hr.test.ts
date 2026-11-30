import { beatRowsPayload, dayStrip } from '@/modules/beat';
import { attendanceCounts, monthGrid, nextLogType } from '@/modules/hr';

describe('attendance calendar', () => {
  it('builds a Monday-first month grid padded to whole weeks', () => {
    const nov = monthGrid(2026, 10); // November 2026 starts on a Sunday
    expect(nov.slice(0, 7)).toEqual([null, null, null, null, null, null, '2026-11-01']);
    expect(nov.filter(Boolean)).toHaveLength(30);
    expect(nov.length % 7).toBe(0);
    expect(nov.filter(Boolean).at(-1)).toBe('2026-11-30');
  });
  it('handles leap-year February', () => {
    expect(monthGrid(2028, 1).filter(Boolean)).toHaveLength(29);
  });
  it('counts statuses for the legend', () => {
    expect(attendanceCounts({ a: 'Present', b: 'Present', c: 'Holiday', d: 'Absent' })).toEqual({
      Present: 2,
      Holiday: 1,
      Absent: 1,
    });
  });
});

describe('punch in / out', () => {
  it('alternates IN and OUT from the last log of the day', () => {
    expect(nextLogType([])).toBe('IN');
    expect(nextLogType([{ log_type: 'IN' }])).toBe('OUT');
    expect(nextLogType([{ log_type: 'IN' }, { log_type: 'OUT' }])).toBe('IN');
  });
});

describe('beat plan', () => {
  it('sends existing child names and never the visit time (server-set)', () => {
    const rows = beatRowsPayload([
      {
        name: 'r1',
        customer: 'C1',
        status: 'Visited',
        visit_time: '2026-11-30 10:00:00',
        latitude: 23,
      },
      { customer: 'C2', status: 'Planned' },
    ]);
    expect(rows[0]).toEqual({
      name: 'r1',
      customer: 'C1',
      status: 'Visited',
      latitude: 23,
      longitude: null,
      notes: null,
    });
    expect(rows[1]).not.toHaveProperty('name');
    expect(rows.every((r) => !('visit_time' in r))).toBe(true);
  });
  it('day strip runs from yesterday to five days ahead across month ends', () => {
    expect(dayStrip(new Date(2026, 10, 30))).toEqual([
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ]);
  });
});
