import { addDays, addMonths, startOfMonth, startOfWeek } from '../../shared/dates.ts';
import type { Dashboard, ExerciseHistoryRow, HistoryItem, Period, RecordRow } from '../../shared/types.ts';
import type { DB } from '../db.ts';
import { programInfo } from '../seed/program.ts';
import { getExercise } from './library.ts';
import { listPlanned } from './schedule.ts';
import { history } from './sessions.ts';
import { getSettings } from './settings.ts';

type Row = Record<string, any>;

function bucket(items: HistoryItem[], start: string, end: string, label: string): Period {
  const p: Period = { start, label, workouts: 0, workoutMinutes: 0, cardio: 0, cardioMinutes: 0 };
  for (const i of items) {
    if (i.date < start || i.date > end) continue;
    if (i.kind === 'workout') { p.workouts++; p.workoutMinutes += i.minutes; } else { p.cardio++; p.cardioMinutes += i.minutes; }
  }
  p.workoutMinutes = Math.round(p.workoutMinutes);
  p.cardioMinutes = Math.round(p.cardioMinutes);
  return p;
}

const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });

export function periods(db: DB, unit: 'week' | 'month', count: number, today: string): Period[] {
  const { weekStart } = getSettings(db);
  const starts = Array.from({ length: count }, (_, i) => unit === 'week'
    ? addDays(startOfWeek(today, weekStart), -7 * (count - 1 - i))
    : addMonths(startOfMonth(today), -(count - 1 - i)));
  const items = history(db, { from: starts[0], to: unit === 'week' ? addDays(starts.at(-1)!, 6) : addDays(addMonths(starts.at(-1)!, 1), -1), limit: 100_000 });
  return starts.map((s) => unit === 'week'
    ? bucket(items, s, addDays(s, 6), fmt(s, { month: 'short', day: 'numeric' }))
    : bucket(items, s, addDays(addMonths(s, 1), -1), fmt(s, { month: 'short' })));
}

function streakWeeks(db: DB, today: string): number {
  const { weekStart, goalWorkouts } = getSettings(db);
  const counts = new Map<string, number>();
  for (const r of db.prepare("SELECT date FROM sessions WHERE status = 'completed'").all() as { date: string }[]) {
    const w = startOfWeek(r.date, weekStart);
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  const met = (w: string) => (counts.get(w) ?? 0) >= goalWorkouts;
  let w = startOfWeek(today, weekStart);
  let n = met(w) ? 1 : 0; // The current week counts once its goal is met, and never breaks a streak.
  for (w = addDays(w, -7); met(w); w = addDays(w, -7)) n++;
  return n;
}

function streakSessions(db: DB, today: string): number {
  const rows = listPlanned(db, addDays(today, -370), today, today).filter((p) => p.type !== 'rest' && p.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date));
  let n = 0;
  for (const p of rows) {
    if (p.state === 'completed') n++;
    else if (p.date < today) break;
  }
  return n;
}

export const hasSample = (db: DB) =>
  !!db.prepare("SELECT 1 FROM sessions WHERE is_sample = 1 UNION SELECT 1 FROM activities WHERE is_sample = 1 UNION SELECT 1 FROM routines WHERE source = 'sample' LIMIT 1").get();

export function dashboard(db: DB, today: string): Dashboard {
  const { weekStart } = getSettings(db);
  const start = startOfWeek(today, weekStart), end = addDays(start, 6);
  const plan = listPlanned(db, addDays(today, -7), addDays(today, 21), today);
  const week = listPlanned(db, start, end, today).filter((p) => p.date >= start && p.date <= end);
  const items = history(db, { from: start, to: end });
  const strength = week.filter((p) => p.type === 'workout');
  return {
    today: plan.filter((p) => p.date === today),
    upcoming: plan.filter((p) => p.date > today && p.type !== 'rest' && p.state === 'planned').slice(0, 5),
    overdue: plan.filter((p) => p.date < today && p.state === 'missed' && p.type === 'workout').slice(-1),
    week: {
      ...bucket(items, start, end, ''), planned: strength.length, plannedDone: strength.filter((p) => p.state === 'completed').length,
      days: Array.from({ length: 7 }, (_, i) => {
        const date = addDays(start, i);
        const p = week.filter((x) => x.date === date);
        return { date, done: items.some((x) => x.date === date), planned: p.some((x) => x.type !== 'rest'), rest: p.some((x) => x.type === 'rest') };
      }),
    },
    streakWeeks: streakWeeks(db, today), streakSessions: streakSessions(db, today),
    recent: history(db, { limit: 5 }),
    totalWorkouts: (db.prepare("SELECT COUNT(*) n FROM sessions WHERE status = 'completed'").get() as { n: number }).n,
    hasSample: hasSample(db), program: programInfo(db, today),
  };
}

