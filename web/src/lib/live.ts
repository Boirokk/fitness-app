import { useSyncExternalStore } from 'react';
import type { Activity, Session, TimedDoc } from '../../../shared/types.ts';
import { ApiError, api, refresh } from './api.ts';
import { toast } from './toast.ts';

/**
 * Workouts and activities in progress live on this device first and are then copied to the server.
 * Each change is written to localStorage right away, so a refresh, a crash or a lost connection
 * cannot lose it, and unsent documents are retried until the server has them.
 */
type Doc = Session | Activity;
type Kind = 'sessions' | 'activities';
interface Pending { kind: Kind; doc: Doc; error?: string }
export interface LiveState {
  session: Session | null;
  activity: Activity | null;
  pending: Record<string, Pending>;
  offline: boolean;
}

export function newId(): string {
  // crypto.randomUUID only exists on HTTPS pages, and this app is often opened over plain HTTP.
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const KEY = 'fit.live';
const read = <T,>(key: string, fallback: T): T => {
  try { return JSON.parse(localStorage.getItem(key) ?? '') as T; } catch { return fallback; }
};
const EMPTY: LiveState = { session: null, activity: null, pending: {}, offline: false };
const writer = (() => {
  let w = read<string>('fit.device', '');
  if (!w) { w = newId(); try { localStorage.setItem('fit.device', JSON.stringify(w)); } catch { /* storage blocked */ } }
  return w;
})();

let state: LiveState = { ...EMPTY, ...read<Partial<LiveState>>(KEY, {}) };
const listeners = new Set<() => void>();
function set(next: Partial<LiveState>) {
  state = { ...state, ...next };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { toast('This device is out of storage, so progress is only kept on the server.', 'error'); }
  listeners.forEach((l) => l());
}
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  state = { ...EMPTY, ...read<Partial<LiveState>>(KEY, {}) };
  listeners.forEach((l) => l());
});

export const getLive = () => state;
export const useLive = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getLive);

const slot = (kind: Kind) => (kind === 'sessions' ? 'session' : 'activity');
const liveDoc = (kind: Kind) => state[slot(kind)] as Doc | null;

let timer: ReturnType<typeof setTimeout> | undefined;
function queue(kind: Kind, doc: Doc, delay = 500) {
  set({ pending: { ...state.pending, [doc.id]: { kind, doc } } });
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), delay);
}
const drop = (id: string) => {
  const { [id]: _gone, ...rest } = state.pending;
  set({ pending: rest });
};

const send = (kind: Kind, doc: Doc) => api<{ rev: number }>('PUT', `/${kind}/${doc.id}`, { ...doc, writer });

let flushing: Promise<void> | undefined;
/** Sends everything waiting. Safe to call at any time; keeps what could not be sent. */
export function flush(): Promise<void> {
  clearTimeout(timer);
  flushing ??= run().finally(() => { flushing = undefined; });
  return flushing;
}
async function run() {
  let changed = false;
  for (;;) {
    // Finished documents go first, so they never block a newly started one.
    const next = Object.values(state.pending).filter((p) => !p.error)
      .sort((a, b) => Number(b.doc.status === 'completed') - Number(a.doc.status === 'completed'))[0];
    if (!next) break;
    const { kind, doc } = next;
    try {
      const { rev } = await send(kind, doc);
      const cur = state.pending[doc.id];
      if (cur?.doc === doc) drop(doc.id);
      else if (cur) set({ pending: { ...state.pending, [doc.id]: { ...cur, doc: { ...cur.doc, rev } } } });
      const live = liveDoc(kind);
      if (live?.id === doc.id) set({ [slot(kind)]: { ...live, rev } });
      if (state.offline) set({ offline: false });
      if (doc.status === 'completed') changed = true;
    } catch (e) {
      const err = e as ApiError;
      if (err.offline || err.status === 401 || err.status >= 500) {
        set({ offline: true });
        timer = setTimeout(() => void flush(), 8000);
        break;
      }
      if (err.code === 'conflict' && err.body.current) {
        drop(doc.id);
        const current = err.body.current as Doc;
        if (liveDoc(kind)?.id === doc.id) set({ [slot(kind)]: current.status === 'completed' ? null : current });
        toast(err.message, 'error');
        changed = true;
        continue;
      }
      // Kept on this device and shown in the banner; never thrown away silently.
      set({ pending: { ...state.pending, [doc.id]: { ...state.pending[doc.id]!, error: err.message } } });
    }
  }
  if (changed) refresh();
}

