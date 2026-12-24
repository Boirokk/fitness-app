import { useEffect, useRef, useState } from 'react';
import { Bike, Footprints, NotebookPen, Pause, Play, Square, Trash2 } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { todayISO, toISO } from '../../../shared/dates.ts';
import { activeMs, type Activity, type HistoryItem, type Planned } from '../../../shared/types.ts';
import { api, useAction, useApi } from '../lib/api.ts';
import { clock, dayLong, mins, timeOf } from '../lib/format.ts';
import { useNow, useTitle } from '../lib/hooks.ts';
import { discard, editActivity, finishActivity, newId, pause, resume, startActivity, useLive } from '../lib/live.ts';
import { toast } from '../lib/toast.ts';
import { Badge, Button, Card, Confirm, Effort, Empty, ErrorText, Field, Input, LinkButton, Load, NumberInput, Page, Segmented, Sheet, cx, useBack } from '../ui/kit.tsx';
import { HistoryRow, kindName } from '../ui/shared.tsx';

function begin(type: 'walk' | 'cycle', plannedId: string | null) {
  startActivity({
    id: newId(), type, plannedId, status: 'active', date: todayISO(), startedAt: Date.now(), endedAt: null, pausedAt: null, pausedMs: 0,
    manual: false, notes: '', effort: null, isSample: false, rev: 0,
  });
}

function FinishForm({ a, onClose }: { a: Activity; onClose: () => void }) {
  const total = activeMs(a) / 60_000;
  const [minutes, setMinutes] = useState<number | null>(Math.max(1, Math.round(total)));
  const [edited, setEdited] = useState(false);
  const [effort, setEffort] = useState<number | null>(a.effort);
  const [notes, setNotes] = useState(a.notes);
  const save = () => {
    finishActivity((d) => {
      // If you forgot to stop the timer, the corrected minutes set the end time.
      if (edited && minutes) d.endedAt = d.startedAt + d.pausedMs + minutes * 60_000;
      d.effort = effort; d.notes = notes;
    });
    toast(`${kindName(a.type)} saved`);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={`Finish ${a.type === 'walk' ? 'walk' : 'ride'}`} footer={<><Button onClick={onClose}>Keep going</Button><Button variant="primary" onClick={save} disabled={!minutes}>Save</Button></>}>
      <div className="stack"><p className="big-num">{clock(activeMs(a))}<small>active time</small></p>
        <Field label="Minutes to record" hint="Change this if you forgot to stop the timer."><NumberInput value={minutes} onChange={(v) => { setMinutes(v); setEdited(true); }} min={1} max={1440} /></Field>
        <Effort value={effort} onChange={setEffort} />
        <Field label="Notes (optional)"><textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></div>
    </Sheet>
  );
}

export function ActivityPage() {
  useTitle('Walk & cycle');
  const live = useLive();
  const a = live.activity;
  const [params, setParams] = useSearchParams();
  const now = useNow(a?.status === 'active');
  const [finish, setFinish] = useState(false);
  const [drop, setDrop] = useState(false);
  const [plan, setPlan] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const hist = useApi<HistoryItem[]>('/history?kind=activity&limit=30');
  const ready = params.get('start');
  const handled = useRef(false);
  useEffect(() => {
    if (!ready || handled.current) return;
    handled.current = true;
    setPlan(params.get('plan'));
    if (!live.activity && (ready === 'walk' || ready === 'cycle')) begin(ready, params.get('plan'));
    setParams({}, { replace: true });
  }, [ready]);
  const planned = useApi<Planned[]>(a?.plannedId || plan ? `/planned?from=${a?.date ?? todayISO()}&to=${a?.date ?? todayISO()}` : null).data?.find((p) => p.id === (a?.plannedId ?? plan));
  const ms = a ? activeMs(a, now) : 0;
  const left = planned?.targetMinutes ? planned.targetMinutes * 60_000 - ms : null;

  return (
    <Page title="Walk & cycle" actions={<LinkButton to="/log?type=walk" icon={NotebookPen}>Log past</LinkButton>}>
      {a ? (
        <section className={cx('timer', a.status)}>
          <p className="timer-kind">{a.type === 'walk' ? <Footprints aria-hidden /> : <Bike aria-hidden />}{kindName(a.type)}{a.status === 'paused' && <Badge tone="warn">Paused</Badge>}</p>
          <p className="timer-num" role="timer" aria-label="Active time">{clock(ms)}</p>
          <p className="muted">Started {timeOf(a.startedAt)}{left != null && (left > 0 ? ` · ${mins(Math.ceil(left / 60_000))} to go` : ` · ${planned!.targetMinutes} min target reached`)}</p>
          {planned?.notes && <p className="timer-note">{planned.notes}</p>}
          <div className="timer-btns">
            {a.status === 'active'
              ? <Button size="lg" icon={Pause} onClick={() => editActivity((d) => pause(d))}>Pause</Button>
              : <Button size="lg" icon={Play} onClick={() => editActivity((d) => resume(d))}>Resume</Button>}
            <Button size="lg" variant="primary" icon={Square} onClick={() => setFinish(true)}>Finish</Button>
          </div>
          <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setDrop(true)}>Discard</Button>
          <p className="fine">You can lock your phone or leave this page. Time is worked out from when you started, so it stays right.</p>
        </section>
      ) : (
        <div className="start-pair">
          <button type="button" onClick={() => begin('walk', null)}><Footprints aria-hidden /><b>Start walk</b></button>
          <button type="button" onClick={() => begin('cycle', null)}><Bike aria-hidden /><b>Start ride</b></button>
        </div>
      )}
      <Card title="Activity history">
        <Load q={hist}>{(h) => (h.length ? <div className="list">{h.map((x) => <HistoryRow key={x.id} h={x} />)}</div> : <Empty icon={Footprints} title="No walks or rides yet"><p>Start the timer, or log one you already did.</p></Empty>)}</Load>
      </Card>
      {finish && a && <FinishForm a={a} onClose={() => setFinish(false)} />}
      <Confirm open={drop} onClose={() => setDrop(false)} title="Discard this activity?" confirm="Discard" busy={busy} error={error} onConfirm={async () => { await run(async () => { await discard('activities'); setDrop(false); }); }}><p>The {clock(ms)} you have timed will not be saved.</p></Confirm>
    </Page>
  );
}

