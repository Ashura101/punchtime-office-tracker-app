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
}

export default TurboModuleRegistry.get<Spec>('NativePunchBridge');
