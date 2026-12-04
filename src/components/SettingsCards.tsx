/** Settings cards for Phase 2-3 features: reminders, quick punch shortcuts and the live countdown. */
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, Switch, Text, View } from 'react-native';
import { useAppStore } from '../store/useAppStore';
import type { ReminderSettings } from '../domain/types';
import { shiftSpanSec } from '../domain/time';
import { duration } from '../domain/format';
import { Button, Card, Label, Row, Stepper } from './ui';
import { showDialog } from './Dialog';
import { space, useTheme } from '../theme';
import {
  openSystemSettings,
  requestNotifications,
  setTileEnabled,
  systemStatus,
  type SystemStatus,
} from '../native/sharedStore';

const IS_ANDROID = Platform.OS === 'android';

/** Notification / exact-alarm permission state, re-read whenever the app comes back. */
export function useSystemStatus(): [SystemStatus, () => void] {
  const [status, setStatus] = useState(systemStatus);
  const refresh = useCallback(() => setStatus(systemStatus()), []);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);
  return [status, refresh];
}

/** Ask for notifications; if the OS won't show the prompt any more, offer its settings page. */
export async function enableNotifications(): Promise<boolean> {
  if (await requestNotifications()) {
    return true;
  }
  showDialog({
    title: 'Notifications are off',
    message: 'PunchTime can only remind you if notifications are allowed. Turn them on in your phone settings.',
    buttons: [
      { text: 'Not now', style: 'cancel' },
      { text: 'Open settings', onPress: () => openSystemSettings('notifications') },
    ],
  });
  return false;
}

export function RemindersCard() {
  const c = useTheme();
  const reminders = useAppStore(s => s.settings.reminders);
  const updateSettings = useAppStore(s => s.updateSettings);
  const [status, refresh] = useSystemStatus();
  const anyOn = reminders.leave || reminders.forgotIn || reminders.stillIn;

  const set = async (patch: Partial<ReminderSettings>) => {
    updateSettings({ reminders: { ...reminders, ...patch } });
    const turnedOn = Object.values(patch).some(v => v === true);
    if (turnedOn && !status.notifications) {
      await enableNotifications();
      refresh();
    } else if (turnedOn && IS_ANDROID && !status.exactAlarms) {
      promptExactAlarms();
    }
  };

  const row = (title: string, hint: string, value: boolean, key: 'leave' | 'forgotIn' | 'stillIn') => (
    <View style={{ gap: 2 }}>
      <Row style={styles.between}>
        <Text style={[styles.lbl, styles.flex, { color: c.text }]}>{title}</Text>
        <Switch
          value={value}
          onValueChange={v => set({ [key]: v })}
          trackColor={{ true: c.accent, false: c.surfaceAlt }}
        />
      </Row>
      <Text style={{ color: c.textDim, lineHeight: 19 }}>{hint}</Text>
    </View>
  );

  return (
    <Card style={{ gap: space(4) }}>
      <Label style={{ marginBottom: 0 }}>Reminders</Label>
      {row('Time to punch out', 'At your punch-out time, with a Punch out button.', reminders.leave, 'leave')}
      {row(
        'Forgot to punch in?',
        'On workdays, if you haven\'t punched in a while after your shift starts.',
        reminders.forgotIn,
        'forgotIn',
      )}
      {reminders.forgotIn && (
        <Row style={styles.between}>
          <Text style={{ color: c.textDim, flex: 1 }}>After shift start</Text>
          <Stepper
            value={reminders.forgotInMin}
            onChange={forgotInMin => set({ forgotInMin })}
            step={15}
            min={15}
            max={180}
            format={m => `${m} min`}
          />
        </Row>
      )}
      {row(
        'Still punched in?',
        '3 hours after your punch-out time, in case you left without punching out.',
        reminders.stillIn,
        'stillIn',
      )}

      {anyOn && !status.notifications && (
        <View style={[styles.notice, { backgroundColor: c.surfaceAlt }]}>
          <Text style={{ color: c.warning, fontWeight: '600' }}>Notifications are off</Text>
          <Text style={{ color: c.textDim, lineHeight: 19 }}>Reminders won't show until you allow notifications.</Text>
          <Button
            title="Turn on notifications"
            onPress={async () => {
              await enableNotifications();
              refresh();
            }}
          />
        </View>
      )}
      {IS_ANDROID && anyOn && status.notifications && !status.exactAlarms && (
        <View style={[styles.notice, { backgroundColor: c.surfaceAlt }]}>
          <Text style={{ color: c.text, fontWeight: '600' }}>Reminders may be up to 10 minutes late</Text>
          <Text style={{ color: c.textDim, lineHeight: 19 }}>
            Without this, Android can deliver reminders up to 10 minutes late. Allow "Alarms & reminders" for PunchTime to get them on the minute.
          </Text>
          <Button title="Allow exact timing" kind="secondary" onPress={() => openSystemSettings('exactAlarms')} />
        </View>
      )}
    </Card>
  );
}

