import type { Activity, ActivitySummary, HistoryItem, Hint, Session, SessionExercise, SessionSet, SessionSummary } from '../../shared/types.ts';
import { activeMs } from '../../shared/types.ts';
import { bit, json, uid, type DB } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import type { ActivityBody, SessionBody } from '../schemas.ts';
import { getRoutine } from './library.ts';
import { getSettings } from './settings.ts';

type Row = Record<string, any>;
const LB = 0.45359237;

const toSet = (r: Row): SessionSet => ({
  id: r.id, warmup: !!r.warmup, weightKg: r.weight_kg, reps: r.reps, seconds: r.seconds, done: !!r.done, doneAt: r.done_at,
});
const timed = (r: Row) => ({
  id: r.id as string, status: r.status, startedAt: r.started_at, endedAt: r.ended_at, pausedAt: r.paused_at, pausedMs: r.paused_ms,
  plannedId: r.planned_id, date: r.date, notes: r.notes, effort: r.effort, isSample: !!r.is_sample, rev: r.rev,
});

export function getSession(db: DB, id: string): Session {
  const r = db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as Row | undefined;
  if (!r) throw notFound('That workout');
  const ex = db.prepare(`SELECT se.*, e.pose, e.image FROM session_exercises se LEFT JOIN exercises e ON e.id = se.exercise_id
    WHERE se.session_id = ? ORDER BY se.position`).all(id) as Row[];
  const sets = db.prepare(`SELECT ss.* FROM session_sets ss JOIN session_exercises se ON se.id = ss.session_exercise_id
    WHERE se.session_id = ? ORDER BY ss.position`).all(id) as Row[];
  return {
    ...timed(r), routineId: r.routine_id, name: r.name, deload: !!r.deload,
    warmup: json(r.warmup, []), cooldown: json(r.cooldown, []), ui: json(r.ui, {}),
    exercises: ex.map((e): SessionExercise => ({
      id: e.id, exerciseId: e.exercise_id, name: e.name, measure: e.measure, perSide: !!e.per_side, isMain: !!e.is_main,
      target: json(e.target, { sets: 0, repsMin: null, repsMax: null, secondsMin: null, secondsMax: null, restSec: 90 }),
      hint: json(e.hint, null), notes: e.notes, pose: e.pose, image: e.image,
      sets: sets.filter((s) => s.session_exercise_id === e.id).map(toSet),
    })),
  };
}

function checkWrite(db: DB, table: 'sessions' | 'activities', id: string, b: { rev: number; writer: string; status: string }, load: () => unknown): number {
  const cur = db.prepare(`SELECT rev, writer FROM ${table} WHERE id = ?`).get(id) as { rev: number; writer: string } | undefined;
  // The same device may retry with an old revision when a reply got lost, so only another writer can conflict.
  if (cur && cur.rev > b.rev && cur.writer !== b.writer) {
    throw new AppError(409, 'conflict', 'This was changed on another device. The newer version has been loaded.', { current: load() });
  }
  if (b.status !== 'completed') {
    const other = db.prepare(`SELECT id FROM ${table} WHERE status <> 'completed' AND id <> ?`).get(id) as { id: string } | undefined;
    if (other) {
      throw new AppError(409, 'already_active', table === 'sessions'
        ? 'Another workout is still in progress. Finish or discard it first.'
        : 'Another activity is still being timed. Finish or discard it first.', { id: other.id });
    }
  }
  return (cur?.rev ?? 0) + 1;
}

const exists = (db: DB, table: 'planned' | 'routines' | 'exercises', id: string | null) =>
  id && db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id) ? id : null;

/** Doing a planned session on another day moves the plan to that day, so the calendar shows what happened. */
const followPlan = (db: DB, plannedId: string | null, date: string) => {
  if (plannedId) db.prepare("UPDATE planned SET date = ?, status = 'planned' WHERE id = ? AND status <> 'removed'").run(date, plannedId);
};

