import { addDays, weekday } from '../../shared/dates.ts';
import { COOLDOWN, DELOAD_WEEKS, PROGRAM_WEEKS, WARMUP, phaseOf } from '../../shared/program.ts';
import type { PlanType, ProgramInfo } from '../../shared/types.ts';
import { bit, uid, type DB } from '../db.ts';
import { badRequest } from '../errors.ts';
import { saveRoutine } from '../services/library.ts';

/** "slug sets x min-max[/side][!]": "/side" is per side, "s" means seconds, "!" marks a main lift. */
type Line = string;

const DAYS: Record<string, { phase: number | null; name: string; description: string; rest: [number, number]; lines: Line[] }> = {
  'p1-a': { phase: 1, name: 'Foundation · Workout A', description: 'Weeks 1–4. Stop each set with 4 or more good reps left.', rest: [90, 90], lines: [
    'goblet-squat 2x10-12', 'push-up 2x10-12', 'one-arm-dumbbell-row 2x10-12/side', 'glute-bridge 2x10-12', 'plank 2x20-30s'] },
  'p1-b': { phase: 1, name: 'Foundation · Workout B', description: 'Weeks 1–4. Stop each set with 4 or more good reps left.', rest: [90, 90], lines: [
    'romanian-deadlift 2x10-12', 'overhead-press 2x10-12', 'dumbbell-pullover 2x10-12', 'reverse-lunge 2x10-12/side', 'dead-bug 2x6/side'] },
  'p2-a': { phase: 2, name: 'Build · Workout A', description: 'Weeks 5–8. Stop each set with about 3 good reps left.', rest: [90, 90], lines: [
    'goblet-squat 3x10-12', 'bulgarian-split-squat 3x10-12/side', 'push-up 3x10-12', 'one-arm-dumbbell-row 3x10-12/side', 'glute-bridge 3x10-12', 'plank 3x30-40s'] },
  'p2-b': { phase: 2, name: 'Build · Workout B', description: 'Weeks 5–8. Stop each set with about 3 good reps left.', rest: [90, 90], lines: [
    'romanian-deadlift 3x10-12', 'overhead-press 3x10-12', 'dumbbell-pullover 3x10-12', 'reverse-lunge 3x10-12/side', 'calf-raise 3x15', 'dead-bug 3x8/side'] },
  'p3-a': { phase: 3, name: 'Strength Base · Workout A', description: 'Weeks 9–12. Stop each set with 2–3 good reps left.', rest: [120, 120], lines: [
    'goblet-squat 3x8-10', 'bulgarian-split-squat 3x8-10/side', 'push-up 3x8-10', 'one-arm-dumbbell-row 3x8-10/side', 'glute-bridge 3x8-10', 'plank 3x40-50s'] },
  'p3-b': { phase: 3, name: 'Strength Base · Workout B', description: 'Weeks 9–12. Stop each set with 2–3 good reps left.', rest: [120, 120], lines: [
    'single-leg-romanian-deadlift 3x8-10/side', 'romanian-deadlift 3x8-10', 'overhead-press 3x8-10', 'dumbbell-pullover 3x8-10', 'calf-raise 3x15', 'dead-bug 3x10/side'] },
  'p4-a': { phase: 4, name: 'Heavy Intro · Workout A', description: 'Weeks 13–16. Main lifts: stop with 2 good reps left.', rest: [120, 90], lines: [
    'bulgarian-split-squat 4x6-8/side!', 'goblet-squat 4x6-8!', 'dumbbell-floor-press 4x6-8!', 'one-arm-dumbbell-row 4x6-8/side!', 'glute-bridge 3x10-12', 'plank 3x45-60s'] },
  'p4-b': { phase: 4, name: 'Heavy Intro · Workout B', description: 'Weeks 13–16. Main lifts: stop with 2 good reps left.', rest: [120, 90], lines: [
    'romanian-deadlift 4x6-8!', 'overhead-press 4x6-8!', 'single-leg-romanian-deadlift 3x10-12/side', 'dumbbell-pullover 3x10-12', 'calf-raise 3x12-15', 'dead-bug 3x10/side'] },
  'p5-a': { phase: 5, name: 'Heavy Strength · Workout A', description: 'Weeks 17–20. Main lifts: stop with 1–2 good reps left.', rest: [150, 90], lines: [
    'bulgarian-split-squat 4x4-6/side!', 'goblet-squat 4x4-6!', 'dumbbell-floor-press 4x4-6!', 'one-arm-dumbbell-row 4x4-6/side!', 'glute-bridge 3x10-12', 'plank 3x45-60s'] },
  'p5-b': { phase: 5, name: 'Heavy Strength · Workout B', description: 'Weeks 17–20. Main lifts: stop with 1–2 good reps left.', rest: [150, 90], lines: [
    'romanian-deadlift 4x4-6!', 'overhead-press 4x4-6!', 'single-leg-romanian-deadlift 3x10-12/side', 'dumbbell-pullover 3x10-12', 'calf-raise 3x12-15', 'dead-bug 3x10/side'] },
  'mod-a': { phase: null, name: 'Week 21+ Moderate · Workout A', description: 'Moderate block after week 20. Main lifts: stop with 2 good reps left.', rest: [120, 90], lines: [
    'bulgarian-split-squat 3x8-12/side!', 'goblet-squat 3x8-12!', 'dumbbell-floor-press 3x8-12!', 'one-arm-dumbbell-row 3x8-12/side!', 'glute-bridge 3x12-15', 'plank 3x45-60s'] },
  'mod-b': { phase: null, name: 'Week 21+ Moderate · Workout B', description: 'Moderate block after week 20. Main lifts: stop with 2 good reps left.', rest: [120, 90], lines: [
    'romanian-deadlift 3x8-12!', 'overhead-press 3x8-12!', 'single-leg-romanian-deadlift 3x12-15/side', 'dumbbell-pullover 3x12-15', 'calf-raise 3x12-15', 'dead-bug 3x10/side'] },
};

