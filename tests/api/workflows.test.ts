import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { addDays, nextMonday, todayISO, weekday } from '../../shared/dates.ts';
import { finishWorkout, randomUUID, start, type Ctx } from './helpers.ts';

let c: Ctx;
before(async () => { c = await start(); });
after(() => c.stop());

const T = todayISO();

describe('seed data', () => {
  it('loads the library and the 20-week program', async () => {
    const ex = (await c.call('GET', '/api/exercises')).body;
    assert.ok(ex.length > 100);
    for (const e of ex) {
      assert.ok(e.steps.length >= 3 && e.tips.length && e.mistakes.length && e.primary.length && e.pose, e.name);
    }
    const monday = nextMonday(T);
    const plan = (await c.call('GET', `/api/planned?from=${monday}&to=${addDays(monday, 139)}`)).body;
    assert.equal(plan.length, 140);
    const strength = plan.filter((p: any) => p.type === 'workout');
    assert.equal(strength.length, 60);
    const letters = (w: number) => strength.filter((p: any) => p.programWeek === w).map((p: any) => p.title.at(-1)).join('');
    assert.equal(letters(1), 'ABA');
    assert.equal(letters(2), 'BAB');
    assert.deepEqual([...new Set(strength.filter((p: any) => p.deload).map((p: any) => p.programWeek))], [12, 16, 20]);
    assert.ok(strength.every((p: any) => [1, 3, 5].includes(weekday(p.date))));
    assert.match(strength.find((p: any) => p.programWeek === 13).title, /Heavy Intro/);
  });
  it('is not repeated on the next start', async () => {
    const { seed } = await import('../../server/seed/index.ts');
    seed(c.store.db, T);
    assert.equal((c.store.db.prepare("SELECT COUNT(*) n FROM planned WHERE source='program'").get() as any).n, 140);
    assert.equal((c.store.db.prepare('SELECT COUNT(*) n FROM routines').get() as any).n, 12);
  });
});

const newExercise = { name: 'Suitcase Carry', category: 'Core', equipment: 'Dumbbell', measure: 'time', primary: ['Obliques'], steps: ['Pick it up', 'Walk'] };

