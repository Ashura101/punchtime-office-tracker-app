import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { nowSec } from '../domain/time';

/**
 * Current epoch seconds, re-rendering every `ms` while the app is in the
 * foreground. The timer is stopped in the background so a closed app does no work.
 */
export function useNow(ms = 1000, active = true): number {
  const [now, setNow] = useState(nowSec());
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');

  useEffect(() => {
    const sub = AppState.addEventListener('change', s => setForeground(s !== 'background'));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!active || !foreground) {
      return;
    }
    setNow(nowSec());
    const id = setInterval(() => setNow(nowSec()), ms);
    return () => clearInterval(id);
  }, [ms, active, foreground]);
  return now;
}
