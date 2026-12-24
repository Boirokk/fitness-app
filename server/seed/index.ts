import { nextMonday, todayISO } from '../../shared/dates.ts';
import { bit, uid, type DB } from '../db.ts';
import { getMeta, setMeta } from '../services/settings.ts';
import { EXERCISES } from './exercises.ts';
import { scheduleProgram, seedProgramRoutines } from './program.ts';

/** Refreshes built-in exercises on every start, and loads the program once on first start. */
export function seed(db: DB, today = todayISO()) {
  db.transaction(() => {
    const up = db.prepare(`INSERT INTO exercises (id, slug, name, category, equipment, measure, per_side, primary_muscles, secondary_muscles,
        steps, tips, mistakes, easier, harder, pose, is_custom, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)
      ON CONFLICT(slug) DO UPDATE SET name=excluded.name, category=excluded.category, equipment=excluded.equipment, measure=excluded.measure,
        per_side=excluded.per_side, primary_muscles=excluded.primary_muscles, secondary_muscles=excluded.secondary_muscles, steps=excluded.steps,
        tips=excluded.tips, mistakes=excluded.mistakes, easier=excluded.easier, harder=excluded.harder, pose=excluded.pose`);
    for (const e of EXERCISES) {
      up.run(uid(), e.slug, e.name, e.category, e.equipment, e.measure, bit(e.perSide), JSON.stringify(e.primary), JSON.stringify(e.secondary),
        JSON.stringify(e.steps), JSON.stringify(e.tips), JSON.stringify(e.mistakes), e.easier ?? null, e.harder ?? null, e.pose, Date.now());
    }
    if (!getMeta(db, 'program_seeded', false)) {
      seedProgramRoutines(db);
      scheduleProgram(db, nextMonday(today));
      setMeta(db, 'program_seeded', true);
    }
  })();
}
