/**
 * Backup files and timesheet exports. Pure functions: the screens hand the
 * resulting strings to the native bridge (saveFile / exportPdf).
 */
import type { DayRecord, LeaveType, Settings, WeekSchedule } from './types';
import { breakTotalSec, overtimeSec, workedSec } from './time';
import { dateKey, keyToDate, WEEKDAY_SHORT } from './format';

export const BACKUP_VERSION = 1;

export interface Backup {
  app: 'PunchTime';
  kind: 'backup';
  version: number;
  /** ISO timestamp. */
  exportedAt: string;
  settings: Settings;
  schedule: WeekSchedule;
  history: Record<string, DayRecord>;
  today: DayRecord | null;
}

export function makeBackup(data: {
  settings: Settings;
  schedule: WeekSchedule;
  history: Record<string, DayRecord>;
  today: DayRecord | null;
}, now = new Date()): Backup {
  return {
    app: 'PunchTime',
    kind: 'backup',
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    settings: data.settings,
    schedule: data.schedule,
    history: data.history,
    today: data.today,
  };
}

export const backupFileName = (now = new Date()) => `punchtime-backup-${dateKey(now)}.json`;

const LEAVES: LeaveType[] = ['none', 'short', 'half', 'full'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HM_RE = /^\d{2}:\d{2}$/;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function validRecord(r: unknown): r is DayRecord {
  if (!isObj(r)) {
    return false;
  }
  return (
    typeof r.date === 'string' &&
    DATE_RE.test(r.date) &&
    Array.isArray(r.breaks) &&
    r.breaks.every(b => isObj(b) && isNum(b.start) && (b.end == null || isNum(b.end))) &&
    LEAVES.includes(r.leave as LeaveType) &&
    isNum(r.requiredSpanSec) &&
    isNum(r.scheduledBreakSec) &&
    (r.punchIn == null || isNum(r.punchIn)) &&
    (r.punchOut == null || isNum(r.punchOut))
  );
}

function validSchedule(s: unknown): s is WeekSchedule {
  if (!isObj(s)) {
    return false;
  }
  for (let d = 0; d < 7; d++) {
    const day = s[d];
    if (
      !isObj(day) ||
      typeof day.enabled !== 'boolean' ||
      typeof day.start !== 'string' ||
      !HM_RE.test(day.start) ||
      typeof day.end !== 'string' ||
      !HM_RE.test(day.end) ||
      !Array.isArray(day.breaks)
    ) {
      return false;
    }
  }
  return true;
}

export type ParseResult = { ok: true; backup: Backup } | { ok: false; error: string };

/** Checks a file picked for Restore. Never throws. */
export function parseBackup(raw: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "This file isn't a PunchTime backup." };
  }
  if (!isObj(data) || data.app !== 'PunchTime' || data.kind !== 'backup') {
    return { ok: false, error: "This file isn't a PunchTime backup." };
  }
  if (!isNum(data.version) || data.version > BACKUP_VERSION) {
    return { ok: false, error: 'This backup was made by a newer version of PunchTime. Update the app, then try again.' };
  }
  const history = data.history;
  if (!isObj(history) || !Object.entries(history).every(([k, r]) => validRecord(r) && r.date === k)) {
    return { ok: false, error: 'The history in this backup is damaged, so nothing was restored.' };
  }
  if (!validSchedule(data.schedule)) {
    return { ok: false, error: 'The work schedule in this backup is damaged, so nothing was restored.' };
  }
  if (!isObj(data.settings)) {
    return { ok: false, error: 'The settings in this backup are damaged, so nothing was restored.' };
  }
  if (data.today != null && !validRecord(data.today)) {
    return { ok: false, error: "Today's record in this backup is damaged, so nothing was restored." };
  }
  return { ok: true, backup: data as unknown as Backup };
}

// ---------------------------------------------------------------------------
// Timesheet exports

export type ExportRange = 'thisMonth' | 'lastMonth' | 'all';

/** yyyy-MM prefix for a month range, or null for all time. */
export function rangePrefix(range: ExportRange, now = new Date()): string | null {
  if (range === 'all') {
    return null;
  }
  const d = new Date(now.getFullYear(), now.getMonth() - (range === 'lastMonth' ? 1 : 0), 1);
  return dateKey(d).slice(0, 7);
}

