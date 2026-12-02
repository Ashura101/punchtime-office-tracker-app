import React, { useEffect } from 'react';
import { AppState, Platform, StatusBar, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAppStore } from './src/store/useAppStore';
import { useTheme } from './src/theme';
import { RootNavigator } from './src/navigation';
import { DialogHost } from './src/components/Dialog';
import { requestNotifications, systemStatus } from './src/native/sharedStore';
import { promptExactAlarms } from './src/components/SettingsCards';

function App() {
  const hydrated = useAppStore(s => s.hydrated);
  const hydrate = useAppStore(s => s.hydrate);
  const c = useTheme();
  const ready = useAppStore(s => s.hydrated && s.settings.onboarded);

  // Reminders are on by default. Once, after setup: ask for notifications, then (Android)
  // offer exact alarms so "Time to punch out" isn't held back by battery saving.
  useEffect(() => {
    if (!ready) {
      return;
    }
    (async () => {
      const { settings, updateSettings } = useAppStore.getState();
      if (!settings.notifAsked) {
        updateSettings({ notifAsked: true });
        await requestNotifications().catch(() => false);
      }
      const r = settings.reminders;
      if (Platform.OS === 'android' && !settings.exactAsked && (r.leave || r.forgotIn || r.stillIn)) {
        const s = systemStatus();
        if (s.notifications && !s.exactAlarms) {
          updateSettings({ exactAsked: true });
          promptExactAlarms();
        }
      }
    })();
  }, [ready]);

  useEffect(() => {
    hydrate();
    // A widget may have punched in/out while we were in the background.
    const sub = AppState.addEventListener('change', s => s === 'active' && hydrate());
    return () => sub.remove();
  }, [hydrate]);

  return (
    <SafeAreaProvider>
      <StatusBar
        barStyle={c.dark ? 'light-content' : 'dark-content'}
      />
      {hydrated ? <RootNavigator /> : <View style={{ flex: 1, backgroundColor: c.bg }} />}
      <DialogHost />
    </SafeAreaProvider>
  );
}

export default App;
