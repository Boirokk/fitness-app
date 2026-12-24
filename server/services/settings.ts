import type { Settings } from '../../shared/types.ts';
import type { DB } from '../db.ts';

const DEFAULTS: Settings = {
  units: 'lb', weekStart: 1, goalWorkouts: 3, goalMinutes: 90, goalWeightKg: null,
  stepKg: 2.26796, restSound: true, trackWeight: true,
};

export function getMeta<T>(db: DB, key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as T) : fallback;
}
export function setMeta(db: DB, key: string, value: unknown) {
  db.prepare('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}
export const getSettings = (db: DB): Settings => ({ ...DEFAULTS, ...getMeta<Partial<Settings>>(db, 'app', {}) });
export function patchSettings(db: DB, patch: Partial<Settings>): Settings {
  const next = { ...getSettings(db), ...patch };
  setMeta(db, 'app', next);
  return next;
}
