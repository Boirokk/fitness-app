import { addDays, weekday } from '../../shared/dates.ts';
import type { DB } from '../db.ts';
import { uid } from '../db.ts';
import { listExercises, saveRoutine } from '../services/library.ts';
import { saveActivity, saveSession } from '../services/sessions.ts';
import { hasSample } from '../services/stats.ts';

const LB = 0.45359237;

export function removeSample(db: DB) {
  db.transaction(() => {
    db.prepare('DELETE FROM sessions WHERE is_sample = 1').run();
    db.prepare('DELETE FROM activities WHERE is_sample = 1').run();
    db.prepare('DELETE FROM body_weights WHERE is_sample = 1').run();
    db.prepare("DELETE FROM routines WHERE source = 'sample'").run();
  })();
}

/** Eight weeks of believable demo history, all flagged as sample so it can be removed in one tap. */
export function loadSample(db: DB, today: string) {
  if (hasSample(db)) return;
  db.transaction(() => {
    const bySlug = new Map(listExercises(db).map((e) => [e.slug, e]));
    const plan: [string, number, number, number][] = [ // slug, start lb, lb per week, reps
      ['goblet-squat', 25, 2.5, 10], ['dumbbell-bench-press', 20, 2.5, 10], ['bent-over-dumbbell-row', 20, 2.5, 12],
      ['overhead-press', 15, 1.25, 10], ['romanian-deadlift', 30, 5, 10], ['plank', 0, 0, 30],
    ];
    const routine = saveRoutine(db, {
      name: 'Sample: Full-Body Basics', description: 'Demo routine that comes with the sample data. It is not part of your program.',
      warmup: [], cooldown: [],
      exercises: plan.map(([slug, lb, , reps]) => {
        const e = bySlug.get(slug)!;
        const time = e.measure === 'time';
        return {
          exerciseId: e.id, sets: 3, repsMin: time ? null : reps - 2, repsMax: time ? null : reps, secondsMin: time ? 30 : null, secondsMax: time ? 45 : null,
          weightKg: lb ? lb * LB : null, restSec: 90, perSide: false, isMain: false, warmupSets: false, notes: '',
        };
      }),
    }, undefined, { source: 'sample' });

    const at = (date: string, h: number, m: number) => { const [y, mo, d] = date.split('-').map(Number); return new Date(y!, mo! - 1, d, h, m).getTime(); };
    const base = { plannedId: null, status: 'completed' as const, pausedAt: null, rev: 0, writer: 'sample' };
    const notes = ['', 'Felt strong today.', '', 'A bit tired, kept the form tidy.', '', 'New shoes, better balance.'];
    for (let back = 55; back >= 1; back--) {
      const date = addDays(today, -back);
      const week = Math.floor((55 - back) / 7);
      const wd = weekday(date);
      if ([1, 3, 5].includes(wd) && !(week === 3 && wd === 5)) {
        const start = at(date, 7, 10 + ((back * 7) % 20));
        const mins = 38 + ((back * 5) % 12);
        saveSession(db, uid(), {
          ...base, routineId: routine.id, name: routine.name, date, startedAt: start, endedAt: start + mins * 60_000, pausedMs: 0,
          notes: notes[back % notes.length]!, effort: 6 + (back % 3), deload: false, warmup: [], cooldown: [], ui: {},
          exercises: routine.exercises.map((e, i) => {
            const [, lb, step, reps] = plan[i]!;
            const kg = lb ? Math.round((lb + step * week) / 2.5) * 2.5 * LB : null;
            return {
              id: uid(), exerciseId: e.exerciseId, name: e.name, measure: e.measure, perSide: false, isMain: false, hint: null, notes: '',
              target: { sets: 3, repsMin: e.repsMin, repsMax: e.repsMax, secondsMin: e.secondsMin, secondsMax: e.secondsMax, restSec: 90 },
              sets: [0, 1, 2].map((n) => ({
                id: uid(), warmup: false, weightKg: kg, reps: e.measure === 'time' ? null : reps - (n === 2 ? (back % 3) : 0),
                seconds: e.measure === 'time' ? 25 + week * 4 - n * 3 : null, done: true, doneAt: start + (i * 6 + n * 2 + 2) * 60_000,
              })),
            };
          }),
        }, true);
      } else if (wd === 2 || wd === 6) {
        const start = at(date, 17, 30);
        saveActivity(db, uid(), {
          ...base, type: wd === 2 ? 'walk' : 'cycle', manual: back % 4 === 0, date, startedAt: start,
          endedAt: start + (22 + week * 2 + (back % 5)) * 60_000, pausedMs: 0, notes: '', effort: wd === 2 ? 3 : 5,
        }, true);
      }
      if (wd === 0) db.prepare('INSERT OR IGNORE INTO body_weights VALUES (?, ?, ?, 1)').run(date, (186 - week * 0.6 + ((back % 3) - 1) * 0.4) * LB, '');
    }
  })();
}
