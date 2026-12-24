import { useEffect, useState } from 'react';
import { BookOpen, CalendarDays, ChartLine, CloudOff, Dumbbell, Ellipsis, Footprints, History, House, Map as MapIcon, Settings as Cog, type LucideIcon } from 'lucide-react';
import { NavLink, Navigate, Route, Routes, useLocation, Link } from 'react-router';
import { activeMs, type Settings } from '../../shared/types.ts';
import { api, clearCache, refresh, signedOut, useApi } from './lib/api.ts';
import { clock } from './lib/format.ts';
import { SettingsContext, useNow } from './lib/hooks.ts';
import { clearLive, discardPending, flush, getLive, retryPending, syncLive, useLive } from './lib/live.ts';
import { kindName } from './ui/shared.tsx';
import { Button, Empty, ErrorText, Field, Input, LinkButton, Toasts, cx } from './ui/kit.tsx';
import { ActivityDetail, ActivityPage } from './pages/Activity.tsx';
import { Calendar } from './pages/Calendar.tsx';
import { ExerciseEdit, ExerciseView, ExercisesPage } from './pages/Exercises.tsx';
import { HistoryPage, LogPage, SessionDetail } from './pages/History.tsx';
import { Home } from './pages/Home.tsx';
import { ProgramPage } from './pages/Program.tsx';
import { ProgressPage } from './pages/Progress.tsx';
import { RoutineEdit, RoutineView, RoutinesPage } from './pages/Routines.tsx';
import { MorePage, SettingsPage } from './pages/Settings.tsx';
import { WorkoutPage } from './pages/Workout.tsx';

type Nav = { to: string; label: string; icon: LucideIcon; also?: string[] };
const BOTTOM: Nav[] = [
  { to: '/', label: 'Home', icon: House }, { to: '/calendar', label: 'Calendar', icon: CalendarDays }, { to: '/routines', label: 'Workouts', icon: Dumbbell },
  { to: '/progress', label: 'Progress', icon: ChartLine }, { to: '/more', label: 'More', icon: Ellipsis, also: ['/activity', '/exercises', '/program', '/history', '/settings'] },
];
const SIDE: Nav[] = [
  ...BOTTOM.slice(0, 3), { to: '/activity', label: 'Walk & cycle', icon: Footprints }, { to: '/exercises', label: 'Exercises', icon: BookOpen },
  { to: '/program', label: 'Program', icon: MapIcon }, { to: '/progress', label: 'Progress', icon: ChartLine }, { to: '/history', label: 'History', icon: History }, { to: '/settings', label: 'Settings', icon: Cog },
];

function LiveBar() {
  const live = useLive();
  const { pathname } = useLocation();
  const docs = [live.session && pathname !== '/workout' && { d: live.session, to: '/workout', t: live.session.name }, live.activity && pathname !== '/activity' && { d: live.activity, to: '/activity', t: kindName(live.activity.type) }].filter((x) => !!x);
  const now = useNow(docs.some((x) => x.d.status === 'active'));
  return <>{docs.map((x) => <Link key={x.d.id} to={x.to} className="live-bar"><i className={cx('pulse', x.d.status)} /><span><b>{x.t}</b>{x.d.status === 'paused' ? 'Paused' : 'In progress'}</span><b className="num">{clock(activeMs(x.d, now))}</b></Link>)}</>;
}

function SyncBar() {
  const live = useLive();
  const list = Object.values(live.pending);
  const bad = list.filter((p) => p.error);
  if (bad.length) return <div className="sync bad" role="alert"><CloudOff aria-hidden /><span>A session could not be saved: {bad[0]!.error}</span><Button size="sm" onClick={retryPending}>Retry</Button><Button size="sm" onClick={() => { if (getLive().session?.id !== bad[0]!.doc.id && getLive().activity?.id !== bad[0]!.doc.id) discardPending(bad[0]!.doc.id); else clearLive(); refresh(); }}>Drop it</Button></div>;
  if (!live.offline || !list.length) return null;
  return <div className="sync"><CloudOff aria-hidden /><span>Can't reach your NAS. Your session is safe on this device and will sync by itself.</span></div>;
}

