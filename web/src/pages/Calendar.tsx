import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CalendarSync, Check, ChevronLeft, ChevronRight, CircleX, Moon, Move, NotebookPen, Pencil, Play, Plus, SkipForward, Trash2, Undo2 } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { addDays, addMonths, isDate, startOfMonth, startOfWeek, todayISO } from '../../../shared/dates.ts';
import type { DayNote, HistoryItem, Planned, Routine, ScheduleRule } from '../../../shared/types.ts';
import { api, useAction, useApi } from '../lib/api.ts';
import { WEEKDAYS, dayLong, dayShort, monthName, relDay, weekOrder, weekdayShort } from '../lib/format.ts';
import { useSettings, useTitle } from '../lib/hooks.ts';
import { useLive } from '../lib/live.ts';
import { toast } from '../lib/toast.ts';
import { Badge, Button, Card, Confirm, ErrorText, IconButton, Page, Segmented, Sheet, cx } from '../ui/kit.tsx';
import { HistoryRow, ICONS, beginWorkout, kindName } from '../ui/shared.tsx';
import { PlanForm, RescheduleSheet } from './PlanSheets.tsx';

const STATE = { planned: 'Planned', completed: 'Done', missed: 'Missed', skipped: 'Skipped' } as const;

function DayNoteEditor({ date, note }: { date: string; note?: DayNote }) {
  const [v, setV] = useState<Omit<DayNote, 'date'>>({ soreness: note?.soreness ?? null, energy: note?.energy ?? null, note: note?.note ?? '' });
  const [dirty, setDirty] = useState(false);
  const { busy, error, run } = useAction();
  const set = (p: Partial<typeof v>) => { setV({ ...v, ...p }); setDirty(true); };
  const scale = (key: 'soreness' | 'energy', label: string, lo: string, hi: string) => (
    <div className="field"><span>{label} <em>{lo} to {hi}</em></span><div className="scale5" role="group" aria-label={label}>{[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} aria-pressed={v[key] === n} onClick={() => set({ [key]: v[key] === n ? null : n })}>{n}</button>)}</div></div>
  );
  return (
    <details className="plain" open={!!note}><summary>Recovery note{note && <Badge>Saved</Badge>}</summary>
      <div className="stack pad-t">{scale('soreness', 'Soreness', 'none', 'very sore')}{scale('energy', 'Energy', 'low', 'high')}
        <textarea className="input" rows={2} aria-label="Recovery note" placeholder="Sleep, aches, how you feel" value={v.note} onChange={(e) => set({ note: e.target.value })} />
        {dirty && <Button variant="primary" busy={busy} onClick={async () => { if (await run(() => api('PUT', `/days/${date}`, v))) { setDirty(false); toast('Recovery note saved'); } }}>Save note</Button>}<ErrorText>{error}</ErrorText></div>
    </details>
  );
}

