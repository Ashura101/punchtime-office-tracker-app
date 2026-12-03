import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppStore } from '../store/useAppStore';
import { needsFix, nowSec, overtimeBalance, overtimeSec, workedSec } from '../domain/time';
import { clock, dateKey, duration, keyToDate } from '../domain/format';
import type { DayRecord } from '../domain/types';
import { Card, Label, Title } from '../components/ui';
import { ChevronIcon } from '../components/Icons';
import { space, useTheme, type Palette } from '../theme';
import type { RootStack } from '../navigation';

const HEAD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function dotColor(r: DayRecord | undefined, todayKey: string, c: Palette) {
  if (!r) {
    return undefined;
  }
  if (needsFix(r, todayKey)) {
    return c.warning;
  }
  if (r.leave === 'full' && r.punchIn == null) {
    return c.info;
  }
  const ot = overtimeSec(r);
  if (ot == null) {
    return r.punchIn != null ? c.accent : r.leave !== 'none' ? c.info : undefined;
  }
  return ot >= 0 ? c.success : c.danger;
}

export function HistoryScreen() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const nav = useNavigation<NativeStackNavigationProp<RootStack>>();
  const history = useAppStore(s => s.history);
  const today = useAppStore(s => s.today);
  const todayKey = dateKey();
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const all = useMemo(() => {
    const m: Record<string, DayRecord> = { ...history };
    if (today) {
      m[today.date] = today;
    }
    return m;
  }, [history, today]);

  const now = nowSec();
  const prefix = dateKey(month).slice(0, 7);
  const monthRecs = Object.values(all)
    .filter(r => r.date.startsWith(prefix))
    .sort((a, b) => b.date.localeCompare(a.date));

  const monthWorked = monthRecs.reduce((t, r) => t + workedSec(r, now), 0);
  const monthOT = overtimeBalance(monthRecs);
  const balance = overtimeBalance(Object.values(all));

  // Mon-first grid
  const lead = (month.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(lead).fill(null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ];
  while (cells.length % 7) {
    cells.push(null);
  }

  const shift = (n: number) =>
    setMonth(m => new Date(m.getFullYear(), m.getMonth() + n, 1));

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{
        paddingTop: insets.top + space(4),
        paddingHorizontal: space(5),
        paddingBottom: space(10),
        gap: space(4),
      }}>
      <Title>History</Title>

      <View style={styles.statsRow}>
        <StatCard label="Balance" value={duration(balance, true)} color={balance >= 0 ? c.success : c.danger} />
        <StatCard label="This month" value={duration(monthWorked)} />
        <StatCard label="Month OT" value={duration(monthOT, true)} color={monthOT >= 0 ? c.success : c.danger} />
      </View>

      <Card>
        <View style={styles.monthHead}>
          <Pressable onPress={() => shift(-1)} hitSlop={12} accessibilityLabel="Previous month">
            <ChevronIcon color={c.text} left />
          </Pressable>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>
            {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </Text>
          <Pressable onPress={() => shift(1)} hitSlop={12} accessibilityLabel="Next month">
            <ChevronIcon color={c.text} />
          </Pressable>
        </View>
        {/* Explicit week rows of flex:1 cells: percentage widths in a wrapping row
            could round past the row width and push Sunday onto the next line. */}
        <View style={styles.week}>
          {HEAD.map((h, i) => (
            <Text key={i} style={[styles.cell, styles.head, { color: c.textDim }]}>
              {h}
            </Text>
          ))}
        </View>
        {Array.from({ length: cells.length / 7 }, (_, w) => (
          <View key={w} style={styles.week}>
            {cells.slice(w * 7, w * 7 + 7).map((d, j) => {
              const i = w * 7 + j;
              if (d == null) {
                return <View key={i} style={styles.cell} />;
              }
              const k = `${prefix}-${String(d).padStart(2, '0')}`;
              const dot = dotColor(all[k], todayKey, c);
              const isToday = k === todayKey;
              const future = k > todayKey;
              return (
                <Pressable
                  key={i}
                  style={styles.cell}
                  disabled={future}
                  onPress={() => nav.navigate('DayEdit', { date: k })}
                  accessibilityRole="button"
                  accessibilityLabel={keyToDate(k).toDateString()}>
                  <View
                    style={[
                      styles.dayNum,
                      isToday && { borderColor: c.accent, borderWidth: 2 },
                    ]}>
                    <Text style={{ color: future ? c.textDim : c.text, fontWeight: isToday ? '800' : '500' }}>
                      {d}
                    </Text>
                  </View>
                  <View style={[styles.dot, { backgroundColor: dot ?? 'transparent' }]} />
                </Pressable>
              );
            })}
          </View>
        ))}
        <View style={styles.legend}>
          {[
            ['Overtime', c.success],
            ['Short', c.danger],
            ['Leave', c.info],
            ['Fix', c.warning],
          ].map(([l, col]) => (
            <View key={l} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: col }]} />
              <Text style={{ color: c.textDim, fontSize: 12 }}>{l}</Text>
            </View>
          ))}
        </View>
      </Card>

      {monthRecs.length > 0 && (
        <Card style={{ paddingVertical: space(1) }}>
          {monthRecs.map((r, i) => {
            const ot = overtimeSec(r);
            const fix = needsFix(r, todayKey);
            return (
              <Pressable
                key={r.date}
                onPress={() => nav.navigate('DayEdit', { date: r.date })}
                accessibilityRole="button"
                style={[
                  styles.listRow,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
                ]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '600' }}>
                    {keyToDate(r.date).toLocaleDateString(undefined, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}
                    {r.leave !== 'none' ? `  ·  ${r.leave === 'full' ? 'Leave' : r.leave === 'half' ? 'Half day' : 'Short leave'}` : ''}
                  </Text>
                  <Text style={{ color: c.textDim, marginTop: 2 }}>
                    {r.punchIn != null ? `${clock(r.punchIn)} – ${r.punchOut ? clock(r.punchOut) : fix ? 'missing' : 'now'}` : 'No punches'}
                    {r.punchIn != null ? `  ·  ${duration(workedSec(r, now))}` : ''}
                  </Text>
                </View>
                <Text
                  style={{
                    fontWeight: '700',
                    color: fix ? c.warning : ot == null ? c.textDim : ot >= 0 ? c.success : c.danger,
                  }}>
                  {fix ? 'Fix' : ot == null ? '·' : duration(ot, true)}
                </Text>
              </Pressable>
            );
          })}
        </Card>
      )}
    </ScrollView>
  );
}

function StatCard({ label, value, color }: { label: string; value: string; color?: string }) {
  const c = useTheme();
  return (
    <Card style={{ flex: 1, padding: space(3) }}>
      <Label style={{ marginBottom: 4, fontSize: 11 }}>{label}</Label>
      <Text style={{ color: color ?? c.text, fontSize: 17, fontWeight: '800' }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: space(3) },
  monthHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space(3),
  },
  week: { flexDirection: 'row' },
  cell: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 4 },
  head: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  dayNum: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 2 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: space(4), marginTop: space(3) },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space(3) },
});
