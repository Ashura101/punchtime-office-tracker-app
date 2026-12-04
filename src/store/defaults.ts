import { Platform } from 'react-native';
import type { DaySchedule, Settings, WeekSchedule } from '../domain/types';

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  shortLeaveMin: 120,
  halfDayMin: null, // null = half of that day's shift
  theme: 'system',
  widgetTheme: 'system',
  widgetStyle: 'solid',
  widgetOpacity: 60,
  widgetFrostedTint: false,
  earlyLeave: true,
  earlyOvertime: true,
  reminders: { leave: true, forgotIn: true, forgotInMin: 30, stillIn: true },
  liveCountdown: Platform.OS === 'android',
};

export const DEFAULT_DAY: DaySchedule = {
  enabled: true,
  start: '09:15',
  end: '18:30',
  breaks: [],
};

export function defaultSchedule(): WeekSchedule {
  const off: DaySchedule = { ...DEFAULT_DAY, enabled: false, breaks: [] };
  const on = () => ({ ...DEFAULT_DAY, breaks: [] });
  return {
    0: { ...off },
    1: on(),
    2: on(),
    3: on(),
    4: on(),
    5: on(),
    6: { ...off },
  };
}
