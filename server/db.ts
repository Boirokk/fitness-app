import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export type DB = Database.Database;

const MIGRATIONS = path.join(import.meta.dirname, 'migrations');

export function migrationFiles() {
  return fs.readdirSync(MIGRATIONS).filter((f) => /^\d+_.*\.sql$/.test(f)).sort()
    .map((f) => ({ version: Number.parseInt(f, 10), name: f, file: path.join(MIGRATIONS, f) }));
}

export const latestVersion = () => migrationFiles().at(-1)!.version;

export function schemaVersion(db: DB): number {
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migrations'").get();
  if (!has) return 0;
  return (db.prepare('SELECT MAX(version) v FROM schema_migrations').get() as { v: number | null }).v ?? 0;
}

/** Applies each pending migration once, in order, inside its own transaction. */
export function migrate(db: DB): number {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)');
  const current = schemaVersion(db);
  if (current > latestVersion()) {
    throw new Error(`Database schema ${current} is newer than this app supports (${latestVersion()}). Update the app first.`);
  }
  let applied = 0;
  for (const m of migrationFiles().filter((x) => x.version > current)) {
    db.transaction(() => {
      db.exec(fs.readFileSync(m.file, 'utf8'));
      db.prepare('INSERT INTO schema_migrations VALUES (?, ?, ?)').run(m.version, m.name, Date.now());
    })();
    applied++;
  }
  return applied;
}

export function openDb(file: string): DB {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  migrate(db);
  return db;
}

export const uid = () => randomUUID();
export const json = <T>(s: string | null | undefined, fallback: T): T => {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
};
export const bit = (b: unknown) => (b ? 1 : 0);

/** Holds the open database so a restore can swap the file underneath a running server. */
export class Store {
  db: DB;
  readonly file: string;
  readonly uploads: string;
  constructor(dataDir: string) {
    this.file = path.join(dataDir, 'fitness.db');
    this.uploads = path.join(dataDir, 'uploads');
    fs.mkdirSync(this.uploads, { recursive: true });
    this.db = openDb(this.file);
  }
  reopen() { this.db = openDb(this.file); }
  close() { if (this.db.open) this.db.close(); }
}
