import { useState } from 'react';
import { Bike, CalendarClock, ChevronRight, Dumbbell, Flame, Footprints, ListChecks, NotebookPen, Play, Plus, Trophy } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { phaseOf } from '../../../shared/program.ts';
import { todayISO } from '../../../shared/dates.ts';
import type { Dashboard, Planned, Routine } from '../../../shared/types.ts';
import { Figure } from '../figure/Figure.tsx';
import { api, useAction, useApi } from '../lib/api.ts';
import { dayLong, mins, plural, relDay, weekdayNarrow, weekdayShort } from '../lib/format.ts';
import { useSettings, useTitle } from '../lib/hooks.ts';
import { useLive } from '../lib/live.ts';
import { Badge, Button, Card, Empty, ErrorText, IconButton, LinkButton, Load, Page, cx } from '../ui/kit.tsx';
import { Ring } from '../ui/charts.tsx';
import { HistoryRow, ICONS, beginWorkout } from '../ui/shared.tsx';
import { QuickStart } from './QuickStart.tsx';
import { RescheduleSheet } from './PlanSheets.tsx';

function TodayCard({ p, next, routines }: { p: Planned | undefined; next: Planned | undefined; routines: Routine[] | undefined }) {
  const nav = useNavigate();
  const live = useLive();
  const { busy, error, run } = useAction();
  const show = p && p.type !== 'rest' ? p : undefined;
  const target = show ?? next;
  const routine = routines?.find((r) => r.id === target?.routineId);
  if (!target) {
    return <section className="hero"><div><p className="hero-kicker">Today</p><h2>Nothing scheduled</h2><p>Start any workout, or add one to your calendar.</p></div>
      <div className="hero-actions"><LinkButton variant="inverse" size="lg" to="/calendar" icon={CalendarClock}>Open calendar</LinkButton></div></section>;
  }
  const done = target.state === 'completed';
  const isToday = target === show;
  const go = () => {
    if (target.type === 'workout') {
      if (!target.routineId) return nav('/routines');
      void run(async () => { await beginWorkout(target.routineId!, target.id); nav('/workout'); });
    } else nav(`/activity?start=${target.type === 'cycle' ? 'cycle' : 'walk'}&plan=${target.id}`);
  };
  const figures = routine?.exercises.filter((e) => e.pose).slice(0, 5) ?? [];
  return (
    <section className={cx('hero', done && 'done')}>
      <div>
        <p className="hero-kicker">{isToday ? (done ? 'Done today' : 'Today') : p?.type === 'rest' ? `Rest day today · Next up ${relDay(target.date)}` : `Next up · ${relDay(target.date)}`}</p>
        <h2>{target.title}</h2>
        <p>{[target.programWeek && `Week ${target.programWeek}`, routine && plural(routine.exercises.length, 'exercise'), target.targetMinutes && `${target.targetMinutes} min`, target.deload && 'Easy week'].filter(Boolean).join(' · ')}</p>
        {target.type !== 'workout' && target.notes && <p className="hero-note">{target.notes}</p>}
      </div>
      {figures.length > 0 && <div className="hero-figs" aria-hidden>{figures.map((e) => <Figure key={e.id} pose={e.pose} />)}</div>}
      <div className="hero-actions">
        {done
          ? <LinkButton variant="inverse" size="lg" to={target.sessionId ? `/history/${target.sessionId}` : `/activity/${target.activityId}`} icon={ListChecks}>View summary</LinkButton>
          : target.type === 'workout' && live.session
            ? <LinkButton variant="inverse" size="lg" to="/workout" icon={Play}>Resume workout</LinkButton>
            : <Button variant="inverse" size="lg" icon={Play} onClick={go} busy={busy}>{isToday ? (target.type === 'workout' ? 'Start workout' : 'Start timer') : 'Start it now'}</Button>}
        {routine && !done && <Link className="hero-link" to={`/routines/${routine.id}`}>See exercises</Link>}
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

export function Home() {
  useTitle('');
  const q = useApi<Dashboard>('/dashboard');
  const routines = useApi<Routine[]>('/routines');
  const settings = useSettings();
  const [quick, setQuick] = useState(false);
  const [move, setMove] = useState<Planned | null>(null);
  const nav = useNavigate();
  const sample = useAction();
  const h = new Date().getHours();
  const greet = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <Page title={greet} sub={dayLong(todayISO())} wide>
      <Load q={q}>{(d) => {
        const main = d.today.find((p) => p.type !== 'rest' && p.state !== 'completed' && p.state !== 'skipped') ?? d.today.find((p) => p.state === 'completed') ?? d.today.find((p) => p.type === 'rest');
        const phase = d.program?.week ? phaseOf(d.program.week) : null;
        const cardio = d.week.cardioMinutes;
        return (
          <div className="home-grid">
            <div className="home-main">
              <TodayCard p={main} next={d.upcoming[0]} routines={routines.data} />
              {d.today.filter((p) => p !== main).length > 0 && <div className="also">{d.today.filter((p) => p !== main).map((p) => { const I = ICONS[p.type]; return <Link key={p.id} to={`/calendar?date=${p.date}`}><I aria-hidden />Also today: {p.title}{p.state === 'completed' && ' (done)'}</Link>; })}</div>}
              <div className="quick" role="group" aria-label="Quick start">
                <button type="button" onClick={() => setQuick(true)}><Dumbbell aria-hidden />Workout</button>
                <button type="button" onClick={() => nav('/activity?start=walk')}><Footprints aria-hidden />Walk</button>
                <button type="button" onClick={() => nav('/activity?start=cycle')}><Bike aria-hidden />Cycle</button>
                <button type="button" onClick={() => nav('/log')}><NotebookPen aria-hidden />Log past</button>
              </div>
              {d.overdue.map((p) => (
                <div className="nudge" key={p.id}><CalendarClock aria-hidden /><div><b>Missed {relDay(p.date).toLowerCase() === 'yesterday' ? 'yesterday' : relDay(p.date)}: {p.title}</b></div><Button size="sm" onClick={() => setMove(p)}>Move it</Button></div>
              ))}
              <Card title="Recent activity" action={d.recent.length > 0 && <Link to="/history" className="more">All history</Link>}>
                {d.recent.length ? <div className="list">{d.recent.map((r) => <HistoryRow key={r.id} h={r} />)}</div>
                  : <Empty icon={Dumbbell} title="Your first session will show up here">
                    <p>Want to see the app with data in it? Sample data is labeled and can be removed any time.</p>
                    <Button busy={sample.busy} onClick={() => sample.run(() => api('POST', '/sample'))}>Load sample data</Button><ErrorText>{sample.error}</ErrorText></Empty>}
              </Card>
            </div>
            <div className="home-side">
              <Card title="This week" action={<Link to="/progress" className="more">Progress</Link>}>
                <div className="week-row">
                  <Ring value={d.week.workouts} max={settings.goalWorkouts} label={`${d.week.workouts}/${settings.goalWorkouts}`} sub="workouts" />
                  <div className="week-stats">
                    <div><b>{mins(d.week.workoutMinutes + cardio)}</b><span>active time</span></div>
                    {settings.goalMinutes > 0 && <div><b>{cardio} <small>/ {settings.goalMinutes} min</small></b><span>walking and cycling</span><i className="bar"><i style={{ width: `${Math.min(100, (cardio / settings.goalMinutes) * 100)}%` }} /></i></div>}
                  </div>
                </div>
                <ol className="week-days">{d.week.days.map((x) => <li key={x.date} className={cx(x.done && 'done', x.planned && 'planned', x.rest && 'rest', x.date === todayISO() && 'today')}
                  aria-label={`${weekdayShort(x.date)}: ${x.done ? 'active' : x.planned ? 'planned' : x.rest ? 'rest day' : 'nothing planned'}`}><span aria-hidden>{weekdayNarrow(x.date)}</span><i aria-hidden /></li>)}</ol>
              </Card>
              <div className="tiles">
                <div className="tile"><Flame aria-hidden /><b>{d.streakWeeks}</b><span>{d.streakWeeks === 1 ? 'week' : 'weeks'} on goal</span></div>
                <div className="tile"><ListChecks aria-hidden /><b>{d.streakSessions}</b><span>planned in a row</span></div>
                <div className="tile"><Trophy aria-hidden /><b>{d.totalWorkouts}</b><span>total workouts</span></div>
              </div>
              {d.program && <Link className="card phase-card" to="/program">
                <div><small>{phase ? `Phase ${phase.n} of 5 · Week ${d.program.week}` : d.program.startDate! > todayISO() ? `Your program starts ${relDay(d.program.startDate!)}` : '20-week dumbbell program'}</small><b>{phase?.name ?? 'Foundation comes first'}</b></div><ChevronRight aria-hidden />
                {phase && <i className="bar"><i style={{ width: `${(Math.min(20, d.program.week!) / 20) * 100}%` }} /></i>}</Link>}
              <Card title="Coming up" action={<IconButton icon={Plus} label="Add to calendar" onClick={() => nav('/calendar?add=1')} />}>
                {d.upcoming.length ? <div className="list">{d.upcoming.map((p) => { const I = ICONS[p.type]; return (
                  <Link className="row" key={p.id} to={`/calendar?date=${p.date}`}><span className={cx('dot-icon', p.type === 'workout' ? 'w' : 'c')}><I aria-hidden /></span>
                    <span className="row-main"><b>{p.title}{p.deload && <Badge>Easy week</Badge>}</b><small>{relDay(p.date)}{p.targetMinutes ? ` · ${p.targetMinutes} min` : ''}</small></span></Link>); })}</div>
                  : <p className="muted">Nothing scheduled in the next three weeks.</p>}
              </Card>
            </div>
          </div>
        );
      }}</Load>
      <QuickStart open={quick} onClose={() => setQuick(false)} />
      {move && <RescheduleSheet p={move} onClose={() => setMove(null)} />}
    </Page>
  );
}
