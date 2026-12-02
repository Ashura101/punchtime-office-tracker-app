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
import { epochAt } from './format';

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

type PolicySettings = Pick<Settings, 'earlyLeave' | 'earlyOvertime'>;

/**
 * Early-arrival rules for a day. When early punch-out isn't allowed the record
 * remembers the scheduled start, so the punch-out floor survives schedule edits.
 */
export function dayPolicy(
  key: string,
  day: DaySchedule,
  requiredSpanSec: number,
  settings: PolicySettings,
): Pick<DayRecord, 'shiftStart' | 'earlyOvertime'> {
  if (settings.earlyLeave || !day.enabled || requiredSpanSec <= 0) {
    return { shiftStart: undefined, earlyOvertime: undefined };
  }
  return { shiftStart: epochAt(key, day.start), earlyOvertime: settings.earlyOvertime };
}

/** Targets + early-arrival policy: every field a new/retargeted record needs. */
export function dayRules(
  key: string,
  day: DaySchedule,
  leave: LeaveType,
  settings: Pick<Settings, 'shortLeaveMin' | 'halfDayMin'> & PolicySettings,
) {
  const t = dayTargets(day, leave, settings);
  return { ...t, ...dayPolicy(key, day, t.requiredSpanSec, settings) };
}

export function weekdayTargets(
  schedule: WeekSchedule,
  settings: Settings,
): WeekdayTarget[] {
  return ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map(w => {
    const t = dayTargets(schedule[w], 'none', settings);
    const target: WeekdayTarget = { span: t.requiredSpanSec, breaks: t.scheduledBreakSec };
    if (t.requiredSpanSec > 0) {
      target.begin = hmToSec(schedule[w].start);
    }
    if (!settings.earlyLeave && t.requiredSpanSec > 0) {
      target.start = hmToSec(schedule[w].start);
      target.earlyOT = settings.earlyOvertime;
    }
    return target;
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
 * When worked time starts counting: the punch-in, or the scheduled start if the
 * day has a shiftStart and early arrival doesn't count.
 */
export function countFrom(rec: DayRecord): Epoch | undefined {
  if (rec.punchIn == null) {
    return undefined;
  }
  return rec.shiftStart != null && !rec.earlyOvertime
    ? Math.max(rec.punchIn, rec.shiftStart)
    : rec.punchIn;
}

/**
 * Taking a shorter break than scheduled does NOT pull punch-out earlier, so
 * people who never log breaks still get the right answer.
 */
function overrunSec(rec: DayRecord, until: Epoch): number {
  return Math.max(0, breakTotalSec(rec.breaks, until) - rec.scheduledBreakSec);
}

/**
 * When the required work is done: countFrom + requiredSpan + break overrun.
 * Overtime is measured from here.
 */
export function dueOut(rec: DayRecord, now: Epoch): Epoch | undefined {
  const from = countFrom(rec);
  if (from == null) {
    return undefined;
  }
  return from + rec.requiredSpanSec + overrunSec(rec, rec.punchOut ?? now);
}

/**
 * The punch-out time shown to the user: dueOut, but never before
 * shiftStart + requiredSpan when early punch-out isn't allowed.
 * e.g. 09:15–18:30 shift, in at 09:00 → 18:15 normally, 18:30 with the rule.
 */
export function expectedOut(rec: DayRecord, now: Epoch): Epoch | undefined {
  const due = dueOut(rec, now);
  if (due == null) {
    return undefined;
  }
  return rec.shiftStart != null
    ? Math.max(due, rec.shiftStart + rec.requiredSpanSec)
    : due;
}

/** Seconds left until punch-out. Negative = already past it. */
export function remainingSec(rec: DayRecord, now: Epoch): number | undefined {
  const out = expectedOut(rec, now);
  return out == null ? undefined : out - now;
}

/** Net worked seconds (actual breaks deducted, uncounted early time excluded). */
export function workedSec(rec: DayRecord, now: Epoch): number {
  const from = countFrom(rec);
  if (from == null) {
    return 0;
  }
  const until = rec.punchOut ?? now;
  return Math.max(0, until - from - breakTotalSec(rec.breaks, until));
}

/** Overtime so far for a day in progress (+) or time still owed (−). */
export function liveOvertimeSec(rec: DayRecord, now: Epoch): number | undefined {
  const due = dueOut(rec, now);
  return due == null ? undefined : (rec.punchOut ?? now) - due;
}

/**
 * Overtime (+) / shortfall (−) for a finished day: punchOut − dueOut.
 * Full-leave days with no punches count as 0.
 */
export function overtimeSec(rec: DayRecord): number | undefined {
  if (rec.punchIn == null) {
    return rec.leave === 'full' ? 0 : undefined;
  }
  if (rec.punchOut == null) {
    return undefined;
  }
  return rec.punchOut - (dueOut(rec, rec.punchOut) as number);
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
