import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { todayISO } from '../../../shared/dates.ts';

export class ApiError extends Error {
  status: number;
  code: string;
  body: Record<string, any>;
  constructor(status: number, message: string, code = '', body: Record<string, any> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.body = body;
  }
  get offline() { return this.status === 0; }
}

export const signedOut = new EventTarget();

export async function api<T = any>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const url = `/api${path}${path.includes('?') ? '&' : '?'}today=${todayISO()}`;
  const form = body instanceof FormData;
  let res: Response;
  const ctl = new AbortController();
  const timer = form ? undefined : setTimeout(() => ctl.abort(), 20_000);
  try {
    res = await fetch(url, {
      method, signal: ctl.signal, credentials: 'same-origin',
      headers: { 'x-fitness-app': '1', ...(body !== undefined && !form ? { 'content-type': 'application/json' } : {}) },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check that you are on your home network.");
  } finally { clearTimeout(timer); }
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) {
    // A proxy or captive page answering in place of the app counts as "not reachable".
    if (data === null) throw new ApiError(0, "Can't reach the server. Check that it is running.");
    if (res.status === 401 && data.code === 'signed_out') signedOut.dispatchEvent(new Event('out'));
    throw new ApiError(res.status, data.error ?? 'Something went wrong.', data.code, data);
  }
  return data as T;
}

// One small cache: every screen that shows a path shares it, and any change refreshes what is on screen.
type Entry = { data?: any; error?: ApiError; stale: boolean; loading?: Promise<void> };
const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version++; listeners.forEach((l) => l()); };

function load(path: string) {
  const e = cache.get(path) ?? { stale: true };
  cache.set(path, e);
  if (e.loading || !e.stale) return;
  e.stale = false;
  e.loading = api('GET', path).then(
    (data) => { e.data = data; e.error = undefined; },
    (error: ApiError) => { e.error = error; },
  ).finally(() => { e.loading = undefined; if (cache.get(path) === e) emit(); });
}

export function refresh() {
  for (const e of cache.values()) e.stale = true;
  emit();
}
export function clearCache() {
  cache.clear();
  emit();
}

export function useApi<T>(path: string | null): { data: T | undefined; error: ApiError | undefined; reload: () => void } {
  const v = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => version);
  useEffect(() => { if (path) load(path); }, [path, v]);
  const e = path ? cache.get(path) : undefined;
  const reload = useCallback(() => { if (path) { const x = cache.get(path); if (x) x.stale = true; load(path); emit(); } }, [path]);
  return { data: e?.data as T | undefined, error: e?.data === undefined ? e?.error : undefined, reload };
}

/** Wraps a save: tracks progress, refreshes screens on success and reports a readable error. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError('');
    try {
      const r = await fn();
      refresh();
      return r;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
      return undefined;
    } finally { setBusy(false); }
  }, []);
  return { busy, error, run, setError };
}
