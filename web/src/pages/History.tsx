import { useState } from 'react';
import { Check, History as HistoryIcon, Pencil, Plus, Trash2, Trophy, X } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { isDate, todayISO } from '../../../shared/dates.ts';
import { activeMs, type Exercise, type HistoryItem, type RecordRow, type Routine, type Session, type SessionExercise } from '../../../shared/types.ts';
import { api, useAction, useApi } from '../lib/api.ts';
import { dayLong, fromKg, mins, monthName, setText, timeOf, toKg, volume } from '../lib/format.ts';
import { useSettings, useTitle } from '../lib/hooks.ts';
import { newId, useLive } from '../lib/live.ts';
import { toast } from '../lib/toast.ts';
import { Badge, Button, Card, Confirm, Effort, Empty, ErrorText, Field, IconButton, Input, Load, Notice, NumberInput, Page, Segmented, effortText, useBack } from '../ui/kit.tsx';
import { ExerciseImage, ExercisePicker, HistoryRow } from '../ui/shared.tsx';
import { ActivityForm } from './Activity.tsx';

export function HistoryPage() {
  useTitle('History');
  const [kind, setKind] = useState<'all' | 'workout' | 'activity'>('all');
  const [n, setN] = useState(60);
  const q = useApi<HistoryItem[]>(`/history?limit=${n}${kind === 'all' ? '' : `&kind=${kind}`}`);
  return (
    <Page title="History" back="/progress">
      <Segmented label="Show" value={kind} onChange={setKind} options={[{ value: 'all', label: 'All' }, { value: 'workout', label: 'Workouts' }, { value: 'activity', label: 'Walks and rides' }]} />
      <Load q={q}>{(h) => h.length ? <>{[...Map.groupBy(h, (x) => x.date.slice(0, 7))].map(([m, items]) => <Card key={m} title={monthName(`${m}-01`)}><div className="list">{items.map((x) => <HistoryRow key={x.id} h={x} />)}</div></Card>)}
        {h.length >= n && <Button block onClick={() => setN(Math.min(2000, n + 120))}>Show more</Button>}</> : <Empty icon={HistoryIcon} title="Nothing here yet"><p>Finished sessions are listed here.</p></Empty>}</Load>
    </Page>
  );
}

