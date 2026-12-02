/**
 * Themed replacement for Alert.alert. Call `showDialog({...})` from anywhere;
 * <DialogHost /> (mounted once in App.tsx) renders the queue one at a time.
 *
 * It renders inside an RN <Modal>, so it also appears above native-stack modals
 * (e.g. the Edit day sheet on iOS).
 */
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { create } from 'zustand';
import { Button } from './ui';
import { radius, space, useTheme } from '../theme';

export interface DialogButton {
  text: string;
  /** cancel = secondary, destructive = red, default = primary. */
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

export interface DialogOptions {
  title: string;
  message?: string;
  /** Defaults to a single "OK". */
  buttons?: DialogButton[];
}

interface DialogStore {
  queue: (DialogOptions & { id: number })[];
}

let nextId = 1;
const useDialogs = create<DialogStore>(() => ({ queue: [] }));

export function showDialog(opts: DialogOptions): void {
  useDialogs.setState(s => ({ queue: [...s.queue, { ...opts, id: nextId++ }] }));
}

/** Closes the current dialog, then runs the button's action (which may open another). */
function press(btn?: DialogButton) {
  useDialogs.setState(s => ({ queue: s.queue.slice(1) }));
  btn?.onPress?.();
}

export function DialogHost() {
  const c = useTheme();
  const current = useDialogs(s => s.queue[0]);
  const buttons = current?.buttons?.length ? current.buttons : [{ text: 'OK' }];
  const cancel = buttons.find(b => b.style === 'cancel');
  // Back button / backdrop: the cancel button, or the only button.
  const dismiss = () => press(cancel ?? (buttons.length === 1 ? buttons[0] : undefined));
  const dismissible = !!cancel || buttons.length === 1;

  return (
    <Modal
      visible={!!current}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (dismissible) {
          dismiss();
        }
      }}>
      {current && (
        <View style={styles.fill}>
          <Animated.View entering={FadeIn.duration(160)} style={[StyleSheet.absoluteFill, styles.backdrop]}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => {
                if (dismissible) {
                  dismiss();
                }
              }}
              accessibilityLabel="Close"
            />
          </Animated.View>
          <Animated.View
            key={current.id}
            entering={ZoomIn.duration(180).withInitialValues({ transform: [{ scale: 0.92 }] })}
            accessibilityViewIsModal
            accessibilityRole="alert"
            style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.title, { color: c.text }]}>{current.title}</Text>
            {!!current.message && (
              <Text style={[styles.message, { color: c.textDim }]}>{current.message}</Text>
            )}
            <View style={[styles.buttons, buttons.length > 2 && styles.stacked]}>
              {buttons.map((b, i) => (
                <Button
                  key={i}
                  title={b.text}
                  kind={b.style === 'cancel' ? 'secondary' : b.style === 'destructive' ? 'danger' : 'primary'}
                  onPress={() => press(b)}
                  style={buttons.length <= 2 ? styles.flex : undefined}
                />
              ))}
            </View>
          </Animated.View>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'center', padding: space(6) },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.55)' },
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: space(6),
    gap: space(3),
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  title: { fontSize: 20, fontWeight: '700' },
  message: { fontSize: 15, lineHeight: 22 },
  buttons: { flexDirection: 'row', gap: space(3), marginTop: space(3) },
  stacked: { flexDirection: 'column-reverse' },
  flex: { flex: 1 },
});
