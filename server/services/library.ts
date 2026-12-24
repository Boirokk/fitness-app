import type { Exercise, Routine, RoutineExercise } from '../../shared/types.ts';
import { bit, json, uid, type DB } from '../db.ts';
import { AppError, badRequest, notFound } from '../errors.ts';
import type { z } from 'zod';
import type { exerciseBody, importBody, routineBody } from '../schemas.ts';
import { getSettings } from './settings.ts';

type Row = Record<string, any>;

export const toExercise = (r: Row): Exercise => ({
  id: r.id, slug: r.slug, name: r.name, category: r.category, equipment: r.equipment, measure: r.measure,
  perSide: !!r.per_side, primary: json(r.primary_muscles, []), secondary: json(r.secondary_muscles, []),
  steps: json(r.steps, []), tips: json(r.tips, []), mistakes: json(r.mistakes, []),
  easier: r.easier, harder: r.harder, pose: r.pose, image: r.image, isCustom: !!r.is_custom,
});

export const listExercises = (db: DB) =>
  (db.prepare('SELECT * FROM exercises WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE').all() as Row[]).map(toExercise);

export function getExercise(db: DB, id: string): Exercise {
  const r = db.prepare('SELECT * FROM exercises WHERE id = ?').get(id) as Row | undefined;
  if (!r) throw notFound('That exercise');
  return toExercise(r);
}

function assertUniqueName(db: DB, name: string, exceptId = '') {
  if (db.prepare('SELECT 1 FROM exercises WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL AND id <> ?').get(name, exceptId)) {
    throw new AppError(409, 'duplicate', `You already have an exercise called “${name}”.`);
  }
}

export function saveExercise(db: DB, body: z.infer<typeof exerciseBody>, id?: string): Exercise {
  if (id) {
    const current = getExercise(db, id);
    if (!current.isCustom) throw new AppError(403, 'built_in', 'Built-in exercises cannot be edited. Make a copy instead.');
  }
  assertUniqueName(db, body.name, id);
  const v = {
    id: id ?? uid(), name: body.name, category: body.category, equipment: body.equipment, measure: body.measure,
    per_side: bit(body.perSide), pm: JSON.stringify(body.primary), sm: JSON.stringify(body.secondary),
    steps: JSON.stringify(body.steps), tips: JSON.stringify(body.tips), mistakes: JSON.stringify(body.mistakes),
    easier: body.easier || null, harder: body.harder || null, pose: body.pose, image: body.image, now: Date.now(),
  };
  if (id) {
    db.prepare(`UPDATE exercises SET name=@name, category=@category, equipment=@equipment, measure=@measure, per_side=@per_side,
      primary_muscles=@pm, secondary_muscles=@sm, steps=@steps, tips=@tips, mistakes=@mistakes, easier=@easier, harder=@harder,
      pose=@pose, image=@image WHERE id=@id`).run(v);
  } else {
    db.prepare(`INSERT INTO exercises (id, name, category, equipment, measure, per_side, primary_muscles, secondary_muscles, steps, tips,
      mistakes, easier, harder, pose, image, is_custom, created_at)
      VALUES (@id, @name, @category, @equipment, @measure, @per_side, @pm, @sm, @steps, @tips, @mistakes, @easier, @harder, @pose, @image, 1, @now)`).run(v);
  }
  return getExercise(db, v.id);
}

export const exerciseUsage = (db: DB, id: string) =>
  db.prepare('SELECT DISTINCT r.id, r.name FROM routines r JOIN routine_exercises re ON re.routine_id = r.id WHERE re.exercise_id = ? ORDER BY r.name').all(id) as { id: string; name: string }[];

/** Removes a custom exercise from the library and routines. Past workouts keep it. */
export function deleteExercise(db: DB, id: string) {
  if (!getExercise(db, id).isCustom) throw new AppError(403, 'built_in', 'Built-in exercises cannot be deleted.');
  db.transaction(() => {
    db.prepare('DELETE FROM routine_exercises WHERE exercise_id = ?').run(id);
    db.prepare('UPDATE exercises SET deleted_at = ? WHERE id = ?').run(Date.now(), id);
  })();
}

const toRoutineExercise = (r: Row): RoutineExercise => ({
  id: r.id, exerciseId: r.exercise_id, name: r.name, measure: r.measure, pose: r.pose, image: r.image,
  primary: json(r.primary_muscles, []), sets: r.sets, repsMin: r.reps_min, repsMax: r.reps_max,
  secondsMin: r.seconds_min, secondsMax: r.seconds_max, weightKg: r.weight_kg, restSec: r.rest_sec,
  perSide: !!r.per_side, isMain: !!r.is_main, warmupSets: !!r.warmup_sets, notes: r.notes,
});

export function listRoutines(db: DB): Routine[] {
  const rows = db.prepare('SELECT * FROM routines ORDER BY source <> \'program\', phase IS NULL, phase, name COLLATE NOCASE').all() as Row[];
  const ex = db.prepare(`SELECT re.*, e.name, e.measure, e.pose, e.image, e.primary_muscles FROM routine_exercises re
    JOIN exercises e ON e.id = re.exercise_id ORDER BY re.routine_id, re.position`).all() as Row[];
  const by = Map.groupBy(ex, (r) => r.routine_id as string);
  return rows.map((r) => ({
    id: r.id, slug: r.slug, name: r.name, description: r.description, source: r.source, phase: r.phase,
    warmup: json(r.warmup, []), cooldown: json(r.cooldown, []), exercises: (by.get(r.id) ?? []).map(toRoutineExercise),
  }));
}

