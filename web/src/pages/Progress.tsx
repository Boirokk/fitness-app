import { useState } from 'react';
import { Trash2, Trophy } from 'lucide-react';
import { Link } from 'react-router';
import { todayISO } from '../../../shared/dates.ts';
import type { ExerciseHistoryRow, Period, RecordRow } from '../../../shared/types.ts';
import { api, useAction, useApi } from '../lib/api.ts';
import { dayFull, fromKg, mins, plural, toKg, weight } from '../lib/format.ts';
import { useSettings, useTitle } from '../lib/hooks.ts';
import { toast } from '../lib/toast.ts';
import { LineChart, MinutesChart } from '../ui/charts.tsx';
import { Badge, Button, Card, Empty, ErrorText, Field, IconButton, Input, LinkButton, Load, NumberInput, Page, Segmented } from '../ui/kit.tsx';
import { ExerciseImage } from '../ui/shared.tsx';
import { ExerciseTrend } from './Exercises.tsx';

function Summary() {
  const [unit, setUnit] = useState<'week' | 'month'>('week');
  const q = useApi<Period[]>(`/stats/periods?unit=${unit}&count=${unit === 'week' ? 10 : 12}`);
  return (
    <Card title="Active time" action={<Segmented label="Group by" value={unit} onChange={setUnit} options={[{ value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }]} />}>
      <Load q={q}>{(d) => {
        const now = d.at(-1)!, prev = d.at(-2)!;
        const tot = (p: Period) => p.workoutMinutes + p.cardioMinutes;
        return <><div className="facts"><div><b>{mins(tot(now))}</b><span>this {unit}</span></div><div><b>{now.workouts}</b><span>workouts</span></div><div><b>{now.cardio}</b><span>walks and rides</span></div><div><b>{mins(tot(prev))}</b><span>last {unit}</span></div></div>
          {d.some((p) => tot(p) > 0) ? <MinutesChart data={d} unit={unit} /> : <p className="muted pad">Minutes appear here after your first session.</p>}</>;
      }}</Load>
    </Card>
  );
}

function Strength({ recs }: { recs: RecordRow[] }) {
  const [id, setId] = useState([...recs].sort((a, b) => b.sessions - a.sessions)[0]!.exerciseId);
  const r = recs.find((x) => x.exerciseId === id) ?? recs[0]!;
  const h = useApi<ExerciseHistoryRow[]>(`/exercises/${r.exerciseId}/history`);
  return (
    <Card title={r.measure === 'time' ? 'Longest hold per session' : r.bestWeightKg ? 'Heaviest set per session' : 'Best set per session'} action={<select className="input slim" aria-label="Exercise" value={r.exerciseId} onChange={(e) => setId(e.target.value)}>{recs.map((x) => <option key={x.exerciseId} value={x.exerciseId}>{x.name}</option>)}</select>}>
      {h.data ? <ExerciseTrend key={r.exerciseId} e={r} rows={h.data} /> : <div className="chart-gap" />}
    </Card>
  );
}

function Records({ recs }: { recs: RecordRow[] }) {
  const { units } = useSettings();
  const [all, setAll] = useState(false);
  const show = all ? recs : [...recs].sort((a, b) => b.sessions - a.sessions).slice(0, 6);
  return (
    <Card title="Personal records"><div className="list">{show.map((r) => (
      <Link className="row" key={r.exerciseId} to={`/exercises/${r.exerciseId}`}><ExerciseImage pose={r.pose} image={r.image} name={r.name} />
        <span className="row-main"><b>{r.name}{r.hasSample && <Badge tone="sample">Sample</Badge>}</b><small>{r.best1rmKg ? `Est. 1-rep max ${weight(r.best1rmKg, units, 0)}` : plural(r.sessions, 'session')}</small></span>
        <span className="row-end">{r.bestWeightKg ? `${weight(r.bestWeightKg, units)} × ${r.bestWeightReps}` : r.bestSeconds ? `${r.bestSeconds} s` : `${r.bestReps ?? 0} reps`}<small>{dayFull((r.bestWeightKg ? r.bestWeightDate : r.bestSeconds ? r.bestSecondsDate : r.bestRepsDate) ?? r.lastDate)}</small></span></Link>
    ))}</div>{recs.length > 6 && <Button block onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${recs.length}`}</Button>}</Card>
  );
}

function BodyWeight() {
  const { units, goalWeightKg } = useSettings();
  const q = useApi<{ date: string; weightKg: number; notes: string; isSample: number }[]>('/weights');
  const [date, setDate] = useState(todayISO());
  const [v, setV] = useState<number | null>(null);
  const { busy, error, run, setError } = useAction();
  const save = async () => { if (!v) return setError('Enter your weight.'); if (!date) return setError('Choose a date.'); if (await run(() => api('POST', '/weights', { date, weightKg: toKg(v, units) }))) { toast('Weight saved'); setV(null); } };
  return (
    <Card title="Body weight">
      <div className="weigh"><Field label={`Weight (${units})`}><NumberInput value={v} onChange={setV} decimals={1} max={1100} placeholder={q.data?.length ? String(Number(fromKg(q.data.at(-1)!.weightKg, units).toFixed(1))) : ''} /></Field><Field label="Date"><Input type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field><Button variant="primary" busy={busy} onClick={save}>Save</Button></div>
      <ErrorText>{error}</ErrorText>
      <Load q={q}>{(d) => d.length ? <><LineChart label="Body weight" unit={units} points={d.map((x) => ({ date: x.date, value: Number(fromKg(x.weightKg, units).toFixed(1)), sample: !!x.isSample }))} goal={goalWeightKg ? { value: fromKg(goalWeightKg, units), label: `Goal ${weight(goalWeightKg, units, 1)}` } : undefined} />
        <details className="plain"><summary>Edit entries</summary><div className="list">{[...d].reverse().slice(0, 30).map((x) => <div className="row" key={x.date}><span className="row-main"><b>{weight(x.weightKg, units, 1)}</b><small>{dayFull(x.date)}{!!x.isSample && ' · Sample'}</small></span><IconButton icon={Trash2} label={`Delete ${dayFull(x.date)}`} onClick={() => run(() => api('DELETE', `/weights/${x.date}`))} /></div>)}</div></details></>
        : <p className="muted">Optional. You can hide this in Settings.</p>}</Load>
    </Card>
  );
}

export function ProgressPage() {
  useTitle('Progress');
  const { trackWeight } = useSettings();
  const recs = useApi<RecordRow[]>('/stats/records');
  return (
    <Page title="Progress" wide actions={<LinkButton to="/history">History</LinkButton>}>
      <div className="prog-grid"><Summary />
        <Load q={recs}>{(r) => r.length ? <><Strength recs={r} /><Records recs={r} /></> : <Card title="Strength"><Empty icon={Trophy} title="Records start with your first workout"><p>Finish a workout and your best sets appear here.</p></Empty></Card>}</Load>
        {trackWeight && <BodyWeight />}</div>
    </Page>
  );
}