function Login({ onIn }: { onIn: () => void }) {
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <main className="login"><form className="card stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(''); try { await api('POST', '/auth', { password: pw }); onIn(); } catch (x) { setError((x as Error).message); } finally { setBusy(false); } }}>
      <img src="/icon.svg" alt="" width="56" height="56" /><h1>Fitness</h1>
      <Field label="Password"><Input type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} /></Field><ErrorText>{error}</ErrorText>
      <Button type="submit" variant="primary" size="lg" block busy={busy}>Sign in</Button></form></main>
  );
}

function Shell({ canSignOut, onSignOut }: { canSignOut: boolean; onSignOut: () => void }) {
  const settings = useApi<Settings>('/settings');
  const { pathname } = useLocation();
  useEffect(() => { void syncLive(); }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  if (!settings.data) return <main className="login">{settings.error ? <Empty icon={CloudOff} title="Can't reach your fitness app"><p>{settings.error.message}</p><Button variant="primary" onClick={settings.reload}>Try again</Button></Empty> : <img src="/icon.svg" alt="Loading" width="56" height="56" className="boot" />}</main>;
  const focus = pathname === '/workout';
  const active = (n: Nav) => (n.to === '/' ? pathname === '/' : [n.to, ...(n.also ?? [])].some((p) => pathname.startsWith(p)));
  const link = (n: Nav) => <NavLink key={n.to} to={n.to} className={cx(active(n) && 'on')} aria-current={active(n) ? 'page' : undefined}><n.icon aria-hidden /><span>{n.label}</span></NavLink>;
  return (
    <SettingsContext.Provider value={settings.data}>
      <a href="#main" className="skip-link">Skip to content</a>
      <div className={cx('shell', focus && 'focus')}>
        <nav className="side" aria-label="Main"><Link to="/" className="brand"><img src="/icon.svg" alt="" width="34" height="34" />Fitness</Link>{SIDE.map(link)}</nav>
        <main id="main" tabIndex={-1}>
          <SyncBar />
          <Routes>
            <Route path="/" element={<Home />} /><Route path="/calendar" element={<Calendar />} /><Route path="/workout" element={<WorkoutPage />} />
            <Route path="/routines" element={<RoutinesPage />} /><Route path="/routines/new" element={<RoutineEdit key="new" />} /><Route path="/routines/:id" element={<RoutineView />} /><Route path="/routines/:id/edit" element={<RoutineEdit key="edit" />} />
            <Route path="/exercises" element={<ExercisesPage />} /><Route path="/exercises/new" element={<ExerciseEdit key="new" />} /><Route path="/exercises/:id" element={<ExerciseView />} /><Route path="/exercises/:id/edit" element={<ExerciseEdit key="edit" />} />
            <Route path="/activity" element={<ActivityPage />} /><Route path="/activity/:id" element={<ActivityDetail />} /><Route path="/history" element={<HistoryPage />} /><Route path="/history/:id" element={<SessionDetail />} />
            <Route path="/log" element={<LogPage />} /><Route path="/progress" element={<ProgressPage />} /><Route path="/program" element={<ProgramPage />} /><Route path="/more" element={<MorePage />} />
            <Route path="/settings" element={<SettingsPage canSignOut={canSignOut} onSignOut={onSignOut} />} /><Route path="/home" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Empty title="That page doesn't exist"><LinkButton to="/">Go home</LinkButton></Empty>} />
          </Routes>
        </main>
        <div className="dock"><LiveBar /><nav className="bottom" aria-label="Main">{BOTTOM.map(link)}</nav></div>
      </div>
    </SettingsContext.Provider>
  );
}

export function App() {
  const [auth, setAuth] = useState<{ enabled: boolean; signedIn: boolean } | null>(null);
  useEffect(() => {
    // When the NAS can't be reached, carry on with what this device has stored.
    api('GET', '/auth').then(setAuth, () => setAuth({ enabled: false, signedIn: true }));
    const out = () => setAuth({ enabled: true, signedIn: false });
    signedOut.addEventListener('out', out);
    return () => signedOut.removeEventListener('out', out);
  }, []);
  if (!auth) return null;
  return <>{auth.signedIn ? <Shell canSignOut={auth.enabled} onSignOut={() => void flush().then(() => api('DELETE', '/auth')).finally(() => { clearCache(); clearLive(); navigator.serviceWorker?.controller?.postMessage('clear-data'); setAuth({ enabled: true, signedIn: false }); })} />
    : <Login onIn={() => { clearCache(); setAuth({ enabled: true, signedIn: true }); }} />}<Toasts /></>;
}