export function getRoutine(db: DB, id: string): Routine {
  const r = listRoutines(db).find((x) => x.id === id);
  if (!r) throw notFound('That routine');
  return r;
}

export interface RoutineMeta { source?: Routine['source']; slug?: string | null; phase?: number | null }

export function saveRoutine(db: DB, body: z.infer<typeof routineBody>, id?: string, meta: RoutineMeta = {}): Routine {
  const rid = id ?? uid();
  const now = Date.now();
  db.transaction(() => {
    if (id) {
      const res = db.prepare('UPDATE routines SET name=?, description=?, warmup=?, cooldown=?, updated_at=? WHERE id=?')
        .run(body.name, body.description, JSON.stringify(body.warmup), JSON.stringify(body.cooldown), now, id);
      if (!res.changes) throw notFound('That routine');
      db.prepare('DELETE FROM routine_exercises WHERE routine_id = ?').run(id);
    } else {
      db.prepare('INSERT INTO routines (id, slug, name, description, source, phase, warmup, cooldown, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(rid, meta.slug ?? null, body.name, body.description, meta.source ?? 'custom', meta.phase ?? null,
          JSON.stringify(body.warmup), JSON.stringify(body.cooldown), now, now);
    }
    const known = db.prepare('SELECT 1 FROM exercises WHERE id = ? AND deleted_at IS NULL');
    const ins = db.prepare(`INSERT INTO routine_exercises (id, routine_id, exercise_id, position, sets, reps_min, reps_max, seconds_min,
      seconds_max, weight_kg, rest_sec, per_side, is_main, warmup_sets, notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    body.exercises.forEach((e, i) => {
      if (!known.get(e.exerciseId)) throw badRequest('One of the exercises no longer exists. Remove it and try again.');
      ins.run(uid(), rid, e.exerciseId, i, e.sets, e.repsMin, e.repsMax, e.secondsMin, e.secondsMax, e.weightKg, e.restSec,
        bit(e.perSide), bit(e.isMain), bit(e.warmupSets), e.notes);
    });
  })();
  return getRoutine(db, rid);
}

export function duplicateRoutine(db: DB, id: string): Routine {
  const r = getRoutine(db, id);
  const names = new Set(listRoutines(db).map((x) => x.name));
  let name = `${r.name} (copy)`;
  for (let n = 2; names.has(name); n++) name = `${r.name} (copy ${n})`;
  return saveRoutine(db, { ...r, name: name.slice(0, 120) });
}

export function deleteRoutine(db: DB, id: string, today: string) {
  getRoutine(db, id);
  db.transaction(() => {
    db.prepare(`DELETE FROM planned WHERE routine_id = ? AND date >= ?
      AND id NOT IN (SELECT planned_id FROM sessions WHERE planned_id IS NOT NULL)`).run(id, today);
    db.prepare('DELETE FROM routines WHERE id = ?').run(id);
  })();
}

const parseRange = (v: string | number | undefined): [number | null, number | null] => {
  if (v == null) return [null, null];
  const [a, b] = String(v).split(/[-–]/).map((x) => Number.parseInt(x.trim(), 10));
  return [a!, b ?? a!];
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Imports routines from JSON. Unknown exercise names become new custom exercises. */
export function importRoutines(db: DB, body: z.infer<typeof importBody>) {
  const lb = getSettings(db).units === 'lb';
  const created: string[] = [];
  const routines = db.transaction(() => body.routines.map((r) => {
    const byName = new Map(listExercises(db).flatMap((e) => [[norm(e.name), e], [norm(e.slug ?? e.id), e]] as const));
    const exercises = r.exercises.map((e) => {
      let match = byName.get(norm(e.exercise));
      if (!match) {
        match = saveExercise(db, {
          name: e.exercise, category: 'Full body', equipment: e.weight ? 'Dumbbell' : 'Bodyweight',
          measure: e.seconds != null ? 'time' : e.weight ? 'weight' : 'reps', perSide: e.perSide ?? false,
          primary: [], secondary: [], steps: [], tips: [], mistakes: [], easier: null, harder: null, pose: null, image: null,
        });
        byName.set(norm(match.name), match);
        created.push(match.name);
      }
      const [repsMin, repsMax] = parseRange(e.reps ?? (match.measure === 'time' ? undefined : '10'));
      const [secondsMin, secondsMax] = parseRange(e.seconds ?? (match.measure === 'time' ? 30 : undefined));
      if ((repsMin ?? 0) > (repsMax ?? 0) || (secondsMin ?? 0) > (secondsMax ?? 0)) throw badRequest(`Check the range for ${e.exercise}.`);
      return {
        exerciseId: match.id, sets: e.sets, repsMin, repsMax, secondsMin, secondsMax,
        weightKg: e.weight == null ? null : lb ? e.weight * 0.45359237 : e.weight,
        restSec: e.rest, perSide: e.perSide ?? match.perSide, isMain: e.main, warmupSets: false, notes: e.notes,
      };
    });
    return { routine: saveRoutine(db, { ...r, exercises }), days: r.days ?? [] };
  }))();
  return { routines, created };
}
