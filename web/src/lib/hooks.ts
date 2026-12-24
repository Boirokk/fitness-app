import { createContext, useContext, useEffect, useState } from 'react';
import type { Settings } from '../../../shared/types.ts';

export const SettingsContext = createContext<Settings>(null as unknown as Settings);
export const useSettings = () => useContext(SettingsContext);

/** Re-renders on a tick. The value shown is always worked out from stored timestamps, never counted. */
export function useNow(active: boolean, every = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), every);
    const wake = () => setNow(Date.now());
    document.addEventListener('visibilitychange', wake);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', wake); };
  }, [active, every]);
  return now;
}

/** Keeps the screen on while training. Only available on HTTPS pages. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    const get = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }, () => { /* low battery or refused */ });
    };
    get();
    document.addEventListener('visibilitychange', get);
    return () => { gone = true; document.removeEventListener('visibilitychange', get); void lock?.release(); };
  }, [on]);
}

let audio: AudioContext | undefined;
/** Must run inside a tap once, because phones block sound until the page has been touched. */
export function unlockSound() {
  try { audio ??= new AudioContext(); void audio.resume(); } catch { /* no audio on this device */ }
}
export function chime() {
  navigator.vibrate?.([120, 80, 120]);
  if (!audio) return;
  [0, 0.18, 0.36].forEach((at, i) => {
    const o = audio!.createOscillator(), g = audio!.createGain();
    o.frequency.value = i === 2 ? 1174 : 880;
    g.gain.setValueAtTime(0.0001, audio!.currentTime + at);
    g.gain.exponentialRampToValueAtTime(0.25, audio!.currentTime + at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, audio!.currentTime + at + 0.16);
    o.connect(g).connect(audio!.destination);
    o.start(audio!.currentTime + at);
    o.stop(audio!.currentTime + at + 0.18);
  });
}

export function useTitle(title: string) {
  useEffect(() => { document.title = title ? `${title} · Fitness` : 'Fitness'; }, [title]);
}

export function useMedia(q: string): boolean {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const l = matchMedia(q);
    const f = () => setM(l.matches);
    f();
    l.addEventListener('change', f);
    return () => l.removeEventListener('change', f);
  }, [q]);
  return m;
}
