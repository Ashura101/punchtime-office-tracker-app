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

  /**
   * Ask the user where to save a text file (Android: system file picker, iOS:
   * Files export sheet). Resolves true once written, false if they cancelled.
   */
  saveFile(fileName: string, mimeType: string, content: string): Promise<boolean>;
  /** Let the user pick a file and return its text, or null if they cancelled. */
  openTextFile(): Promise<string | null>;
  /**
   * Turn an HTML page into a PDF. Android opens the print dialog (Save as PDF),
   * iOS renders the PDF and opens the Files export sheet.
   */
  exportPdf(fileName: string, html: string): Promise<boolean>;

  /**
   * JSON: { notifications: boolean, exactAlarms: boolean, canAddTile: boolean }.
   * exactAlarms is always true on iOS and on Android < 12.
   */
  systemStatus(): string;
  /** Open a system settings page: 'notifications' or 'exactAlarms'. */
  openSystemSettings(kind: string): void;
  /** iOS: ask for notification permission. Android resolves the current state (JS asks). */
  requestNotifications(): Promise<boolean>;
  /** Android 13+: ask the system to add the Quick Settings tile. Resolves true if added. */
  requestAddTile(): Promise<boolean>;
  /**
   * Android: show or hide the Quick Settings tile. Hiding disables the tile service,
   * which removes it from the panel; showing re-enables it and asks to add it (13+).
   * Resolves whether the tile is in the panel afterwards.
   */
  setTileEnabled(enabled: boolean): Promise<boolean>;
}

export default TurboModuleRegistry.get<Spec>('NativePunchBridge');
