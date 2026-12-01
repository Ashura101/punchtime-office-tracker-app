import type {
  BreakLog,
  DayRecord,
  DaySchedule,
  Epoch,
  HM,
  LeaveType,
  Settings,
  WeekSchedule,
  Weekday,
  WeekdayTarget,
} from './types';

const DAY = 24 * 3600;

export const nowSec = (): Epoch => Math.floor(Date.now() / 1000);

export function hmToSec(hm: HM): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 3600 + m * 60;
}

export function secToHM(sec: number): HM {
  const s = ((sec % DAY) + DAY) % DAY;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Span between two wall-clock times; wraps past midnight for night shifts. */
function spanBetween(start: HM, end: HM): number {
  const d = hmToSec(end) - hmToSec(start);
  return d > 0 ? d : d + DAY;
}

export function shiftSpanSec(day: DaySchedule): number {
  return day.enabled ? spanBetween(day.start, day.end) : 0;
}

export function scheduledBreakSec(day: DaySchedule): number {
  if (!day.enabled) {
    return 0;
  }
  return day.breaks.reduce((t, b) => t + spanBetween(b.start, b.end), 0);
}

export function leaveReductionSec(
  leave: LeaveType,
  day: DaySchedule,
  settings: Pick<Settings, 'shortLeaveMin' | 'halfDayMin'>,
): number {
  const span = shiftSpanSec(day);
  switch (leave) {
    case 'short':
      return Math.min(span, settings.shortLeaveMin * 60);
    case 'half':
      return Math.min(
        span,
        settings.halfDayMin != null ? settings.halfDayMin * 60 : span / 2,
      );
    case 'full':
      return span;
    default:
      return 0;
  }
}

/** Snapshot of what a day requires, given its schedule and leave. */
export function dayTargets(
  day: DaySchedule,
  leave: LeaveType,
  settings: Pick<Settings, 'shortLeaveMin' | 'halfDayMin'>,
): { requiredSpanSec: number; scheduledBreakSec: number } {
  const span = shiftSpanSec(day);
  const requiredSpanSec = Math.max(
    0,
    Math.round(span - leaveReductionSec(leave, day, settings)),
  );
  // On a full-leave or off day every break counts against worked time.
  const brk = requiredSpanSec > 0 ? scheduledBreakSec(day) : 0;
  return { requiredSpanSec, scheduledBreakSec: Math.min(brk, requiredSpanSec) };
}

export function weekdayTargets(
  schedule: WeekSchedule,
  settings: Settings,
): WeekdayTarget[] {
  return ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map(w => {
    const t = dayTargets(schedule[w], 'none', settings);
    return { span: t.requiredSpanSec, breaks: t.scheduledBreakSec };
  });
}

export function breakTotalSec(breaks: BreakLog[], now: Epoch): number {
  return breaks.reduce(
    (t, b) => t + Math.max(0, (b.end ?? now) - b.start),
    0,
  );
}

export function isOnBreak(rec: DayRecord | null | undefined): boolean {
  const last = rec?.breaks[rec.breaks.length - 1];
  return !!last && last.end == null && !rec?.punchOut;
}

/**
 * expectedOut = punchIn + requiredSpan + (break overrun beyond scheduled).
 * Taking a shorter break than scheduled does NOT pull punch-out earlier, so
 * people who never log breaks still get the right answer.
 */
export function expectedOut(rec: DayRecord, now: Epoch): Epoch | undefined {
  if (rec.punchIn == null) {
    return undefined;
  }
  const until = rec.punchOut ?? now;
  const overrun = Math.max(
    0,
    breakTotalSec(rec.breaks, until) - rec.scheduledBreakSec,
  );
  return rec.punchIn + rec.requiredSpanSec + overrun;
}

/** Seconds left until punch-out. Negative = already in overtime. */
export function remainingSec(rec: DayRecord, now: Epoch): number | undefined {
  const out = expectedOut(rec, now);
  return out == null ? undefined : out - now;
}

/** Net worked seconds (actual breaks deducted). */
export function workedSec(rec: DayRecord, now: Epoch): number {
  if (rec.punchIn == null) {
    return 0;
  }
  const until = rec.punchOut ?? now;
  return Math.max(
    0,
    until - rec.punchIn - breakTotalSec(rec.breaks, until),
  );
}

/**
 * Overtime (+) / shortfall (−) for a finished day. Equivalent to
 * punchOut − expectedOut. Full-leave days with no punches count as 0.
 */
export function overtimeSec(rec: DayRecord): number | undefined {
  if (rec.punchIn == null) {
    return rec.leave === 'full' ? 0 : undefined;
  }
  if (rec.punchOut == null) {
    return undefined;
  }
  return rec.punchOut - (expectedOut(rec, rec.punchOut) as number);
}

/** 0..1 progress of the work span. */
export function progress(rec: DayRecord, now: Epoch): number {
  const out = expectedOut(rec, now);
  if (rec.punchIn == null || out == null) {
    return 0;
  }
  const total = out - rec.punchIn;
  if (total <= 0) {
    return 1;
  }
  return Math.min(1, Math.max(0, ((rec.punchOut ?? now) - rec.punchIn) / total));
}

export function needsFix(rec: DayRecord, todayKey: string): boolean {
  return rec.date !== todayKey && rec.punchIn != null && rec.punchOut == null;
}

export function overtimeBalance(records: DayRecord[]): number {
  return records.reduce((t, r) => t + (overtimeSec(r) ?? 0), 0);
}