describe('exercises', () => {
  it('creates, edits and deletes a custom exercise, and protects built-in ones', async () => {
    const made = await c.call('POST', '/api/exercises', newExercise);
    assert.equal(made.status, 200);
    assert.equal(made.body.isCustom, true);
    assert.equal((await c.call('POST', '/api/exercises', newExercise)).status, 409);
    const edited = await c.call('PUT', `/api/exercises/${made.body.id}`, { ...newExercise, tips: ['Stay tall'] });
    assert.deepEqual(edited.body.tips, ['Stay tall']);
    const builtin = (await c.call('GET', '/api/exercises')).body.find((e: any) => e.slug === 'plank');
    assert.equal((await c.call('PUT', `/api/exercises/${builtin.id}`, newExercise)).status, 403);
    assert.equal((await c.call('DELETE', `/api/exercises/${builtin.id}`)).status, 403);
    assert.equal((await c.call('DELETE', `/api/exercises/${made.body.id}`)).status, 200);
    assert.ok(!(await c.call('GET', '/api/exercises')).body.some((e: any) => e.id === made.body.id));
  });
  it('rejects bad input with a readable message', async () => {
    const r = await c.call('POST', '/api/exercises', { ...newExercise, name: ' ' });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /name is required/i);
  });
  it('accepts real images only', async () => {
    const post = (buf: Buffer) => {
      const b = 'xx';
      const payload = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`), buf, Buffer.from(`\r\n--${b}--\r\n`)]);
      return c.app.inject({ method: 'POST', url: '/api/images', payload, headers: { 'x-fitness-app': '1', 'content-type': `multipart/form-data; boundary=${b}` } });
    };
    assert.equal((await post(Buffer.from('<svg onload=alert(1)>'))).statusCode, 400);
    const ok = await post(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]));
    assert.equal(ok.statusCode, 200);
    assert.equal((await c.app.inject(`/uploads/${ok.json().image}`)).headers['content-type'], 'image/png');
    assert.notEqual((await c.app.inject('/uploads/..%2ffitness.db')).statusCode, 200);
  });
});

describe('scheduling', () => {
  it('repeats a routine weekly, moves one day, and does not recreate removed days', async () => {
    const routines = (await c.call('GET', '/api/routines')).body;
    const copy = (await c.call('POST', `/api/routines/${routines[0].id}/duplicate`)).body;
    assert.equal(copy.source, 'custom');
    assert.equal(copy.exercises.length, routines[0].exercises.length);
    const rule = (await c.call('POST', '/api/rules', { type: 'workout', routineId: copy.id, weekdays: [weekday(T)], startDate: T })).body;
    const range = `/api/planned?from=${T}&to=${addDays(T, 27)}`;
    const mine = async () => (await c.call('GET', range)).body.filter((p: any) => p.ruleId === rule.id);
    let rows = await mine();
    assert.deepEqual(rows.map((p: any) => p.date), [0, 7, 14, 21].map((n) => addDays(T, n)));
    const moved = await c.call('PATCH', `/api/planned/${rows[1].id}`, { date: addDays(T, 9) });
    assert.equal(moved.body.originalDate, addDays(T, 7));
    await c.call('DELETE', `/api/planned/${rows[2].id}`);
    await c.call('GET', `/api/planned?from=${T}&to=${addDays(T, 60)}`);
    rows = await mine();
    assert.deepEqual(rows.map((p: any) => p.date), [T, addDays(T, 9), addDays(T, 21)]);
    await c.call('PUT', `/api/rules/${rule.id}`, { type: 'workout', routineId: copy.id, weekdays: [weekday(addDays(T, 1))], startDate: T });
    rows = await mine();
    assert.ok(rows.some((p: any) => p.date === addDays(T, 1)));
    assert.ok(rows.some((p: any) => p.date === addDays(T, 9)), 'a moved day is kept when the rule changes');
    assert.ok(!rows.some((p: any) => p.date === addDays(T, 21)));
    await c.call('DELETE', `/api/rules/${rule.id}?today=${T}`);
  });
  it('honours every-other-week rules', async () => {
    await c.call('POST', '/api/rules', { type: 'walk', title: 'Alt walk', weekdays: [weekday(T)], startDate: T, intervalWeeks: 2 });
    const rows = (await c.call('GET', `/api/planned?from=${T}&to=${addDays(T, 34)}`)).body.filter((p: any) => p.title === 'Alt walk');
    assert.deepEqual(rows.map((p: any) => p.date), [0, 14, 28].map((n) => addDays(T, n)));
  });
  it('imports routines and creates unknown exercises', async () => {
    const r = await c.call('POST', '/api/routines/import', { routines: [{ name: 'Imported', days: ['mon'], exercises: [{ exercise: 'Goblet squat', sets: 3, reps: '8-10', weight: 30 }, { exercise: 'Mystery Move', reps: 5 }] }] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.created, ['Mystery Move']);
    assert.equal(r.body.routines[0].exercises[0].repsMin, 8);
    assert.ok(Math.abs(r.body.routines[0].exercises[0].weightKg - 13.608) < 0.01);
  });
});

describe('workouts', () => {
  it('completes a planned workout and keeps history separate from the routine', async () => {
    const routine = (await c.call('GET', '/api/routines')).body.find((r: any) => r.slug === 'p1-a');
    const plan = (await c.call('POST', '/api/planned', { date: T, type: 'workout', routineId: routine.id })).body;
    const { doc, res } = await finishWorkout(c, routine.id, T, { weightKg: 20 }, plan.id);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const after = (await c.call('GET', `/api/planned?from=${T}&to=${T}`)).body.find((p: any) => p.id === plan.id);
    assert.equal(after.state, 'completed');
    const before = (await c.call('GET', `/api/sessions/${doc.id}`)).body;
    await c.call('PUT', `/api/routines/${routine.id}`, { ...routine, name: 'Renamed', exercises: routine.exercises.slice(0, 1) });
    assert.deepEqual((await c.call('GET', `/api/sessions/${doc.id}`)).body, before);
    await c.call('PUT', `/api/routines/${routine.id}`, routine);
    const rec = (await c.call('GET', '/api/stats/records')).body.find((r: any) => r.name === 'Goblet Squat');
    assert.equal(rec.bestWeightKg, 20);
    const dash = (await c.call('GET', `/api/dashboard?today=${T}`)).body;
    assert.equal(dash.week.workouts, 1);
  });
  it('suggests more weight after two full sessions, and about 60% in an easy week', async () => {
    const routine = (await c.call('GET', '/api/routines')).body.find((r: any) => r.slug === 'p1-b');
    const lb = 0.45359237;
    await finishWorkout(c, routine.id, addDays(T, -4), { weightKg: 20 * lb });
    let b = (await c.call('GET', `/api/routines/${routine.id}/build`)).body;
    assert.ok(Math.abs(b.exercises[0].hint.suggestedKg / lb - 20) < 0.01);
    await finishWorkout(c, routine.id, addDays(T, -2), { weightKg: 20 * lb });
    b = (await c.call('GET', `/api/routines/${routine.id}/build`)).body;
    assert.ok(Math.abs(b.exercises[0].hint.suggestedKg / lb - 25) < 0.01, b.exercises[0].hint.reason);
    const easy = (await c.call('POST', '/api/planned', { date: T, type: 'workout', routineId: routine.id, deload: true })).body;
    b = (await c.call('GET', `/api/routines/${routine.id}/build?plannedId=${easy.id}`)).body;
    assert.ok(Math.abs(b.exercises[0].hint.suggestedKg / lb - 10) < 0.01, b.exercises[0].hint.reason);
    assert.equal(b.exercises[0].sets.length, 2);
  });
  it('persists an active workout, allows only one, and detects edits from another device', async () => {
    const routine = (await c.call('GET', '/api/routines')).body[0];
    const b = (await c.call('GET', `/api/routines/${routine.id}/build`)).body;
    const doc = { ...b, date: T, startedAt: Date.now(), writer: 'phone' };
    assert.equal((await c.call('PUT', `/api/sessions/${b.id}`, doc)).body.rev, 1);
    // Same device retrying with an old revision after a lost reply is fine.
    assert.equal((await c.call('PUT', `/api/sessions/${b.id}`, doc)).body.rev, 2);
    assert.equal((await c.call('PUT', `/api/sessions/${b.id}`, { ...doc, writer: 'laptop' })).status, 409);
    assert.equal((await c.call('GET', '/api/live')).body.session.id, b.id);
    const other = (await c.call('GET', `/api/routines/${routine.id}/build`)).body;
    assert.equal((await c.call('PUT', `/api/sessions/${other.id}`, { ...other, date: T, startedAt: Date.now() })).body.code, 'already_active');
    await c.call('DELETE', `/api/sessions/${b.id}`);
    assert.equal((await c.call('GET', '/api/live')).body.session, null);
  });
});

describe('walking and cycling', () => {
  it('counts only active time and ticks off matching planned cardio', async () => {
    const plan = (await c.call('POST', '/api/planned', { date: T, type: 'cycle', targetMinutes: 20 })).body;
    const id = randomUUID(), t0 = Date.now() - 3_600_000;
    const base = { type: 'cycle', date: T, startedAt: t0 };
    assert.equal((await c.call('PUT', `/api/activities/${id}`, { ...base, status: 'active' })).status, 200);
    assert.equal((await c.call('PUT', `/api/activities/${id}`, { ...base, status: 'paused', pausedAt: t0 + 600_000 })).status, 200);
    assert.equal((await c.call('GET', '/api/live')).body.activity.status, 'paused');
    await c.call('PUT', `/api/activities/${id}`, { ...base, status: 'completed', pausedMs: 300_000, endedAt: t0 + 1_800_000, effort: 5 });
    const h = (await c.call('GET', `/api/history?kind=activity&from=${T}`)).body.find((x: any) => x.id === id);
    assert.equal(h.minutes, 25);
    assert.equal(h.plannedId, plan.id);
  });
  it('rejects impossible times', async () => {
    const t0 = Date.now();
    const bad = await c.call('PUT', `/api/activities/${randomUUID()}`, { type: 'walk', status: 'completed', date: T, startedAt: t0, endedAt: t0 - 5 });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, /before the start/);
  });
});

describe('program changes', () => {
  it('restarts on a chosen Monday, repeats phase 3 and adds later blocks', async () => {
    assert.equal((await c.call('POST', '/api/program', { action: 'start', date: '2030-01-08' })).status, 400);
    assert.equal((await c.call('POST', '/api/program', { action: 'start', date: '2030-01-07' })).status, 200);
    await c.call('POST', '/api/program', { action: 'repeat3' });
    let p = (await c.call('GET', '/api/program')).body;
    assert.deepEqual(p.weeks.map((w: any) => w.week), [...Array.from({ length: 12 }, (_, i) => i + 1), 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    await c.call('POST', '/api/program', { action: 'block', kind: 'moderate', weeks: 3 });
    p = (await c.call('GET', '/api/program')).body;
    assert.equal(p.weeks.at(-1).week, 23);
    assert.equal(p.weeks.length, 27);
  });
});

describe('sample data', () => {
  it('is flagged, never feeds suggestions, and is fully removable', async () => {
    const count = async () => (await c.call('GET', '/api/history')).body.length;
    const before = await count();
    await c.call('POST', '/api/sample');
    const all = (await c.call('GET', '/api/history')).body;
    assert.ok(all.length > before + 20);
    assert.ok(all.filter((x: any) => x.isSample).length === all.length - before);
    const bench = (await c.call('GET', '/api/exercises')).body.find((e: any) => e.slug === 'dumbbell-bench-press');
    assert.equal((await c.call('GET', `/api/exercises/${bench.id}/hint`)).body.lastDate, null);
    await c.call('DELETE', '/api/sample');
    assert.equal(await count(), before);
    assert.equal((await c.call('GET', '/api/dashboard')).body.hasSample, false);
  });
});

describe('csv export', () => {
  it('exports sets and defuses formulas', async () => {
    const t0 = Date.now() - 600_000;
    await c.call('PUT', `/api/activities/${randomUUID()}`, { type: 'walk', status: 'completed', date: T, startedAt: t0, endedAt: t0 + 60_000, notes: '=HYPERLINK("x")' });
    assert.match((await c.call('GET', '/api/export/activities')).body.toString(), /"'=HYPERLINK\(""x""\)"/);
    assert.match((await c.call('GET', '/api/export/workouts')).body.toString(), /weight_lb,reps/);
  });
});
