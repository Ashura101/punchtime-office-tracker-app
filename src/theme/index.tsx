import { useColorScheme } from 'react-native';
import { useAppStore } from '../store/useAppStore';

export interface Palette {
  dark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textDim: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
  ringTrack: string;
}

const light: Palette = {
  dark: false,
  bg: '#F6F7F9',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF0F3',
  border: '#E2E5EA',
  text: '#101318',
  textDim: '#69707D',
  accent: '#2F6BFF',
  accentText: '#FFFFFF',
  accentSoft: '#E3EBFF',
  success: '#17A66A',
  warning: '#E08A00',
  danger: '#E5484D',
  info: '#8E6CEF',
  ringTrack: '#E6E9EE',
};

const dark: Palette = {
  dark: true,
  bg: '#0B0D11',
  surface: '#15181E',
  surfaceAlt: '#1D2129',
  border: '#262B34',
  text: '#F2F4F7',
  textDim: '#8B93A1',
  accent: '#5B8CFF',
  accentText: '#FFFFFF',
  accentSoft: '#1B2747',
  success: '#2BC48A',
  warning: '#F5A524',
  danger: '#FF6369',
  info: '#A78BFA',
  ringTrack: '#232833',
};

export function useTheme(): Palette {
  const system = useColorScheme();
  const pref = useAppStore(s => s.settings.theme);
  const isDark = pref === 'system' ? system === 'dark' : pref === 'dark';
  return isDark ? dark : light;
}

export const radius = { sm: 10, md: 16, lg: 24, pill: 999 };
export const space = (n: number) => n * 4;
