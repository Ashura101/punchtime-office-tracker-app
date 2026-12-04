import React, { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, usePreventRemove, type NavigationAction } from '@react-navigation/native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAppStore } from '../store/useAppStore';
import type { ThemePref, WeekSchedule, WidgetStyle, WidgetTheme } from '../domain/types';
import { duration, hmLabel, WEEKDAY_SHORT } from '../domain/format';
import { Button, Card, Label, Row, Segmented, Stepper, Title } from '../components/ui';
import { ScheduleEditor } from '../components/ScheduleEditor';
import { ChevronIcon } from '../components/Icons';
import { showDialog } from '../components/Dialog';
import { LiveCountdownCard, QuickPunchCard, RemindersCard } from '../components/SettingsCards';
import { space, useTheme } from '../theme';
import type { RootStack } from '../navigation';
import { version as APP_VERSION } from '../../package.json';
import { KEYS, readJSON, type WallpaperInfo, type WallpaperSource } from '../native/sharedStore';

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const IS_ANDROID = Platform.OS === 'android';

const WIDGET_THEMES: { value: WidgetTheme; label: string }[] = [
  ...THEMES,
  ...(IS_ANDROID ? [{ value: 'wallpaper' as const, label: 'Wallpaper' }] : []),
];

const WIDGET_STYLES: { value: WidgetStyle; label: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'glass', label: 'Glass' },
  { value: 'frosted', label: 'Frosted' },
  { value: 'outline', label: 'Outline' },
  { value: 'minimal', label: 'Minimal' },
];

const SOURCE_LABEL: Record<WallpaperSource['source'], string> = {
  samsung: 'Samsung colours',
  lock: 'lock-screen wallpaper',
  home: 'home-screen wallpaper',
  palette: 'system colour palette',
  none: 'nothing (using System)',
};

