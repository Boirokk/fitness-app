import type { DB } from '../db.ts';
import { history } from './sessions.ts';
import { getSettings } from './settings.ts';

const cell = (v: unknown): string => {
  if (v == null) return '';
  let s = String(v);
  // Stops a spreadsheet from running typed text as a formula.
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const csv = (head: string[], rows: unknown[][]) => `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

export function exportCsv(db: DB, kind: 'workouts' | 'activities' | 'weight'): string {
  const { units } = getSettings(db);
  const w = (kg: number | null) => (kg == null ? null : Math.round((units === 'lb' ? kg / 0.45359237 : kg) * 100) / 100);
  const yn = (b: unknown) => (b ? 'yes' : 'no');
  if (kind === 'weight') {
    const rows = db.prepare('SELECT * FROM body_weights ORDER BY date').all() as Record<string, any>[];
    return csv(['date', `weight_${units}`, 'notes', 'sample'], rows.map((r) => [r.date, w(r.weight_kg), r.notes, yn(r.is_sample)]));
  }
  if (kind === 'activities') {
    return csv(['date', 'type', 'active_minutes', 'effort_1_to_10', 'notes', 'sample'], history(db, { limit: 1_000_000 })
      .filter((h) => h.kind !== 'workout').reverse().map((h) => [h.date, h.kind, h.minutes, h.effort, h.notes, yn(h.isSample)]));
  }
  const rows = db.prepare(`SELECT s.date, s.name workout, se.name exercise, x.position + 1 set_no, x.warmup, x.weight_kg, x.reps, x.seconds,
      se.per_side, s.effort, se.notes enotes, s.notes, s.is_sample
    FROM session_sets x JOIN session_exercises se ON se.id = x.session_exercise_id JOIN sessions s ON s.id = se.session_id
    WHERE s.status = 'completed' AND x.done = 1 ORDER BY s.date, s.started_at, se.position, x.position`).all() as Record<string, any>[];
  return csv(['date', 'workout', 'exercise', 'set', 'warmup_set', `weight_${units}`, 'reps', 'seconds', 'per_side', 'effort_1_to_10', 'exercise_notes', 'workout_notes', 'sample'],
    rows.map((r) => [r.date, r.workout, r.exercise, r.set_no, yn(r.warmup), w(r.weight_kg), r.reps, r.seconds, yn(r.per_side), r.effort, r.enotes, r.notes, yn(r.is_sample)]));
}
