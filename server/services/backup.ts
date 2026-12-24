import Database from 'better-sqlite3';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as tar from 'tar';
import { latestVersion, migrate, schemaVersion, type Store } from '../db.ts';
import { AppError, badRequest } from '../errors.ts';

export const FILE_RE = /^fitness-backup-\d{8}-\d{6}(-[a-z]+)?\.tar\.gz$/;
const UPLOAD_RE = /^uploads\/[a-f0-9-]{36}\.(jpg|png|webp|gif)$/;

const stamp = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

/** Writes one .tar.gz holding a consistent copy of the database plus uploaded images. */
export async function createBackup(store: Store, backupDir: string, label = ''): Promise<string> {
  await fsp.mkdir(backupDir, { recursive: true });
  const name = `fitness-backup-${stamp()}${label ? `-${label}` : ''}.tar.gz`;
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'fitness-backup-'));
  const partial = path.join(backupDir, `.${name}.partial`);
  try {
    store.db.prepare('VACUUM INTO ?').run(path.join(tmp, 'fitness.db'));
    await fsp.cp(store.uploads, path.join(tmp, 'uploads'), { recursive: true });
    await fsp.writeFile(path.join(tmp, 'manifest.json'), JSON.stringify({ app: 'fitness-app', schema: schemaVersion(store.db), createdAt: new Date().toISOString() }, null, 2));
    await tar.create({ gzip: true, file: partial, cwd: tmp, portable: true }, ['manifest.json', 'fitness.db', 'uploads']);
    await fsp.rename(partial, path.join(backupDir, name));
    return name;
  } finally {
    await fsp.rm(tmp, { recursive: true, force: true });
    await fsp.rm(partial, { force: true });
  }
}

export async function listBackups(backupDir: string) {
  const files = await fsp.readdir(backupDir).catch(() => [] as string[]);
  const out = await Promise.all(files.filter((f) => FILE_RE.test(f)).map(async (name) => {
    const s = await fsp.stat(path.join(backupDir, name));
    return { name, size: s.size, createdAt: s.mtimeMs, automatic: name.includes('-auto.') };
  }));
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

/** Makes one automatic backup a day and keeps the newest N. Manual backups are never removed. */
export async function autoBackup(store: Store, backupDir: string, keep: number): Promise<string | null> {
  if (keep <= 0) return null;
  const autos = (await listBackups(backupDir)).filter((b) => b.automatic);
  let made: string | null = null;
  if (!autos[0] || Date.now() - autos[0].createdAt > 23.5 * 3_600_000) made = await createBackup(store, backupDir, 'auto');
  for (const old of autos.slice(made ? keep - 1 : keep)) await fsp.rm(path.join(backupDir, old.name), { force: true });
  return made;
}

/**
 * Replaces all data with the contents of a backup. The archive is unpacked and checked
 * in a temporary folder first, and the current data is saved as a "pre-restore" backup.
 */
export async function restoreBackup(store: Store, backupDir: string, archive: string): Promise<{ safety: string }> {
  // Staged beside the live data so the final swap is a rename on the same disk.
  const stage = await fsp.mkdtemp(path.join(path.dirname(store.file), '.restore-'));
  try {
    try {
      await tar.extract({
        file: archive, cwd: stage, strict: true, preserveOwner: false,
        filter: (p, entry) => {
          const clean = p.replace(/^\.\//, '');
          const type = 'type' in entry ? entry.type : 'File';
          if (type === 'Directory') return clean === 'uploads/' || clean === 'uploads';
          return (type === 'File' || type === 'OldFile') && (clean === 'fitness.db' || clean === 'manifest.json' || UPLOAD_RE.test(clean));
        },
      });
    } catch {
      throw badRequest('That file is not a readable backup. Choose a .tar.gz file made by this app.');
    }
    const file = path.join(stage, 'fitness.db');
    if (!fs.existsSync(file)) throw badRequest('That file is not a fitness app backup.');
    let check: Database.Database | undefined;
    try {
      check = new Database(file);
      if ((check.pragma('integrity_check', { simple: true }) as string) !== 'ok') throw new Error('corrupt');
      const v = schemaVersion(check);
      if (v < 1 || !check.prepare("SELECT 1 FROM sqlite_master WHERE name = 'sessions'").get()) throw new Error('not ours');
      if (v > latestVersion()) throw new AppError(400, 'newer', 'This backup is from a newer version of the app. Update the app, then restore.');
      migrate(check);
      check.pragma('journal_mode = DELETE');
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw badRequest('The database in this backup is damaged or is not from this app. Nothing was changed.');
    } finally { check?.close(); }
    await fsp.mkdir(path.join(stage, 'uploads'), { recursive: true });

    const safety = await createBackup(store, backupDir, 'prerestore');
    const old = path.join(stage, 'old');
    fs.mkdirSync(old);
    // Synchronous from here, so no request can see a half-swapped state.
    store.close();
    try {
      for (const ext of ['-wal', '-shm']) fs.rmSync(store.file + ext, { force: true });
      fs.renameSync(store.file, path.join(old, 'fitness.db'));
      fs.renameSync(store.uploads, path.join(old, 'uploads'));
      fs.renameSync(file, store.file);
      fs.renameSync(path.join(stage, 'uploads'), store.uploads);
      store.reopen();
    } catch (e) {
      store.close();
      if (fs.existsSync(path.join(old, 'fitness.db'))) fs.renameSync(path.join(old, 'fitness.db'), store.file);
      if (fs.existsSync(path.join(old, 'uploads'))) {
        fs.rmSync(store.uploads, { recursive: true, force: true });
        fs.renameSync(path.join(old, 'uploads'), store.uploads);
      }
      store.reopen();
      throw e;
    }
    return { safety };
  } finally {
    await fsp.rm(stage, { recursive: true, force: true });
  }
}