const localTime = (ms: number) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Edits a finished workout, or fills in one that was never timed. */
export function SessionEditor({ session, onSaved, onCancel }: { session: Session; onSaved: (id: string) => void; onCancel?: () => void }) {
  const { units } = useSettings();
  const [s, setS] = useState(session);
  const [time, setTime] = useState(localTime(session.startedAt));
  const [minutes, setMinutes] = useState<number | null>(Math.max(1, Math.round(activeMs(session) / 60_000)));
  const [pick, setPick] = useState(false);
  const { busy, error, run, setError } = useAction();
  const edit = (fn: (d: Session) => void) => setS((v) => { const d = structuredClone(v); fn(d); return d; });
  const save = async () => {
    const startedAt = new Date(`${s.date}T${time || '12:00'}:00`).getTime();
    if (!Number.isFinite(startedAt)) return setError('Enter a valid date and time.');
    if (!minutes) return setError('Enter how long the workout took.');
    if (s.date > todayISO()) return setError('That date is in the future. Add it to the calendar instead.');
    if (!s.exercises.some((e) => e.sets.some((x) => x.done))) return setError('Mark at least one set as done.');
    const same = Math.round(activeMs(session) / 60_000) === minutes;
    const body: Session = { ...s, status: 'completed', startedAt, endedAt: startedAt + (same ? activeMs(session) : minutes * 60_000), pausedMs: 0, pausedAt: null, ui: {} };
    if (await run(() => api('PUT', `/sessions/${s.id}`, body))) { toast('Workout saved'); onSaved(s.id); }
  };
  const add = (e: Exercise) => {
    const t = e.measure === 'time';
    edit((d) => { d.exercises.push({ id: newId(), exerciseId: e.id, name: e.name, measure: e.measure, perSide: e.perSide, isMain: false, hint: null, notes: '', pose: e.pose, image: e.image,
      target: { sets: 3, repsMin: null, repsMax: null, secondsMin: null, secondsMax: null, restSec: 90 }, sets: [0, 1, 2].map(() => ({ id: newId(), warmup: false, weightKg: null, reps: t ? null : 10, seconds: t ? 30 : null, done: true, doneAt: null })) }); });
    setPick(false);
  };
  return (
    <div className="stack">
      <Card><div className="stack">
        <Field label="Name"><Input value={s.name} maxLength={120} onChange={(e) => edit((d) => { d.name = e.target.value; })} /></Field>
        <div className="grid3"><Field label="Date"><Input type="date" max={todayISO()} value={s.date} onChange={(e) => edit((d) => { d.date = e.target.value; })} /></Field><Field label="Start time"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field><Field label="Active minutes"><NumberInput value={minutes} onChange={setMinutes} min={1} max={1440} /></Field></div>
      </div></Card>
      {s.exercises.map((e, i) => (
        <Card key={e.id} title={e.name} action={<IconButton icon={Trash2} label={`Remove ${e.name}`} onClick={() => edit((d) => { d.exercises.splice(i, 1); })} />}>
          <div className="set-edit">
            {e.sets.map((x, j) => <div key={x.id} className="set-line">
              <span>{x.warmup ? 'W' : e.sets.slice(0, j + 1).filter((y) => !y.warmup).length}</span>
              {(e.measure === 'weight' || x.weightKg != null) && <label><NumberInput value={x.weightKg == null ? null : fromKg(x.weightKg, units)} decimals={2} max={2000} placeholder="–" aria-label={`Set ${j + 1} weight`} onChange={(v) => edit((d) => { d.exercises[i]!.sets[j]!.weightKg = v == null ? null : toKg(v, units); })} />{units}</label>}
              {e.measure === 'time' ? <label><NumberInput value={x.seconds} max={86400} aria-label={`Set ${j + 1} seconds`} onChange={(v) => edit((d) => { d.exercises[i]!.sets[j]!.seconds = v; })} />s</label>
                : <label><NumberInput value={x.reps} max={2000} aria-label={`Set ${j + 1} reps`} onChange={(v) => edit((d) => { d.exercises[i]!.sets[j]!.reps = v; })} />reps</label>}
              <button type="button" className="tick" role="checkbox" aria-checked={x.done} aria-label={`Set ${j + 1} done`} onClick={() => edit((d) => { d.exercises[i]!.sets[j]!.done = !x.done; })}><Check aria-hidden /></button>
              <IconButton icon={X} label={`Remove set ${j + 1}`} onClick={() => edit((d) => { d.exercises[i]!.sets.splice(j, 1); })} />
            </div>)}
            <Button size="sm" icon={Plus} onClick={() => edit((d) => { const l = d.exercises[i]!.sets.at(-1); d.exercises[i]!.sets.push({ id: newId(), warmup: false, weightKg: l?.weightKg ?? null, reps: e.measure === 'time' ? null : l?.reps ?? 10, seconds: e.measure === 'time' ? l?.seconds ?? 30 : null, done: true, doneAt: null }); })}>Add set</Button>
          </div>
        </Card>
      ))}
      <Button icon={Plus} onClick={() => setPick(true)}>Add exercise</Button>
      <Card><div className="stack"><Effort value={s.effort} onChange={(v) => edit((d) => { d.effort = v; })} />
        <Field label="Notes (optional)"><textarea className="input" rows={3} value={s.notes} onChange={(e) => edit((d) => { d.notes = e.target.value; })} /></Field></div></Card>
      <ErrorText>{error}</ErrorText>
      <div className="wrap end">{onCancel && <Button size="lg" onClick={onCancel}>Cancel</Button>}<Button size="lg" variant="primary" busy={busy} onClick={save}>Save workout</Button></div>
      <ExercisePicker open={pick} onClose={() => setPick(false)} onPick={add} />
    </div>
  );
}

const near = (a: number | null, b: number | null) => a != null && b != null && Math.abs(a - b) < 0.001;
function recordsIn(e: SessionExercise, s: Session, all: RecordRow[] | undefined): string[] {
  const r = all?.find((x) => x.exerciseId === e.exerciseId);
  if (!r || r.sessions < 2) return [];
  const sets = e.sets.filter((x) => x.done && !x.warmup);
  const out: string[] = [];
  if (r.bestWeightDate === s.date && sets.some((x) => near(x.weightKg, r.bestWeightKg) && x.reps === r.bestWeightReps)) out.push('Heaviest set');
  if (e.measure === 'reps' && r.bestRepsDate === s.date && sets.some((x) => x.reps === r.bestReps)) out.push('Most reps');
  if (e.measure === 'time' && r.bestSecondsDate === s.date && sets.some((x) => x.seconds === r.bestSeconds)) out.push('Longest hold');
  return out;
}

