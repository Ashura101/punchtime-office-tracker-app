/** "HH:mm" 24h wall-clock time, e.g. "09:15". */
export type HM = string;

/** 0 = Sunday … 6 = Saturday (same as Date#getDay). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface BreakSlot {
  start: HM;
  end: HM;
}

export interface DaySchedule {
  enabled: boolean;
  start: HM;
  end: HM;
  breaks: BreakSlot[];
}

export type WeekSchedule = Record<Weekday, DaySchedule>;

export type LeaveType = 'none' | 'short' | 'half' | 'full';

export type ThemePref = 'system' | 'light' | 'dark';

export interface Settings {
  onboarded: boolean;
  /** Short leave length in minutes (default 120). */
  shortLeaveMin: number;
  /** Half-day leave length in minutes. null = half of that day's shift span. */
  halfDayMin: number | null;
  theme: ThemePref;
  widgetTheme: ThemePref;
}

/** Epoch seconds. */
export type Epoch = number;

export interface BreakLog {
  start: Epoch;
  end?: Epoch;
}

/**
 * One calendar day of tracking. `requiredSpanSec` / `scheduledBreakSec` are
 * snapshots taken when the day was started so later schedule edits don't
 * rewrite history.
 */
export interface DayRecord {
  date: string; // yyyy-MM-dd (local)
  punchIn?: Epoch;
  punchOut?: Epoch;
  breaks: BreakLog[];
  leave: LeaveType;
  /** Punch-in → punch-out span required (scheduled breaks included, leave deducted). */
  requiredSpanSec: number;
  /** Scheduled break total; only actual breaks beyond this push punch-out later. */
  scheduledBreakSec: number;
  expectedOut?: Epoch;
  source?: 'app' | 'widget';
  note?: string;
}

/** Per-weekday numbers the native widgets need to punch in on their own. */
export interface WeekdayTarget {
  span: number; // requiredSpanSec with no leave
  breaks: number; // scheduledBreakSec
}

/** Exactly what lives under the "state" key of the native shared store. */
export interface SharedState {
  version: 1;
  today: DayRecord | null;
  weekday: WeekdayTarget[]; // index = Weekday
  widgetTheme: ThemePref;
  updatedAt: Epoch;
}
