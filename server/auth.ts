import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Config } from './config.ts';
import { AppError } from './errors.ts';

const COOKIE = 'fitness_session';
const DAYS = 90;
const WINDOW = 15 * 60_000;
const MAX_FAILS = 10;

/** Optional single-password sign-in. The cookie is signed, and changing the password signs every device out. */
export function setupAuth(app: FastifyInstance, cfg: Config) {
  const enabled = cfg.password.length > 0;
  const file = path.join(cfg.dataDir, '.secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  const key = crypto.createHmac('sha256', fs.readFileSync(file, 'utf8').trim()).update(cfg.password).digest();
  const sign = (v: string) => crypto.createHmac('sha256', key).update(v).digest('base64url');
  const same = (a: string, b: string) => {
    const [x, y] = [a, b].map((s) => crypto.createHash('sha256').update(s).digest());
    return crypto.timingSafeEqual(x!, y!);
  };
  const fails = new Map<string, { n: number; until: number }>();

  const signedIn = (req: FastifyRequest) => {
    if (!enabled) return true;
    const [exp, sig] = (req.cookies[COOKIE] ?? '').split('.');
    return !!exp && !!sig && same(sig, sign(exp)) && Number(exp) > Date.now();
  };

  app.addHook('onRequest', async (req) => {
    const url = req.url.split('?')[0]!;
    if (!url.startsWith('/api/') && !url.startsWith('/uploads/')) return;
    // A custom header cannot be sent cross-site without permission, so other websites cannot change data here.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers['x-fitness-app'] !== '1') {
      throw new AppError(403, 'bad_origin', 'This request did not come from the app.');
    }
    if (url === '/api/health' || url === '/api/auth') return;
    if (!signedIn(req)) throw new AppError(401, 'signed_out', 'Please sign in.');
  });

  app.get('/api/auth', async (req) => ({ enabled, signedIn: signedIn(req) }));

  app.post<{ Body: { password?: unknown } }>('/api/auth', async (req, reply) => {
    if (!enabled) return { ok: true };
    const now = Date.now();
    for (const [ip, f] of fails) if (f.until < now) fails.delete(ip);
    const f = fails.get(req.ip) ?? { n: 0, until: now + WINDOW };
    if (f.n >= MAX_FAILS) throw new AppError(429, 'slow_down', 'Too many attempts. Wait 15 minutes and try again.');
    if (!same(String(req.body?.password ?? ''), cfg.password)) {
      fails.set(req.ip, { n: f.n + 1, until: now + WINDOW });
      throw new AppError(401, 'wrong_password', 'That password is not right.');
    }
    fails.delete(req.ip);
    const exp = String(now + DAYS * 86_400_000);
    reply.setCookie(COOKIE, `${exp}.${sign(exp)}`, { path: '/', httpOnly: true, sameSite: 'lax', secure: req.protocol === 'https', maxAge: DAYS * 86_400 });
    return { ok: true };
  });

  app.delete('/api/auth', async (_req, reply) => {
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });
}
