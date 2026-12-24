import { useEffect, useState } from 'react';
import { BookOpen, ChevronRight, Download, Footprints, History, LogOut, Map as MapIcon, RotateCcw, Settings as Cog, Trash2, Upload } from 'lucide-react';
import { Link } from 'react-router';
import type { Dashboard, Settings } from '../../../shared/types.ts';
import { api, clearCache, refresh, useAction, useApi } from '../lib/api.ts';
import { fromKg, toKg } from '../lib/format.ts';
import { useSettings, useTitle } from '../lib/hooks.ts';
import { clearLive, useLive } from '../lib/live.ts';
import { toast } from '../lib/toast.ts';
import { Button, Card, Confirm, ErrorText, Field, IconButton, Notice, NumberInput, Page, Segmented, Toggle } from '../ui/kit.tsx';

export function MorePage() {
  useTitle('More');
  const items = [
    { to: '/activity', icon: Footprints, t: 'Walk & cycle', s: 'Timer and activity history' }, { to: '/exercises', icon: BookOpen, t: 'Exercises', s: 'Library and your own exercises' },
    { to: '/program', icon: MapIcon, t: '20-week program', s: 'Phases, readiness check and tests' }, { to: '/history', icon: History, t: 'History', s: 'Everything you have done' },
    { to: '/settings', icon: Cog, t: 'Settings', s: 'Goals, units, backup and export' },
  ];
  return <Page title="More"><Card><div className="list">{items.map((i) => <Link className="row" key={i.to} to={i.to}><span className="dot-icon"><i.icon aria-hidden /></span><span className="row-main"><b>{i.t}</b><small>{i.s}</small></span><ChevronRight aria-hidden className="chev" /></Link>)}</div></Card></Page>;
}

type Theme = 'system' | 'light' | 'dark';
function setThemePref(t: Theme) {
  if (t === 'system') { localStorage.removeItem('fit.theme'); delete document.documentElement.dataset.theme; } else { localStorage.setItem('fit.theme', t); document.documentElement.dataset.theme = t; }
}
const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

