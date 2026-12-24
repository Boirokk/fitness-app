import { addDays, diffDays, parseISO, todayISO } from '../../../shared/dates.ts';
import type { Hint, Measure, RoutineExercise, SessionSet, Target } from '../../../shared/types.ts';

const LB = 0.45359237;
export type Units = 'lb' | 'kg';
export const fromKg = (kg: number, u: Units) => Math.round((u === 'lb' ? kg / LB : kg) * 100) / 100;
export const toKg = (v: number, u: Units) => (u === 'lb' ? v * LB : v);
export const weight = (kg: number | null | undefined, u: Units, digits = 2) =>
  kg == null ? '–' : `${Number(fromKg(kg, u).toFixed(digits))} ${u}`;
export const volume = (kg: number, u: Units) => `${Math.round(fromKg(kg, u)).toLocaleString()}\u00a0${u}`;

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
export const mins = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${Math.round(m % 60)}m` : `${Math.round(m)} min`);

const fmt = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat(undefined, o); return (iso: string) => f.format(parseISO(iso)); };
export const dayLong = fmt({ weekday: 'long', month: 'long', day: 'numeric' });
export const dayShort = fmt({ weekday: 'short', month: 'short', day: 'numeric' });
export const dayFull = fmt({ month: 'short', day: 'numeric', year: 'numeric' });
export const monthName = fmt({ month: 'long', year: 'numeric' });
export const weekdayShort = fmt({ weekday: 'short' });
export const weekdayNarrow = fmt({ weekday: 'narrow' });
export const timeOf = (ms: number) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(ms);

export function relDay(iso: string): string {
  const d = diffDays(iso, todayISO());
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  return dayShort(iso);
}
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6].map((i) => weekdayShort(addDays('2024-01-07', i)));
export const weekOrder = (start: number) => Array.from({ length: 7 }, (_, i) => (start + i) % 7);

const span = (a: number | null, b: number | null) => (a == null && b == null ? '' : a == null || a === b || b == null ? `${b ?? a}` : `${a}–${b}`);
export function targetText(t: Target | RoutineExercise, measure: Measure, perSide = false): string {
  const v = measure === 'time' ? `${span(t.secondsMin, t.secondsMax) || '30'} s` : span(t.repsMin, t.repsMax);
  return `${t.sets} × ${v || 'reps'}${perSide ? ' per side' : ''}`;
}
type SetLike = Pick<SessionSet, 'weightKg' | 'reps' | 'seconds'>;
export function setText(s: SetLike, measure: Measure, u: Units): string {
  if (measure === 'time') return `${s.seconds ?? 0} s${s.weightKg ? ` @ ${weight(s.weightKg, u)}` : ''}`;
  const reps = `${s.reps ?? 0} reps`;
  return s.weightKg ? `${weight(s.weightKg, u)} × ${s.reps ?? 0}` : reps;
}
/** Collapses equal sets: "25 lb × 10, 10, 8". */
export function setsText(sets: Hint['lastSets'], measure: Measure, u: Units): string {
  if (!sets.length) return '';
  const val = (s: SetLike) => (measure === 'time' ? `${s.seconds ?? 0}` : `${s.reps ?? 0}`);
  const groups: { kg: number | null; v: string[] }[] = [];
  for (const s of sets) {
    const g = groups.at(-1);
    if (g && g.kg === (s.weightKg || null)) g.v.push(val(s)); else groups.push({ kg: s.weightKg || null, v: [val(s)] });
  }
  return groups.map((g) => `${g.kg ? `${weight(g.kg, u)} × ` : ''}${g.v.join(', ')}${g.kg ? '' : measure === 'time' ? ' s' : ' reps'}`).join(' · ');
}
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