/** iOS ends a Live Activity this long after it starts. */
const IOS_ACTIVITY_LIMIT_SEC = 8 * 3600;

export function LiveCountdownCard() {
  const c = useTheme();
  const on = useAppStore(s => s.settings.liveCountdown);
  const schedule = useAppStore(s => s.schedule);
  const updateSettings = useAppStore(s => s.updateSettings);
  const [status, refresh] = useSystemStatus();
  const longest = Math.max(0, ...Object.values(schedule).filter(d => d.enabled).map(shiftSpanSec));

  const toggle = async (v: boolean) => {
    updateSettings({ liveCountdown: v });
    if (v && IS_ANDROID && !status.notifications) {
      await enableNotifications();
      refresh();
    }
  };

  return (
    <Card style={{ gap: space(3) }}>
      <Label style={{ marginBottom: 0 }}>{IS_ANDROID ? 'Live countdown' : 'Live Activity'}</Label>
      <Row style={styles.between}>
        <Text style={[styles.lbl, styles.flex, { color: c.text }]}>
          {IS_ANDROID ? 'Show while punched in' : 'Show on Lock Screen'}
        </Text>
        <Switch value={on} onValueChange={toggle} trackColor={{ true: c.accent, false: c.surfaceAlt }} />
      </Row>
      <Text style={{ color: c.textDim, lineHeight: 19 }}>
        {IS_ANDROID
          ? 'A notification that counts down to your punch-out time while you work, with Punch out and break buttons. On Android 16 it also shows as a chip in the status bar and in the Now Bar.'
          : 'A countdown to your punch-out time on the Lock Screen and in the Dynamic Island while you work, with a Punch out button. It starts and ends with your punches, from the app, widgets or Control Center.'}
      </Text>
      {!IS_ANDROID && (
        <View style={[styles.notice, { backgroundColor: c.surfaceAlt }]}>
          <Text style={{ color: c.text, fontWeight: '600' }}>iOS stops it after 8 hours</Text>
          <Text style={{ color: c.textDim, lineHeight: 19 }}>
            {longest > IOS_ACTIVITY_LIMIT_SEC
              ? `Your longest shift is ${duration(longest)}, so the Live Activity will disappear before your punch-out time. Opening PunchTime starts a new one, and your widgets keep counting.`
              : 'If a day runs longer than that, the Live Activity disappears before your punch-out time. Opening PunchTime starts a new one, and your widgets keep counting.'}
          </Text>
        </View>
      )}
      {on && IS_ANDROID && !status.notifications && (
        <View style={[styles.notice, { backgroundColor: c.surfaceAlt }]}>
          <Text style={{ color: c.warning, fontWeight: '600' }}>Notifications are off</Text>
          <Text style={{ color: c.textDim, lineHeight: 19 }}>The countdown can't show until you allow notifications.</Text>
          <Button
            title="Turn on notifications"
            onPress={async () => {
              await enableNotifications();
              refresh();
            }}
          />
        </View>
      )}
      {on && status.liveUpdates === false && (IS_ANDROID ? status.notifications : true) && (
        <View style={[styles.notice, { backgroundColor: c.surfaceAlt }]}>
          <Text style={{ color: c.text, fontWeight: '600' }}>
            {IS_ANDROID ? 'Live Updates are off for PunchTime' : 'Live Activities are off for PunchTime'}
          </Text>
          <Text style={{ color: c.textDim, lineHeight: 19 }}>
            {IS_ANDROID
              ? 'The countdown still shows in your notifications, but not as a status bar chip or in the Now Bar.'
              : 'Turn on Live Activities for PunchTime in Settings to see the countdown.'}
          </Text>
          <Button
            title={IS_ANDROID ? 'Allow Live Updates' : 'Open settings'}
            kind="secondary"
            onPress={() => openSystemSettings('liveUpdates')}
          />
        </View>
      )}
    </Card>
  );
}

