import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Thin bridge to the native shared store (iOS App Group UserDefaults /
 * Android SharedPreferences) that the widgets also read and write.
 */
export interface Spec extends TurboModule {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  /** Re-render every home/lock-screen widget (and Android ongoing notification). */
  reloadWidgets(): void;
}

export default TurboModuleRegistry.get<Spec>('NativePunchBridge');
