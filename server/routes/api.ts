import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { todayISO } from '../../shared/dates.ts';
import type { DayNote } from '../../shared/types.ts';
import type { Config } from '../config.ts';
import type { Store } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import * as S from '../schemas.ts';
import { addBlock, programInfo, removeProgram, repeatPhase3, scheduleProgram, seedProgramRoutines, shiftProgram } from '../seed/program.ts';
import { loadSample, removeSample } from '../seed/sample.ts';
import { FILE_RE, createBackup, listBackups, restoreBackup } from '../services/backup.ts';
import { exportCsv } from '../services/export.ts';
import * as lib from '../services/library.ts';
import * as sched from '../services/schedule.ts';
import * as ses from '../services/sessions.ts';
import { getMeta, getSettings, patchSettings, setMeta } from '../services/settings.ts';
import * as stats from '../services/stats.ts';

const idParam = z.object({ id: S.id });
const dateParam = z.object({ date: S.date });
const today = z.object({ today: S.date.default(() => todayISO()) });
const IMAGE_MAX = 8 * 1024 * 1024;

/** File type from the first bytes, never from the name or the browser's claim. */
function imageType(b: Buffer): string | null {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (b.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif';
  return null;
}

export function registerApi(app: FastifyInstance, store: Store, cfg: Config) {
  const day = (q: unknown) => today.parse(q).today;
  const id = (p: unknown) => idParam.parse(p).id;

  app.get('/api/health', { logLevel: 'warn' }, async () => {
    store.db.prepare('SELECT 1').get();
    return { status: 'ok' };
  });

  // Dashboard, settings and stats
  app.get('/api/dashboard', async (r) => stats.dashboard(store.db, day(r.query)));
  app.get('/api/settings', async () => getSettings(store.db));
  app.patch('/api/settings', async (r) => patchSettings(store.db, S.settingsPatch.parse(r.body)));
  app.get('/api/stats/periods', async (r) => {
    const q = z.object({ unit: z.enum(['week', 'month']).default('week'), count: z.coerce.number().int().min(1).max(60).default(12) }).parse(r.query);
    return stats.periods(store.db, q.unit, q.count, day(r.query));
  });
  app.get('/api/stats/records', async () => stats.records(store.db));

  // Exercises
  app.get('/api/exercises', async () => lib.listExercises(store.db));
  app.get('/api/exercises/:id', async (r) => ({ ...lib.getExercise(store.db, id(r.params)), usedIn: lib.exerciseUsage(store.db, id(r.params)) }));
  app.get('/api/exercises/:id/history', async (r) => stats.exerciseHistory(store.db, id(r.params)));
  app.post('/api/exercises', async (r) => lib.saveExercise(store.db, S.exerciseBody.parse(r.body)));
  app.put('/api/exercises/:id', async (r) => lib.saveExercise(store.db, S.exerciseBody.parse(r.body), id(r.params)));
  app.delete('/api/exercises/:id', async (r) => { lib.deleteExercise(store.db, id(r.params)); return { ok: true }; });
  app.get('/api/exercises/:id/hint', async (r) => ses.hintFor(store.db, id(r.params), { repsMax: null, secondsMax: null, weightKg: null }, false));

  app.post('/api/images', async (r) => {
    const f = await r.file({ limits: { fileSize: IMAGE_MAX, files: 1 } });
    if (!f) throw badRequest('Choose an image to upload.');
    const buf = await f.toBuffer().catch(() => { throw badRequest('That image is larger than 8 MB. Choose a smaller one.'); });
    const ext = imageType(buf);
    if (!ext) throw badRequest('Use a JPG, PNG, WebP or GIF image. iPhone HEIC photos need converting to JPG first.');
    const name = `${crypto.randomUUID()}.${ext}`;
    await fsp.writeFile(path.join(store.uploads, name), buf);
    return { image: name };
  });
  app.get('/uploads/:name', async (r, reply) => {
    const { name } = z.object({ name: z.string().regex(/^[a-f0-9-]{36}\.(jpg|png|webp|gif)$/) }).parse(r.params);
    const file = path.join(store.uploads, name);
    if (!fs.existsSync(file)) throw notFound('That image');
    return reply.type(`image/${name.endsWith('jpg') ? 'jpeg' : name.split('.')[1]}`).header('cache-control', 'private, max-age=31536000, immutable').send(fs.createReadStream(file));
  });

  // Routines
  app.get('/api/routines', async () => lib.listRoutines(store.db));
  app.get('/api/routines/:id', async (r) => lib.getRoutine(store.db, id(r.params)));
  app.post('/api/routines', async (r) => lib.saveRoutine(store.db, S.routineBody.parse(r.body)));
  app.put('/api/routines/:id', async (r) => lib.saveRoutine(store.db, S.routineBody.parse(r.body), id(r.params)));
  app.post('/api/routines/:id/duplicate', async (r) => lib.duplicateRoutine(store.db, id(r.params)));
  app.delete('/api/routines/:id', async (r) => { lib.deleteRoutine(store.db, id(r.params), day(r.query)); return { ok: true }; });
  app.post('/api/routines/import', async (r) => {
    const names = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const t = day(r.query);
    const body = S.importBody.parse(r.body);
    return store.db.transaction(() => {
      const res = lib.importRoutines(store.db, body);
      for (const { routine, days } of res.routines) {
        if (days.length) sched.saveRule(store.db, { type: 'workout', routineId: routine.id, title: '', weekdays: days.map((d) => names.indexOf(d)), startDate: t, endDate: null, intervalWeeks: 1, targetMinutes: null, notes: '' }, t);
      }
      return { routines: res.routines.map((x) => x.routine), created: res.created };
    })();
  });
  app.get('/api/routines/:id/build', async (r) => {
    const q = z.object({ plannedId: S.id.optional() }).parse(r.query);
    return ses.buildSession(store.db, id(r.params), q.plannedId ?? null);
  });

  // Calendar
  app.get('/api/planned', async (r) => {
    const q = z.object({ from: S.date, to: S.date }).parse(r.query);
    return sched.listPlanned(store.db, q.from, q.to, day(r.query));
  });
  app.post('/api/planned', async (r) => sched.createPlanned(store.db, S.plannedBody.parse(r.body), day(r.query)));
  app.patch('/api/planned/:id', async (r) => sched.updatePlanned(store.db, id(r.params), S.plannedPatch.parse(r.body), day(r.query)));
  app.delete('/api/planned/:id', async (r) => { sched.removePlanned(store.db, id(r.params)); return { ok: true }; });
  app.get('/api/rules', async () => sched.listRules(store.db));
  app.post('/api/rules', async (r) => sched.saveRule(store.db, S.ruleBody.parse(r.body), day(r.query)));
  app.put('/api/rules/:id', async (r) => sched.saveRule(store.db, S.ruleBody.parse(r.body), day(r.query), id(r.params)));
  app.delete('/api/rules/:id', async (r) => { sched.deleteRule(store.db, id(r.params), day(r.query)); return { ok: true }; });

  // Workouts and activities. The app owns the document; the server stores each version it sends.
  app.get('/api/live', async () => ses.live(store.db));
  app.get('/api/history', async (r) => {
    const q = z.object({ from: S.date.optional(), to: S.date.optional(), kind: z.enum(['workout', 'activity']).optional(), limit: z.coerce.number().int().min(1).max(2000).optional() }).parse(r.query);
    return ses.history(store.db, q);
  });
  app.get('/api/sessions/:id', async (r) => ses.getSession(store.db, id(r.params)));
  app.put('/api/sessions/:id', async (r) => ses.saveSession(store.db, id(r.params), S.sessionBody.parse(r.body)));
  app.delete('/api/sessions/:id', async (r) => { store.db.prepare('DELETE FROM sessions WHERE id = ?').run(id(r.params)); return { ok: true }; });
  app.get('/api/activities/:id', async (r) => ses.getActivity(store.db, id(r.params)));
  app.put('/api/activities/:id', async (r) => ses.saveActivity(store.db, id(r.params), S.activityBody.parse(r.body)));
  app.delete('/api/activities/:id', async (r) => { store.db.prepare('DELETE FROM activities WHERE id = ?').run(id(r.params)); return { ok: true }; });

  // Body weight and recovery notes
  app.get('/api/weights', async () => store.db.prepare('SELECT date, weight_kg AS weightKg, notes, is_sample AS isSample FROM body_weights ORDER BY date').all());
  app.post('/api/weights', async (r) => {
    const b = S.weightBody.parse(r.body);
    store.db.prepare('INSERT INTO body_weights (date, weight_kg, notes) VALUES (?,?,?) ON CONFLICT(date) DO UPDATE SET weight_kg=excluded.weight_kg, notes=excluded.notes, is_sample=0').run(b.date, b.weightKg, b.notes);
    return b;
  });
  app.delete('/api/weights/:date', async (r) => { store.db.prepare('DELETE FROM body_weights WHERE date = ?').run(dateParam.parse(r.params).date); return { ok: true }; });
  app.get('/api/days', async (r) => {
    const q = z.object({ from: S.date, to: S.date }).parse(r.query);
    return store.db.prepare('SELECT * FROM day_notes WHERE date BETWEEN ? AND ?').all(q.from, q.to) as DayNote[];
  });
  app.put('/api/days/:date', async (r) => {
    const { date } = dateParam.parse(r.params);
    const b = S.dayBody.parse(r.body);
    if (b.soreness == null && b.energy == null && !b.note.trim()) store.db.prepare('DELETE FROM day_notes WHERE date = ?').run(date);
    else store.db.prepare('INSERT INTO day_notes VALUES (?,?,?,?) ON CONFLICT(date) DO UPDATE SET soreness=excluded.soreness, energy=excluded.energy, note=excluded.note').run(date, b.soreness, b.energy, b.note);
    return { date, ...b };
  });

  // Program
  app.get('/api/program', async (r) => ({
    info: programInfo(store.db, day(r.query)),
    readiness: getMeta<number[]>(store.db, 'readiness', []),
    tests: store.db.prepare('SELECT test, week, value FROM test_results').all(),
    weeks: store.db.prepare(`SELECT p.program_week AS week, MIN(p.original_date) AS start, SUM(p.type <> 'rest') AS total,
        SUM(EXISTS (SELECT 1 FROM sessions s WHERE s.planned_id = p.id AND s.status = 'completed')
          OR EXISTS (SELECT 1 FROM activities a WHERE a.planned_id = p.id AND a.status = 'completed')) AS done, MAX(p.deload) AS deload
      FROM planned p WHERE p.source = 'program' AND p.status <> 'removed'
      GROUP BY date(p.original_date, 'weekday 0') ORDER BY start`).all(),
  }));
  app.post('/api/program', async (r) => {
    const b = z.discriminatedUnion('action', [
      z.object({ action: z.literal('start'), date: S.date }),
      z.object({ action: z.literal('shift'), from: S.date, weeks: z.number().int().min(1).max(12) }),
      z.object({ action: z.literal('repeat3') }),
      z.object({ action: z.literal('block'), kind: z.enum(['heavy', 'moderate', 'deload']), weeks: z.number().int().min(1).max(4) }),
      z.object({ action: z.literal('remove') }),
    ]).parse(r.body);
    const t = day(r.query);
    if (b.action === 'start') { seedProgramRoutines(store.db); scheduleProgram(store.db, b.date); }
    if (b.action === 'shift') shiftProgram(store.db, b.from, b.weeks);
    if (b.action === 'repeat3') repeatPhase3(store.db);
    if (b.action === 'block') addBlock(store.db, b.kind, b.weeks, t);
    if (b.action === 'remove') removeProgram(store.db, t);
    return { info: programInfo(store.db, t) };
  });
  app.put('/api/program/readiness', async (r) => {
    const v = z.array(z.number().int().min(0).max(50)).max(50).parse(r.body);
    setMeta(store.db, 'readiness', v);
    return v;
  });
  app.put('/api/program/tests', async (r) => {
    const b = z.object({ test: z.string().min(1).max(40), week: z.number().int().min(1).max(200), value: z.string().trim().max(60) }).parse(r.body);
    if (b.value) store.db.prepare('INSERT INTO test_results VALUES (?,?,?,?) ON CONFLICT(test, week) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at').run(b.test, b.week, b.value, Date.now());
    else store.db.prepare('DELETE FROM test_results WHERE test = ? AND week = ?').run(b.test, b.week);
    return b;
  });

  // Data
  app.post('/api/sample', async (r) => { loadSample(store.db, day(r.query)); return { ok: true }; });
  app.delete('/api/sample', async () => { removeSample(store.db); return { ok: true }; });
  app.get('/api/export/:kind', async (r, reply) => {
    const { kind } = z.object({ kind: z.enum(['workouts', 'activities', 'weight']) }).parse(r.params);
    return reply.type('text/csv; charset=utf-8').header('content-disposition', `attachment; filename="fitness-${kind}-${todayISO()}.csv"`).send(exportCsv(store.db, kind));
  });
  app.get('/api/backups', async () => listBackups(cfg.backupDir));
  app.post('/api/backups', async () => ({ name: await createBackup(store, cfg.backupDir) }));
  const backupFile = (p: unknown) => {
    const { name } = z.object({ name: z.string().regex(FILE_RE) }).parse(p);
    const file = path.join(cfg.backupDir, name);
    if (!fs.existsSync(file)) throw notFound('That backup');
    return { name, file };
  };
  app.get('/api/backups/:name', async (r, reply) => {
    const { name, file } = backupFile(r.params);
    return reply.type('application/gzip').header('content-disposition', `attachment; filename="${name}"`).send(fs.createReadStream(file));
  });
  app.delete('/api/backups/:name', async (r) => { await fsp.rm(backupFile(r.params).file); return { ok: true }; });

  let restoring = false;
  const guarded = async <T>(fn: () => Promise<T>) => {
    if (restoring) throw badRequest('A restore is already running.');
    restoring = true;
    try { return await fn(); } finally { restoring = false; }
  };
  app.post('/api/backups/:name/restore', async (r) => guarded(() => restoreBackup(store, cfg.backupDir, backupFile(r.params).file)));
  app.post('/api/restore', async (r) => guarded(async () => {
    const f = await r.file({ limits: { fileSize: 2 * 1024 ** 3, files: 1 } });
    if (!f) throw badRequest('Choose a backup file.');
    const tmp = path.join(cfg.dataDir, `.upload-${crypto.randomUUID()}`);
    try {
      await pipeline(f.file, fs.createWriteStream(tmp));
      if (f.file.truncated) throw badRequest('That backup file is too large.');
      return await restoreBackup(store, cfg.backupDir, tmp);
    } finally { await fsp.rm(tmp, { force: true }); }
  }));
}