export function seedProgramRoutines(db: DB) {
  const find = db.prepare('SELECT id FROM exercises WHERE slug = ?');
  for (const [slug, day] of Object.entries(DAYS)) {
    if (db.prepare('SELECT 1 FROM routines WHERE slug = ?').get(slug)) continue;
    const exercises = day.lines.map((line) => {
      const m = /^(\S+) (\d+)x(\d+)(?:-(\d+))?(s)?(\/side)?(!)?$/.exec(line);
      if (!m) throw new Error(`Bad program line: ${line}`);
      const [, exSlug, sets, lo, hi, secs, side, main] = m;
      const min = Number(lo), max = Number(hi ?? lo);
      return {
        exerciseId: (find.get(exSlug) as { id: string }).id, sets: Number(sets),
        repsMin: secs ? null : min, repsMax: secs ? null : max, secondsMin: secs ? min : null, secondsMax: secs ? max : null,
        weightKg: null, restSec: main ? day.rest[0] : day.rest[1], perSide: !!side, isMain: !!main,
        warmupSets: !!main && (day.phase === 4 || day.phase === 5), notes: '',
      };
    });
    saveRoutine(db, { name: day.name, description: day.description, warmup: WARMUP, cooldown: COOLDOWN, exercises }, undefined,
      { source: 'program', slug, phase: day.phase });
  }
}

interface Item { type: PlanType; title: string; routine?: string; minutes?: number; notes?: string }

const INTERVALS = (n: string) => `Warm up 5 min easy, then 1 min hard / 2 min easy × ${n}, then cool down. Hard means only a few words at a time.`;
const EASY = 'Easy pace: you can hold a conversation.';

/** The seven days (Mon–Sun) of one program week. */
function weekItems(week: number, block?: 'heavy' | 'moderate' | 'deload'): Item[] {
  const phase = phaseOf(week)?.n ?? 5;
  const set = block === 'moderate' ? 'mod' : `p${block ? 5 : phase}`;
  const strength = (letter: 'a' | 'b'): Item => ({ type: 'workout', routine: `${set}-${letter}`, title: DAYS[`${set}-${letter}`]!.name });
  const [first, second] = week % 2 === 1 ? (['a', 'b'] as const) : (['b', 'a'] as const);
  const cardio: [Item, Item, Item] = phase === 1
    ? [{ type: 'cardio', title: 'Easy cardio', minutes: 20, notes: EASY }, { type: 'walk', title: 'Walk or mobility', minutes: 20, notes: EASY }, { type: 'cardio', title: 'Longer cardio', minutes: 25, notes: EASY }]
    : phase === 2
      ? [{ type: 'cardio', title: 'Easy cardio', minutes: 25, notes: EASY }, { type: 'walk', title: 'Walk or mobility', minutes: 25, notes: EASY }, { type: 'cardio', title: 'Longer cardio', minutes: 35, notes: EASY }]
      : phase === 3
        ? [{ type: 'cardio', title: 'Interval cardio', minutes: 28, notes: INTERVALS('6') }, { type: 'walk', title: 'Easy walk or mobility', minutes: 30, notes: EASY }, { type: 'cardio', title: 'Longer cardio', minutes: 40, notes: EASY }]
        : [{ type: 'cardio', title: 'Interval cardio', minutes: 30, notes: INTERVALS('6–8') }, { type: 'walk', title: 'Easy walk or mobility', minutes: 35, notes: EASY }, { type: 'cardio', title: 'Longer cardio', minutes: 45, notes: EASY }];
  return [strength(first), cardio[0], strength(second), cardio[1], strength(first), cardio[2], { type: 'rest', title: 'Rest day' }];
}

