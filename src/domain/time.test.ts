import {
  dayTargets,
  expectedOut,
  overtimeSec,
  remainingSec,
  workedSec,
  weekdayTargets,
  overtimeBalance,
} from './time';
import { DEFAULT_SETTINGS, defaultSchedule } from '../store/defaults';
import type { DayRecord, DaySchedule } from './types';

const T = (hm: string) => {
  const [h, m] = hm.split(':').map(Number);
  return h * 3600 + m * 60; // seconds from an arbitrary midnight
};

const day: DaySchedule = {
  enabled: true,
  start: '09:15',
  end: '18:30',
  breaks: [{ start: '13:30', end: '14:15' }], // 45m
};

function rec(partial: Partial<DayRecord>, leave: DayRecord['leave'] = 'none') {
  const t = dayTargets(day, leave, DEFAULT_SETTINGS);
  return { date: '2026-12-01', breaks: [], leave, ...t, ...partial } as DayRecord;
}

describe('expected punch-out', () => {
  it('09:15–18:30 schedule, punch in 09:30 → out 18:45', () => {
    const r = rec({ punchIn: T('09:30') });
    expect(expectedOut(r, T('10:00'))).toBe(T('18:45'));
    expect(remainingSec(r, T('18:00'))).toBe(45 * 60);
  });

  it('short leave (default 2h) → 16:45', () => {
    const r = rec({ punchIn: T('09:30') }, 'short');
    expect(expectedOut(r, T('10:00'))).toBe(T('16:45'));
  });

  it('half day (default half of 9h15m = 4h37m30s) → 14:07:30', () => {
    const r = rec({ punchIn: T('09:30') }, 'half');
    expect(r.requiredSpanSec).toBe(4 * 3600 + 37 * 60 + 30);
    expect(expectedOut(r, T('10:00'))).toBe(T('14:07') + 30);
  });

  it('custom half-day minutes override', () => {
    const t = dayTargets(day, 'half', { ...DEFAULT_SETTINGS, halfDayMin: 240 });
    expect(t.requiredSpanSec).toBe(5 * 3600 + 15 * 60);
  });

  it('break within scheduled 45m does not move punch-out', () => {
    const r = rec({
      punchIn: T('09:30'),
      breaks: [{ start: T('13:30'), end: T('14:00') }],
    });
    expect(expectedOut(r, T('15:00'))).toBe(T('18:45'));
  });

  it('break overrun pushes punch-out later, live while on break', () => {
    const r = rec({ punchIn: T('09:30'), breaks: [{ start: T('13:30') }] });
    // 1h into an open break → 15m over
    expect(expectedOut(r, T('14:30'))).toBe(T('19:00'));
    r.breaks[0].end = T('14:40');
    expect(expectedOut(r, T('16:00'))).toBe(T('19:10'));
  });

  it('full leave requires nothing; any punch is overtime', () => {
    const r = rec({ punchIn: T('10:00'), punchOut: T('12:00') }, 'full');
    expect(overtimeSec(r)).toBe(2 * 3600);
  });
});

describe('overtime + worked', () => {
  it('punch out 19:15 after 09:30 in → +30m', () => {
    const r = rec({ punchIn: T('09:30'), punchOut: T('19:15') });
    expect(overtimeSec(r)).toBe(30 * 60);
  });

  it('early leave is negative', () => {
    const r = rec({ punchIn: T('09:30'), punchOut: T('18:00') });
    expect(overtimeSec(r)).toBe(-45 * 60);
  });

  it('worked deducts actual breaks', () => {
    const r = rec({
      punchIn: T('09:00'),
      punchOut: T('18:00'),
      breaks: [{ start: T('13:00'), end: T('13:30') }],
    });
    expect(workedSec(r, T('20:00'))).toBe(8.5 * 3600);
  });

  it('balance sums finished days and ignores open ones', () => {
    const a = rec({ punchIn: T('09:30'), punchOut: T('19:15') }); // +30
    const b = rec({ punchIn: T('09:30'), punchOut: T('18:30') }); // -15
    const c = rec({ punchIn: T('09:30') }); // open
    expect(overtimeBalance([a, b, c])).toBe(15 * 60);
  });
});

describe('weekday targets for widgets', () => {
  it('Mon–Fri get the default span, weekends 0', () => {
    const w = weekdayTargets(defaultSchedule(), DEFAULT_SETTINGS);
    expect(w[1].span).toBe(T('18:30') - T('09:15'));
    expect(w[0].span).toBe(0);
    expect(w[6].span).toBe(0);
  });
});
