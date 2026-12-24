import { useEffect, useState } from 'react';
import { CalendarClock, Check } from 'lucide-react';
import { Link } from 'react-router';
import { addDays, nextMonday, startOfWeek, todayISO, weekday } from '../../../shared/dates.ts';
import { PHASES, READINESS, SAFETY, TESTS, TEST_WEEKS, phaseOf } from '../../../shared/program.ts';
import type { ProgramInfo, Routine } from '../../../shared/types.ts';
import { api, useAction, useApi } from '../lib/api.ts';
import { dayFull, dayShort } from '../lib/format.ts';
import { useTitle } from '../lib/hooks.ts';
import { toast } from '../lib/toast.ts';
import { Badge, Button, Card, CheckRow, Confirm, ErrorText, Field, Input, Load, Page, Segmented, Sheet, cx } from '../ui/kit.tsx';

interface Data { info: ProgramInfo | null; readiness: number[]; tests: { test: string; week: number; value: string }[]; weeks: { week: number; start: string; total: number; done: number; deload: number }[] }

function TestCell({ test, week, value, label }: { test: string; week: number; value: string; label: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const save = () => { if (v.trim() !== value) api('PUT', '/program/tests', { test, week, value: v }).then(() => toast('Result saved'), (e: Error) => toast(e.message, 'error')); };
  return <input className="input" aria-label={`${label}, week ${week}`} value={v} maxLength={60} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />;
}

export function ProgramPage() {
  useTitle('Program');
  const q = useApi<Data>('/program');
  const routines = useApi<Routine[]>('/routines').data ?? [];
  const [sheet, setSheet] = useState<'start' | 'shift' | 'block' | 'repeat' | 'remove' | null>(null);
  const [date, setDate] = useState(nextMonday(todayISO()));
  const [weeks, setWeeks] = useState(1);
  const [kind, setKind] = useState<'heavy' | 'moderate' | 'deload'>('moderate');
  const { busy, error, run, setError } = useAction();
  const close = () => { setSheet(null); setError(''); };
  const act = async (body: object, done: string) => { if (await run(() => api('POST', '/program', body))) { toast(done); close(); } };
  return (
    <Page title="20-week dumbbell program" sub="From beginner to heavy lifting" back="/more" wide>
      <Load q={q}>{(d) => {
        const wk = d.info?.week ?? null;
        const cur = d.weeks.find((w) => w.start <= todayISO() && addDays(w.start, 6) >= todayISO());
        return <div className="prog-page">
          <Card title="Roadmap" action={<Button size="sm" icon={CalendarClock} onClick={() => setSheet(d.weeks.length ? 'shift' : 'start')}>{d.weeks.length ? 'Adjust' : 'Start program'}</Button>}>
            <p>{d.info ? (wk ? <>You are in <b>week {wk}</b>{phaseOf(wk) && `, ${phaseOf(wk)!.name}`}.</> : d.info.startDate! > todayISO() ? <>Week 1 starts <b>{dayShort(d.info.startDate!)}</b>.</> : 'The program has ended. Add a block below to keep cycling.') : 'The program is not on your calendar.'}</p>
            {d.weeks.length > 0 && <ol className="weeks">{d.weeks.map((w) => <li key={w.start} className={cx(`p${phaseOf(w.week)?.n ?? 6}`, w === cur && 'cur', w.done >= w.total && 'full')}><Link to={`/calendar?date=${w.start}`}><span className="sr">Week </span><b>{w.week}</b><i className="bar"><i style={{ width: `${(w.done / w.total) * 100}%` }} /></i>{!!w.deload && <small> easy</small>}<span className="sr">, starts {dayShort(w.start)}, {w.done} of {w.total} done</span></Link></li>)}</ol>}
          </Card>
          <div className="phases">{PHASES.map((p) => { const now = !!wk && phaseOf(wk)?.n === p.n; return <Card key={p.n} className={cx('phase', now && 'now')}><div className="card-head"><h2><small>Phase {p.n} · Weeks {p.weeks[0]}–{p.weeks[1]}</small>{p.name}</h2>{now && <Badge tone="accent">Now</Badge>}</div><p>{p.summary}</p>
            <dl><div><dt>Sets × reps</dt><dd>{p.setsReps}</dd></div><div><dt>Reps in reserve</dt><dd>{p.rir}</dd></div><div><dt>Rest</dt><dd>{p.rest}</dd></div><div><dt>Cardio</dt><dd>{p.cardio}</dd></div></dl>
            <div className="wrap">{routines.filter((r) => r.source === 'program' && r.phase === p.n).map((r) => <Link key={r.id} className="btn soft sm" to={`/routines/${r.id}`}><span>{r.name.split(' · ')[1] ?? r.name}</span></Link>)}</div></Card>; })}</div>
          <Card title="Readiness check" action={<Badge tone={d.readiness.length === READINESS.length ? 'accent' : undefined}>{d.readiness.length}/{READINESS.length}</Badge>}><p>Tick every box before you start Phase 4. If you can't yet, repeat Phase 3. There is no rush.</p>
            {READINESS.map((r, i) => <CheckRow key={i} checked={d.readiness.includes(i)} onChange={(v) => run(() => api('PUT', '/program/readiness', v ? [...d.readiness, i] : d.readiness.filter((x) => x !== i)))}>{r}</CheckRow>)}
            {d.readiness.length === READINESS.length ? <p className="ok-line"><Check aria-hidden />Ready for heavier lifting.</p> : d.weeks.some((w) => w.week === 13) && <Button onClick={() => setSheet('repeat')}>Repeat Phase 3</Button>}</Card>
          <Card title="Progress tests"><p>Record these in weeks 1, 12 and 20.</p><div className="scroll-x"><table className="tests"><thead><tr><th scope="col">Test</th>{TEST_WEEKS.map((w) => <th scope="col" key={w}>Week {w}</th>)}</tr></thead><tbody>{TESTS.map((t) => <tr key={t.key}><th scope="row">{t.name}<small>{t.hint}</small></th>{TEST_WEEKS.map((w) => <td key={w}><TestCell test={t.key} week={w} label={t.name} value={d.tests.find((x) => x.test === t.key && x.week === w)?.value ?? ''} /></td>)}</tr>)}</tbody></table></div></Card>
          <Card title="Lifting safely"><ul className="bullets">{SAFETY.map((s) => <li key={s}>{s}</li>)}</ul></Card>
          <Card title="Week 21 and beyond"><p>Keep cycling heavy (3–4 weeks), moderate (3–4 weeks) and easy (1 week) blocks.</p><Button onClick={() => { setWeeks(3); setSheet('block'); }}>Add a block</Button></Card>
          <ErrorText>{sheet ? '' : error}</ErrorText>
        </div>;
      }}</Load>
      <Sheet open={sheet === 'shift'} onClose={close} title="Adjust the program">
        <div className="stack"><h3>Push it back</h3><p className="muted">For travel or illness. Everything unfinished from this week on moves later.</p>
          <div className="wrap"><Segmented label="Weeks" value={weeks} onChange={setWeeks} options={[1, 2, 3, 4].map((n) => ({ value: n, label: `${n} wk` }))} /><Button variant="primary" busy={busy} onClick={() => act({ action: 'shift', from: startOfWeek(todayISO(), 1), weeks }, 'Program moved back')}>Move back</Button></div><hr />
          <h3>Change the start date</h3><p className="muted">Puts all 20 weeks on the calendar again from week 1. Finished sessions stay in your history.</p><Button onClick={() => setSheet('start')}>Choose a new start</Button><hr />
          <Button variant="ghost" onClick={() => setSheet('remove')}>Take the program off my calendar</Button><ErrorText>{error}</ErrorText></div>
      </Sheet>
      <Sheet open={sheet === 'start'} onClose={close} title="Start the program" footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" busy={busy} onClick={() => (date && weekday(date) === 1 ? act({ action: 'start', date }, `Program starts ${dayShort(date)}`) : setError('The program runs Monday to Sunday, so pick a Monday.'))}>Start from this date</Button></>}>
        <div className="stack"><Field label="Week 1 starts on (a Monday)"><Input type="date" step={7} value={date} onChange={(e) => setDate(e.target.value)} /></Field>{date && weekday(date) !== 1 && <Button size="sm" onClick={() => setDate(nextMonday(date))}>Use Monday, {dayFull(nextMonday(date))}</Button>}<ErrorText>{error}</ErrorText></div>
      </Sheet>
      <Sheet open={sheet === 'block'} onClose={close} title="Add a block" footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" busy={busy} onClick={() => act({ action: 'block', kind, weeks }, 'Block added to your calendar')}>Add</Button></>}>
        <div className="stack"><Segmented label="Block" value={kind} onChange={(k) => { setKind(k); setWeeks(k === 'deload' ? 1 : 3); }} options={[{ value: 'heavy', label: 'Heavy' }, { value: 'moderate', label: 'Moderate' }, { value: 'deload', label: 'Easy' }]} /><Segmented label="Weeks" value={weeks} onChange={setWeeks} options={[1, 2, 3, 4].map((n) => ({ value: n, label: `${n} wk` }))} /><p className="muted">It goes after the last week already on your calendar.</p><ErrorText>{error}</ErrorText></div>
      </Sheet>
      <Confirm open={sheet === 'repeat'} onClose={close} title="Repeat Phase 3?" confirm="Repeat 4 weeks" busy={busy} error={error} onConfirm={() => act({ action: 'repeat3' }, 'Phase 3 repeats, Phase 4 moved back')}><p>Weeks 9–12 are added again and Phases 4 and 5 move back by four weeks.</p></Confirm>
      <Confirm open={sheet === 'remove'} onClose={close} title="Take the program off your calendar?" confirm="Remove" busy={busy} error={error} onConfirm={() => act({ action: 'remove' }, 'Program removed from the calendar')}><p>Upcoming program days are removed. Your routines and history stay, and you can start the program again.</p></Confirm>
    </Page>
  );
}