function insertWeek(db: DB, monday: string, week: number, block?: 'heavy' | 'moderate' | 'deload') {
  const ins = db.prepare(`INSERT INTO planned (id, date, original_date, type, routine_id, title, target_minutes, notes, deload, source, program_week)
    VALUES (?,?,?,?,?,?,?,?,?,'program',?)`);
  const routine = db.prepare('SELECT id, name FROM routines WHERE slug = ?');
  const deload = block === 'deload' || (!block && DELOAD_WEEKS.includes(week));
  weekItems(week, block).forEach((it, i) => {
    const r = it.routine ? (routine.get(it.routine) as { id: string; name: string } | undefined) : undefined;
    if (it.type === 'workout' && !r) return; // routine was deleted by the user
    const date = addDays(monday, i);
    ins.run(uid(), date, date, it.type, r?.id ?? null, r?.name ?? it.title, it.minutes ?? null, it.notes ?? '',
      bit(deload && it.type === 'workout'), week);
  });
}

const OPEN = `source = 'program' AND id NOT IN (SELECT planned_id FROM sessions WHERE planned_id IS NOT NULL)
  AND id NOT IN (SELECT planned_id FROM activities WHERE planned_id IS NOT NULL)`;

/** (Re)starts the 20 weeks on a Monday. Anything already done stays in history. */
export function scheduleProgram(db: DB, monday: string) {
  if (weekday(monday) !== 1) throw badRequest('The program starts on a Monday. Pick a Monday.');
  db.transaction(() => {
    db.prepare(`DELETE FROM planned WHERE ${OPEN}`).run();
    // Earlier completed entries keep their dates but no longer count as weeks of the new run.
    db.prepare("UPDATE planned SET source = 'manual', program_week = NULL WHERE source = 'program'").run();
    for (let w = 1; w <= PROGRAM_WEEKS; w++) insertWeek(db, addDays(monday, (w - 1) * 7), w);
  })();
}

/** Pushes every unfinished program day from a date onward back by whole weeks. */
export function shiftProgram(db: DB, from: string, weeks: number) {
  const days = weeks * 7;
  db.transaction(() => {
    const rows = db.prepare(`SELECT id, date, original_date FROM planned WHERE ${OPEN} AND date >= ?`).all(from) as { id: string; date: string; original_date: string }[];
    const up = db.prepare('UPDATE planned SET date = ?, original_date = ? WHERE id = ?');
    for (const r of rows) up.run(addDays(r.date, days), addDays(r.original_date, days), r.id);
  })();
}

/** Adds weeks 9–12 again and moves the heavy phases back, for when the readiness check is not passed. */
export function repeatPhase3(db: DB) {
  const first = db.prepare("SELECT MIN(original_date) d FROM planned WHERE source = 'program' AND program_week = 13").get() as { d: string | null };
  if (!first.d) throw badRequest('Phase 4 is not on your calendar, so there is nothing to move.');
  db.transaction(() => {
    shiftProgram(db, first.d!, 4);
    for (let i = 0; i < 4; i++) insertWeek(db, addDays(first.d!, i * 7), 9 + i);
  })();
}

/** After week 20: adds a heavy, moderate or deload block at the end of the plan. */
export function addBlock(db: DB, kind: 'heavy' | 'moderate' | 'deload', weeks: number, today: string) {
  const last = db.prepare("SELECT MAX(original_date) d, MAX(program_week) w FROM planned WHERE source = 'program'").get() as { d: string | null; w: number | null };
  const after = last.d && last.d >= today ? last.d : today;
  const monday = addDays(after, ((8 - weekday(after)) % 7) || 7);
  const week = Math.max(last.w ?? 0, PROGRAM_WEEKS) + 1;
  db.transaction(() => {
    for (let i = 0; i < weeks; i++) insertWeek(db, addDays(monday, i * 7), week + i, kind);
  })();
  return monday;
}

export function removeProgram(db: DB, today: string) {
  db.prepare(`DELETE FROM planned WHERE ${OPEN} AND date >= ?`).run(today);
}

export function programInfo(db: DB, today: string): ProgramInfo | null {
  const span = db.prepare("SELECT MIN(original_date) a, MAX(original_date) b FROM planned WHERE source = 'program'").get() as { a: string | null; b: string | null };
  if (!span.a || !span.b) return null;
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  const row = db.prepare("SELECT program_week w FROM planned WHERE source = 'program' AND original_date BETWEEN ? AND ? ORDER BY original_date LIMIT 1")
    .get(monday, addDays(monday, 6)) as { w: number } | undefined;
  return { week: row?.w ?? null, phase: row ? (phaseOf(row.w)?.n ?? null) : null, startDate: span.a, endDate: span.b };
}
