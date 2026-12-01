import type { Epoch } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

/** "yyyy-MM-dd" in local time. */
export function dateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function keyToDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Epoch seconds for a "HH:mm" on the given yyyy-MM-dd (local). */
export function epochAt(key: string, hm: string): Epoch {
  const d = keyToDate(key);
  const [h, m] = hm.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

/** "9:30 AM" (respects 12h by default; pass h24 for 24h). */
export function clock(epoch: Epoch | undefined, h24 = false): string {
  if (epoch == null) {
    return '--:--';
  }
  const d = new Date(epoch * 1000);
  const h = d.getHours();
  const m = pad(d.getMinutes());
  if (h24) {
    return `${pad(h)}:${m}`;
  }
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

export function hmLabel(hm: string): string {
  const [h, m] = hm.split(':').map(Number);
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** 5025 → "1:23:45" (countdown style). */
export function countdown(sec: number): string {
  const s = Math.abs(Math.round(sec));
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(
    s % 60,
  )}`;
}

/** 5025 → "1h 23m"; signed=true prefixes +/−. */
export function duration(sec: number, signed = false): string {
  const neg = sec < 0;
  const s = Math.abs(Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const body = h > 0 ? `${h}h ${pad(m)}m` : `${m}m`;
  if (!signed) {
    return body;
  }
  return `${neg ? '−' : '+'}${body}`;
}

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
