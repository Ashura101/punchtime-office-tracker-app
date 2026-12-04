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

/** Widget colours: a fixed theme, or picked from the lock-screen wallpaper (Android). */
export type WidgetTheme = ThemePref | 'wallpaper';

/** Widget background style (Android; iOS styles its widgets itself). */
export type WidgetStyle = 'solid' | 'glass' | 'frosted' | 'outline' | 'minimal';

/** Reminder notifications. Scheduled natively, so they work while the app is closed. */
export interface ReminderSettings {
  /** "Time to punch out" at the punch-out time. */
  leave: boolean;
  /** "Forgot to punch in?" this many minutes after the shift start on workdays. */
  forgotIn: boolean;
  forgotInMin: number;
  /** "Still punched in?" late in the evening if there's no punch-out. */
  stillIn: boolean;
}

export interface Settings {
  onboarded: boolean;
  /** Short leave length in minutes (default 120). */
  shortLeaveMin: number;
  /** Half-day leave length in minutes. null = half of that day's shift span. */
  halfDayMin: number | null;
  theme: ThemePref;
  widgetTheme: WidgetTheme;
  widgetStyle: WidgetStyle;
  /** Background opacity (%) for the Glass style. */
  widgetOpacity: number;
  /** Frosted style: tint the milky fill with the wallpaper colour. */
  widgetFrostedTint: boolean;
  /** Arriving early lets you leave early (punch-out = punch-in + shift). */
  earlyLeave: boolean;
  /** With earlyLeave off: time before the scheduled start counts as overtime. */
  earlyOvertime: boolean;
  reminders: ReminderSettings;
  /**
   * Live countdown while punched in: an Android Live Update notification (status bar chip,
   * Now Bar), or an iOS Live Activity (Lock Screen, Dynamic Island). Default: on for Android,
   * off for iOS (iOS ends a Live Activity after 8 hours, shorter than a full shift).
   */
  liveCountdown: boolean;
  /** Android: the notification permission prompt was shown once already. */
  notifAsked?: boolean;
  /** Android: the "Get reminders on time" (exact alarms) prompt was shown once already. */
  exactAsked?: boolean;
  /** When the user last saved a backup file (epoch seconds). */
  lastBackupAt?: number;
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
  /**
   * Scheduled start, set only when early punch-out is NOT allowed. Punch-out is
   * then never before shiftStart + requiredSpanSec.
   */
  shiftStart?: Epoch;
  /** With shiftStart: does time before it count as worked / overtime? */
  earlyOvertime?: boolean;
  source?: 'app' | 'widget';
  note?: string;
}

/** Per-weekday numbers the native widgets need to punch in on their own. */
export interface WeekdayTarget {
  span: number; // requiredSpanSec with no leave
  breaks: number; // scheduledBreakSec
  /** Seconds after midnight of the scheduled start, on workdays (for reminders). */
  begin?: number;
  /** Seconds after midnight of the scheduled start; only when early punch-out is off. */
  start?: number;
  earlyOT?: boolean;
}

/** Exactly what lives under the "state" key of the native shared store. */
export interface SharedState {
  version: 1;
  today: DayRecord | null;
  weekday: WeekdayTarget[]; // index = Weekday
  widgetTheme: WidgetTheme;
  widgetStyle: WidgetStyle;
  widgetOpacity: number;
  widgetFrostedTint: boolean;
  reminders: ReminderSettings;
  liveCountdown: boolean;
  updatedAt: Epoch;
}
