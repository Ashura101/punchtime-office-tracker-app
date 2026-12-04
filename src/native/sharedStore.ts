import { PermissionsAndroid, Platform } from 'react-native';
import NativePunchBridge from './NativePunchBridge';

/** Keys inside the shared container. Must match Swift/Kotlin. */
export const KEYS = {
  state: 'state', // SharedState · read/written by app AND widgets
  archive: 'archive', // DayRecord[] · widgets append stale "today" here on rollover
  history: 'history', // Record<date, DayRecord> · app only
  config: 'config', // { settings, schedule } · app only
  wallpaperInfo: 'wallpaperInfo', // WallpaperInfo · written by the Android widgets
} as const;

/** Where the Android widgets got their "Wallpaper" colours from, per screen (diagnostics). */
export type WallpaperInfo = Partial<Record<'lock' | 'home', WallpaperSource>>;

export interface WallpaperSource {
  source: 'samsung' | 'lock' | 'home' | 'palette' | 'none';
  /** Why earlier sources were skipped, e.g. "lock: no colours". */
  notes: string[];
  color?: string;
  darkText?: boolean;
}

export interface SystemStatus {
  notifications: boolean;
  exactAlarms: boolean;
  canAddTile: boolean;
  /** Android: the PunchTime tile is in the Quick Settings panel. */
  tileAdded: boolean;
  /**
   * Android 16+: the user allows PunchTime's Live Updates (promoted notifications).
   * iOS: Live Activities are allowed for PunchTime. Missing = can't tell (older OS).
   */
  liveUpdates?: boolean;
}

// In-memory fallback for tests / if the native module is missing.
const mem = new Map<string, string>();

export function readJSON<T>(key: string): T | null {
  try {
    const raw = NativePunchBridge
      ? NativePunchBridge.getItem(key)
      : mem.get(key) ?? null;
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeJSON(key: string, value: unknown): void {
  const raw = JSON.stringify(value);
  if (NativePunchBridge) {
    NativePunchBridge.setItem(key, raw);
  } else {
    mem.set(key, raw);
  }
}

export function reloadWidgets(): void {
  NativePunchBridge?.reloadWidgets();
}

/** File helpers (Settings → Backup & export). Reject if the native module is missing. */
export function saveFile(fileName: string, mimeType: string, content: string): Promise<boolean> {
  return NativePunchBridge
    ? NativePunchBridge.saveFile(fileName, mimeType, content)
    : Promise.reject(new Error('Saving files is not available.'));
}

export function openTextFile(): Promise<string | null> {
  return NativePunchBridge
    ? NativePunchBridge.openTextFile()
    : Promise.reject(new Error('Opening files is not available.'));
}

export function exportPdf(fileName: string, html: string): Promise<boolean> {
  return NativePunchBridge
    ? NativePunchBridge.exportPdf(fileName, html)
    : Promise.reject(new Error('PDF export is not available.'));
}

export function systemStatus(): SystemStatus {
  try {
    const raw = NativePunchBridge?.systemStatus();
    if (raw) {
      return JSON.parse(raw) as SystemStatus;
    }
  } catch {}
  return { notifications: true, exactAlarms: true, canAddTile: false, tileAdded: false };
}

export function openSystemSettings(kind: 'notifications' | 'exactAlarms' | 'liveUpdates'): void {
  NativePunchBridge?.openSystemSettings(kind);
}

/** Shows the OS notification prompt (Android 13+ / iOS). Resolves whether notifications are on. */
export async function requestNotifications(): Promise<boolean> {
  if (!NativePunchBridge) {
    return false;
  }
  if (Platform.OS === 'android') {
    if (Number(Platform.Version) >= 33) {
      const res = await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS');
      return res === PermissionsAndroid.RESULTS.GRANTED;
    }
    return systemStatus().notifications;
  }
  return NativePunchBridge.requestNotifications();
}

export function setTileEnabled(enabled: boolean): Promise<boolean> {
  return NativePunchBridge ? NativePunchBridge.setTileEnabled(enabled) : Promise.resolve(false);
}

export function requestAddTile(): Promise<boolean> {
  return NativePunchBridge ? NativePunchBridge.requestAddTile() : Promise.resolve(false);
}