export function rangeLabel(range: ExportRange, now = new Date()): string {
  const p = rangePrefix(range, now);
  if (!p) {
    return 'All time';
  }
  return keyToDate(`${p}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

export function exportFileName(range: ExportRange, ext: 'csv' | 'pdf', now = new Date()): string {
  return `punchtime-timesheet-${rangePrefix(range, now) ?? 'all'}.${ext}`;
}

/** Records in the range, oldest first. Includes today (in progress). */
export function recordsInRange(
  history: Record<string, DayRecord>,
  today: DayRecord | null,
  range: ExportRange,
  now = new Date(),
): DayRecord[] {
  const all: Record<string, DayRecord> = { ...history };
  if (today) {
    all[today.date] = today;
  }
  const p = rangePrefix(range, now);
  return Object.values(all)
    .filter(r => !p || r.date.startsWith(p))
    .filter(r => r.punchIn != null || r.leave !== 'none')
    .sort((a, b) => a.date.localeCompare(b.date));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Wall-clock "HH:mm" (24h, spreadsheet friendly). */
function hm24(epoch: number | undefined): string {
  if (epoch == null) {
    return '';
  }
  const d = new Date(epoch * 1000);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 5400 → "1:30", -900 → "-0:15". */
export function hmDur(sec: number, signed = false): string {
  const neg = sec < 0;
  const m = Math.round(Math.abs(sec) / 60);
  const body = `${Math.floor(m / 60)}:${pad(m % 60)}`;
  return neg ? `-${body}` : signed ? `+${body}` : body;
}

const LEAVE_LABEL: Record<LeaveType, string> = {
  none: '',
  short: 'Short leave',
  half: 'Half day',
  full: 'Full day',
};

interface Row {
  rec: DayRecord;
  worked: number;
  breaks: number;
  overtime: number | undefined;
  status: string;
}

function rows(records: DayRecord[], nowEpoch: number, todayKey: string): Row[] {
  return records.map(rec => {
    const until = rec.punchOut ?? nowEpoch;
    return {
      rec,
      worked: workedSec(rec, nowEpoch),
      breaks: breakTotalSec(rec.breaks, until),
      overtime: overtimeSec(rec),
      status:
        rec.punchIn != null && rec.punchOut == null
          ? rec.date === todayKey
            ? 'In progress'
            : 'Missing punch-out'
          : '',
    };
  });
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function timesheetCsv(records: DayRecord[], nowEpoch: number, todayKey = dateKey()): string {
  const head = [
    'Date',
    'Day',
    'Leave',
    'Punch in',
    'Punch out',
    'Breaks',
    'Worked',
    'Worked (hours)',
    'Overtime',
    'Overtime (minutes)',
    'Status',
    'Note',
  ];
  const lines = rows(records, nowEpoch, todayKey).map(r => [
    r.rec.date,
    WEEKDAY_SHORT[keyToDate(r.rec.date).getDay()],
    LEAVE_LABEL[r.rec.leave],
    hm24(r.rec.punchIn),
    hm24(r.rec.punchOut),
    r.breaks ? hmDur(r.breaks) : '',
    hmDur(r.worked),
    (r.worked / 3600).toFixed(2),
    r.overtime == null ? '' : hmDur(r.overtime, true),
    r.overtime == null ? '' : Math.round(r.overtime / 60),
    r.status,
    r.rec.note ?? '',
  ]);
  return [head, ...lines].map(l => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Printable A4 timesheet, rendered to PDF by the native side. */
export function timesheetHtml(
  records: DayRecord[],
  title: string,
  nowEpoch: number,
  todayKey = dateKey(),
): string {
  const rs = rows(records, nowEpoch, todayKey);
  const worked = rs.reduce((t, r) => t + r.worked, 0);
  const ot = rs.reduce((t, r) => t + (r.overtime ?? 0), 0);
  const daysWorked = rs.filter(r => r.rec.punchIn != null).length;
  const leaveDays = rs.filter(r => r.rec.leave !== 'none').length;

  const body = rs
    .map(r => {
      const d = keyToDate(r.rec.date);
      const date = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
      const otCls = r.overtime == null ? '' : r.overtime >= 0 ? 'pos' : 'neg';
      return `<tr>
        <td>${esc(date)}</td>
        <td>${esc(LEAVE_LABEL[r.rec.leave])}</td>
        <td>${hm24(r.rec.punchIn)}</td>
        <td>${r.rec.punchOut ? hm24(r.rec.punchOut) : esc(r.status)}</td>
        <td class="num">${r.breaks ? hmDur(r.breaks) : ''}</td>
        <td class="num">${r.rec.punchIn != null ? hmDur(r.worked) : ''}</td>
        <td class="num ${otCls}">${r.overtime == null ? '' : hmDur(r.overtime, true)}</td>
      </tr>${r.rec.note ? `<tr class="note"><td></td><td colspan="6">${esc(r.rec.note)}</td></tr>` : ''}`;
    })
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #101318; font-size: 11pt; margin: 0; }
  h1 { font-size: 20pt; margin: 0 0 2pt; }
  .sub { color: #69707D; margin-bottom: 14pt; }
  .stats { display: flex; gap: 10pt; margin-bottom: 16pt; }
  .stat { flex: 1; border: 1px solid #E3E6EB; border-radius: 8pt; padding: 8pt 10pt; }
  .stat b { display: block; font-size: 14pt; margin-top: 2pt; }
  .stat span { color: #69707D; font-size: 9pt; text-transform: uppercase; letter-spacing: .05em; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 9pt; color: #69707D; text-transform: uppercase; letter-spacing: .05em; border-bottom: 1.5px solid #101318; padding: 4pt 6pt; }
  td { padding: 5pt 6pt; border-bottom: 1px solid #E3E6EB; }
  tr { page-break-inside: avoid; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  th.num { text-align: right; }
  .pos { color: #128A4A; } .neg { color: #C0362C; }
  .note td { color: #69707D; font-size: 9.5pt; border-bottom: 1px solid #E3E6EB; padding-top: 0; }
  .foot { color: #69707D; font-size: 9pt; margin-top: 14pt; }
</style></head><body>
  <h1>Timesheet</h1>
  <div class="sub">${esc(title)}</div>
  <div class="stats">
    <div class="stat"><span>Days worked</span><b>${daysWorked}</b></div>
    <div class="stat"><span>Hours worked</span><b>${hmDur(worked)}</b></div>
    <div class="stat"><span>Overtime</span><b class="${ot >= 0 ? 'pos' : 'neg'}">${hmDur(ot, true)}</b></div>
    <div class="stat"><span>Leave days</span><b>${leaveDays}</b></div>
  </div>
  ${rs.length ? `<table>
    <thead><tr><th>Date</th><th>Leave</th><th>In</th><th>Out</th><th class="num">Breaks</th><th class="num">Worked</th><th class="num">Overtime</th></tr></thead>
    <tbody>${body}</tbody>
  </table>` : '<p>No tracked days in this period.</p>'}
  <div class="foot">Made with PunchTime on ${esc(new Date(nowEpoch * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}.</div>
</body></html>`;
}
