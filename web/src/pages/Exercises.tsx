import { useEffect, useRef, useState } from 'react';
import { BookOpen, Copy, ImagePlus, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import type { Exercise, ExerciseHistoryRow, Measure } from '../../../shared/types.ts';
import { AnimatedFigure, isHold } from '../figure/Figure.tsx';
import { MuscleMap } from '../figure/MuscleMap.tsx';
import { api, useAction, useApi } from '../lib/api.ts';
import { dayFull, fromKg, plural, setsText } from '../lib/format.ts';
import { useMedia, useSettings, useTitle } from '../lib/hooks.ts';
import { toast } from '../lib/toast.ts';
import { LineChart } from '../ui/charts.tsx';
import { Badge, Button, Card, Confirm, Empty, ErrorText, Field, Input, LinkButton, Load, Page, Segmented, Toggle, cx, useBack } from '../ui/kit.tsx';
import { CATEGORIES, EQUIPMENT, ExerciseImage, useExerciseFilter } from '../ui/shared.tsx';

export function ExercisesPage() {
  useTitle('Exercises');
  const q = useApi<Exercise[]>('/exercises');
  const { found, ui } = useExerciseFilter(q.data ?? []);
  return (
    <Page title="Exercises" sub={q.data && `${plural(q.data.length, 'exercise')} in your library`} wide actions={<LinkButton variant="primary" icon={Plus} to="/exercises/new">New</LinkButton>}>
      {ui}
      <Load q={q}>{() => found.length ? <div className="ex-grid">{found.map((e) => <Link key={e.id} to={`/exercises/${e.id}`}><ExerciseImage pose={e.pose} image={e.image} name={e.name} /><b>{e.name}</b><small>{e.primary.join(', ') || e.category}</small><span className="ex-tags"><Badge>{e.equipment}</Badge>{e.isCustom && <Badge tone="accent">Mine</Badge>}</span></Link>)}</div>
        : <Empty icon={BookOpen} title="No exercises match"><p>Try a shorter search or fewer filters.</p></Empty>}</Load>
    </Page>
  );
}

export function ExerciseInfo({ e }: { e: Exercise }) {
  const calm = useMedia('(prefers-reduced-motion: reduce)');
  const [play, setPlay] = useState(!calm);
  const hold = isHold(e.pose);
  const block = (t: string, l: string[], cls = '') => l.length > 0 && <div className={cls}><h2>{t}</h2><ul>{l.map((x) => <li key={x}>{x}</li>)}</ul></div>;
  return (
    <div className="ex-info">
      <div className="demo">{e.image ? <img src={`/uploads/${e.image}`} alt={`${e.name} demonstration`} /> : e.pose ? <><AnimatedFigure pose={e.pose} playing={play} /><Button size="sm" icon={play ? Pause : Play} onClick={() => setPlay(!play)}>{play ? 'Pause' : hold ? 'Show how to get there' : 'Play'}</Button></> : <ExerciseImage name={e.name} />}</div>
      <div className="wrap"><Badge>{e.category}</Badge><Badge>{e.equipment}</Badge><Badge>{e.measure === 'time' ? 'Timed' : e.measure === 'reps' ? 'Reps' : 'Weight and reps'}</Badge>{e.perSide && <Badge>Each side</Badge>}</div>
      <div className="how">
        {e.steps.length > 0 && <div><h2>How to</h2><ol>{e.steps.map((x) => <li key={x}>{x}</li>)}</ol></div>}
        {(e.primary.length > 0 || e.secondary.length > 0) && <div><h2>Muscles worked</h2><MuscleMap primary={e.primary} secondary={e.secondary} /><p className="mm-key">{e.primary.length > 0 && <span><i className="mm-1" />Primary: {e.primary.join(', ')}</span>}{e.secondary.length > 0 && <span><i className="mm-2" />Secondary: {e.secondary.join(', ')}</span>}</p></div>}
        {block('Form tips', e.tips)}{block('Common mistakes', e.mistakes)}
        {(e.easier || e.harder) && <div><h2>Make it fit</h2>{e.easier && <p><b>Easier:</b> {e.easier}</p>}{e.harder && <p><b>Harder:</b> {e.harder}</p>}</div>}
      </div>
    </div>
  );
}

export function ExerciseTrend({ e, rows }: { e: Pick<Exercise, 'measure' | 'name'>; rows: ExerciseHistoryRow[] }) {
  const { units } = useSettings();
  const weighted = e.measure === 'weight' && rows.some((r) => r.topWeightKg);
  const unit = e.measure === 'time' ? 's' : weighted ? units : 'reps';
  const points = [...rows].reverse().flatMap((r) => {
    const v = e.measure === 'time' ? r.topSeconds : weighted ? (r.topWeightKg == null ? null : fromKg(r.topWeightKg, units)) : r.topReps;
    return v == null ? [] : [{ date: r.date, value: v, note: setsText(r.sets, e.measure, units), sample: r.isSample }];
  });
  if (!points.length) return null;
  return <LineChart points={points} unit={unit} label={e.measure === 'time' ? 'Longest hold' : weighted ? 'Heaviest set' : 'Most reps in a set'} />;
}

export function ExerciseView() {
  const { id } = useParams();
  const q = useApi<Exercise & { usedIn: { id: string; name: string }[] }>(`/exercises/${id}`);
  const hist = useApi<ExerciseHistoryRow[]>(`/exercises/${id}/history`);
  const { units } = useSettings();
  const nav = useNavigate();
  const [del, setDel] = useState(false);
  const { busy, error, run } = useAction();
  useTitle(q.data?.name ?? 'Exercise');
  return (
    <Page title={q.data?.name ?? 'Exercise'} back="/exercises" actions={q.data && (q.data.isCustom ? <><LinkButton icon={Pencil} to={`/exercises/${id}/edit`}>Edit</LinkButton><Button variant="ghost" icon={Trash2} onClick={() => setDel(true)}>Delete</Button></> : <LinkButton icon={Copy} to={`/exercises/new?from=${id}`}>Copy and edit</LinkButton>)}>
      <Load q={q}>{(e) => <><Card><ExerciseInfo e={e} /></Card>
        <Card title="Your history">{hist.data?.length ? <><h3>{e.measure === 'time' ? 'Longest hold per session' : e.measure === 'weight' ? 'Heaviest set per session' : 'Best set per session'}</h3><ExerciseTrend e={e} rows={hist.data} />
          <div className="list">{hist.data.slice(0, 8).map((r) => <Link className="row" key={r.sessionId} to={`/history/${r.sessionId}`}><span className="row-main"><b>{setsText(r.sets, e.measure, units)}</b><small>{dayFull(r.date)} · {r.sessionName}{r.isSample && ' · Sample'}</small></span></Link>)}</div></> : <p className="muted">{hist.data ? 'Your weights and reps show up here after your first workout with this exercise.' : 'Loading'}</p>}</Card>
        {e.usedIn.length > 0 && <Card title="Used in"><div className="list">{e.usedIn.map((r) => <Link key={r.id} className="row" to={`/routines/${r.id}`}><span className="row-main"><b>{r.name}</b></span></Link>)}</div></Card>}
        <Confirm open={del} onClose={() => setDel(false)} title={`Delete “${e.name}”?`} confirm="Delete exercise" busy={busy} error={error} onConfirm={() => run(async () => { await api('DELETE', `/exercises/${id}`); nav('/exercises', { replace: true }); })}>{e.usedIn.length > 0 && <p>It will also be removed from: {e.usedIn.map((r) => r.name).join(', ')}.</p>}<p>Past workouts that used it stay in your history.</p></Confirm></>}</Load>
    </Page>
  );
}

const MUSCLES = ['Chest', 'Shoulders', 'Triceps', 'Biceps', 'Forearms', 'Abs', 'Obliques', 'Upper back', 'Lats', 'Lower back', 'Traps', 'Glutes', 'Quadriceps', 'Hamstrings', 'Calves', 'Hip flexors', 'Adductors'];
type Form = Omit<Exercise, 'id' | 'slug' | 'isCustom'>;
const BLANK: Form = { name: '', category: 'Chest', equipment: 'Dumbbell', measure: 'weight', perSide: false, primary: [], secondary: [], steps: [], tips: [], mistakes: [], easier: null, harder: null, pose: null, image: null };

/** Shrinks big phone photos in the browser so uploads and pages stay quick. */
async function shrink(file: File): Promise<Blob> {
  if (file.type === 'image/gif' || file.size < 400_000) return file;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob((b) => ok(b ?? file), 'image/jpeg', 0.85));
  } catch { return file; }
}