export function QuickPunchCard() {
  const c = useTheme();
  const [status, refresh] = useSystemStatus();
  const [busy, setBusy] = useState(false);
  const text = { color: c.text, lineHeight: 21 };

  if (!IS_ANDROID) {
    return (
      <Card style={{ gap: space(3) }}>
        <Label style={{ marginBottom: 0 }}>Quick punch</Label>
        <Text style={text}>
          <Text style={styles.bold}>Control Center and Lock Screen (iOS 18+):</Text> add the PunchTime control from Control Center, or swap the flashlight or camera button on your Lock Screen for it. One tap punches in or out.
        </Text>
        <Text style={text}>
          <Text style={styles.bold}>Action button:</Text> Settings, Action Button, Controls, then PunchTime.
        </Text>
        <Text style={text}>
          <Text style={styles.bold}>App icon:</Text> long-press PunchTime on your Home Screen for Punch in, Punch out and break shortcuts.
        </Text>
      </Card>
    );
  }

  const toggleTile = async (on: boolean) => {
    setBusy(true);
    try {
      await setTileEnabled(on);
    } finally {
      refresh();
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: space(3) }}>
      <Label style={{ marginBottom: 0 }}>Quick punch</Label>
      <Row style={styles.between}>
        <Text style={[styles.lbl, styles.flex, { color: c.text }]}>Show in Quick Settings</Text>
        <Switch
          value={status.tileAdded}
          disabled={busy}
          onValueChange={toggleTile}
          trackColor={{ true: c.accent, false: c.surfaceAlt }}
        />
      </Row>
      <Text style={{ color: c.textDim, lineHeight: 19 }}>
        {status.tileAdded
          ? 'Swipe down from the top of the screen and tap PunchTime to punch in or out. It works on the lock screen too, without unlocking.'
          : status.canAddTile
          ? 'Adds a PunchTime button to the panel you get by swiping down from the top of the screen.'
          : 'Turn this on, then open Quick Settings, tap the pencil (edit) button and drag PunchTime into your tiles.'}
      </Text>
      <Text style={text}>
        <Text style={styles.bold}>App icon:</Text> long-press PunchTime on your home screen for Punch in, Punch out and break shortcuts. Drag one out to make its own icon.
      </Text>
    </Card>
  );
}

/** Android: offer exact alarms once, so "Time to punch out" isn't up to 10 minutes late. */
export function promptExactAlarms(): void {
  showDialog({
    title: 'Get reminders on time',
    message:
      'To save battery, Android can hold reminders back by up to 10 minutes. Allow "Alarms & reminders" for PunchTime so "Time to punch out" arrives on the minute.\n\nThis costs no extra battery: PunchTime sets at most three reminders a day.',
    buttons: [
      { text: 'Not now', style: 'cancel' },
      { text: 'Allow', onPress: () => openSystemSettings('exactAlarms') },
    ],
  });
}

const styles = StyleSheet.create({
  between: { justifyContent: 'space-between' },
  lbl: { fontSize: 16, fontWeight: '500' },
  flex: { flex: 1, marginRight: space(3) },
  bold: { fontWeight: '700' },
  notice: { borderRadius: 12, padding: space(3), gap: space(2) },
});
