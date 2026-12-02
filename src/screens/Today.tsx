import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppStore } from '../store/useAppStore';
import { useNow } from '../hooks/useNow';
import { showDialog } from '../components/Dialog';
import {
  breakTotalSec,
  expectedOut,
  isOnBreak,
  leaveReductionSec,
  liveOvertimeSec,
  needsFix,
  overtimeSec,
  progress,
  workedSec,
} from '../domain/time';
import {
  clock,
  countdown,
  dateKey,
  duration,
  hmLabel,
  keyToDate,
} from '../domain/format';
import type { LeaveType, Weekday } from '../domain/types';
import { Ring } from '../components/Ring';
import { Button, Card, Label, Segmented } from '../components/ui';
import { CheckIcon } from '../components/Icons';
import { space, useTheme } from '../theme';
import type { RootStack } from '../navigation';

type Phase = 'idle' | 'working' | 'break' | 'done' | 'leave';

export function TodayScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation<NativeStackNavigationProp<RootStack>>();
  const now = useNow(1000);
  const key = dateKey(new Date(now * 1000));

  const {
    today,
    schedule,
    settings,
    history,
    newRecord,
    punchIn,
    punchOut,
    resume,
    startBreak,
    endBreak,
    setLeave,
    hydrate,
  } = useAppStore();

  // Midnight passed while the app was open → roll the day over.
  useEffect(() => {
    if (today && today.date !== key) {
      hydrate();
    }
  }, [today, key, hydrate]);

  const rec = today?.date === key ? today : null;
  const view = rec ?? newRecord(key);
  const day = schedule[keyToDate(key).getDay() as Weekday];

  const phase: Phase = !rec?.punchIn
    ? view.leave === 'full'
      ? 'leave'
      : 'idle'
    : rec.punchOut
    ? 'done'
    : isOnBreak(rec)
    ? 'break'
    : 'working';

  const out = rec?.punchIn ? expectedOut(rec, now) : undefined;
  const remaining = out != null ? out - now : undefined;
  const overtime = remaining != null && remaining < 0;

  // ── Punch-in confirmation (Reanimated layout animations, UI thread) ──
  const [celebrate, setCelebrate] = useState(false);
  const popTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (popTimer.current) {
      clearTimeout(popTimer.current);
    }
  }, []);
  const playPop = () => {
    setCelebrate(true);
    if (popTimer.current) {
      clearTimeout(popTimer.current);
    }
    popTimer.current = setTimeout(() => setCelebrate(false), 1400);
  };

  const onPunchIn = () => {
    punchIn();
    playPop();
  };

  const onPunchOut = () => {
    if (remaining != null && remaining > 15 * 60) {
      showDialog({
        title: 'Punch out early?',
        message: `You still have ${duration(remaining)} left today.`,
        buttons: [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Punch out', style: 'destructive', onPress: () => punchOut() },
        ],
      });
    } else {
      punchOut();
    }
  };

  const fixDays = useMemo(
    () =>
      Object.values(history)
        .filter(r => needsFix(r, key))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [history, key],
  );

  const ringColor =
    phase === 'break'
      ? c.warning
      : phase === 'done' || overtime
      ? c.success
      : c.accent;

  const shiftLabel = day.enabled
    ? `${hmLabel(day.start)} – ${hmLabel(day.end)}`
    : 'Day off';

  const reduce = (l: LeaveType) => leaveReductionSec(l, day, settings);

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{
        paddingTop: insets.top + space(4),
        paddingHorizontal: space(5),
        paddingBottom: space(10),
        gap: space(5),
      }}>
      <View>
        <Text style={{ color: c.textDim, fontSize: 15, fontWeight: '600' }}>
          {keyToDate(key).toLocaleDateString(undefined, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </Text>
        <Text style={{ color: c.text, fontSize: 15, marginTop: 2 }}>
          Shift {shiftLabel}
        </Text>
      </View>

      {fixDays.length > 0 && (
        <Pressable
          onPress={() => nav.navigate('DayEdit', { date: fixDays[0].date })}
          accessibilityRole="button"
          style={[styles.banner, { backgroundColor: c.warning + '22', borderColor: c.warning }]}>
          <Text style={{ color: c.text, fontWeight: '600' }}>
            Missing punch-out on{' '}
            {keyToDate(fixDays[0].date).toLocaleDateString(undefined, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            })}
            {fixDays.length > 1 ? ` (+${fixDays.length - 1} more)` : ''}. Tap to fix.
          </Text>
        </Pressable>
      )}

      {/* ── Ring ─────────────────────────────────────────── */}
      <View style={{ alignItems: 'center', marginVertical: space(2) }}>
        <Ring
          size={280}
          stroke={18}
          // Minute resolution: ~1px of ring per minute, so finer updates are wasted frames.
          progress={rec ? progress(rec, Math.floor(now / 60) * 60) : 0}
          color={ringColor}
          track={c.ringTrack}>
          {celebrate ? (
            <Animated.View
              key="pop"
              entering={ZoomIn.springify().damping(12)}
              exiting={FadeOut.duration(200)}
              style={{ alignItems: 'center' }}>
              <View style={[styles.checkBubble, { backgroundColor: c.accent }]}>
                <CheckIcon color={c.accentText} size={48} />
              </View>
              <Text style={[styles.ringSub, { color: c.text, marginTop: space(3) }]}>
                Punched in at {clock(rec?.punchIn)}
              </Text>
            </Animated.View>
          ) : (
            <Animated.View key={phase} entering={FadeIn.duration(300)}>
              <RingCenter
                phase={phase}
                now={now}
                remaining={remaining}
                requiredSpan={view.requiredSpanSec}
                rec={rec}
              />
            </Animated.View>
          )}
        </Ring>
      </View>

      {/* ── In / Out row ─────────────────────────────────── */}
      <View style={styles.inOut}>
        <Stat label="In" value={clock(rec?.punchIn)} />
        <Stat
          label={phase === 'done' ? 'Out' : 'Expected out'}
          value={
            phase === 'done'
              ? clock(rec?.punchOut)
              : out
              ? clock(out)
              : view.requiredSpanSec
              ? clock(now + view.requiredSpanSec)
              : '--:--'
          }
          dim={!out && phase !== 'done'}
        />
        <Stat
          label="Breaks"
          value={rec ? duration(breakTotalSec(rec.breaks, now)) : '0m'}
        />
      </View>

      {/* ── Primary actions ──────────────────────────────── */}
      <Animated.View key={phase} entering={FadeInDown.duration(250)} style={{ gap: space(3) }}>
        {phase === 'idle' || phase === 'leave' ? (
          <Button big title="Punch in" onPress={onPunchIn} />
        ) : phase === 'working' ? (
          <>
            <Button big title="Punch out" onPress={onPunchOut} kind={overtime ? 'primary' : 'secondary'} />
            <Button title="Start break" kind="ghost" onPress={startBreak} />
          </>
        ) : phase === 'break' ? (
          <>
            <Button big title="End break" onPress={endBreak} />
            <Button title="Punch out" kind="ghost" onPress={onPunchOut} />
          </>
        ) : (
          <Button title="Resume working" kind="secondary" onPress={resume} />
        )}
      </Animated.View>

      {/* ── Leave ────────────────────────────────────────── */}
      <Card>
        <Label>Leave today</Label>
        <Segmented<LeaveType>
          value={view.leave}
          onChange={l => setLeave(l)}
          options={[
            { value: 'none', label: 'None' },
            { value: 'short', label: 'Short', sub: duration(reduce('short')) },
            { value: 'half', label: 'Half', sub: duration(reduce('half')) },
            { value: 'full', label: 'Full', sub: 'Day' },
          ]}
        />
      </Card>

      {rec?.punchIn != null && (
        <Pressable onPress={() => nav.navigate('DayEdit', { date: key })} accessibilityRole="button">
          <Text style={{ color: c.accent, textAlign: 'center', fontWeight: '600' }}>
            Edit today's times
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function RingCenter({
  phase,
  now,
  remaining,
  requiredSpan,
  rec,
}: {
  phase: Phase;
  now: number;
  remaining?: number;
  requiredSpan: number;
  rec: ReturnType<typeof useAppStore.getState>['today'];
}) {
  const c = useTheme();
  const big = (t: string, color = c.text) => (
    <Text style={[styles.big, { color }]} accessibilityRole="timer">
      {t}
    </Text>
  );
  const sub = (t: string, color = c.textDim) => (
    <Text style={[styles.ringSub, { color }]}>{t}</Text>
  );

  switch (phase) {
    case 'idle':
      return (
        <View style={{ alignItems: 'center' }}>
          {sub('Not punched in')}
          {big(requiredSpan ? duration(requiredSpan) : 'Off')}
          {sub(requiredSpan ? `In now → out ${clock(now + requiredSpan)}` : 'No work scheduled')}
        </View>
      );
    case 'leave':
      return (
        <View style={{ alignItems: 'center' }}>
          {big('On leave')}
          {sub('Enjoy your day')}
        </View>
      );
    case 'break': {
      const open = rec!.breaks[rec!.breaks.length - 1];
      return (
        <View style={{ alignItems: 'center' }}>
          {sub('On break', c.warning)}
          {big(countdown(now - open.start))}
          {sub(`${countdown(Math.max(0, remaining ?? 0))} work left`)}
        </View>
      );
    }
    case 'working':
      return remaining != null && remaining < 0 ? (
        <View style={{ alignItems: 'center' }}>
          {sub('Overtime', c.success)}
          {big(`+${countdown(Math.max(0, liveOvertimeSec(rec!, now) ?? -remaining))}`, c.success)}
          {sub("You're done for today")}
        </View>
      ) : (
        <View style={{ alignItems: 'center' }}>
          {sub('Remaining')}
          {big(countdown(remaining ?? 0))}
          {sub(`Worked ${duration(workedSec(rec!, now))}`)}
        </View>
      );
    case 'done': {
      const ot = overtimeSec(rec!) ?? 0;
      return (
        <View style={{ alignItems: 'center' }}>
          {sub('Worked')}
          {big(duration(workedSec(rec!, now)))}
          {sub(
            ot >= 0 ? `${duration(ot, true)} overtime` : `${duration(-ot)} short`,
            ot >= 0 ? c.success : c.danger,
          )}
        </View>
      );
    }
  }
}

function Stat({ label, value, dim }: { label: string; value: string; dim?: boolean }) {
  const c = useTheme();
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text style={{ color: c.textDim, fontSize: 12, fontWeight: '600', textTransform: 'uppercase' }}>
        {label}
      </Text>
      <Text style={{ color: dim ? c.textDim : c.text, fontSize: 18, fontWeight: '700', marginTop: 4 }}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  big: {
    fontSize: 46,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
    marginVertical: 4,
  },
  ringSub: { fontSize: 14, fontWeight: '600' },
  inOut: { flexDirection: 'row' },
  banner: { borderWidth: 1, borderRadius: 12, padding: space(3) },
  checkBubble: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