export function retryPending() {
  set({ pending: Object.fromEntries(Object.entries(state.pending).map(([k, p]) => [k, { kind: p.kind, doc: p.doc }])) });
  void flush();
}
export function discardPending(id: string) { drop(id); }

/** Loads what the server has. Unsent local changes always win. */
export async function syncLive() {
  await flush();
  const seen = { s: state.session, a: state.activity };
  const remote = await api<{ session: Session | null; activity: Activity | null }>('GET', '/live').catch(() => null);
  if (!remote) return;
  const pick = <T extends Doc>(before: T | null, now: T | null, srv: T | null) =>
    before !== now || (now && state.pending[now.id]) ? now : srv && state.pending[srv.id] ? now : srv;
  set({ session: pick(seen.s, state.session, remote.session), activity: pick(seen.a, state.activity, remote.activity), offline: false });
}

// ── Workouts ──
/** Saved on the server before it starts, so two devices can't start different workouts. */
export async function startSession(doc: Session) {
  if (state.session) throw new Error('A workout is already in progress. Finish or discard it first.');
  const { rev } = await send('sessions', doc);
  set({ session: { ...doc, rev } });
}
export function editSession(change: (d: Session) => void) {
  if (!state.session) return;
  const d = structuredClone(state.session);
  change(d);
  set({ session: d });
  queue('sessions', d);
}
export function finishSession(change: (d: Session) => void): string | null {
  if (!state.session) return null;
  const d = structuredClone(state.session);
  close(d);
  change(d);
  d.ui = {};
  set({ session: null });
  queue('sessions', d, 0);
  return d.id;
}
export async function discard(kind: Kind) {
  const d = liveDoc(kind);
  if (!d) return;
  await api('DELETE', `/${kind}/${d.id}`).catch((e: ApiError) => { if (!e.offline || d.rev > 0) throw e; });
  drop(d.id);
  set({ [slot(kind)]: null });
  refresh();
}

// ── Walking and cycling ──
export function startActivity(doc: Activity) {
  if (state.activity) throw new Error('An activity is already being timed. Finish or discard it first.');
  set({ activity: doc });
  queue('activities', doc, 0);
}
export function editActivity(change: (d: Activity) => void) {
  if (!state.activity) return;
  const d = structuredClone(state.activity);
  change(d);
  set({ activity: d });
  queue('activities', d, 0);
}
export function finishActivity(change: (d: Activity) => void) {
  if (!state.activity) return;
  const d = structuredClone(state.activity);
  close(d);
  change(d);
  set({ activity: null });
  queue('activities', d, 0);
}

// ── Shared timing rules: only timestamps are stored, so a sleeping phone cannot lose time ──
export function pause(d: TimedDoc, now = Date.now()) {
  if (d.status !== 'active') return;
  d.status = 'paused';
  d.pausedAt = now;
}
export function resume(d: TimedDoc, now = Date.now()) {
  if (d.status !== 'paused') return;
  d.pausedMs += Math.max(0, now - (d.pausedAt ?? now));
  d.pausedAt = null;
  d.status = 'active';
}
function close(d: TimedDoc) {
  // Finishing while paused ends the session at the moment it was paused.
  d.endedAt = Math.max(d.startedAt, d.pausedAt ?? Date.now());
  d.pausedAt = null;
  d.status = 'completed';
}

export const clearLive = () => set({ ...EMPTY });

window.addEventListener('online', () => void syncLive());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { void syncLive(); refresh(); } else if (Object.keys(state.pending).length) void flush();
});