function PlanItem({ p }: { p: Planned }) {
  const nav = useNavigate();
  const live = useLive();
  const { busy, error, run } = useAction();
  const [sheet, setSheet] = useState<'move' | 'edit' | 'remove' | null>(null);
  const Icon = ICONS[p.type];
  const open = p.state !== 'completed';
  const start = () => p.type === 'workout'
    ? run(async () => { await beginWorkout(p.routineId!, p.id); nav('/workout'); })
    : nav(`/activity?start=${p.type === 'cycle' ? 'cycle' : 'walk'}&plan=${p.id}`);
  const log = () => nav(p.type === 'workout' ? `/log?routine=${p.routineId}&date=${p.date}&plan=${p.id}` : `/log?type=${p.type === 'cycle' ? 'cycle' : 'walk'}&date=${p.date}&plan=${p.id}`);
  const patch = (status: 'planned' | 'skipped') => run(() => api('PATCH', `/planned/${p.id}`, { status }));
  return (
    <div className={cx('plan', p.state, p.type === 'workout' ? 'w' : p.type === 'rest' ? 'r' : 'c')}>
      <div className="plan-head"><span className={cx('dot-icon', p.type === 'workout' ? 'w' : p.type === 'rest' ? '' : 'c')}><Icon aria-hidden /></span>
        <div className="row-main"><b>{p.title}</b><small>{[p.type !== 'rest' && STATE[p.state], p.programWeek && `Week ${p.programWeek}`, p.deload && 'Easy week', p.targetMinutes && `${p.targetMinutes} min`, p.originalDate !== p.date && `Moved from ${dayShort(p.originalDate)}`].filter(Boolean).join(' · ')}</small></div>
        <IconButton icon={Pencil} label={`Edit ${p.title}`} onClick={() => setSheet('edit')} /></div>
      {p.notes && <p className="plan-note">{p.notes}</p>}
      {open && <div className="plan-actions">
        {p.type !== 'rest' && p.state !== 'skipped' && p.date <= todayISO() && !(p.type === 'workout' && (!p.routineId || live.session)) && p.date === todayISO() && <Button size="sm" variant="primary" icon={Play} busy={busy} onClick={start}>Start</Button>}
        {p.type !== 'rest' && p.date <= todayISO() && !(p.type === 'workout' && !p.routineId) && <Button size="sm" icon={NotebookPen} onClick={log}>Log it</Button>}
        <Button size="sm" icon={Move} onClick={() => setSheet('move')}>Move</Button>
        {p.type !== 'rest' && (p.state === 'skipped' ? <Button size="sm" icon={Undo2} onClick={() => patch('planned')}>Undo skip</Button> : <Button size="sm" icon={SkipForward} onClick={() => patch('skipped')}>Skip</Button>)}
        <IconButton icon={Trash2} label={`Remove ${p.title}`} onClick={() => setSheet('remove')} />
      </div>}
      <ErrorText>{error}</ErrorText>
      {sheet === 'move' && <RescheduleSheet p={p} onClose={() => setSheet(null)} />}
      {sheet === 'edit' && <PlanForm date={p.date} edit={p} onClose={() => setSheet(null)} />}
      <Confirm open={sheet === 'remove'} onClose={() => setSheet(null)} title="Remove from calendar?" confirm="Remove" busy={busy} error={error} onConfirm={async () => { if (await run(() => api('DELETE', `/planned/${p.id}`))) setSheet(null); }}><p>{p.title} on {dayShort(p.date)} will be removed. Other days are not affected.</p></Confirm>
    </div>
  );
}

function RulesSheet({ onClose }: { onClose: () => void }) {
  const rules = useApi<ScheduleRule[]>('/rules');
  const start = useSettings().weekStart;
  const [edit, setEdit] = useState<ScheduleRule | 'new' | null>(null);
  if (edit) return <PlanForm date={todayISO()} rule={edit === 'new' ? undefined : edit} onClose={() => (edit === 'new' ? onClose() : setEdit(null))} />;
  return (
    <Sheet open onClose={onClose} title="Weekly schedules" footer={<Button variant="primary" icon={Plus} onClick={() => setEdit('new')}>Add</Button>}>
      <div className="stack"><p className="muted">Schedules you made yourself. Your 20-week program is managed on the Program page.</p>
        <div className="list">{rules.data?.map((r) => { const I = ICONS[r.type]; return <button type="button" className="row" key={r.id} onClick={() => setEdit(r)}><span className={cx('dot-icon', r.type === 'workout' ? 'w' : 'c')}><I aria-hidden /></span><span className="row-main"><b>{r.title}</b><small>{weekOrder(start).filter((d) => r.weekdays.includes(d)).map((d) => WEEKDAYS[d]).join(', ')}{r.intervalWeeks > 1 && ` · every ${r.intervalWeeks} weeks`}{r.endDate && ` · until ${dayShort(r.endDate)}`}</small></span><ChevronRight aria-hidden className="chev" /></button>; })}</div>
        {rules.data?.length === 0 && <p>No weekly schedules yet.</p>}</div>
    </Sheet>
  );
}

