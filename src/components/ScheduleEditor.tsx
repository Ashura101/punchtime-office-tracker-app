import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { DaySchedule, WeekSchedule, Weekday } from '../domain/types';
import { duration, hmLabel, WEEKDAY_LETTER, WEEKDAY_SHORT } from '../domain/format';
import { scheduledBreakSec, shiftSpanSec } from '../domain/time';
import { Button, Card, Chip, Label, Row, TimeField } from './ui';
import { space, useTheme } from '../theme';

const ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0]; // Mon-first

/**
 * Pick days → set hours (+ optional breaks) once → "Apply to selected days".
 * Repeat for any day that differs. Rows below show the result per day.
 */
export function ScheduleEditor({
  value,
  onChange,
  unsaved,
}: {
  value: WeekSchedule;
  onChange: (s: WeekSchedule) => void;
  /** Settings only: the edits aren't stored yet, so say so under "Applied". */
  unsaved?: boolean;
}) {
  const c = useTheme();
  const [selected, setSelected] = useState<Weekday[]>(
    ORDER.filter(d => value[d].enabled).length ? ORDER.filter(d => value[d].enabled) : [1, 2, 3, 4, 5],
  );
  const firstOn = ORDER.find(d => value[d].enabled) ?? 1;
  const [draft, setDraft] = useState<DaySchedule>({
    ...value[firstOn],
    enabled: true,
    breaks: value[firstOn].breaks.map(b => ({ ...b })),
  });
  const [applied, setApplied] = useState(false);

  const toggleDay = (d: Weekday) => {
    setApplied(false);
    setSelected(s => (s.includes(d) ? s.filter(x => x !== d) : [...s, d]));
  };

  const apply = () => {
    const next = { ...value };
    for (const d of selected) {
      next[d] = { ...draft, enabled: true, breaks: draft.breaks.map(b => ({ ...b })) };
    }
    onChange(next);
    setApplied(true);
  };

  const editDay = (d: Weekday) => {
    setSelected([d]);
    setDraft({ ...value[d], enabled: true, breaks: value[d].breaks.map(b => ({ ...b })) });
    setApplied(false);
  };

  const setDayEnabled = (d: Weekday, enabled: boolean) =>
    onChange({ ...value, [d]: { ...value[d], enabled } });

  const upd = (patch: Partial<DaySchedule>) => {
    setApplied(false);
    setDraft(x => ({ ...x, ...patch }));
  };

  const span = shiftSpanSec(draft);
  const brk = scheduledBreakSec(draft);

  return (
    <View style={{ gap: space(4) }}>
      <Card>
        <Label>Days</Label>
        <Row style={{ justifyContent: 'space-between', gap: 0 }}>
          {ORDER.map(d => (
            <Chip
              key={d}
              label={WEEKDAY_LETTER[d]}
              on={selected.includes(d)}
              onPress={() => toggleDay(d)}
            />
          ))}
        </Row>

        <View style={[styles.sep, { backgroundColor: c.border }]} />

        <Row style={styles.between}>
          <Text style={[styles.rowLabel, { color: c.text }]}>Punch in</Text>
          <TimeField value={draft.start} onChange={start => upd({ start })} />
        </Row>
        <Row style={[styles.between, { marginTop: space(3) }]}>
          <Text style={[styles.rowLabel, { color: c.text }]}>Punch out</Text>
          <TimeField value={draft.end} onChange={end => upd({ end })} />
        </Row>

        {draft.breaks.map((b, i) => (
          <View key={i} style={[styles.breakRow, { borderColor: c.border }]}>
            <Row style={styles.between}>
              <Text style={[styles.rowLabel, { color: c.text }]}>Break {i + 1}</Text>
              <Pressable
                onPress={() => upd({ breaks: draft.breaks.filter((_, j) => j !== i) })}
                accessibilityRole="button"
                hitSlop={10}>
                <Text style={{ color: c.danger, fontWeight: '600' }}>Remove</Text>
              </Pressable>
            </Row>
            <Row style={{ marginTop: space(2) }}>
              <TimeField
                value={b.start}
                onChange={start =>
                  upd({ breaks: draft.breaks.map((x, j) => (j === i ? { ...x, start } : x)) })
                }
              />
              <Text style={{ color: c.textDim }}>to</Text>
              <TimeField
                value={b.end}
                onChange={end =>
                  upd({ breaks: draft.breaks.map((x, j) => (j === i ? { ...x, end } : x)) })
                }
              />
            </Row>
          </View>
        ))}

        <Pressable
          onPress={() =>
            upd({ breaks: [...draft.breaks, { start: '13:30', end: '14:15' }] })
          }
          accessibilityRole="button"
          style={{ marginTop: space(4) }}>
          <Text style={{ color: c.accent, fontWeight: '700' }}>+ Add break (optional)</Text>
        </Pressable>

        <Text style={{ color: c.textDim, marginTop: space(3) }}>
          {duration(span)} shift{brk ? ` · ${duration(brk)} break · ${duration(span - brk)} work` : ''}
        </Text>

        <Button
          title={
            applied
              ? 'Applied ✓'
              : selected.length
              ? `Apply to ${selected.length === 7 ? 'all days' : selected.map(d => WEEKDAY_SHORT[d]).join(', ')}`
              : 'Select days above'
          }
          disabled={!selected.length}
          kind={applied ? 'secondary' : 'primary'}
          onPress={apply}
          style={{ marginTop: space(4) }}
        />
        {applied && unsaved && (
          <Text style={{ color: c.textDim, marginTop: space(2), textAlign: 'center' }}>
            Applied. Tap Save at the bottom to keep it.
          </Text>
        )}
      </Card>

      <Card style={{ paddingVertical: space(2) }}>
        {ORDER.map((d, i) => {
          const day = value[d];
          return (
            <Pressable
              key={d}
              onPress={() => day.enabled && editDay(d)}
              accessibilityRole="button"
              style={[
                styles.dayRow,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border },
              ]}>
              <Text style={[styles.dayName, { color: c.text }]}>{WEEKDAY_SHORT[d]}</Text>
              <Text style={{ flex: 1, color: day.enabled ? c.text : c.textDim }}>
                {day.enabled
                  ? `${hmLabel(day.start)} – ${hmLabel(day.end)}${
                      day.breaks.length ? ` · ${duration(scheduledBreakSec(day))} break` : ''
                    }`
                  : 'Day off'}
              </Text>
              <Switch
                value={day.enabled}
                onValueChange={v => setDayEnabled(d, v)}
                trackColor={{ true: c.accent, false: c.surfaceAlt }}
              />
            </Pressable>
          );
        })}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  sep: { height: StyleSheet.hairlineWidth, marginVertical: space(4) },
  between: { justifyContent: 'space-between' },
  rowLabel: { fontSize: 16, fontWeight: '500' },
  breakRow: {
    marginTop: space(4),
    paddingTop: space(3),
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space(3),
    gap: space(3),
  },
  dayName: { width: 40, fontWeight: '700' },
});
