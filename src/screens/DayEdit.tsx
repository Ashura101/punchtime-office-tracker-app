import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePreventRemove, type NavigationAction } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAppStore } from '../store/useAppStore';
import { dayRules, expectedOut, overtimeSec, workedSec, nowSec } from '../domain/time';
import { clock, dateKey, duration, epochAt, keyToDate } from '../domain/format';
import type { DayRecord, LeaveType, Weekday } from '../domain/types';
import { Button, Card, Label, Row, Segmented, TimeField } from '../components/ui';
import { DialogHost, showDialog } from '../components/Dialog';
import { space, useTheme } from '../theme';
import type { RootStack } from '../navigation';

const IOS_SHEET = Platform.OS === 'ios';

const toHM = (e?: number) => {
  if (e == null) {
    return undefined;
  }
  const d = new Date(e * 1000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function DayEditScreen({ route, navigation }: NativeStackScreenProps<RootStack, 'DayEdit'>) {
  const { date } = route.params;
  const c = useTheme();
  const store = useAppStore();
  const existing = date === store.today?.date ? store.today : store.history[date];
  const [rec, setRec] = useState<DayRecord>(() =>
    existing ? { ...existing, breaks: existing.breaks.map(b => ({ ...b })) } : store.newRecord(date),
  );
  // Save is enabled only once the day differs from how this screen opened it.
  const [initial] = useState(() => JSON.stringify(rec));
  const dirty = JSON.stringify(rec) !== initial;
  const isToday = date === dateKey();

  const title = keyToDate(date).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  useEffect(() => {
    navigation.setOptions({ title });
  }, [title, navigation]);

  /** "HH:mm" on this date → epoch; times before punch-in roll to next day (night shifts). */
  const at = (hm: string) => {
    const e = epochAt(date, hm);
    return rec.punchIn != null && e < rec.punchIn ? e + 86400 : e;
  };

  const setLeave = (leave: LeaveType) => {
    const day = store.schedule[keyToDate(date).getDay() as Weekday];
    setRec(r => ({ ...r, leave, ...dayRules(date, day, leave, store.settings) }));
  };

  const now = nowSec();
  const out = expectedOut(rec, rec.punchOut ?? now);
  const ot = overtimeSec(rec);

  // Set once the user chose to leave (saved, deleted or discarded). The navigation runs after
  // the re-render, so the unsaved-changes guard below is already off by then.
  const [exit, setExit] = useState<NavigationAction | 'back' | null>(null);
  useEffect(() => {
    if (exit === 'back') {
      navigation.goBack();
    } else if (exit) {
      navigation.dispatch(exit);
    }
  }, [exit, navigation]);

  /** Stores the day; false (with a dialog) if it isn't valid. */
  const commit = () => {
    if (rec.punchOut != null && rec.punchIn == null) {
      showDialog({ title: 'Add a punch-in time first', message: 'A day with a punch-out needs a punch-in too.' });
      return false;
    }
    store.saveDay(rec);
    return true;
  };

  const save = () => {
    if (commit()) {
      setExit('back');
    }
  };

  // Back button, swipe-back, or swiping the iOS sheet down with unsaved edits.
  usePreventRemove(dirty && !exit, ({ data }) =>
    showDialog({
      title: 'Save changes to this day?',
      message: 'You have edits that are not saved yet.',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => setExit(data.action) },
        {
          text: 'Save',
          onPress: () => {
            if (commit()) {
              setExit(data.action);
            }
          },
        },
      ],
    }),
  );

  const remove = () =>
    showDialog({
      title: 'Delete this day?',
      message: 'Its punches and leave will be removed.',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            store.deleteDay(date);
            setExit('back');
          },
        },
      ],
    });

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {IOS_SHEET && (
        // The native header is hidden on iOS so the sheet can show the usual grabber above the title.
        <View style={styles.sheetHead}>
          <View style={[styles.grabber, { backgroundColor: c.textDim }]} />
          <Text style={[styles.sheetTitle, { color: c.text }]} accessibilityRole="header">
            {title}
          </Text>
        </View>
      )}
      <ScrollView
        contentContainerStyle={{ padding: space(5), gap: space(4), paddingBottom: space(12) }}>
        <Card>
          <Label>Leave</Label>
          <Segmented<LeaveType>
            value={rec.leave}
            onChange={setLeave}
            options={[
              { value: 'none', label: 'None' },
              { value: 'short', label: 'Short' },
              { value: 'half', label: 'Half' },
              { value: 'full', label: 'Full' },
            ]}
          />
        </Card>

        <Card style={{ gap: space(3) }}>
          <Row style={styles.between}>
            <Text style={[styles.lbl, { color: c.text }]}>Punch in</Text>
            <Row>
              <TimeField
                value={toHM(rec.punchIn)}
                onChange={hm => setRec(r => ({ ...r, punchIn: epochAt(date, hm) }))}
              />
              {rec.punchIn != null && (
                <Pressable onPress={() => setRec(r => ({ ...r, punchIn: undefined, punchOut: undefined }))} hitSlop={8}>
                  <Text style={{ color: c.danger }}>Clear</Text>
                </Pressable>
              )}
            </Row>
          </Row>
          <Row style={styles.between}>
            <Text style={[styles.lbl, { color: c.text }]}>Punch out</Text>
            <Row>
              <TimeField
                value={toHM(rec.punchOut)}
                placeholder={isToday ? 'Still working' : 'Set'}
                onChange={hm => setRec(r => ({ ...r, punchOut: at(hm) }))}
              />
              {rec.punchOut != null && (
                <Pressable onPress={() => setRec(r => ({ ...r, punchOut: undefined }))} hitSlop={8}>
                  <Text style={{ color: c.danger }}>Clear</Text>
                </Pressable>
              )}
            </Row>
          </Row>
        </Card>

        <Card>
          <Label>Breaks taken</Label>
          {rec.breaks.length === 0 && (
            <Text style={{ color: c.textDim }}>
              None logged. Up to {duration(rec.scheduledBreakSec)} of scheduled break is already counted.
            </Text>
          )}
          {rec.breaks.map((b, i) => (
            <Row key={i} style={{ marginBottom: space(2) }}>
              <TimeField
                value={toHM(b.start)}
                onChange={hm =>
                  setRec(r => ({ ...r, breaks: r.breaks.map((x, j) => (j === i ? { ...x, start: at(hm) } : x)) }))
                }
              />
              <Text style={{ color: c.textDim }}>to</Text>
              <TimeField
                value={toHM(b.end)}
                placeholder="Now"
                onChange={hm =>
                  setRec(r => ({ ...r, breaks: r.breaks.map((x, j) => (j === i ? { ...x, end: at(hm) } : x)) }))
                }
              />
              <Pressable
                onPress={() => setRec(r => ({ ...r, breaks: r.breaks.filter((_, j) => j !== i) }))}
                hitSlop={8}
                style={{ marginLeft: 'auto' }}>
                <Text style={{ color: c.danger }}>Remove</Text>
              </Pressable>
            </Row>
          ))}
          <Pressable
            onPress={() => {
              const start = (rec.punchIn ?? epochAt(date, '13:00')) + 4 * 3600;
              setRec(r => ({ ...r, breaks: [...r.breaks, { start, end: start + 30 * 60 }] }));
            }}
            style={{ marginTop: space(2) }}>
            <Text style={{ color: c.accent, fontWeight: '700' }}>+ Add break</Text>
          </Pressable>
        </Card>

        {rec.punchIn != null && (
          <Card style={{ gap: 6 }}>
            <Text style={{ color: c.textDim }}>
              Expected out: <Text style={{ color: c.text, fontWeight: '700' }}>{clock(out)}</Text>
            </Text>
            <Text style={{ color: c.textDim }}>
              Worked: <Text style={{ color: c.text, fontWeight: '700' }}>{duration(workedSec(rec, now))}</Text>
            </Text>
            {ot != null && (
              <Text style={{ color: c.textDim }}>
                Overtime:{' '}
                <Text style={{ color: ot >= 0 ? c.success : c.danger, fontWeight: '700' }}>
                  {duration(ot, true)}
                </Text>
              </Text>
            )}
          </Card>
        )}

        <Button title="Save" onPress={save} big disabled={!dirty} />
        {(existing || rec.punchIn != null) && <Button title="Delete day" kind="ghost" onPress={remove} />}
        {/* This screen is a native modal on iOS: dialogs must be presented from inside it. */}
        <DialogHost />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  between: { justifyContent: 'space-between' },
  lbl: { fontSize: 16, fontWeight: '500' },
  // Matches UIKit's sheet grabber (36×5, 5pt from the top edge).
  sheetHead: { alignItems: 'center', paddingTop: 5, paddingBottom: space(2) },
  grabber: { width: 36, height: 5, borderRadius: 2.5, opacity: 0.5 },
  sheetTitle: { fontSize: 17, fontWeight: '600', marginTop: space(4) },
});
