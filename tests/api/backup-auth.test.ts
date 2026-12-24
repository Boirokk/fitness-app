import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';
import * as tar from 'tar';
import { todayISO } from '../../shared/dates.ts';
import { autoBackup } from '../../server/services/backup.ts';
import { finishWorkout, start, type Ctx } from './helpers.ts';

const upload = (c: Ctx, buf: Buffer) => {
  const b = 'xx';
  const payload = Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="b.tar.gz"\r\nContent-Type: application/gzip\r\n\r\n`), buf, Buffer.from(`\r\n--${b}--\r\n`)]);
  return c.app.inject({ method: 'POST', url: '/api/restore', payload, headers: { 'x-fitness-app': '1', 'content-type': `multipart/form-data; boundary=${b}` } });
};

it('backs up, restores onto a fresh install, and keeps a safety copy', async () => {
  const a = await start();
  const routine = (await a.call('GET', '/api/routines')).body[0];
  const { doc } = await finishWorkout(a, routine.id, todayISO());
  const img = '00000000-0000-0000-0000-000000000000.png';
  fs.writeFileSync(path.join(a.store.uploads, img), 'image');
  const { name } = (await a.call('POST', '/api/backups')).body;
  const file = (await a.call('GET', `/api/backups/${name}`)).body as Buffer;
  await a.call('DELETE', `/api/sessions/${doc.id}`);
  assert.equal((await a.call('POST', `/api/backups/${name}/restore`)).status, 200);
  assert.equal((await a.call('GET', `/api/sessions/${doc.id}`)).body.id, doc.id);
  await a.stop();

  const b = await start();
  const res = await upload(b, file);
  assert.equal(res.statusCode, 200, res.body);
  assert.equal((await b.call('GET', `/api/sessions/${doc.id}`)).body.exercises.length, routine.exercises.length);
  assert.equal(fs.readFileSync(path.join(b.store.uploads, img), 'utf8'), 'image');
  assert.ok((await b.call('GET', '/api/backups')).body.some((x: any) => x.name === res.json().safety));
  assert.equal((await b.call('PATCH', '/api/settings', { units: 'kg' })).body.units, 'kg', 'still writable after a restore');

  // Damaged and foreign files leave the data alone.
  for (const bad of [Buffer.from('nope'), file.subarray(0, 2000)]) assert.equal((await upload(b, bad)).statusCode, 400);
  const dir = path.join(b.dir, 'evil');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'fitness.db'), 'not a database');
  await tar.create({ gzip: true, file: path.join(b.dir, 'evil.tgz'), cwd: dir }, ['fitness.db']);
  assert.equal((await upload(b, fs.readFileSync(path.join(b.dir, 'evil.tgz')))).statusCode, 400);
  assert.equal((await b.call('GET', `/api/sessions/${doc.id}`)).status, 200);
  assert.deepEqual(fs.readdirSync(b.cfg.dataDir).filter((f) => f.startsWith('.restore') || f.startsWith('.upload')), []);
  await b.stop();
});

it('keeps only the newest automatic backups and never removes manual ones', async () => {
  const c = await start();
  await c.call('POST', '/api/backups');
  fs.mkdirSync(c.cfg.backupDir, { recursive: true });
  for (let i = 1; i <= 5; i++) {
    const f = path.join(c.cfg.backupDir, `fitness-backup-2020010${i}-000000-auto.tar.gz`);
    fs.writeFileSync(f, 'x');
    fs.utimesSync(f, i * 1000, i * 1000);
  }
  assert.ok(await autoBackup(c.store, c.cfg.backupDir, 3));
  assert.equal(await autoBackup(c.store, c.cfg.backupDir, 3), null);
  const left = fs.readdirSync(c.cfg.backupDir);
  assert.equal(left.filter((f) => f.includes('-auto')).length, 3);
  assert.equal(left.filter((f) => !f.includes('-auto')).length, 1);
  await c.stop();
});

it('requires the password when one is set, limits guesses, and blocks cross-site writes', async () => {
  const c = await start({ APP_PASSWORD: 'correct horse' });
  assert.equal((await c.call('GET', '/api/health')).status, 200);
  assert.equal((await c.call('GET', '/api/routines')).status, 401);
  assert.equal((await c.call('POST', '/api/auth', { password: 'wrong' })).status, 401);
  assert.equal((await c.call('POST', '/api/auth', { password: 'correct horse' })).status, 200);
  assert.equal((await c.call('GET', '/api/routines')).status, 200);
  assert.equal((await c.app.inject({ method: 'POST', url: '/api/sample' })).statusCode, 403);
  for (let i = 0; i < 10; i++) await c.call('POST', '/api/auth', { password: 'wrong' });
  assert.equal((await c.call('POST', '/api/auth', { password: 'correct horse' })).status, 429);
  await c.stop();
});