export function ExerciseEdit() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const src = id ?? params.get('from');
  const q = useApi<Exercise>(src ? `/exercises/${src}` : null);
  const [f, setF] = useState<Form | null>(src ? null : BLANK);
  const loaded = useRef(false);
  const nav = useNavigate();
  const goBack = useBack('/exercises');
  const { busy, error, run, setError } = useAction();
  const up = useAction();
  useTitle(id ? 'Edit exercise' : 'New exercise');
  useEffect(() => { if (q.data && !loaded.current) { loaded.current = true; const { name, ...r } = q.data; setF({ ...r, name: id ? name : `${name} (mine)` }); } }, [q.data]);
  if (!f) return <Page title="Exercise" back="/exercises"><Load q={q}>{() => null}</Load></Page>;
  const set = (p: Partial<Form>) => setF({ ...f, ...p });
  const lines = (label: string, key: 'steps' | 'tips' | 'mistakes', rows: number) => <Field label={label} hint="One per line"><textarea className="input" rows={rows} value={f[key].join('\n')} onChange={(e) => set({ [key]: e.target.value ? e.target.value.split('\n') : [] })} /></Field>;
  const muscles = (label: string, key: 'primary' | 'secondary') => <div className="field"><span>{label}</span><div className="chips" role="group" aria-label={label}>{MUSCLES.map((m) => <button type="button" key={m} className={cx('chip', f[key].includes(m) && 'on')} aria-pressed={f[key].includes(m)} onClick={() => set({ [key]: f[key].includes(m) ? f[key].filter((x) => x !== m) : [...f[key], m] })}>{m}</button>)}</div></div>;
  const upload = (file: File) => up.run(async () => { const b = new FormData(); b.append('file', await shrink(file), 'image'); set({ image: (await api<{ image: string }>('POST', '/images', b)).image }); });
  const save = async () => {
    if (!f.name.trim()) return setError('Give the exercise a name.');
    const t = (l: string[]) => l.map((x) => x.trim()).filter(Boolean);
    const e = await run(() => api<Exercise>(id ? 'PUT' : 'POST', `/exercises${id ? `/${id}` : ''}`, { ...f, steps: t(f.steps), tips: t(f.tips), mistakes: t(f.mistakes) }));
    if (e) { toast('Exercise saved'); nav(`/exercises/${e.id}`, { replace: true }); }
  };
  return (
    <Page title={id ? 'Edit exercise' : 'New exercise'} back="/exercises">
      <Card><div className="stack">
        <Field label="Name"><Input value={f.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} /></Field>
        <div className="grid2"><Field label="Category"><select className="input" value={f.category} onChange={(e) => set({ category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field><Field label="Equipment"><select className="input" value={f.equipment} onChange={(e) => set({ equipment: e.target.value })}>{EQUIPMENT.map((c) => <option key={c}>{c}</option>)}</select></Field></div>
        <div className="field"><span>Measured by</span><Segmented<Measure> label="Measured by" value={f.measure} onChange={(measure) => set({ measure })} options={[{ value: 'weight', label: 'Weight and reps' }, { value: 'reps', label: 'Reps only' }, { value: 'time', label: 'Time' }]} /></div>
        <Toggle checked={f.perSide} onChange={(perSide) => set({ perSide })} label="Done on each side" />
      </div></Card>
      <Card title="Muscles"><div className="stack">{muscles('Primary', 'primary')}{muscles('Secondary', 'secondary')}</div></Card>
      <Card title="Instructions"><div className="stack">{lines('Steps', 'steps', 5)}{lines('Form tips', 'tips', 3)}{lines('Common mistakes', 'mistakes', 3)}
        <div className="grid2"><Field label="Easier version"><Input value={f.easier ?? ''} maxLength={500} onChange={(e) => set({ easier: e.target.value || null })} /></Field><Field label="Harder version"><Input value={f.harder ?? ''} maxLength={500} onChange={(e) => set({ harder: e.target.value || null })} /></Field></div></div></Card>
      <Card title="Picture (optional)"><div className="stack">{(f.image || f.pose) && <div className="pic"><ExerciseImage pose={f.pose} image={f.image} name={f.name} /></div>}
        <div className="wrap"><label className={cx('btn soft', up.busy && 'busy')}><ImagePlus aria-hidden /><span>{up.busy ? 'Uploading' : f.image ? 'Replace photo' : 'Add photo'}</span><input type="file" accept="image/*" className="sr" disabled={up.busy} onChange={(e) => { const x = e.target.files?.[0]; if (x) void upload(x); e.target.value = ''; }} /></label>{f.image && <Button variant="ghost" onClick={() => set({ image: null })}>Remove photo</Button>}</div><ErrorText>{up.error}</ErrorText></div></Card>
      <ErrorText>{error}</ErrorText>
      <div className="wrap end sticky-save"><Button size="lg" onClick={goBack}>Cancel</Button><Button size="lg" variant="primary" busy={busy} onClick={save}>Save exercise</Button></div>
    </Page>
  );
}
