import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import compress from '@fastify/compress';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { setupAuth } from './auth.ts';
import type { Config } from './config.ts';
import { Store } from './db.ts';
import { AppError } from './errors.ts';
import { registerApi } from './routes/api.ts';
import { seed } from './seed/index.ts';

const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

/** Trust only the proxy directly in front, so a visitor cannot fake an address to dodge the sign-in limit. */
const oneHop = (_address: string, hop: number) => hop === 0;

export async function buildApp(cfg: Config) {
  const store = new Store(cfg.dataDir);
  seed(store.db);

  const app = Fastify({ logger: { level: cfg.logLevel }, trustProxy: cfg.trustProxy && oneHop, bodyLimit: 2 * 1024 * 1024 });
  app.addHook('onClose', async () => store.close());
  await app.register(compress, { global: true, threshold: 1024 });
  await app.register(cookie);
  await app.register(multipart);

  app.addHook('onSend', async (req, reply) => {
    reply.header('x-content-type-options', 'nosniff').header('referrer-policy', 'same-origin').header('content-security-policy', CSP);
    if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
  });

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, req, reply) => {
    if (err instanceof AppError) return reply.code(err.status).send({ error: err.message, code: err.code, ...err.extra });
    if (err instanceof ZodError) {
      const i = err.issues[0];
      const where = i?.path.filter((p) => typeof p === 'string').at(-1);
      return reply.code(400).send({ error: `${i?.message ?? 'Check the values and try again.'}${where ? ` (${String(where)})` : ''}`, code: 'invalid', issues: err.issues.slice(0, 10) });
    }
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: err.message, code: err.code ?? 'bad_request' });
    req.log.error(err);
    return reply.code(500).send({ error: 'Something went wrong on the server. Your data was not changed.', code: 'server' });
  });

  setupAuth(app, cfg);
  registerApi(app, store, cfg);

  const index = path.join(cfg.webDir, 'index.html');
  if (fs.existsSync(index)) {
    await app.register(fastifyStatic, {
      root: cfg.webDir, wildcard: false, cacheControl: false,
      setHeaders: (res, file) => {
        res.header('cache-control', file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  }
  app.setNotFoundHandler((req, reply) => {
    const url = req.url.split('?')[0]!;
    if (req.method === 'GET' && !url.startsWith('/api/') && !path.extname(url) && fs.existsSync(index)) {
      return reply.type('text/html; charset=utf-8').header('cache-control', 'no-cache').send(fs.readFileSync(index));
    }
    return reply.code(404).send({ error: 'Not found', code: 'not_found' });
  });
  return { app, store };
}
