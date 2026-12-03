/**
 * Themed replacement for Alert.alert. Call `showDialog({...})` from anywhere;
 * <DialogHost /> (mounted once in App.tsx) renders the queue one at a time.
 *
 * It renders inside an RN <Modal>. On iOS a <Modal> is presented by the view
 * controller it is mounted in, and a controller that is already presenting a
 * native-stack modal (e.g. the Edit day sheet) refuses: the dialog never shows,
 * and the stuck modal then swallows every touch. So any screen shown with
 * `presentation: 'modal'` mounts its own <DialogHost />; only the most recently
 * mounted host renders, and the root host takes over again when it unmounts.
 *
 * Android draws the dialog as an overlay in the app's own window instead: a <Modal>
 * there is a separate dialog window whose first frame sometimes lands before its
 * size and insets settle, so the card jumped before animating in. Native-stack
 * "modals" on Android are ordinary screens in the same window, so the root host
 * (the first one mounted) covers everything and nested hosts render nothing.
 */
import React, { useEffect, useRef } from 'react';
import { BackHandler, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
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
  /** Mounted hosts, oldest first. Only the last one renders. */
  hosts: number[];
}

const IOS = Platform.OS === 'ios';
let nextId = 1;
let nextHostId = 1;
const useDialogs = create<DialogStore>(() => ({ queue: [], hosts: [] }));

/** iOS: an action waiting for the dialog's <Modal> to finish dismissing. */
let pendingAction: (() => void) | undefined;

export function showDialog(opts: DialogOptions): void {
  useDialogs.setState(s => ({ queue: [...s.queue, { ...opts, id: nextId++ }] }));
}

/**
 * Closes the current dialog, then runs the button's action (which may open another).
 * On iOS, when this was the last dialog, the action waits for the <Modal> to finish
 * dismissing, so an action that closes the screen (goBack) doesn't race it.
 */
function press(btn?: DialogButton) {
  const last = useDialogs.getState().queue.length <= 1;
  useDialogs.setState(s => ({ queue: s.queue.slice(1) }));
  const action = btn?.onPress;
  if (!action) {
    return;
  }
  if (IOS && last) {
    pendingAction = action;
  } else {
    action();
  }
}

function runPending() {
  const action = pendingAction;
  pendingAction = undefined;
  action?.();
}

export function DialogHost() {
  const c = useTheme();
  const hostId = useRef(0);
  if (!hostId.current) {
    hostId.current = nextHostId++;
  }
  useEffect(() => {
    const id = hostId.current;
    useDialogs.setState(s => ({ hosts: [...s.hosts, id] }));
    return () => useDialogs.setState(s => ({ hosts: s.hosts.filter(h => h !== id) }));
  }, []);
  const active = useDialogs(
    s => (IOS ? s.hosts[s.hosts.length - 1] : s.hosts[0]) === hostId.current,
  );
  const queued = useDialogs(s => s.queue[0]);
  const current = active ? queued : undefined;

  // Fallback: if onDismiss doesn't arrive (e.g. the host unmounted), don't lose the action.
  useEffect(() => {
    if (!current && pendingAction) {
      const t = setTimeout(runPending, 400);
      return () => clearTimeout(t);
    }
  }, [current]);
  const buttons = current?.buttons?.length ? current.buttons : [{ text: 'OK' }];
  const cancel = buttons.find(b => b.style === 'cancel');
  // Back button / backdrop: the cancel button, or the only button.
  const dismiss = () => press(cancel ?? (buttons.length === 1 ? buttons[0] : undefined));
  const dismissible = !!cancel || buttons.length === 1;
  const onBack = () => {
    if (dismissible) {
      dismiss();
    }
  };

  // Android overlay: the hardware back button closes the dialog instead of the screen.
  const shown = !!current;
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  useEffect(() => {
    if (IOS || !shown) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBackRef.current();
      return true;
    });
    return () => sub.remove();
  }, [shown]);

  const content = current && (
    <View style={styles.fill}>
      <Animated.View entering={FadeIn.duration(160)} style={[StyleSheet.absoluteFill, styles.backdrop]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onBack}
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
  );

  if (!IOS) {
    return content ? <View style={[StyleSheet.absoluteFill, styles.overlay]}>{content}</View> : null;
  }
  return (
    <Modal
      visible={shown}
      transparent
      animationType="none"
      statusBarTranslucent
      onDismiss={runPending}
      onRequestClose={onBack}>
      {content}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { zIndex: 1000, elevation: 1000 },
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