const localTime = (ms: number) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export function ActivityForm({ existing, type: t0, date: d0, plannedId, onSaved }: { existing?: Activity; type?: 'walk' | 'cycle'; date?: string; plannedId?: string | null; onSaved: () => void }) {
  const [type, setType] = useState(existing?.type ?? t0 ?? 'walk');
  const [date, setDate] = useState(existing?.date ?? d0 ?? todayISO());
  const [time, setTime] = useState(localTime(existing?.startedAt ?? Date.now() - 1_800_000));
  const [minutes, setMinutes] = useState<number | null>(existing ? Math.max(1, Math.round(activeMs(existing) / 60_000)) : 30);
  const [effort, setEffort] = useState<number | null>(existing?.effort ?? null);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const { busy, error, run, setError } = useAction();
  const save = async () => {
    const startedAt = new Date(`${date}T${time || '12:00'}:00`).getTime();
    if (!Number.isFinite(startedAt)) return setError('Enter a valid date and time.');
    if (!minutes) return setError('Enter how many minutes you were active.');
    if (date > todayISO()) return setError('That date is in the future. Add it to the calendar instead.');
    const same = existing && Math.round(activeMs(existing) / 60_000) === minutes;
    const body: Activity = {
      id: existing?.id ?? newId(), plannedId: existing ? (date === existing.date ? existing.plannedId : null) : plannedId ?? null, type, status: 'completed', date, startedAt,
      endedAt: startedAt + (same ? activeMs(existing) : minutes * 60_000), pausedAt: null, pausedMs: 0, manual: existing?.manual ?? true, notes, effort,
      isSample: false, rev: existing?.rev ?? 0,
    };
    if (await run(() => api('PUT', `/activities/${body.id}`, body))) { toast(`${kindName(type)} saved`); onSaved(); }
  };
  return (
    <div className="stack">
      <Segmented label="Activity" value={type} onChange={setType} options={[{ value: 'walk', label: 'Walk' }, { value: 'cycle', label: 'Bike ride' }]} />
      <div className="grid2"><Field label="Date"><Input type="date" max={toISO(new Date())} value={date} onChange={(e) => setDate(e.target.value)} /></Field><Field label="Start time"><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field></div>
      <Field label="Active minutes"><NumberInput value={minutes} onChange={setMinutes} min={1} max={1440} /></Field>
      <Effort value={effort} onChange={setEffort} />
      <Field label="Notes (optional)"><textarea className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <ErrorText>{error}</ErrorText><Button variant="primary" size="lg" block busy={busy} onClick={save}>Save</Button>
    </div>
  );
}

export function ActivityDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const goBack = useBack('/activity');
  const q = useApi<Activity>(`/activities/${id}`);
  const [del, setDel] = useState(false);
  const { busy, error, run } = useAction();
  useTitle('Activity');
  return (
    <Page title={q.data ? kindName(q.data.type) : 'Activity'} sub={q.data && dayLong(q.data.date)} back="/activity" actions={<Button variant="ghost" icon={Trash2} onClick={() => setDel(true)}>Delete</Button>}>
      <Load q={q}>{(a) => <Card>{a.isSample && <Badge tone="sample">Sample data</Badge>}<ActivityForm key={a.rev} existing={a} onSaved={goBack} /></Card>}</Load>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this activity?" confirm="Delete" busy={busy} error={error} onConfirm={() => run(async () => { await api('DELETE', `/activities/${id}`); nav('/activity', { replace: true }); })}><p>This cannot be undone, except by restoring a backup.</p></Confirm>
    </Page>
  );
}
