import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAppStore } from '../store/useAppStore';
import type { ThemePref, WeekSchedule } from '../domain/types';
import { duration, hmLabel, WEEKDAY_SHORT } from '../domain/format';
import { Button, Card, Label, Row, Segmented, Stepper, Title } from '../components/ui';
import { ScheduleEditor } from '../components/ScheduleEditor';
import { ChevronIcon } from '../components/Icons';
import { space, useTheme } from '../theme';
import type { RootStack } from '../navigation';

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function SettingsScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation<NativeStackNavigationProp<RootStack>>();
  const { settings, schedule, updateSettings, resetAll } = useAppStore();

  const workdays = ([1, 2, 3, 4, 5, 6, 0] as const).filter(d => schedule[d].enabled);
  const first = workdays[0] != null ? schedule[workdays[0]] : null;

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{
        paddingTop: insets.top + space(4),
        paddingHorizontal: space(5),
        paddingBottom: space(12),
        gap: space(4),
      }}>
      <Title>Settings</Title>

      <Pressable onPress={() => nav.navigate('Schedule')} accessibilityRole="button">
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Label style={{ marginBottom: 4 }}>Work schedule</Label>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>
                {first ? `${hmLabel(first.start)} – ${hmLabel(first.end)}` : 'No work days'}
              </Text>
              <Text style={{ color: c.textDim, marginTop: 2 }}>
                {workdays.map(d => WEEKDAY_SHORT[d]).join(', ') || '—'}
              </Text>
            </View>
            <ChevronIcon color={c.textDim} />
          </Row>
        </Card>
      </Pressable>

      <Card style={{ gap: space(4) }}>
        <Label style={{ marginBottom: 0 }}>Leave</Label>
        <Row style={styles.between}>
          <Text style={[styles.lbl, { color: c.text }]}>Short leave</Text>
          <Stepper
            value={settings.shortLeaveMin}
            onChange={v => updateSettings({ shortLeaveMin: v })}
            min={15}
            format={m => duration(m * 60)}
          />
        </Row>
        <View style={{ gap: space(2) }}>
          <Row style={styles.between}>
            <Text style={[styles.lbl, { color: c.text }]}>Half day</Text>
            <Row>
              <Text style={{ color: c.textDim }}>Half of shift</Text>
              <Switch
                value={settings.halfDayMin == null}
                onValueChange={auto => updateSettings({ halfDayMin: auto ? null : 270 })}
                trackColor={{ true: c.accent, false: c.surfaceAlt }}
              />
            </Row>
          </Row>
          {settings.halfDayMin != null && (
            <Row style={{ justifyContent: 'flex-end' }}>
              <Stepper
                value={settings.halfDayMin}
                onChange={v => updateSettings({ halfDayMin: v })}
                min={15}
                format={m => duration(m * 60)}
              />
            </Row>
          )}
        </View>
      </Card>

      <Card style={{ gap: space(3) }}>
        <Label style={{ marginBottom: 0 }}>App theme</Label>
        <Segmented value={settings.theme} options={THEMES} onChange={theme => updateSettings({ theme })} />
        <Label style={{ marginBottom: 0, marginTop: space(2) }}>Widget theme</Label>
        <Segmented
          value={settings.widgetTheme}
          options={THEMES}
          onChange={widgetTheme => updateSettings({ widgetTheme })}
        />
      </Card>

      <Card>
        <Label>Widgets</Label>
        <Text style={{ color: c.text, lineHeight: 21 }}>
          {Platform.OS === 'ios'
            ? 'Home Screen: long-press → Edit → Add Widget → PunchTime. There are three: Remaining, Punch and Combo.\n\nLock Screen: long-press it → Customize → Lock Screen → tap the widget area.\n\nTapping Punch punches you in right away. The app does not open.'
            : 'Home screen: long-press → Widgets → PunchTime. There are four: Remaining, Punch, Mini combo (all 2×1) and Combo (2×2). Resize any of them to 1 row for a compact pill, or make it bigger for the full card.\n\nLock screen (Android 16 QPR2+ / One UI 8 where supported): long-press the lock screen → Add widgets. On Samsung, if PunchTime isn\'t listed, add it through Good Lock → LockStar → App widgets.\n\nTapping Punch punches you in right away. The app does not open, even on the lock screen.'}
        </Text>
      </Card>

      <Button
        title="Reset all data"
        kind="ghost"
        onPress={() =>
          Alert.alert('Reset everything?', 'Your schedule, history and settings will be deleted.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Reset', style: 'destructive', onPress: resetAll },
          ])
        }
      />
    </ScrollView>
  );
}

export function ScheduleScreen({ navigation }: NativeStackScreenProps<RootStack, 'Schedule'>) {
  const c = useTheme();
  const saved = useAppStore(s => s.schedule);
  const save = useAppStore(s => s.saveSchedule);
  const [draft, setDraft] = useState<WeekSchedule>(saved);
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: space(5), gap: space(4), paddingBottom: space(12) }}>
      <ScheduleEditor value={draft} onChange={setDraft} />
      <Button
        big
        title="Save schedule"
        onPress={() => {
          save(draft);
          navigation.goBack();
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  between: { justifyContent: 'space-between' },
  lbl: { fontSize: 16, fontWeight: '500' },
});