export function Calendar() {
  useTitle('Calendar');
  const { weekStart } = useSettings();
  const [params, setParams] = useSearchParams();
  const wanted = params.get('date');
  const [sel, setSel] = useState(wanted && isDate(wanted) ? wanted : todayISO());
  const [view, setViewState] = useState<'month' | 'week'>(() => (localStorage.getItem('fit.calendar') === 'week' ? 'week' : 'month'));
  const setView = (v: 'month' | 'week') => { setViewState(v); try { localStorage.setItem('fit.calendar', v); } catch { /* fine */ } };
  const [add, setAdd] = useState(params.get('add') === '1');
  const [rules, setRules] = useState(false);
  useEffect(() => { if (params.size) setParams({}, { replace: true }); }, []);
  const { run, error } = useAction();
  const nav = useNavigate();

  const from = view === 'month' ? startOfWeek(startOfMonth(sel), weekStart) : startOfWeek(sel, weekStart);
  const lastDay = view === 'month' ? addDays(startOfWeek(addDays(addMonths(sel, 1), -1), weekStart), 6) : addDays(from, 6);
  const range = `from=${from}&to=${lastDay}`;
  const planned = useApi<Planned[]>(`/planned?${range}`);
  const hist = useApi<HistoryItem[]>(`/history?${range}`);
  const notes = useApi<DayNote[]>(`/days?${range}`);
  const routines = useApi<Routine[]>('/routines').data;

  const days = useMemo(() => {
    const out: { date: string; plan: Planned[]; done: HistoryItem[]; moved: Planned[]; note?: DayNote }[] = [];
    for (let d = from; d <= lastDay; d = addDays(d, 1)) {
      const plan = (planned.data ?? []).filter((p) => p.date === d);
      const ids = new Set(plan.filter((p) => p.state === 'completed').map((p) => p.id));
      out.push({
        date: d, plan, moved: (planned.data ?? []).filter((p) => p.originalDate === d && p.date !== d),
        done: (hist.data ?? []).filter((h) => h.date === d && !(h.plannedId && ids.has(h.plannedId))), note: notes.data?.find((n) => n.date === d),
      });
    }
    return out;
  }, [from, lastDay, planned.data, hist.data, notes.data]);
  const day = days.find((d) => d.date === sel);
  const step = (n: number) => setSel(view === 'month' ? (addMonths(sel, n).slice(0, 7) === todayISO().slice(0, 7) ? todayISO() : addMonths(sel, n)) : addDays(sel, 7 * n));
  const doneToday = (hist.data ?? []).filter((h) => h.date === sel);

  return (
    <Page title="Calendar" wide actions={<><IconButton icon={CalendarSync} label="Weekly schedules" onClick={() => setRules(true)} /><Button variant="primary" icon={Plus} onClick={() => setAdd(true)}>Add</Button></>}>
      <div className="cal-layout">
        <Card className="cal-card">
          <div className="cal-bar">
            <IconButton icon={ChevronLeft} label={`Previous ${view}`} onClick={() => step(-1)} />
            <h2 aria-live="polite">{view === 'month' ? monthName(sel) : `${dayShort(from)} – ${dayShort(lastDay)}`}</h2>
            <IconButton icon={ChevronRight} label={`Next ${view}`} onClick={() => step(1)} />
            <Button size="sm" onClick={() => setSel(todayISO())}>Today</Button>
            <Segmented label="View" value={view} onChange={setView} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }]} />
          </div>
          <ErrorText>{planned.error?.message ?? ''}</ErrorText>
          <div className={cx('cal', view)}>
            {weekOrder(weekStart).map((d) => <span key={d} className="cal-h">{WEEKDAYS[d]}</span>)}
            {days.map((d) => {
              const marks = [
                ...d.plan.map((p) => ({ k: p.id, text: p.title, state: p.state as string, c: p.type === 'workout' ? 'w' : p.type === 'rest' ? 'r' : 'c' })),
                ...d.done.map((h) => ({ k: h.id, text: h.kind === 'workout' ? h.name : kindName(h.kind), state: 'completed', c: h.kind === 'workout' ? 'w' : 'c' })),
                ...d.moved.map((p) => ({ k: `m${p.id}`, text: `Moved: ${p.title}`, state: 'moved', c: 'r' })),
              ];
              return (
                <button type="button" key={d.date} aria-pressed={d.date === sel} aria-label={`${dayLong(d.date)}. ${marks.map((m) => `${m.text}, ${m.state}`).join('; ') || 'Nothing planned'}`}
                  className={cx('cal-d', d.date === sel && 'sel', d.date === todayISO() && 'today', view === 'month' && d.date.slice(0, 7) !== sel.slice(0, 7) && 'out')} onClick={() => setSel(d.date)}>
                  <span className="num">{view === 'week' && <small>{weekdayShort(d.date)}</small>}{Number(d.date.slice(8))}</span>
                  <span className="marks">{marks.slice(0, 4).map((m) => <i key={m.k} className={cx(m.c, m.state)}>{m.state === 'completed' ? <Check aria-hidden /> : m.state === 'missed' ? <CircleX aria-hidden /> : m.state === 'moved' ? <ArrowRight aria-hidden /> : null}<em>{m.text.replace(/^Sample: |^.* · (?=Workout )/, '')}</em></i>)}</span>
                </button>
              );
            })}
          </div>
          <div className="cal-key"><span><i className="w" />Workout</span><span><i className="c" />Walk or cycle</span><span><i className="r" />Rest</span><span><i className="w completed"><Check aria-hidden /></i>Done</span><span><i className="w missed"><CircleX aria-hidden /></i>Missed</span><span><i className="r moved"><ArrowRight aria-hidden /></i>Moved</span></div>
        </Card>
        <Card className="day-card" title={relDay(sel) === dayShort(sel) ? dayLong(sel) : `${relDay(sel)}, ${dayLong(sel)}`} action={<IconButton icon={Plus} label="Add to this day" onClick={() => setAdd(true)} />}>
          <div className="stack">
            {day?.plan.map((p) => <PlanItem key={p.id + p.date} p={p} />)}
            {day?.moved.map((p) => <p key={p.id} className="moved-note"><ArrowRight aria-hidden />{p.title} was moved to <button type="button" className="linkish" onClick={() => setSel(p.date)}>{dayShort(p.date)}</button></p>)}
            {doneToday.length > 0 && <div><h3>Recorded</h3><div className="list">{doneToday.map((h) => <HistoryRow key={h.id} h={h} showDate={false} />)}</div></div>}
            {day && !day.plan.length && !doneToday.length && !day.moved.length && <p className="muted">Nothing on this day yet.</p>}
            <div className="wrap">{!day?.plan.some((p) => p.type === 'rest') && <Button size="sm" icon={Moon} onClick={() => run(() => api('POST', '/planned', { date: sel, type: 'rest' }))}>Mark as rest day</Button>}
              {sel <= todayISO() && <Button size="sm" icon={NotebookPen} onClick={() => nav(`/log?date=${sel}`)}>Log something</Button>}</div>
            <ErrorText>{error}</ErrorText>
            {notes.data && <DayNoteEditor key={sel + (day?.note ? 1 : 0)} date={sel} note={day?.note} />}
          </div>
        </Card>
      </div>
      {add && <PlanForm date={sel} onClose={() => setAdd(false)} routineId={routines?.find((r) => r.source === 'custom')?.id} />}
      {rules && <RulesSheet onClose={() => setRules(false)} />}
    </Page>
  );
}
