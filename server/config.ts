import path from 'node:path';

const bool = (v: string | undefined) => /^(1|true|yes|on)$/i.test(v ?? '');
const int = (v: string | undefined, d: number) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : d;
};

export interface Config {
  dataDir: string;
  backupDir: string;
  port: number;
  host: string;
  password: string;
  trustProxy: boolean;
  backupKeep: number;
  logLevel: string;
  webDir: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    dataDir: path.resolve(env.DATA_DIR || './data'),
    backupDir: path.resolve(env.BACKUP_DIR || './backups'),
    port: int(env.PORT, 8080),
    host: env.HOST || '0.0.0.0',
    password: env.APP_PASSWORD ?? '',
    trustProxy: bool(env.TRUST_PROXY),
    backupKeep: int(env.BACKUP_KEEP, 14),
    logLevel: env.LOG_LEVEL || 'info',
    webDir: path.resolve(import.meta.dirname, '../dist'),
  };
}
