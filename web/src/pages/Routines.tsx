import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarPlus, ChevronRight, Copy, Download, Dumbbell, Pencil, Play, Plus, Trash2, Upload } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { todayISO } from '../../../shared/dates.ts';
import { PHASES } from '../../../shared/program.ts';
import type { Exercise, Routine, RoutineExercise } from '../../../shared/types.ts';
import { api, useAction, useApi } from '../lib/api.ts';
import { clock, fromKg, plural, targetText, toKg, weight } from '../lib/format.ts';
import { useSettings, useTitle } from '../lib/hooks.ts';
import { newId, useLive } from '../lib/live.ts';
import { toast } from '../lib/toast.ts';
import { Badge, Button, Card, Confirm, Empty, ErrorText, Field, IconButton, Input, LinkButton, Load, NumberInput, Page, Sheet, Toggle, useBack } from '../ui/kit.tsx';
import { ExerciseImage, ExercisePicker, beginWorkout } from '../ui/shared.tsx';
import { PlanForm } from './PlanSheets.tsx';

const Row = ({ r }: { r: Routine }) => (
  <Link className="row" to={`/routines/${r.id}`}><ExerciseImage pose={r.exercises[0]?.pose} image={r.exercises[0]?.image} name={r.name} />
    <span className="row-main"><b>{r.name}{r.source === 'sample' && <Badge tone="sample">Sample</Badge>}</b><small>{plural(r.exercises.length, 'exercise')} · {plural(r.exercises.reduce((n, e) => n + e.sets, 0), 'set')}</small></span><ChevronRight aria-hidden className="chev" /></Link>
);

const EXAMPLE = `{
  "routines": [{
    "name": "Upper Body",
    "days": ["mon", "thu"],
    "exercises": [
      { "exercise": "Push-Up", "sets": 3, "reps": "8-12", "rest": 90 },
      { "exercise": "Dumbbell Curl", "sets": 3, "reps": 10, "weight": 20 },
      { "exercise": "Plank", "sets": 3, "seconds": "30-45" }
    ]
  }]
}`;
function ImportSheet({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const { busy, error, run, setError } = useAction();
  const go = async () => {
    let body: unknown;
    try { body = JSON.parse(text); } catch { return setError('This is not valid JSON. Compare it with the example.'); }
    if (Array.isArray(body)) body = { routines: body };
    const r = await run(() => api<{ routines: Routine[]; created: string[] }>('POST', '/routines/import', body));
    if (r) { toast(`${plural(r.routines.length, 'routine')} imported${r.created.length ? `, ${plural(r.created.length, 'new exercise')} added` : ''}`); onClose(); }
  };
  return (
    <Sheet open onClose={onClose} title="Import routines" size="lg" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} disabled={!text.trim()} onClick={go}>Import</Button></>}>
      <div className="stack"><p>Paste JSON or choose a file. Exercises are matched by name, and names the library doesn't know become your own exercises.</p>
        <label className="btn soft"><Upload aria-hidden /><span>Choose file</span><input type="file" accept=".json,application/json" className="sr" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} /></label>
        <Field label="Routine JSON"><textarea className="input mono" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} /></Field>
        <Button size="sm" onClick={() => setText(EXAMPLE)}>Use the example</Button><ErrorText>{error}</ErrorText></div>
    </Sheet>
  );
}

export function RoutinesPage() {
  useTitle('Workouts');
  const q = useApi<Routine[]>('/routines');
  const [imp, setImp] = useState(false);
  return (
    <Page title="Workouts" actions={<><IconButton icon={Upload} label="Import routines" onClick={() => setImp(true)} /><LinkButton variant="primary" icon={Plus} to="/routines/new">New</LinkButton></>}>
      <Load q={q}>{(all) => {
        const mine = all.filter((r) => r.source !== 'program');
        const prog = all.filter((r) => r.source === 'program');
        return <>
          <Card title="My routines">{mine.length ? <div className="list">{mine.map((r) => <Row key={r.id} r={r} />)}</div> : <Empty icon={Dumbbell} title="No routines of your own yet"><p>Build one from scratch, or open a program workout and duplicate it.</p></Empty>}</Card>
          {prog.length > 0 && <Card title="20-week dumbbell program" action={<Link className="more" to="/program">Program</Link>}>
            {[...PHASES.map((p) => ({ n: p.n as number | null, t: `Phase ${p.n} · ${p.name}`, s: `Weeks ${p.weeks[0]}–${p.weeks[1]}` })), { n: null, t: 'After week 20', s: 'Moderate block' }].map((p) => { const rs = prog.filter((r) => r.phase === p.n); return rs.length > 0 && <div key={p.t} className="group"><h3>{p.t} <small>{p.s}</small></h3><div className="list">{rs.map((r) => <Row key={r.id} r={r} />)}</div></div>; })}
          </Card>}
        </>;
      }}</Load>
      {imp && <ImportSheet onClose={() => setImp(false)} />}
    </Page>
  );
}

