import { create } from 'zustand';
import type {
  DayRecord,
  LeaveType,
  Settings,
  SharedState,
  WeekSchedule,
  Weekday,
} from '../domain/types';
import {
  dayRules,
  expectedOut,
  isOnBreak,
  nowSec,
  weekdayTargets,
} from '../domain/time';
import { dateKey, keyToDate } from '../domain/format';
import { DEFAULT_SETTINGS, defaultSchedule } from './defaults';
import type { Backup } from '../domain/backup';
import { KEYS, readJSON, reloadWidgets, writeJSON } from '../native/sharedStore';

interface Config {
  settings: Settings;
  schedule: WeekSchedule;
}

interface AppState extends Config {
  hydrated: boolean;
  today: DayRecord | null;
  history: Record<string, DayRecord>;

  hydrate(): void;
  completeOnboarding(schedule: WeekSchedule): void;
  saveSchedule(schedule: WeekSchedule): void;
  updateSettings(patch: Partial<Settings>): void;

  punchIn(at?: number): void;
  punchOut(at?: number): void;
  resume(): void;
  startBreak(): void;
  endBreak(): void;
  setLeave(leave: LeaveType): void;

  saveDay(rec: DayRecord): void;
  deleteDay(date: string): void;
  newRecord(date: string, leave?: LeaveType): DayRecord;
  resetAll(): void;
  /** Replace schedule, settings and history with a backup's. */
  restoreBackup(b: Backup): void;
}

const weekdayOf = (key: string) => keyToDate(key).getDay() as Weekday;

/** Recompute derived fields (targets snapshot is kept unless `retarget`). */
function finalize(rec: DayRecord): DayRecord {
  const out = expectedOut(rec, rec.punchOut ?? nowSec());
  return { ...rec, expectedOut: out };
}

