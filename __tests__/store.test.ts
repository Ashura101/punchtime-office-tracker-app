import { useAppStore } from '../src/store/useAppStore';
import { defaultSchedule } from '../src/store/defaults';
import { KEYS, readJSON, writeJSON } from '../src/native/sharedStore';
import { dateKey, epochAt } from '../src/domain/format';
import type { DayRecord, SharedState } from '../src/domain/types';

const S = () => useAppStore.getState();

beforeEach(() => {
  S().resetAll();
  S().hydrate();
});

it('onboarding + punch-in writes widget-readable state', () => {
  const sched = defaultSchedule();
  for (const d of [0, 1, 2, 3, 4, 5, 6] as const) {
    sched[d] = { enabled: true, start: '09:15', end: '18:30', breaks: [] };
  }
  S().completeOnboarding(sched);
  const key = dateKey();
  S().punchIn(epochAt(key, '09:30'));

  const shared = readJSON<SharedState>(KEYS.state)!;
  expect(shared.today?.punchIn).toBe(epochAt(key, '09:30'));
  expect(shared.today?.expectedOut).toBe(epochAt(key, '18:45'));
  expect(shared.weekday[3].span).toBe(9 * 3600 + 15 * 60);
});

it('rolls a stale day (e.g. widget-only punches) into history on hydrate', () => {
  const stale: DayRecord = {
    date: '2020-01-06',
    punchIn: epochAt('2020-01-06', '09:30'),
    breaks: [],
    leave: 'none',
    requiredSpanSec: 33300,
    scheduledBreakSec: 0,
  };
  const shared = readJSON<SharedState>(KEYS.state)!;
  writeJSON(KEYS.state, { ...shared, today: stale });
  writeJSON(KEYS.archive, [{ ...stale, date: '2020-01-03' }]);

  S().hydrate();
  expect(S().today).toBeNull();
  expect(Object.keys(S().history).sort()).toEqual(['2020-01-03', '2020-01-06']);
  expect(readJSON(KEYS.archive)).toEqual([]);
});

it('leave changes retarget today', () => {
  S().completeOnboarding(defaultSchedule());
  S().setLeave('short');
  const t = S().today!;
  expect(t.leave).toBe('short');
});

it('mirrors the live countdown switch into the shared state for the native side', () => {
  // Jest runs as iOS, where it is off by default (Live Activities stop after 8 hours).
  expect(readJSON<SharedState>(KEYS.state)!.liveCountdown).toBe(false);
  S().updateSettings({ liveCountdown: true });
  expect(readJSON<SharedState>(KEYS.state)!.liveCountdown).toBe(true);
});
