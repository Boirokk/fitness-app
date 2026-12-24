import { addDays, diffDays, startOfWeek, weekday } from '../../shared/dates.ts';
import type { Planned, PlanType, ScheduleRule } from '../../shared/types.ts';
import type { z } from 'zod';
import { bit, json, uid, type DB } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import type { plannedBody, plannedPatch, ruleBody } from '../schemas.ts';

type Row = Record<string, any>;

const TITLES: Record<PlanType, string> = { workout: 'Workout', walk: 'Walk', cycle: 'Bike ride', cardio: 'Cardio', rest: 'Rest day' };

export const toRule = (r: Row): ScheduleRule => ({
  id: r.id, type: r.type, routineId: r.routine_id, title: r.title, weekdays: json(r.weekdays, []),
  startDate: r.start_date, endDate: r.end_date, intervalWeeks: r.interval_weeks, targetMinutes: r.target_minutes, notes: r.notes,
});

const SELECT = `SELECT p.*,
  (SELECT id FROM sessions s WHERE s.planned_id = p.id ORDER BY s.status = 'completed' DESC LIMIT 1) AS session_id,
  (SELECT id FROM activities a WHERE a.planned_id = p.id ORDER BY a.status = 'completed' DESC LIMIT 1) AS activity_id,
  (EXISTS (SELECT 1 FROM sessions s WHERE s.planned_id = p.id AND s.status = 'completed')
   OR EXISTS (SELECT 1 FROM activities a WHERE a.planned_id = p.id AND a.status = 'completed')) AS is_done
  FROM planned p`;

const toPlanned = (r: Row, today: string): Planned => ({
  id: r.id, date: r.date, originalDate: r.original_date, type: r.type, routineId: r.routine_id, title: r.title,
  targetMinutes: r.target_minutes, notes: r.notes, deload: !!r.deload, source: r.source, ruleId: r.rule_id, programWeek: r.program_week,
  state: r.is_done ? 'completed' : r.status === 'skipped' ? 'skipped' : r.date < today && r.type !== 'rest' ? 'missed' : 'planned',
  sessionId: r.session_id, activityId: r.activity_id,
});

/** Expands recurring rules into dated rows, once per date, up to the date being viewed. */
export function expandRules(db: DB, until: string) {
  const rules = db.prepare('SELECT * FROM schedule_rules WHERE generated_until IS NULL OR generated_until < ?').all(until) as Row[];
  if (!rules.length) return;
  const ins = db.prepare(`INSERT OR IGNORE INTO planned (id, date, original_date, type, routine_id, title, target_minutes, notes, source, rule_id)
    VALUES (?,?,?,?,?,?,?,?,'rule',?)`);
  db.transaction(() => {
    for (const row of rules) {
      const r = toRule(row);
      const anchor = startOfWeek(r.startDate, 1);
      const last = r.endDate && r.endDate < until ? r.endDate : until;
      for (let d = row.generated_until ? addDays(row.generated_until, 1) : r.startDate; d <= last; d = addDays(d, 1)) {
        if (!r.weekdays.includes(weekday(d))) continue;
        if (Math.floor(diffDays(d, anchor) / 7) % r.intervalWeeks !== 0) continue;
        ins.run(uid(), d, d, r.type, r.routineId, r.title, r.targetMinutes, r.notes, r.id);
      }
      db.prepare('UPDATE schedule_rules SET generated_until = ? WHERE id = ?').run(until, r.id);
    }
  })();
}

export function listPlanned(db: DB, from: string, to: string, today: string): Planned[] {
  if (diffDays(to, from) > 400) throw badRequest('Ask for a shorter date range.');
  expandRules(db, to);
  return (db.prepare(`${SELECT} WHERE p.status <> 'removed' AND ((p.date BETWEEN ? AND ?) OR (p.original_date BETWEEN ? AND ?))
    ORDER BY p.date, p.type = 'rest', p.type <> 'workout', p.title`).all(from, to, from, to) as Row[]).map((r) => toPlanned(r, today));
}

export function getPlanned(db: DB, id: string, today: string): Planned {
  const r = db.prepare(`${SELECT} WHERE p.id = ? AND p.status <> 'removed'`).get(id) as Row | undefined;
  if (!r) throw notFound('That calendar entry');
  return toPlanned(r, today);
}