function Backups() {
  const list = useApi<{ name: string; size: number; createdAt: number; automatic: boolean }[]>('/backups');
  const live = useLive();
  const { busy, error, run } = useAction();
  const [target, setTarget] = useState<{ name: string; file?: File } | null>(null);
  const waiting = !!live.session || !!live.activity || Object.keys(live.pending).length > 0;
  const restore = () => run(async () => {
    if (target!.file) { const f = new FormData(); f.append('file', target!.file); await api('POST', '/restore', f); } else await api('POST', `/backups/${target!.name}/restore`);
    clearLive(); clearCache(); navigator.serviceWorker?.controller?.postMessage('clear-data');
    toast('Backup restored'); setTarget(null); setTimeout(() => location.assign('/'), 900);
  });
  return (
    <Card title="Backup and restore"><div className="stack">
      <p>A backup holds everything: workouts, routines, exercises, photos and settings. One is made on the NAS each day.</p>
      <div className="wrap"><Button variant="primary" busy={busy} onClick={async () => { if (await run(() => api('POST', '/backups'))) toast('Backup created'); }}>Back up now</Button>
        <label className="btn soft"><Upload aria-hidden /><span>Restore from file</span><input type="file" accept=".gz,.tgz,application/gzip" className="sr" onChange={(e) => { const f = e.target.files?.[0]; if (f) setTarget({ name: f.name, file: f }); e.target.value = ''; }} /></label></div>
      <ErrorText>{target ? '' : error}</ErrorText>
      <div className="list">{list.data?.slice(0, 20).map((b) => <div className="row" key={b.name}><span className="row-main"><b>{new Date(b.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</b><small>{b.automatic ? 'Automatic' : b.name.includes('prerestore') ? 'Made before a restore' : 'Manual'} · {size(b.size)}</small></span>
        <a className="icon-btn" href={`/api/backups/${b.name}`} download aria-label="Download backup" title="Download"><Download aria-hidden /></a><IconButton icon={RotateCcw} label="Restore this backup" onClick={() => setTarget({ name: b.name })} /><IconButton icon={Trash2} label="Delete backup" onClick={() => run(() => api('DELETE', `/backups/${b.name}`))} /></div>)}</div>
      {list.data?.length === 0 && <p className="muted">No backups yet.</p>}
      <Confirm open={!!target} onClose={() => setTarget(null)} title="Restore this backup?" confirm="Replace my data" busy={busy} error={error} onConfirm={restore}><p>Everything in the app now is replaced by the contents of <b className="break">{target?.name}</b>.</p><p>Your current data is backed up first, so you can go back.</p>{waiting && <Notice>You have a session in progress or unsent changes on this device. They will be lost.</Notice>}</Confirm>
    </div></Card>
  );
}

export function SettingsPage({ canSignOut, onSignOut }: { canSignOut: boolean; onSignOut: () => void }) {
  useTitle('Settings');
  const s = useSettings();
  const dash = useApi<Dashboard>('/dashboard').data;
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('fit.theme') as Theme | null) ?? 'system');
  const sample = useAction();
  const [goalW, setGoalW] = useState(s.goalMinutes);
  useEffect(() => setGoalW(s.goalMinutes), [s.goalMinutes]);
  const save = (p: Partial<Settings>) => api('PATCH', '/settings', p).then(refresh, (e: Error) => toast(e.message, 'error'));
  const steps = s.units === 'lb' ? [2, 2.5, 5, 10] : [0.5, 1, 2, 2.5, 5];
  const step = Number(fromKg(s.stepKg, s.units).toFixed(2));
  return (
    <Page title="Settings" back="/more">
      <Card title="Weekly goals"><div className="stack">
        <div className="field"><span>Workouts per week</span><Segmented label="Workouts per week" value={s.goalWorkouts} onChange={(goalWorkouts) => save({ goalWorkouts })} options={[1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: n, label: n }))} /></div>
        <Field label="Walking and cycling minutes per week" hint="Enter 0 to hide this goal."><NumberInput value={goalW} max={3000} onChange={(v) => setGoalW(v ?? 0)} onBlurCapture={() => goalW !== s.goalMinutes && void save({ goalMinutes: goalW })} /></Field>
        <Toggle checked={s.trackWeight} onChange={(trackWeight) => save({ trackWeight })} label="Track body weight" />
        {s.trackWeight && <GoalWeight key={`${s.units}${s.goalWeightKg}`} s={s} save={save} />}
      </div></Card>
      <Card title="Preferences"><div className="stack">
        <div className="field"><span>Theme</span><Segmented<Theme> label="Theme" value={theme} onChange={(t) => { setTheme(t); setThemePref(t); }} options={[{ value: 'system', label: 'Match device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></div>
        <div className="field"><span>Weight units</span><Segmented label="Weight units" value={s.units} onChange={(units) => save({ units, stepKg: units === 'lb' ? toKg(5, 'lb') : 2 })} options={[{ value: 'lb', label: 'Pounds (lb)' }, { value: 'kg', label: 'Kilograms (kg)' }]} /></div>
        <div className="field"><span>Dumbbell step</span><Segmented label="Dumbbell step" value={steps.includes(step) ? step : -1} onChange={(n) => save({ stepKg: toKg(n, s.units) })} options={steps.map((n) => ({ value: n, label: `${n} ${s.units}` }))} /><small>How much the weight buttons and suggestions go up by.</small></div>
        <div className="field"><span>Week starts on</span><Segmented label="Week starts on" value={s.weekStart} onChange={(weekStart) => save({ weekStart })} options={[{ value: 1 as 0 | 1, label: 'Monday' }, { value: 0, label: 'Sunday' }]} /></div>
        <Toggle checked={s.restSound} onChange={(restSound) => save({ restSound })} label="Rest timer sound" hint="Plays while the app is open on screen" />
      </div></Card>
      <Backups />
      <Card title="Export to spreadsheet"><div className="wrap">{(['workouts', 'activities', 'weight'] as const).map((k) => <a key={k} className="btn soft" href={`/api/export/${k}`} download><Download aria-hidden /><span>{k === 'workouts' ? 'Workouts' : k === 'activities' ? 'Walks and rides' : 'Body weight'} CSV</span></a>)}</div></Card>
      <Card title="Sample data"><div className="stack"><p>{dash?.hasSample ? 'Sample data is loaded. It is labeled everywhere, and it counts in charts and records until you remove it. It never affects weight suggestions.' : 'Adds eight weeks of made-up history so you can see charts and records. It is labeled, and one tap removes it.'}</p>
        <div className="wrap">{dash?.hasSample ? <Button icon={Trash2} busy={sample.busy} onClick={async () => { if (await sample.run(() => api('DELETE', '/sample'))) toast('Sample data removed'); }}>Remove sample data</Button> : <Button busy={sample.busy} onClick={async () => { if (await sample.run(() => api('POST', '/sample'))) toast('Sample data loaded'); }}>Load sample data</Button>}</div><ErrorText>{sample.error}</ErrorText></div></Card>
      <Card title="Install on your phone"><div className="stack"><p><b>iPhone:</b> open this page in Safari, tap Share, then Add to Home Screen.</p><p><b>Android:</b> open the Chrome menu, then Add to Home screen or Install app.</p>
        {!window.isSecureContext && <Notice tone="info">You are using plain HTTP. Everything here works, but phones only allow opening the app offline and keeping the screen on over HTTPS. The README shows how to turn that on.</Notice>}</div></Card>
      {canSignOut && <Button icon={LogOut} onClick={onSignOut}>Sign out</Button>}
    </Page>
  );
}
function GoalWeight({ s, save }: { s: Settings; save: (p: Partial<Settings>) => void }) {
  const init = s.goalWeightKg == null ? null : Number(fromKg(s.goalWeightKg, s.units).toFixed(1));
  const [v, setV] = useState(init);
  return <Field label={`Goal body weight (${s.units}, optional)`}><NumberInput value={v} decimals={1} max={1100} onChange={setV} onBlurCapture={() => v !== init && save({ goalWeightKg: v == null ? null : toKg(v, s.units) })} /></Field>;
}