/** Epley estimate. Not meaningful at high reps, so sets above 12 are ignored. */
const e1rm = (kg: number | null, reps: number | null) => (kg && reps && reps <= 12 ? (reps === 1 ? kg : kg * (1 + reps / 30)) : null);

const DONE = `FROM session_sets x JOIN session_exercises se ON se.id = x.session_exercise_id JOIN sessions s ON s.id = se.session_id
  WHERE x.done = 1 AND x.warmup = 0 AND s.status = 'completed'`;

export function records(db: DB): RecordRow[] {
  const rows = db.prepare(`SELECT se.exercise_id, se.measure, x.weight_kg, x.reps, x.seconds, s.id sid, s.date, s.is_sample ${DONE}
    AND se.exercise_id IS NOT NULL ORDER BY s.date, s.started_at, x.position`).all() as Row[];
  const out = new Map<string, RecordRow & { ids: Set<string> }>();
  for (const r of rows) {
    let rec = out.get(r.exercise_id);
    if (!rec) {
      const e = getExercise(db, r.exercise_id);
      rec = {
        exerciseId: e.id, name: e.name, measure: e.measure, pose: e.pose, image: e.image, bestWeightKg: null, bestWeightReps: null, bestWeightDate: null,
        best1rmKg: null, best1rmDate: null, bestReps: null, bestRepsDate: null, bestSeconds: null, bestSecondsDate: null, sessions: 0,
        lastDate: r.date, hasSample: false, ids: new Set(),
      };
      out.set(e.id, rec);
    }
    rec.ids.add(r.sid);
    rec.lastDate = r.date;
    rec.hasSample ||= !!r.is_sample;
    if (r.weight_kg > 0 && r.reps > 0 && (r.weight_kg > (rec.bestWeightKg ?? 0) || (r.weight_kg === rec.bestWeightKg && r.reps > (rec.bestWeightReps ?? 0)))) {
      rec.bestWeightKg = r.weight_kg; rec.bestWeightReps = r.reps; rec.bestWeightDate = r.date;
    }
    const e = e1rm(r.weight_kg, r.reps);
    if (e && e > (rec.best1rmKg ?? 0)) { rec.best1rmKg = e; rec.best1rmDate = r.date; }
    if (r.reps > (rec.bestReps ?? 0)) { rec.bestReps = r.reps; rec.bestRepsDate = r.date; }
    if (r.seconds > (rec.bestSeconds ?? 0)) { rec.bestSeconds = r.seconds; rec.bestSecondsDate = r.date; }
  }
  return [...out.values()].map(({ ids, ...r }) => ({ ...r, sessions: ids.size })).sort((a, b) => a.name.localeCompare(b.name));
}

export function exerciseHistory(db: DB, id: string): ExerciseHistoryRow[] {
  const rows = db.prepare(`SELECT x.weight_kg, x.reps, x.seconds, s.id sid, s.date, s.name sname, s.is_sample, se.per_side ${DONE}
    AND se.exercise_id = ? ORDER BY s.date DESC, s.started_at DESC, x.position`).all(id) as Row[];
  const out = new Map<string, ExerciseHistoryRow>();
  const max = (a: number | null, b: number | null) => (b == null ? a : a == null ? b : Math.max(a, b));
  for (const r of rows) {
    let h = out.get(r.sid);
    if (!h) out.set(r.sid, h = { sessionId: r.sid, date: r.date, sessionName: r.sname, isSample: !!r.is_sample, topWeightKg: null, topReps: null, topSeconds: null, volumeKg: 0, e1rmKg: null, sets: [] });
    h.sets.push({ weightKg: r.weight_kg, reps: r.reps, seconds: r.seconds });
    h.topWeightKg = max(h.topWeightKg, r.weight_kg);
    h.topReps = max(h.topReps, r.reps);
    h.topSeconds = max(h.topSeconds, r.seconds);
    h.e1rmKg = max(h.e1rmKg, e1rm(r.weight_kg, r.reps));
    h.volumeKg += (r.weight_kg ?? 0) * (r.reps ?? 0) * (1 + r.per_side);
  }
  return [...out.values()];
}
