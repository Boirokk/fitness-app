import fsp from 'node:fs/promises';
import path from 'node:path';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import type { Store } from './db.ts';
import { autoBackup } from './services/backup.ts';

const cfg = loadConfig();
const { app, store } = await buildApp(cfg);

/** Removes uploaded images nothing points to, for example from a form that was never saved. */
async function cleanUploads(s: Store) {
  const used = new Set((s.db.prepare('SELECT image FROM exercises WHERE image IS NOT NULL').all() as { image: string }[]).map((r) => r.image));
  for (const f of await fsp.readdir(s.uploads)) {
    const file = path.join(s.uploads, f);
    if (/^[a-f0-9-]{36}\.\w+$/.test(f) && !used.has(f) && Date.now() - (await fsp.stat(file)).mtimeMs > 86_400_000) await fsp.rm(file);
  }
}

async function housekeeping() {
  try {
    const made = await autoBackup(store, cfg.backupDir, cfg.backupKeep);
    if (made) app.log.info(`Automatic backup written: ${made}`);
    await cleanUploads(store);
  } catch (err) {
    app.log.error({ err }, 'Automatic backup failed. Check that the backup folder is writable.');
  }
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sig, () => { void app.close().then(() => process.exit(0)); });
}

await app.listen({ port: cfg.port, host: cfg.host });
void housekeeping();
setInterval(housekeeping, 3_600_000).unref();
