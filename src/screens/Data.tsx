import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAppStore } from '../store/useAppStore';
import {
  backupFileName,
  exportFileName,
  makeBackup,
  parseBackup,
  rangeLabel,
  recordsInRange,
  timesheetCsv,
  timesheetHtml,
  type ExportRange,
} from '../domain/backup';
import { nowSec } from '../domain/time';
import { Button, Card, Label, Row, Segmented } from '../components/ui';
import { showDialog } from '../components/Dialog';
import { space, useTheme } from '../theme';
import { exportPdf, openTextFile, saveFile } from '../native/sharedStore';

const RANGES: { value: ExportRange; label: string }[] = [
  { value: 'thisMonth', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'all', label: 'All time' },
];

const longDate = (d: Date) =>
  d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function DataScreen() {
  const c = useTheme();
  const { settings, schedule, history, today, updateSettings, restoreBackup } = useAppStore();
  const [range, setRange] = useState<ExportRange>('thisMonth');
  const [busy, setBusy] = useState(false);

  const days = Object.keys(history).length + (today ? 1 : 0);
  const records = recordsInRange(history, today, range);

  /** Runs one file action at a time and reports failures. */
  const run = async (fn: () => Promise<void>) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      showDialog({ title: 'Something went wrong', message: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  const backUp = () =>
    run(async () => {
      const b = makeBackup({ settings, schedule, history, today });
      const saved = await saveFile(backupFileName(), 'application/json', JSON.stringify(b, null, 1));
      if (saved) {
        updateSettings({ lastBackupAt: nowSec() });
      }
    });

  const restore = () =>
    run(async () => {
      const raw = await openTextFile();
      if (raw == null) {
        return;
      }
      const res = parseBackup(raw);
      if (!res.ok) {
        showDialog({ title: "Couldn't restore", message: res.error });
        return;
      }
      const b = res.backup;
      const n = Object.keys(b.history).length + (b.today ? 1 : 0);
      showDialog({
        title: 'Restore this backup?',
        message:
          `Saved on ${longDate(new Date(b.exportedAt))} with ${n} tracked ${n === 1 ? 'day' : 'days'}.\n\n` +
          'Your schedule and settings are replaced with the ones in the backup. Days in the backup replace the same days on this phone. Days that are only on this phone are kept.',
        buttons: [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            onPress: () => {
              restoreBackup(b);
              showDialog({ title: 'Restored', message: `${n} ${n === 1 ? 'day' : 'days'} restored. Your widgets are up to date too.` });
            },
          },
        ],
      });
    });

  const csv = () =>
    run(async () => {
      await saveFile(exportFileName(range, 'csv'), 'text/csv', timesheetCsv(records, nowSec()));
    });

  const pdf = () =>
    run(async () => {
      const title = `${rangeLabel(range)} · ${records.length} ${records.length === 1 ? 'day' : 'days'}`;
      await exportPdf(exportFileName(range, 'pdf'), timesheetHtml(records, title, nowSec()));
    });

  const last = settings.lastBackupAt;

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: space(5), gap: space(4), paddingBottom: space(12) }}>
      <Card style={{ gap: space(3) }}>
        <Label style={{ marginBottom: 0 }}>Backup</Label>
        <Text style={[styles.body, { color: c.text }]}>
          Your history is stored only on this phone. Uninstalling PunchTime or switching phones deletes it, so keep a backup file somewhere safe, like Google Drive or iCloud.
        </Text>
        <Text style={{ color: last ? c.textDim : c.warning, fontWeight: last ? '400' : '600' }}>
          {last ? `Last backup: ${longDate(new Date(last * 1000))}` : 'You have never made a backup.'}
          {`  ·  ${days} tracked ${days === 1 ? 'day' : 'days'}`}
        </Text>
        <Row style={styles.buttons}>
          <Button title="Back up" onPress={backUp} disabled={busy} style={styles.flex} />
          <Button title="Restore" kind="secondary" onPress={restore} disabled={busy} style={styles.flex} />
        </Row>
      </Card>

      <Card style={{ gap: space(3) }}>
        <Label style={{ marginBottom: 0 }}>Export timesheet</Label>
        <Segmented value={range} options={RANGES} onChange={setRange} />
        <Text style={{ color: c.textDim }}>
          {records.length
            ? `${rangeLabel(range)}: ${records.length} tracked ${records.length === 1 ? 'day' : 'days'}`
            : `${rangeLabel(range)}: nothing tracked yet`}
        </Text>
        <Row style={styles.buttons}>
          <Button title="CSV" kind="secondary" onPress={csv} disabled={busy || !records.length} style={styles.flex} />
          <Button title="PDF" kind="secondary" onPress={pdf} disabled={busy || !records.length} style={styles.flex} />
        </Row>
        <View>
          <Text style={{ color: c.textDim, lineHeight: 19 }}>
            {Platform.OS === 'android'
              ? 'CSV opens in Excel, Google Sheets and Numbers. PDF opens the print screen: choose Save as PDF.'
              : 'CSV opens in Excel, Google Sheets and Numbers.'}
          </Text>
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { lineHeight: 21 },
  buttons: { gap: space(3) },
  flex: { flex: 1 },
});