export function SessionDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const fresh = params.get('new') === '1';
  const live = useLive();
  const waiting = live.pending[id!]?.doc as Session | undefined;
  const q = useApi<Session>(waiting ? null : `/sessions/${id}`);
  const s = waiting ?? q.data;
  const recs = useApi<RecordRow[]>('/stats/records').data;
  const { units } = useSettings();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const { busy, error, run } = useAction();
  useTitle(s?.name ?? 'Workout');
  if (!s) return <Page title="Workout" back="/history"><Load q={q}>{() => null}</Load></Page>;
  if (edit) return <Page title="Edit workout" back="/history"><SessionEditor session={s} onSaved={() => setEdit(false)} onCancel={() => setEdit(false)} /></Page>;
  const sets = s.exercises.flatMap((e) => e.sets.filter((x) => x.done && !x.warmup).map((x) => ({ ...x, k: e.perSide ? 2 : 1 })));
  const vol = sets.reduce((n, x) => n + (x.weightKg ?? 0) * (x.reps ?? 0) * x.k, 0);
  return (
    <Page title={fresh ? 'Nice work' : s.name} sub={`${fresh ? `${s.name} · ` : ''}${dayLong(s.date)}, ${timeOf(s.startedAt)}`} back={fresh ? '/' : '/history'}
      actions={!waiting && <><Button icon={Pencil} onClick={() => setEdit(true)}>Edit</Button><IconButton icon={Trash2} label="Delete workout" onClick={() => setDel(true)} /></>}>
      {waiting && <Notice tone="info">Saved on this device. It will be sent to your NAS as soon as it can be reached.</Notice>}
      <div className="wrap">{s.isSample && <Badge tone="sample">Sample data</Badge>}{s.deload && <Badge>Easy week</Badge>}</div>
      <div className="facts card"><div><b>{mins(activeMs(s) / 60_000)}</b><span>active time</span></div><div><b>{sets.length}</b><span>sets</span></div>{vol > 0 && <div><b>{volume(vol, units)}</b><span>lifted</span></div>}{s.effort && <div><b>{s.effort}/10</b><span>{effortText(s.effort).split(' · ')[1]}</span></div>}</div>
      {s.notes && <Card title="Notes"><p className="pre">{s.notes}</p></Card>}
      {s.exercises.map((e) => {
        const done = e.sets.filter((x) => x.done);
        const pr = recordsIn(e, s, recs);
        return <Card key={e.id}><div className="ex-sum"><ExerciseImage pose={e.pose} image={e.image} name={e.name} /><div><h2>{e.name}</h2>{pr.map((p) => <Badge key={p} tone="accent"><Trophy aria-hidden />{p}</Badge>)}
          {done.length ? <ol className="sum-sets">{done.map((x) => <li key={x.id}><span>{x.warmup ? 'Warm-up' : `Set ${e.sets.filter((y) => !y.warmup).indexOf(x) + 1}`}</span>{setText(x, e.measure, units)}{e.perSide && ' per side'}</li>)}</ol> : <p className="muted">Skipped</p>}{e.notes && <p className="muted pre">{e.notes}</p>}</div></div></Card>;
      })}
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this workout?" confirm="Delete" busy={busy} error={error} onConfirm={() => run(async () => { await api('DELETE', `/sessions/${id}`); nav('/history', { replace: true }); })}><p>Its sets are removed from your history and records. This cannot be undone, except by restoring a backup.</p></Confirm>
    </Page>
  );
}

/** Records something that already happened. */
export function LogPage() {
  useTitle('Log past');
  const [params] = useSearchParams();
  const t = params.get('type');
  const [tab, setTab] = useState<'workout' | 'activity'>(t ? 'activity' : 'workout');
  const d = params.get('date');
  const date = d && isDate(d) && d <= todayISO() ? d : todayISO();
  const plan = params.get('plan');
  const routines = useApi<Routine[]>('/routines');
  const [routine, setRoutine] = useState(params.get('routine') ?? '');
  const [draft, setDraft] = useState<Session | null>(null);
  const { busy, error, run, setError } = useAction();
  const nav = useNavigate();
  const goBack = useBack('/history');
  const build = async () => {
    if (!routine) return setError('Choose a routine, or start from an empty workout.');
    const noon = new Date(`${date}T12:00:00`).getTime();
    const startedAt = date === todayISO() ? Date.now() - 45 * 60_000 : noon;
    const base = { date, startedAt, endedAt: startedAt + 45 * 60_000, status: 'completed' as const };
    if (routine === 'empty') return setDraft({ ...base, id: newId(), plannedId: plan, routineId: null, name: 'Workout', pausedAt: null, pausedMs: 0, deload: false, notes: '', effort: null, warmup: [], cooldown: [], ui: {}, isSample: false, rev: 0, exercises: [] });
    const b = await run(() => api<Session>('GET', `/routines/${routine}/build${plan ? `?plannedId=${plan}` : ''}`));
    if (b) setDraft({ ...b, ...base, exercises: b.exercises.map((e) => ({ ...e, sets: e.sets.filter((x) => !x.warmup).map((x) => ({ ...x, done: true })) })) });
  };
  if (draft) return <Page title="Log workout" sub="Everything is filled in from the routine. Change what was different." back="/"><SessionEditor session={draft} onSaved={(id) => nav(`/history/${id}`, { replace: true })} onCancel={() => setDraft(null)} /></Page>;
  return (
    <Page title="Log past session" back="/">
      <Segmented label="Type" value={tab} onChange={setTab} options={[{ value: 'workout', label: 'Workout' }, { value: 'activity', label: 'Walk or ride' }]} />
      <Card>{tab === 'activity' ? <ActivityForm type={t === 'cycle' ? 'cycle' : 'walk'} date={date} plannedId={plan} onSaved={goBack} /> : (
        <div className="stack"><Field label="Which workout?"><select className="input" value={routine} onChange={(e) => setRoutine(e.target.value)}><option value="">Choose a routine</option><option value="empty">Empty workout</option>{routines.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
          <ErrorText>{error}</ErrorText><Button variant="primary" size="lg" block busy={busy} onClick={build}>Continue</Button></div>)}</Card>
    </Page>
  );
}
