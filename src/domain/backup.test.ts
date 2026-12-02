import {
  exportFileName,
  hmDur,
  makeBackup,
  parseBackup,
  rangePrefix,
  recordsInRange,
  timesheetCsv,
  timesheetHtml,
} from './backup';
import { DEFAULT_SETTINGS, defaultSchedule } from '../store/defaults';
import { epochAt } from './format';
import type { DayRecord } from './types';

const SPAN = 9 * 3600 + 15 * 60;

function day(date: string, inHM?: string, outHM?: string, extra: Partial<DayRecord> = {}): DayRecord {
  return {
    date,
    breaks: [],
    leave: 'none',
    requiredSpanSec: SPAN,
    scheduledBreakSec: 0,
    punchIn: inHM ? epochAt(date, inHM) : undefined,
    punchOut: outHM ? epochAt(date, outHM) : undefined,
    ...extra,
  };
}

const history = {
  '2026-11-03': day('2026-11-03', '09:30', '18:45'), // exactly on time
  '2026-11-04': day('2026-11-04', '09:15', '19:00', { note: 'Release, "late"' }), // +30m
  '2026-12-01': day('2026-12-01', '09:30', '18:30'), // -15m
  '2026-12-02': day('2026-12-02', undefined, undefined, { leave: 'full', requiredSpanSec: 0 }),
  '2026-12-03': day('2026-12-03'), // nothing tracked: excluded from exports
};
const NOW = new Date(2026, 11, 15, 12, 0); // 15 Dec 2026

describe('backup round trip', () => {
  const data = { settings: DEFAULT_SETTINGS, schedule: defaultSchedule(), history, today: null };

  it('parses its own output', () => {
    const res = parseBackup(JSON.stringify(makeBackup(data, NOW)));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.backup.history).toEqual(history);
      expect(res.backup.exportedAt).toBe(NOW.toISOString());
    }
  });

  it('rejects files that are not PunchTime backups', () => {
    expect(parseBackup('not json').ok).toBe(false);
    expect(parseBackup('{"hello":1}').ok).toBe(false);
  });

  it('rejects backups from a newer app version', () => {
    const b = { ...makeBackup(data, NOW), version: 99 };
    const res = parseBackup(JSON.stringify(b));
    expect(res.ok).toBe(false);
    expect(!res.ok && res.error).toMatch(/newer version/);
  });

  it('rejects damaged history instead of half-restoring', () => {
    const b = JSON.parse(JSON.stringify(makeBackup(data, NOW)));
    b.history['2026-11-03'].requiredSpanSec = 'nine hours';
    expect(parseBackup(JSON.stringify(b)).ok).toBe(false);
    const c = JSON.parse(JSON.stringify(makeBackup(data, NOW)));
    c.history['2026-11-05'] = c.history['2026-11-03']; // key/date mismatch
    expect(parseBackup(JSON.stringify(c)).ok).toBe(false);
  });

  it('rejects a damaged schedule', () => {
    const b = JSON.parse(JSON.stringify(makeBackup(data, NOW)));
    b.schedule[3].start = '9am';
    expect(parseBackup(JSON.stringify(b)).ok).toBe(false);
  });
});

describe('timesheet export', () => {
  it('picks the month range', () => {
    expect(rangePrefix('thisMonth', NOW)).toBe('2026-12');
    expect(rangePrefix('lastMonth', NOW)).toBe('2026-11');
    expect(rangePrefix('lastMonth', new Date(2027, 0, 10))).toBe('2026-12');
    expect(rangePrefix('all', NOW)).toBeNull();
    expect(exportFileName('lastMonth', 'csv', NOW)).toBe('punchtime-timesheet-2026-11.csv');
  });

  it('keeps only tracked days in range, oldest first', () => {
    expect(recordsInRange(history, null, 'thisMonth', NOW).map(r => r.date)).toEqual([
      '2026-12-01',
      '2026-12-02',
    ]);
    expect(recordsInRange(history, null, 'all', NOW)).toHaveLength(4);
  });

  it('formats durations', () => {
    expect(hmDur(5400)).toBe('1:30');
    expect(hmDur(-900, true)).toBe('-0:15');
    expect(hmDur(900, true)).toBe('+0:15');
    expect(hmDur(0, true)).toBe('+0:00');
  });

  it('writes a CSV with overtime and escaped notes', () => {
    const csv = timesheetCsv(recordsInRange(history, null, 'lastMonth', NOW), NOW.getTime() / 1000, '2026-12-15');
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toBe(
      'Date,Day,Leave,Punch in,Punch out,Breaks,Worked,Worked (hours),Overtime,Overtime (minutes),Status,Note',
    );
    expect(lines[1]).toBe('2026-11-03,Tue,,09:30,18:45,,9:15,9.25,+0:00,0,,');
    expect(lines[2]).toBe('2026-11-04,Wed,,09:15,19:00,,9:45,9.75,+0:30,30,,"Release, ""late"""');
  });

  it('flags a missing punch-out and in-progress days', () => {
    const recs = [day('2026-12-10', '09:30'), day('2026-12-15', '09:30')];
    const csv = timesheetCsv(recs, NOW.getTime() / 1000, '2026-12-15');
    expect(csv).toContain('Missing punch-out');
    expect(csv).toContain('In progress');
  });

  it('builds a printable HTML page without em dashes and with escaped notes', () => {
    const html = timesheetHtml(
      [day('2026-11-04', '09:15', '19:00', { note: '<b>hi</b>' })],
      'November 2026',
      NOW.getTime() / 1000,
    );
    expect(html).toContain('&lt;b&gt;hi&lt;/b&gt;');
    expect(html).toContain('+0:30');
    expect(html).not.toContain('—');
  });
});