export function RoutineView() {
  const { id } = useParams();
  const q = useApi<Routine>(`/routines/${id}`);
  const { units } = useSettings();
  const live = useLive();
  const nav = useNavigate();
  const [sheet, setSheet] = useState<'plan' | 'del' | null>(null);
  const { busy, error, run } = useAction();
  useTitle(q.data?.name ?? 'Routine');
  const save = (r: Routine) => {
    const out = { routines: [{ name: r.name, description: r.description, warmup: r.warmup, cooldown: r.cooldown, exercises: r.exercises.map((e) => ({
      exercise: e.name, sets: e.sets, ...(e.repsMin != null ? { reps: `${e.repsMin}-${e.repsMax ?? e.repsMin}` } : {}), ...(e.secondsMin != null ? { seconds: `${e.secondsMin}-${e.secondsMax ?? e.secondsMin}` } : {}),
      ...(e.weightKg ? { weight: fromKg(e.weightKg, units) } : {}), rest: e.restSec, perSide: e.perSide, main: e.isMain, notes: e.notes })) }] };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
    a.download = `${r.name.replace(/[^\w]+/g, '-').toLowerCase()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <Page title={q.data?.name ?? 'Routine'} sub={q.data?.description} back="/routines" actions={q.data && <LinkButton icon={Pencil} to={`/routines/${id}/edit`}>Edit</LinkButton>}>
      <Load q={q}>{(r) => <>
        {r.source === 'sample' && <Badge tone="sample">Sample routine</Badge>}
        <div className="routine-cta">{live.session ? <LinkButton variant="primary" size="lg" block icon={Play} to="/workout">Resume current workout</LinkButton>
          : <Button variant="primary" size="lg" block icon={Play} busy={busy} disabled={!r.exercises.length} onClick={() => run(async () => { await beginWorkout(r.id); nav('/workout'); })}>Start workout</Button>}</div>
        <ErrorText>{error}</ErrorText>
        <div className="wrap"><Button icon={CalendarPlus} onClick={() => setSheet('plan')}>Schedule</Button><Button icon={Copy} onClick={async () => { const c = await run(() => api<Routine>('POST', `/routines/${id}/duplicate`)); if (c) { toast('Routine duplicated'); nav(`/routines/${c.id}`); } }}>Duplicate</Button><Button icon={Download} onClick={() => save(r)}>Export</Button><Button icon={Trash2} variant="ghost" onClick={() => setSheet('del')}>Delete</Button></div>
        {r.warmup.length > 0 && <Card title="Warm-up"><ol className="plain-list">{r.warmup.map((w) => <li key={w}>{w}</li>)}</ol></Card>}
        <Card title="Exercises">{r.exercises.length ? <div className="list">{r.exercises.map((e) => <Link className="row" key={e.id} to={`/exercises/${e.exerciseId}`}><ExerciseImage pose={e.pose} image={e.image} name={e.name} /><span className="row-main"><b>{e.name}{e.isMain && <Badge tone="accent">Main</Badge>}</b><small>{e.primary.join(', ')} · rest{'\u00a0'}{clock(e.restSec * 1000)}</small></span><span className="row-end">{targetText(e, e.measure)}{e.weightKg ? <small>{weight(e.weightKg, units)}</small> : e.perSide && <small>per side</small>}</span></Link>)}</div> : <p className="muted">No exercises yet. Tap Edit to add some.</p>}</Card>
        {r.cooldown.length > 0 && <Card title="Cool-down"><ol className="plain-list">{r.cooldown.map((w) => <li key={w}>{w}</li>)}</ol></Card>}
        {sheet === 'plan' && <PlanForm date={todayISO()} routineId={r.id} onClose={() => setSheet(null)} />}
        <Confirm open={sheet === 'del'} onClose={() => setSheet(null)} title={`Delete “${r.name}”?`} confirm="Delete routine" busy={busy} error={error} onConfirm={() => run(async () => { await api('DELETE', `/routines/${id}`); nav('/routines', { replace: true }); })}><p>It is also removed from upcoming calendar days. Workouts you already did stay in your history.</p>{r.source === 'program' && <p>This is part of your 20-week program.</p>}</Confirm>
      </>}</Load>
    </Page>
  );
}

type Draft = Omit<Routine, 'id' | 'slug' | 'source' | 'phase'>;
function ExerciseEditor({ e, i, n, onChange, onMove, onRemove }: { e: RoutineExercise; i: number; n: number; onChange: (p: Partial<RoutineExercise>) => void; onMove: (d: number) => void; onRemove: () => void }) {
  const { units } = useSettings();
  const time = e.measure === 'time';
  const [open, setOpen] = useState(false);
  return (
    <li className="re">
      <div className="re-head"><ExerciseImage pose={e.pose} image={e.image} name={e.name} /><button type="button" className="re-name" aria-expanded={open} onClick={() => setOpen(!open)}><b>{e.name}</b><small>{targetText(e, e.measure, e.perSide)} · rest{'\u00a0'}{clock(e.restSec * 1000)}</small></button>
        <IconButton icon={ArrowUp} label={`Move ${e.name} up`} disabled={i === 0} onClick={() => onMove(-1)} /><IconButton icon={ArrowDown} label={`Move ${e.name} down`} disabled={i === n - 1} onClick={() => onMove(1)} /></div>
      {open && <div className="stack re-body">
        <div className="grid3"><Field label="Sets"><NumberInput value={e.sets} min={1} max={20} onChange={(v) => v && onChange({ sets: v })} /></Field>
          {time ? <><Field label="Seconds from"><NumberInput value={e.secondsMin} max={86400} onChange={(v) => onChange({ secondsMin: v })} /></Field><Field label="Seconds to"><NumberInput value={e.secondsMax} max={86400} onChange={(v) => onChange({ secondsMax: v })} /></Field></>
            : <><Field label="Reps from"><NumberInput value={e.repsMin} max={2000} onChange={(v) => onChange({ repsMin: v })} /></Field><Field label="Reps to"><NumberInput value={e.repsMax} max={2000} onChange={(v) => onChange({ repsMax: v })} /></Field></>}
          {e.measure === 'weight' && <Field label={`Start weight (${units})`}><NumberInput value={e.weightKg == null ? null : fromKg(e.weightKg, units)} decimals={2} max={2000} placeholder="Optional" onChange={(v) => onChange({ weightKg: v == null ? null : toKg(v, units) })} /></Field>}
          <Field label="Rest (seconds)"><NumberInput value={e.restSec} max={1800} onChange={(v) => onChange({ restSec: v ?? 0 })} /></Field></div>
        <Toggle checked={e.perSide} onChange={(v) => onChange({ perSide: v })} label="Each side" hint="Reps or time are done on both sides" />
        <Toggle checked={e.isMain} onChange={(v) => onChange({ isMain: v })} label="Main lift" />
        {e.measure === 'weight' && <Toggle checked={e.warmupSets} onChange={(v) => onChange({ warmupSets: v })} label="Add warm-up sets" hint="50% × 8, then 75% × 4" />}
        <Field label="Note"><Input value={e.notes} maxLength={500} onChange={(ev) => onChange({ notes: ev.target.value })} /></Field>
        <Button variant="ghost" icon={Trash2} onClick={onRemove}>Remove from routine</Button>
      </div>}
    </li>
  );
}

export function RoutineEdit() {
  const { id } = useParams();
  const q = useApi<Routine>(id ? `/routines/${id}` : null);
  const [d, setD] = useState<Draft | null>(id ? null : { name: '', description: '', warmup: [], cooldown: [], exercises: [] });
  const [dirty, setDirty] = useState(false);
  const [pick, setPick] = useState(false);
  const [leave, setLeave] = useState(false);
  const { busy, error, run, setError } = useAction();
  const nav = useNavigate();
  const loaded = useRef(false);
  const back = useBack('/routines');
  useTitle(id ? 'Edit routine' : 'New routine');
  useEffect(() => { if (q.data && !loaded.current) { loaded.current = true; setD(structuredClone(q.data)); } }, [q.data]);
  useEffect(() => {
    if (!dirty) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, [dirty]);
  if (!d) return <Page title="Edit routine" back="/routines"><Load q={q}>{() => null}</Load></Page>;
  const set = (p: Partial<Draft>) => { setD({ ...d, ...p }); setDirty(true); };
  const exs = d.exercises;
  const add = (e: Exercise) => {
    const t = e.measure === 'time';
    set({ exercises: [...exs, { id: newId(), exerciseId: e.id, name: e.name, measure: e.measure, pose: e.pose, image: e.image, primary: e.primary, sets: 3, repsMin: t ? null : 8, repsMax: t ? null : 12, secondsMin: t ? 30 : null, secondsMax: t ? 45 : null, weightKg: null, restSec: 90, perSide: e.perSide, isMain: false, warmupSets: false, notes: '' }] });
    setPick(false);
  };
  const save = async () => {
    if (!d.name.trim()) return setError('Give the routine a name.');
    const lines = (l: string[]) => l.map((x) => x.trim()).filter(Boolean);
    const r = await run(() => api<Routine>(id ? 'PUT' : 'POST', `/routines${id ? `/${id}` : ''}`, { ...d, warmup: lines(d.warmup), cooldown: lines(d.cooldown) }));
    if (r) { setDirty(false); toast('Routine saved'); nav(`/routines/${r.id}`, { replace: true }); }
  };
  return (
    <Page title={id ? 'Edit routine' : 'New routine'} sub={id ? 'Past workouts are not changed.' : undefined}>
      <Card><div className="stack"><Field label="Name"><Input value={d.name} maxLength={120} autoFocus={!id} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Description (optional)"><textarea className="input" rows={2} value={d.description} onChange={(e) => set({ description: e.target.value })} /></Field></div></Card>
      <Card title="Exercises">
        <ol className="re-list">{exs.map((e, i) => <ExerciseEditor key={e.id} e={e} i={i} n={exs.length}
          onChange={(p) => set({ exercises: exs.map((x) => (x.id === e.id ? { ...x, ...p } : x)) })} onRemove={() => set({ exercises: exs.filter((x) => x.id !== e.id) })}
          onMove={(m) => { const l = [...exs]; [l[i], l[i + m]] = [l[i + m]!, l[i]!]; set({ exercises: l }); }} />)}</ol>
        {!exs.length && <p className="muted pad">Tap an exercise after adding it to set reps, weight and rest.</p>}
        <Button icon={Plus} block onClick={() => setPick(true)}>Add exercise</Button>
      </Card>
      <Card title="Warm-up and cool-down"><div className="stack"><Field label="Warm-up steps" hint="One per line"><textarea className="input" rows={4} value={d.warmup.join('\n')} onChange={(e) => set({ warmup: e.target.value ? e.target.value.split('\n') : [] })} /></Field><Field label="Cool-down steps" hint="One per line"><textarea className="input" rows={4} value={d.cooldown.join('\n')} onChange={(e) => set({ cooldown: e.target.value ? e.target.value.split('\n') : [] })} /></Field></div></Card>
      <ErrorText>{error}</ErrorText>
      <div className="wrap end sticky-save"><Button size="lg" onClick={() => (dirty ? setLeave(true) : back())}>Cancel</Button><Button size="lg" variant="primary" busy={busy} onClick={save}>Save routine</Button></div>
      <ExercisePicker open={pick} onClose={() => setPick(false)} onPick={add} />
      <Confirm open={leave} onClose={() => setLeave(false)} title="Leave without saving?" confirm="Discard changes" onConfirm={back}><p>Your changes to this routine will be lost.</p></Confirm>
    </Page>
  );
}
