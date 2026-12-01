import NativePunchBridge from './NativePunchBridge';

/** Keys inside the shared container. Must match Swift/Kotlin. */
export const KEYS = {
  state: 'state', // SharedState — read/written by app AND widgets
  archive: 'archive', // DayRecord[] — widgets append stale "today" here on rollover
  history: 'history', // Record<date, DayRecord> — app only
  config: 'config', // { settings, schedule } — app only
} as const;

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