function titleFor(db: DB, type: PlanType, routineId: string | null, title: string): string {
  if (type === 'workout') {
    const r = db.prepare('SELECT name FROM routines WHERE id = ?').get(routineId) as { name: string } | undefined;
    if (!r) throw badRequest('Choose a routine for this workout.');
    return title || r.name;
  }
  return title || TITLES[type];
}

export function createPlanned(db: DB, b: z.infer<typeof plannedBody>, today: string): Planned {
  const id = uid();
  const routineId = b.type === 'workout' ? b.routineId : null;
  db.prepare(`INSERT INTO planned (id, date, original_date, type, routine_id, title, target_minutes, notes, deload, source) VALUES (?,?,?,?,?,?,?,?,?,'manual')`)
    .run(id, b.date, b.date, b.type, routineId, titleFor(db, b.type, routineId, b.title), b.targetMinutes, b.notes, bit(b.deload));
  return getPlanned(db, id, today);
}

export function updatePlanned(db: DB, id: string, p: z.infer<typeof plannedPatch>, today: string): Planned {
  const cur = getPlanned(db, id, today);
  const type = p.type ?? cur.type;
  const routineId = type === 'workout' ? (p.routineId !== undefined ? p.routineId : cur.routineId) : null;
  const kindChanged = type !== cur.type || routineId !== cur.routineId;
  const title = p.title ?? (kindChanged ? titleFor(db, type, routineId, '') : cur.title);
  if (type === 'workout' && kindChanged) titleFor(db, type, routineId, '');
  db.prepare(`UPDATE planned SET date=?, type=?, routine_id=?, title=?, target_minutes=?, notes=?, deload=?, status=COALESCE(?, status) WHERE id=?`)
    .run(p.date ?? cur.date, type, routineId, title, p.targetMinutes === undefined ? cur.targetMinutes : p.targetMinutes,
      p.notes ?? cur.notes, bit(p.deload ?? cur.deload), p.status ?? (p.date && p.date !== cur.date ? 'planned' : null), id);
  return getPlanned(db, id, today);
}

/** Kept as a "removed" row so a recurring rule does not create it again. */
export function removePlanned(db: DB, id: string) {
  if (!db.prepare("UPDATE planned SET status = 'removed' WHERE id = ?").run(id).changes) throw notFound('That calendar entry');
}

export const listRules = (db: DB) => (db.prepare('SELECT * FROM schedule_rules ORDER BY created_at').all() as Row[]).map(toRule);

/** Future untouched entries of a rule. Finished, moved and past entries are always kept. */
const clearFuture = (db: DB, id: string, today: string) =>
  db.prepare(`DELETE FROM planned WHERE rule_id = ? AND date >= ? AND date = original_date
    AND id NOT IN (SELECT planned_id FROM sessions WHERE planned_id IS NOT NULL)
    AND id NOT IN (SELECT planned_id FROM activities WHERE planned_id IS NOT NULL)`).run(id, today);

export function saveRule(db: DB, b: z.infer<typeof ruleBody>, today: string, id?: string): ScheduleRule {
  const rid = id ?? uid();
  const routineId = b.type === 'workout' ? b.routineId : null;
  const title = titleFor(db, b.type, routineId, b.title);
  db.transaction(() => {
    if (id) {
      if (!db.prepare('SELECT 1 FROM schedule_rules WHERE id = ?').get(id)) throw notFound('That repeating schedule');
      clearFuture(db, id, today);
      const restart = b.startDate > today ? null : addDays(today, -1);
      db.prepare(`UPDATE schedule_rules SET type=?, routine_id=?, title=?, weekdays=?, start_date=?, end_date=?, interval_weeks=?,
        target_minutes=?, notes=?, generated_until=? WHERE id=?`)
        .run(b.type, routineId, title, JSON.stringify(b.weekdays), b.startDate, b.endDate, b.intervalWeeks, b.targetMinutes, b.notes, restart, id);
    } else {
      db.prepare(`INSERT INTO schedule_rules (id, type, routine_id, title, weekdays, start_date, end_date, interval_weeks, target_minutes, notes, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run(rid, b.type, routineId, title, JSON.stringify(b.weekdays), b.startDate, b.endDate, b.intervalWeeks, b.targetMinutes, b.notes, Date.now());
    }
  })();
  return listRules(db).find((r) => r.id === rid)!;
}

export function deleteRule(db: DB, id: string, today: string) {
  db.transaction(() => {
    clearFuture(db, id, today);
    if (!db.prepare('DELETE FROM schedule_rules WHERE id = ?').run(id).changes) throw notFound('That repeating schedule');
  })();
}