export function saveSession(db: DB, id: string, b: SessionBody, sample = false): { rev: number } {
  return db.transaction(() => {
    const rev = checkWrite(db, 'sessions', id, b, () => getSession(db, id));
    db.prepare(`INSERT INTO sessions (id, planned_id, routine_id, name, status, date, started_at, ended_at, paused_at, paused_ms, deload, notes,
        effort, warmup, cooldown, ui, is_sample, rev, writer) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET planned_id=excluded.planned_id, routine_id=excluded.routine_id, name=excluded.name, status=excluded.status,
        date=excluded.date, started_at=excluded.started_at, ended_at=excluded.ended_at, paused_at=excluded.paused_at, paused_ms=excluded.paused_ms,
        deload=excluded.deload, notes=excluded.notes, effort=excluded.effort, warmup=excluded.warmup, cooldown=excluded.cooldown, ui=excluded.ui,
        rev=excluded.rev, writer=excluded.writer`)
      .run(id, exists(db, 'planned', b.plannedId), exists(db, 'routines', b.routineId), b.name, b.status, b.date, b.startedAt, b.endedAt,
        b.pausedAt, b.pausedMs, bit(b.deload), b.notes, b.effort, JSON.stringify(b.warmup), JSON.stringify(b.cooldown), JSON.stringify(b.ui),
        bit(sample), rev, b.writer);
    if (b.status === 'completed') followPlan(db, exists(db, 'planned', b.plannedId), b.date);
    db.prepare('DELETE FROM session_exercises WHERE session_id = ?').run(id);
    const insE = db.prepare(`INSERT INTO session_exercises (id, session_id, exercise_id, name, measure, position, per_side, is_main, target, hint, notes)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    const insS = db.prepare(`INSERT INTO session_sets (id, session_exercise_id, position, warmup, weight_kg, reps, seconds, done, done_at)
      VALUES (?,?,?,?,?,?,?,?,?)`);
    b.exercises.forEach((e, i) => {
      insE.run(e.id, id, exists(db, 'exercises', e.exerciseId), e.name, e.measure, i, bit(e.perSide), bit(e.isMain), JSON.stringify(e.target),
        e.hint ? JSON.stringify(e.hint) : null, e.notes);
      e.sets.forEach((s, j) => insS.run(s.id, e.id, j, bit(s.warmup), s.weightKg, s.reps, s.seconds, bit(s.done), s.doneAt));
    });
    return { rev };
  })();
}

/** What was lifted last time, and what to try today. Sample data never feeds suggestions. */
export function hintFor(db: DB, exerciseId: string, target: { repsMax: number | null; secondsMax: number | null; weightKg: number | null }, deload: boolean): Hint {
  const recent = db.prepare(`SELECT se.id, s.date, s.deload FROM session_exercises se JOIN sessions s ON s.id = se.session_id
    WHERE se.exercise_id = ? AND s.status = 'completed' AND s.is_sample = 0
      AND EXISTS (SELECT 1 FROM session_sets x WHERE x.session_exercise_id = se.id AND x.done = 1 AND x.warmup = 0)
    ORDER BY s.date DESC, s.started_at DESC LIMIT 8`).all(exerciseId) as { id: string; date: string; deload: number }[];
  const setsOf = (id: string) => (db.prepare('SELECT * FROM session_sets WHERE session_exercise_id = ? AND done = 1 AND warmup = 0 ORDER BY position').all(id) as Row[])
    .map((s) => ({ weightKg: s.weight_kg as number | null, reps: s.reps as number | null, seconds: s.seconds as number | null }));
  const lastSets = recent[0] ? setsOf(recent[0].id) : [];
  const full = recent.filter((r) => !r.deload).slice(0, 2).map((r) => setsOf(r.id));
  const top = (sets: typeof lastSets) => sets.reduce<number | null>((m, s) => (s.weightKg != null && s.weightKg > (m ?? 0) ? s.weightKg : m), null);
  const base = full[0] ? top(full[0]) : null;
  const { units, stepKg } = getSettings(db);
  const unit = units === 'lb' ? LB : 1;
  const show = (kg: number) => `${Math.round((kg / unit) * 100) / 100} ${units}`;
  let suggestedKg = base ?? target.weightKg;
  let reason = !recent.length
    ? 'First time. Pick a weight you could lift for a few more reps than the target.'
    : base == null ? '' : `Same as last time: ${show(base)}.`;
  if (deload) {
    if (suggestedKg != null && suggestedKg > 0) {
      const inc = units === 'lb' ? 5 : 2;
      suggestedKg = Math.max(inc, Math.round((suggestedKg * 0.6) / unit / inc) * inc) * unit;
      reason = `Easy week: about 60% of your usual ${show(base ?? target.weightKg!)}.`;
    } else reason = 'Easy week: keep it light and do fewer sets.';
  } else if (base != null && base > 0 && full.length === 2 && target.repsMax != null) {
    const hit = (sets: typeof lastSets) => sets.length > 0 && sets.every((s) => (s.reps ?? 0) >= target.repsMax! && (s.weightKg ?? 0) >= base);
    if (full.every(hit)) {
      suggestedKg = base + stepKg;
      reason = `You hit ${target.repsMax} reps on every set twice in a row. Try ${show(suggestedKg)}.`;
    }
  }
  return { lastDate: recent[0]?.date ?? null, lastSets, suggestedKg, reason };
}

/** Prepares a workout from a routine. Nothing is stored until the app saves it. */
export function buildSession(db: DB, routineId: string, plannedId: string | null): Omit<Session, 'startedAt' | 'date'> {
  const routine = getRoutine(db, routineId);
  const plan = plannedId ? (db.prepare('SELECT id, deload FROM planned WHERE id = ?').get(plannedId) as { id: string; deload: number } | undefined) : undefined;
  const deload = !!plan?.deload;
  return {
    id: uid(), plannedId: plan?.id ?? null, routineId, name: routine.name, status: 'active', endedAt: null, pausedAt: null, pausedMs: 0,
    deload, notes: '', effort: null, isSample: false, rev: 0, ui: { index: 0 },
    warmup: routine.warmup.map((text) => ({ text, done: false })), cooldown: routine.cooldown.map((text) => ({ text, done: false })),
    exercises: routine.exercises.map((e): SessionExercise => {
      const hint = hintFor(db, e.exerciseId, e, deload);
      const sets = deload ? Math.min(2, e.sets) : e.sets;
      const weight = e.measure === 'weight' ? hint.suggestedKg : null;
      const rows: SessionSet[] = [];
      const add = (warmup: boolean, weightKg: number | null, reps: number | null, seconds: number | null) =>
        rows.push({ id: uid(), warmup, weightKg, reps, seconds, done: false, doneAt: null });
      if (e.warmupSets && !deload) {
        add(true, weight && weight * 0.5, 8, null);
        add(true, weight && weight * 0.75, 4, null);
      }
      for (let i = 0; i < sets; i++) add(false, weight, e.measure === 'time' ? null : e.repsMax, e.measure === 'time' ? e.secondsMin ?? 30 : null);
      return {
        id: uid(), exerciseId: e.exerciseId, name: e.name, measure: e.measure, perSide: e.perSide, isMain: e.isMain, notes: e.notes,
        pose: e.pose, image: e.image, hint, sets: rows,
        target: { sets, repsMin: e.repsMin, repsMax: e.repsMax, secondsMin: e.secondsMin, secondsMax: e.secondsMax, restSec: e.restSec },
      };
    }),
  };
}

const toActivity = (r: Row): Activity => ({ ...timed(r), type: r.type, manual: !!r.manual });

export function getActivity(db: DB, id: string): Activity {
  const r = db.prepare('SELECT * FROM activities WHERE id = ?').get(id) as Row | undefined;
  if (!r) throw notFound('That activity');
  return toActivity(r);
}

export function saveActivity(db: DB, id: string, b: ActivityBody, sample = false): { rev: number } {
  return db.transaction(() => {
    const rev = checkWrite(db, 'activities', id, b, () => getActivity(db, id));
    let planned = exists(db, 'planned', b.plannedId);
    if (!planned && b.status === 'completed' && !sample) {
      // Tick off matching cardio planned for the same day.
      const p = db.prepare(`SELECT id FROM planned WHERE date = ? AND status = 'planned' AND (type = ? OR type = 'cardio')
        AND id NOT IN (SELECT planned_id FROM activities WHERE planned_id IS NOT NULL AND id <> ?) ORDER BY type = 'cardio' LIMIT 1`).get(b.date, b.type, id) as { id: string } | undefined;
      planned = p?.id ?? null;
    }
    db.prepare(`INSERT INTO activities (id, planned_id, type, status, date, started_at, ended_at, paused_at, paused_ms, manual, notes, effort, is_sample, rev, writer)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET planned_id=excluded.planned_id, type=excluded.type, status=excluded.status, date=excluded.date,
        started_at=excluded.started_at, ended_at=excluded.ended_at, paused_at=excluded.paused_at, paused_ms=excluded.paused_ms,
        manual=excluded.manual, notes=excluded.notes, effort=excluded.effort, rev=excluded.rev, writer=excluded.writer`)
      .run(id, planned, b.type, b.status, b.date, b.startedAt, b.endedAt, b.pausedAt, b.pausedMs, bit(b.manual), b.notes, b.effort, bit(sample), rev, b.writer);
    if (b.status === 'completed') followPlan(db, planned, b.date);
    return { rev };
  })();
}

const minutes = (r: Row) => Math.round((activeMs(timed(r)) / 60_000) * 10) / 10;

export function history(db: DB, o: { from?: string; to?: string; kind?: string; limit?: number }): HistoryItem[] {
  const from = o.from ?? '0000-01-01', to = o.to ?? '9999-12-31', limit = o.limit ?? 1000;
  const out: HistoryItem[] = [];
  if (!o.kind || o.kind === 'workout') {
    const rows = db.prepare(`SELECT s.*,
        (SELECT COUNT(*) FROM session_sets x JOIN session_exercises e ON e.id = x.session_exercise_id WHERE e.session_id = s.id AND x.done = 1 AND x.warmup = 0) AS sets,
        (SELECT COALESCE(SUM(x.weight_kg * x.reps * (1 + e.per_side)), 0) FROM session_sets x JOIN session_exercises e ON e.id = x.session_exercise_id
          WHERE e.session_id = s.id AND x.done = 1 AND x.warmup = 0) AS volume
      FROM sessions s WHERE s.status = 'completed' AND s.date BETWEEN ? AND ? ORDER BY s.date DESC, s.started_at DESC LIMIT ?`).all(from, to, limit) as Row[];
    for (const r of rows) out.push({
      id: r.id, kind: 'workout', name: r.name, date: r.date, startedAt: r.started_at, minutes: minutes(r), sets: r.sets, volumeKg: r.volume,
      effort: r.effort, notes: r.notes, isSample: !!r.is_sample, plannedId: r.planned_id,
    } satisfies SessionSummary);
  }
  if (o.kind !== 'workout') {
    const rows = db.prepare(`SELECT * FROM activities WHERE status = 'completed' AND date BETWEEN ? AND ? ORDER BY date DESC, started_at DESC LIMIT ?`).all(from, to, limit) as Row[];
    for (const r of rows) out.push({
      id: r.id, kind: r.type, date: r.date, startedAt: r.started_at, minutes: minutes(r), effort: r.effort, notes: r.notes,
      isSample: !!r.is_sample, plannedId: r.planned_id,
    } satisfies ActivitySummary);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt).slice(0, limit);
}

export function live(db: DB) {
  const s = db.prepare("SELECT id FROM sessions WHERE status <> 'completed' LIMIT 1").get() as { id: string } | undefined;
  const a = db.prepare("SELECT id FROM activities WHERE status <> 'completed' LIMIT 1").get() as { id: string } | undefined;
  return { session: s ? getSession(db, s.id) : null, activity: a ? getActivity(db, a.id) : null };
}
