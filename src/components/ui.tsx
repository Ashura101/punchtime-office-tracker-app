import React from 'react';
import {
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { radius, space, useTheme } from '../theme';
import { hmLabel } from '../domain/format';

export function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: c.surface, borderColor: c.border },
        style,
      ]}>
      {children}
    </View>
  );
}

export function Label({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  const c = useTheme();
  return <Text style={[styles.label, { color: c.textDim }, style]}>{children}</Text>;
}

export function Title({ children }: { children: React.ReactNode }) {
  const c = useTheme();
  return <Text style={[styles.title, { color: c.text }]}>{children}</Text>;
}

type BtnKind = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({
  title,
  onPress,
  kind = 'primary',
  big,
  style,
  disabled,
}: {
  title: string;
  onPress: () => void;
  kind?: BtnKind;
  big?: boolean;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  const c = useTheme();
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const bg =
    kind === 'primary'
      ? c.accent
      : kind === 'danger'
      ? c.danger
      : kind === 'secondary'
      ? c.surfaceAlt
      : 'transparent';
  const fg = kind === 'primary' || kind === 'danger' ? c.accentText : kind === 'ghost' ? c.accent : c.text;
  const to = (v: number) => {
    scale.value = withSpring(v, { damping: 14, stiffness: 400 });
  };
  return (
    <Animated.View style={[pressStyle, style]}>
      <Pressable
        disabled={disabled}
        onPressIn={() => to(0.96)}
        onPressOut={() => to(1)}
        onPress={onPress}
        accessibilityRole="button"
        style={[
          styles.btn,
          big && styles.btnBig,
          { backgroundColor: bg, opacity: disabled ? 0.5 : 1 },
        ]}>
        <Text style={[styles.btnText, big && styles.btnTextBig, { color: fg }]}>
          {title}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; sub?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const c = useTheme();
  return (
    <View style={[styles.seg, { backgroundColor: c.surfaceAlt }]}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[
              styles.segItem,
              on && { backgroundColor: c.surface, ...styles.segOn },
            ]}>
            <Text style={[styles.segText, { color: on ? c.text : c.textDim }]}>
              {o.label}
            </Text>
            {o.sub ? (
              <Text style={[styles.segSub, { color: c.textDim }]}>{o.sub}</Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({
  label,
  on,
  onPress,
  size = 40,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  size?: number;
}) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      style={[
        styles.chip,
        {
          width: size,
          height: size,
          backgroundColor: on ? c.accent : c.surfaceAlt,
        },
      ]}>
      <Text style={{ color: on ? c.accentText : c.textDim, fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
}

const hmToDate = (hm: string) => {
  const [h, m] = hm.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
};
const dateToHM = (d: Date) =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** A tappable time value. iOS: native compact picker; Android: dialog. */
export function TimeField({
  value,
  onChange,
  placeholder = 'Set',
}: {
  value: string | undefined;
  onChange: (hm: string) => void;
  placeholder?: string;
}) {
  const c = useTheme();
  if (Platform.OS === 'ios' && value) {
    return (
      <DateTimePicker
        mode="time"
        display="compact"
        value={hmToDate(value)}
        themeVariant={c.dark ? 'dark' : 'light'}
        accentColor={c.accent}
        onChange={(_, d) => d && onChange(dateToHM(d))}
      />
    );
  }
  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        mode: 'time',
        value: hmToDate(value ?? dateToHM(new Date())),
        onChange: (e, d) => e.type === 'set' && d && onChange(dateToHM(d)),
      });
    } else {
      onChange(dateToHM(new Date()));
    }
  };
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      style={[styles.timeField, { backgroundColor: c.surfaceAlt }]}>
      <Text style={{ color: value ? c.text : c.accent, fontSize: 16, fontWeight: '600' }}>
        {value ? hmLabel(value) : placeholder}
      </Text>
    </Pressable>
  );
}

export function Row({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Stepper({
  value,
  onChange,
  step = 15,
  min = 0,
  max = 24 * 60,
  format,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  format: (v: number) => string;
}) {
  const c = useTheme();
  const btn = (label: string, d: number) => (
    <Pressable
      onPress={() => onChange(Math.min(max, Math.max(min, value + d)))}
      accessibilityRole="button"
      accessibilityLabel={d > 0 ? 'Increase' : 'Decrease'}
      style={[styles.stepBtn, { backgroundColor: c.surfaceAlt }]}>
      <Text style={{ color: c.text, fontSize: 20, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={styles.row}>
      {btn('−', -step)}
      <Text style={{ color: c.text, fontSize: 16, fontWeight: '600', minWidth: 76, textAlign: 'center' }}>
        {format(value)}
      </Text>
      {btn('+', step)}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space(4),
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: space(2),
  },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  btn: {
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(5),
  },
  btnBig: { height: 64 },
  btnText: { fontSize: 16, fontWeight: '700' },
  btnTextBig: { fontSize: 19 },
  seg: { flexDirection: 'row', borderRadius: radius.sm + 2, padding: 3 },
  segItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  segOn: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segText: { fontSize: 14, fontWeight: '600' },
  segSub: { fontSize: 11, marginTop: 1 },
  chip: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  timeField: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
