import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildApp } from '../../server/app.ts';
import { loadConfig } from '../../server/config.ts';

export async function start(env: Record<string, string> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fitness-test-'));
  const cfg = loadConfig({ DATA_DIR: path.join(dir, 'data'), BACKUP_DIR: path.join(dir, 'backups'), LOG_LEVEL: 'silent', ...env });
  const { app, store } = await buildApp(cfg);
  let cookie = '';
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown) => {
    const res = await app.inject({ method, url, payload: body as object, headers: { 'x-fitness-app': '1', cookie } });
    const set = res.headers['set-cookie'];
    if (typeof set === 'string') cookie = set.split(';')[0]!;
    const type = String(res.headers['content-type']);
    return { status: res.statusCode, body: type.includes('json') ? res.json() : res.rawPayload, headers: res.headers };
  };
  return { app, store, cfg, dir, call, stop: async () => { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

export type Ctx = Awaited<ReturnType<typeof start>>;

/** Runs a routine through the same steps the app uses and saves it as finished. */
export async function finishWorkout(c: Ctx, routineId: string, date: string, set: { weightKg?: number; reps?: number } = {}, plannedId?: string) {
  const built = (await c.call('GET', `/api/routines/${routineId}/build${plannedId ? `?plannedId=${plannedId}` : ''}`)).body;
  const startedAt = Date.parse(`${date}T12:00:00Z`);
  const doc = {
    ...built, date, startedAt, endedAt: startedAt + 40 * 60_000, status: 'completed', writer: 'test',
    exercises: built.exercises.map((e: any) => ({
      ...e, sets: e.sets.map((s: any) => ({ ...s, done: true, weightKg: e.measure === 'weight' ? (set.weightKg ?? 10) : null, reps: s.reps == null ? null : (set.reps ?? s.reps) })),
    })),
  };
  const res = await c.call('PUT', `/api/sessions/${built.id}`, doc);
  return { doc, res };
}

export { randomUUID };