export const useAppStore = create<AppState>((set, get) => {
  /** Write everything the widgets and next launch need, then poke widgets. */
  const persist = () => {
    const { settings, schedule, today, history } = get();
    const shared: SharedState = {
      version: 1,
      today,
      weekday: weekdayTargets(schedule, settings),
      widgetTheme: settings.widgetTheme,
      widgetStyle: settings.widgetStyle,
      widgetOpacity: settings.widgetOpacity,
      widgetFrostedTint: settings.widgetFrostedTint,
      reminders: settings.reminders,
      liveCountdown: settings.liveCountdown,
      updatedAt: nowSec(),
    };
    writeJSON(KEYS.state, shared);
    writeJSON(KEYS.history, history);
    writeJSON(KEYS.config, { settings, schedule } satisfies Config);
    reloadWidgets();
  };

  const retarget = (rec: DayRecord, leave = rec.leave): DayRecord => {
    const { schedule, settings } = get();
    const t = dayRules(rec.date, schedule[weekdayOf(rec.date)], leave, settings);
    return finalize({ ...rec, leave, ...t });
  };

  const mutateToday = (fn: (rec: DayRecord) => DayRecord) => {
    const key = dateKey();
    const cur = get().today;
    const base = cur && cur.date === key ? cur : get().newRecord(key);
    set({ today: finalize(fn(base)) });
    persist();
  };

  return {
    hydrated: false,
    settings: DEFAULT_SETTINGS,
    schedule: defaultSchedule(),
    today: null,
    history: {},

    hydrate() {
      const config = readJSON<Config>(KEYS.config);
      const history = readJSON<Record<string, DayRecord>>(KEYS.history) ?? {};
      const shared = readJSON<SharedState>(KEYS.state);
      const archived = readJSON<DayRecord[]>(KEYS.archive) ?? [];

      // Days the widget rolled over while the app was closed.
      for (const r of archived) {
        history[r.date] = { ...r, expectedOut: expectedOut(r, r.punchOut ?? nowSec()) };
      }
      if (archived.length) {
        writeJSON(KEYS.archive, []);
      }

      let today = shared?.today ?? null;
      const key = dateKey();
      if (today && today.date !== key) {
        // Day rolled over: archive it (a missing punch-out is flagged in History).
        history[today.date] = today;
        today = null;
      }

      set({
        hydrated: true,
        settings: {
          ...DEFAULT_SETTINGS,
          ...config?.settings,
          reminders: { ...DEFAULT_SETTINGS.reminders, ...config?.settings?.reminders },
        },
        schedule: config?.schedule ?? defaultSchedule(),
        history,
        today,
      });
      persist();
    },

    completeOnboarding(schedule) {
      set({ schedule, settings: { ...get().settings, onboarded: true } });
      persist();
    },

    saveSchedule(schedule) {
      set({ schedule });
      const t = get().today;
      if (t) {
        set({ today: retarget(t) });
      }
      persist();
    },

    updateSettings(patch) {
      set({ settings: { ...get().settings, ...patch } });
      const t = get().today;
      const affectsToday = ['shortLeaveMin', 'halfDayMin', 'earlyLeave', 'earlyOvertime']
        .some(k => k in patch);
      if (t && affectsToday) {
        set({ today: retarget(t) });
      }
      persist();
    },

    punchIn(at = nowSec()) {
      mutateToday(r => ({ ...r, punchIn: at, punchOut: undefined, source: 'app' }));
    },

    punchOut(at = nowSec()) {
      mutateToday(r => ({
        ...r,
        breaks: r.breaks.map(b => (b.end == null ? { ...b, end: at } : b)),
        punchOut: at,
      }));
    },

    /** Undo a punch-out: the gap is logged as a break. */
    resume() {
      mutateToday(r => {
        if (r.punchOut == null) {
          return r;
        }
        return {
          ...r,
          breaks: [...r.breaks, { start: r.punchOut, end: nowSec() }],
          punchOut: undefined,
        };
      });
    },

    startBreak() {
      if (isOnBreak(get().today)) {
        return;
      }
      mutateToday(r => ({ ...r, breaks: [...r.breaks, { start: nowSec() }] }));
    },

    endBreak() {
      const at = nowSec();
      mutateToday(r => ({
        ...r,
        breaks: r.breaks.map(b => (b.end == null ? { ...b, end: at } : b)),
      }));
    },

    setLeave(leave) {
      mutateToday(r => retarget(r, leave));
    },

    saveDay(rec) {
      const fixed = finalize(rec);
      if (rec.date === dateKey()) {
        set({ today: fixed });
      } else {
        set({ history: { ...get().history, [rec.date]: fixed } });
      }
      persist();
    },

    deleteDay(date) {
      if (date === dateKey()) {
        set({ today: null });
      } else {
        const rest = { ...get().history };
        delete rest[date];
        set({ history: rest });
      }
      persist();
    },

    newRecord(date, leave = 'none') {
      const { schedule, settings } = get();
      return {
        date,
        breaks: [],
        leave,
        ...dayRules(date, schedule[weekdayOf(date)], leave, settings),
      };
    },

    restoreBackup(b) {
      // Merge: days in the backup win, days only on this phone are kept, so a
      // punch made before restoring (e.g. from a widget on a fresh install) survives.
      const key = dateKey();
      const history = { ...get().history, ...b.history };
      let today = get().today;
      if (b.today) {
        if (b.today.date === key) {
          today = b.today;
        } else {
          history[b.today.date] = b.today;
        }
      }
      if (today && today.date !== key) {
        history[today.date] = today;
        today = null;
      }
      delete history[key];
      set({
        settings: {
          ...DEFAULT_SETTINGS,
          ...b.settings,
          reminders: { ...DEFAULT_SETTINGS.reminders, ...b.settings.reminders },
          onboarded: true,
          // The file is written before lastBackupAt is saved, so it never contains its own date.
          lastBackupAt: Math.max(
            b.settings.lastBackupAt ?? 0,
            Math.floor(Date.parse(b.exportedAt) / 1000) || 0,
          ) || undefined,
        },
        schedule: b.schedule,
        history,
        today: today ? finalize(today) : null,
      });
      persist();
    },

    resetAll() {
      set({
        settings: DEFAULT_SETTINGS,
        schedule: defaultSchedule(),
        today: null,
        history: {},
      });
      persist();
    },
  };
});
