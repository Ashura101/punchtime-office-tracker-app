import React, { useEffect } from 'react';
import { AppState, StatusBar, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAppStore } from './src/store/useAppStore';
import { useTheme } from './src/theme';
import { RootNavigator } from './src/navigation';
import { DialogHost } from './src/components/Dialog';

function App() {
  const hydrated = useAppStore(s => s.hydrated);
  const hydrate = useAppStore(s => s.hydrate);
  const c = useTheme();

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