/** Reads what the widgets used for "Wallpaper" colours; they write it while re-rendering. */
function useWallpaperInfo(active: boolean, deps: unknown[]): WallpaperInfo | null {
  const [info, setInfo] = useState<WallpaperInfo | null>(null);
  useEffect(() => {
    if (!active) {
      return;
    }
    // Widgets re-render asynchronously after a settings change.
    const read = () => setInfo(readJSON<WallpaperInfo>(KEYS.wallpaperInfo));
    read();
    const t = setTimeout(read, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ...deps]);
  return active ? info : null;
}

const STYLE_HINT: Record<WidgetStyle, string> = {
  solid: 'Opaque background. Easiest to read.',
  glass: 'See-through background tinted with the widget colours.',
  frosted: 'Milky see-through fill with a bright rim.',
  outline: 'Thin border, no fill. With Wallpaper colours, the border takes the wallpaper colour.',
  minimal: 'Text and icons only, with a soft shadow. Blends in like the clock.',
};

export function SettingsScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation<NativeStackNavigationProp<RootStack>>();
  const { settings, schedule, updateSettings, resetAll } = useAppStore();

  const workdays = ([1, 2, 3, 4, 5, 6, 0] as const).filter(d => schedule[d].enabled);
  const first = workdays[0] != null ? schedule[workdays[0]] : null;
  const wpInfo = useWallpaperInfo(IS_ANDROID && settings.widgetTheme === 'wallpaper', [
    settings.widgetStyle,
  ]);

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
                {workdays.map(d => WEEKDAY_SHORT[d]).join(', ') || 'None'}
              </Text>
            </View>
            <ChevronIcon color={c.textDim} />
          </Row>
        </Card>
      </Pressable>

      <Pressable onPress={() => nav.navigate('Data')} accessibilityRole="button">
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Label style={{ marginBottom: 4 }}>Backup & export</Label>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>Back up, restore, timesheets</Text>
              <Text style={{ color: settings.lastBackupAt ? c.textDim : c.warning, marginTop: 2 }}>
                {settings.lastBackupAt
                  ? `Last backup ${new Date(settings.lastBackupAt * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
                  : 'No backup yet'}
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
        <Label style={{ marginBottom: 0 }}>Arriving early</Label>
        <Row style={styles.between}>
          <Text style={[styles.lbl, styles.flex, { color: c.text }]}>Arriving early lets me leave early</Text>
          <Switch
            value={settings.earlyLeave}
            onValueChange={earlyLeave => updateSettings({ earlyLeave })}
            trackColor={{ true: c.accent, false: c.surfaceAlt }}
          />
        </Row>
        <Text style={{ color: c.textDim, lineHeight: 19 }}>
          {settings.earlyLeave
            ? `Punch in 15 min early and your punch-out moves 15 min earlier${first ? ` (before ${hmLabel(first.end)})` : ''}.`
            : `Punch-out is never before your shift end${first ? ` (${hmLabel(first.end)})` : ''}, even if you arrive early. Arriving late still pushes it later. Leave moves it earlier.`}
        </Text>
        {!settings.earlyLeave && (
          <>
            <Row style={[styles.between, { marginTop: space(2) }]}>
              <Text style={[styles.lbl, styles.flex, { color: c.text }]}>Count early arrival as overtime</Text>
              <Switch
                value={settings.earlyOvertime}
                onValueChange={earlyOvertime => updateSettings({ earlyOvertime })}
                trackColor={{ true: c.accent, false: c.surfaceAlt }}
              />
            </Row>
            <Text style={{ color: c.textDim, lineHeight: 19 }}>
              {settings.earlyOvertime
                ? 'Time before your shift starts is added to your worked time and overtime.'
                : 'Worked time starts at your shift start, not when you punch in early.'}
            </Text>
          </>
        )}
      </Card>

      <LiveCountdownCard />
      <RemindersCard />

      <Card style={{ gap: space(3) }}>
        <Label style={{ marginBottom: 0 }}>App theme</Label>
        <Segmented value={settings.theme} options={THEMES} onChange={theme => updateSettings({ theme })} />
      </Card>

      <Card style={{ gap: space(3) }}>
        <Label style={{ marginBottom: 0 }}>Widget colours</Label>
        <Segmented
          value={settings.widgetTheme}
          options={WIDGET_THEMES}
          onChange={widgetTheme => updateSettings({ widgetTheme })}
        />
        {settings.widgetTheme === 'wallpaper' && (
          <Text style={{ color: c.textDim, lineHeight: 19 }}>
            Lock-screen widgets take their colours and text contrast from the lock-screen wallpaper, home-screen widgets from the home wallpaper. After changing a wallpaper, open PunchTime once to update the widgets.
          </Text>
        )}
        {wpInfo && (
          <Text style={{ color: c.textDim, lineHeight: 19 }}>
            {(['lock', 'home'] as const)
              .filter(k => wpInfo[k]?.source)
              .map(k => {
                const w = wpInfo[k]!;
                return `${k === 'lock' ? 'Lock screen' : 'Home screen'}: ${SOURCE_LABEL[w.source]}${
                  w.color ? ` · ${w.color}` : ''
                }${w.darkText != null ? ` · ${w.darkText ? 'dark' : 'light'} text` : ''}${
                  w.notes.length ? `\n  Skipped: ${w.notes.join('; ')}` : ''
                }`;
              })
              .join('\n')}
          </Text>
        )}
        {IS_ANDROID && (
          <>
            <Label style={{ marginBottom: 0, marginTop: space(2) }}>Widget style</Label>
            <Segmented
              value={settings.widgetStyle}
              options={WIDGET_STYLES}
              onChange={widgetStyle => updateSettings({ widgetStyle })}
            />
            <Text style={{ color: c.textDim, lineHeight: 19 }}>{STYLE_HINT[settings.widgetStyle]}</Text>
            {settings.widgetStyle === 'glass' && (
              <Row style={styles.between}>
                <Text style={[styles.lbl, { color: c.text }]}>Opacity</Text>
                <Stepper
                  value={settings.widgetOpacity}
                  onChange={widgetOpacity => updateSettings({ widgetOpacity })}
                  step={10}
                  min={10}
                  max={90}
                  format={v => `${v}%`}
                />
              </Row>
            )}
            {settings.widgetStyle === 'frosted' && settings.widgetTheme === 'wallpaper' && (
              <Row style={styles.between}>
                <Text style={[styles.lbl, styles.flex, { color: c.text }]}>Tint with wallpaper colour</Text>
                <Switch
                  value={settings.widgetFrostedTint}
                  onValueChange={widgetFrostedTint => updateSettings({ widgetFrostedTint })}
                  trackColor={{ true: c.accent, false: c.surfaceAlt }}
                />
              </Row>
            )}
          </>
        )}
      </Card>

      <Card>
        <Label>Widgets</Label>
        <Text style={{ color: c.text, lineHeight: 21 }}>
          {Platform.OS === 'ios'
            ? 'Home Screen: long-press → Edit → Add Widget → PunchTime. There are three: Remaining, Punch and Combo.\n\nLock Screen: long-press it → Customize → Lock Screen → tap the widget area.\n\nTapping Punch punches you in right away. The app does not open.'
            : 'Home screen: long-press → Widgets → PunchTime. There are four: Remaining, Punch and Mini combo (compact 2×1 pills) and Combo (2×2 card).\n\nLock screen (Android 16 QPR2+ / One UI 8 where supported): long-press the lock screen → Add widgets. On Samsung, if PunchTime isn\'t listed, add it through Good Lock → LockStar → App widgets.\n\nTapping Punch punches you in right away. The app does not open, even on the lock screen.'}
        </Text>
      </Card>

      <QuickPunchCard />

      <Button
        title="Reset all data"
        kind="ghost"
        onPress={() =>
          showDialog({
            title: 'Reset everything?',
            message: 'Your schedule, history and settings will be deleted. Make a backup first if you might want them back.',
            buttons: [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Reset', style: 'destructive', onPress: resetAll },
            ],
          })
        }
      />
      <Text style={{ color: c.textDim, textAlign: 'center', fontSize: 12 }}>PunchTime {APP_VERSION}</Text>
    </ScrollView>
  );
}

export function ScheduleScreen({ navigation }: NativeStackScreenProps<RootStack, 'Schedule'>) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const saved = useAppStore(s => s.schedule);
  const save = useAppStore(s => s.saveSchedule);
  const [draft, setDraft] = useState<WeekSchedule>(saved);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  // Set once the user chose to leave (after Save or Discard); dispatched after the re-render,
  // so the guard below is already off when the navigation runs.
  const [exit, setExit] = useState<NavigationAction | null>(null);

  usePreventRemove(dirty && !exit, ({ data }) =>
    showDialog({
      title: 'Save changes to your schedule?',
      message: 'You applied changes that are not saved yet.',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => setExit(data.action) },
        {
          text: 'Save',
          onPress: () => {
            save(draft);
            setExit(data.action);
          },
        },
      ],
    }),
  );
  useEffect(() => {
    if (exit) {
      navigation.dispatch(exit);
    }
  }, [exit, navigation]);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView
        contentContainerStyle={{
          padding: space(5),
          gap: space(4),
          paddingBottom: space(12) + (dirty ? SAVE_BAR_SPACE + insets.bottom : 0),
        }}>
        <ScheduleEditor value={draft} onChange={setDraft} unsaved={dirty} />
      </ScrollView>
      {dirty && (
        <Animated.View
          entering={SlideInDown.duration(220)}
          exiting={SlideOutDown.duration(180)}
          style={[
            styles.saveBar,
            {
              backgroundColor: c.surface,
              borderColor: c.border,
              paddingBottom: space(3) + insets.bottom,
            },
          ]}>
          <Text style={[styles.flex, { color: c.text, fontWeight: '600' }]}>Unsaved changes</Text>
          <Button title="Discard" kind="secondary" onPress={() => setDraft(saved)} />
          <Button title="Save" onPress={() => save(draft)} />
        </Animated.View>
      )}
    </View>
  );
}

/** Room the floating save bar takes above the safe area, so the last row can scroll clear of it. */
const SAVE_BAR_SPACE = 72;

const styles = StyleSheet.create({
  between: { justifyContent: 'space-between' },
  lbl: { fontSize: 16, fontWeight: '500' },
  flex: { flex: 1, marginRight: space(3) },
  saveBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    paddingHorizontal: space(5),
    paddingTop: space(3),
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
