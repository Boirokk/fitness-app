import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, CircleHelp, Dumbbell, Flag, List, Pause, Play, Plus, SkipForward, Timer, Trash2, Undo2 } from 'lucide-react';
import { useNavigate } from 'react-router';
import { activeMs, type Exercise, type Session, type SessionExercise, type SessionSet } from '../../../shared/types.ts';
import { AnimatedFigure } from '../figure/Figure.tsx';
import { api, useAction, useApi } from '../lib/api.ts';
import { clock, dayShort, fromKg, plural, setText, setsText, targetText, toKg } from '../lib/format.ts';
import { chime, unlockSound, useNow, useSettings, useTitle, useWakeLock } from '../lib/hooks.ts';
import { discard, editSession, finishSession, newId, pause, resume, useLive } from '../lib/live.ts';
import { Badge, Button, CheckRow, Confirm, Effort, Empty, Field, IconButton, LinkButton, Sheet, Stepper, cx } from '../ui/kit.tsx';
import { ExerciseImage, ExercisePicker } from '../ui/shared.tsx';
import { ExerciseInfo } from './Exercises.tsx';
import type { Hint } from '../../../shared/types.ts';

const working = (e: SessionExercise) => e.sets.filter((s) => !s.warmup);
const complete = (e: SessionExercise) => working(e).length > 0 && working(e).every((s) => s.done);

function RestBar({ s, now }: { s: Session; now: number }) {
  const { restSound } = useSettings();
  const ends = s.ui.restEndsAt;
  const rang = useRef<number | null>(null);
  const left = ends ? ends - now : 0;
  useEffect(() => {
    if (!ends || left > 0 || rang.current === ends) return;
    rang.current = ends;
    // Stay quiet when the page was closed or asleep and the rest ended long ago.
    if (left > -5000 && restSound) chime();
    editSession((d) => { d.ui.restEndsAt = null; });
  }, [ends, left <= 0, restSound]);
  if (!ends || left <= 0) return null;
  const add = (n: number) => editSession((d) => { d.ui.restEndsAt = Math.max(Date.now(), (d.ui.restEndsAt ?? Date.now()) + n * 1000); d.ui.restTotal = Math.max(1, (d.ui.restTotal ?? 60) + n); });
  return (
    <div className="rest" role="timer" aria-label="Rest timer">
      <i style={{ width: `${Math.min(100, (left / ((s.ui.restTotal ?? 60) * 1000)) * 100)}%` }} />
      <div><span>Rest</span><b>{clock(left + 999)}</b></div>
      <button type="button" onClick={() => add(-15)} aria-label="15 seconds less">−15</button><button type="button" onClick={() => add(15)} aria-label="15 seconds more">+15</button>
      <button type="button" className="skip" onClick={() => editSession((d) => { d.ui.restEndsAt = null; })}><SkipForward aria-hidden />Skip</button>
    </div>
  );
}

/** Counts a held position up from a stored start time. */
function HoldTimer({ target, onDone }: { target: number; onDone: (sec: number) => void }) {
  const [from, setFrom] = useState<number | null>(null);
  const now = useNow(from != null, 200);
  const rang = useRef(false);
  const sec = from ? Math.max(0, Math.floor((now - from) / 1000)) : 0;
  useEffect(() => { if (from && sec >= target && !rang.current) { rang.current = true; chime(); } }, [sec, from, target]);
  return from == null
    ? <Button size="lg" icon={Timer} block onClick={() => { unlockSound(); rang.current = false; setFrom(Date.now()); }}>Start hold timer</Button>
    : <Button size="lg" className={cx('hold', sec >= target && 'hit')} block onClick={() => { setFrom(null); onDone(sec); }}><b>{clock(sec * 1000)}</b> of {target} s · Stop</Button>;
}

function ExerciseStage({ s, i }: { s: Session; i: number }) {
  const { units, stepKg } = useSettings();
  const e = s.exercises[i]!;
  const [help, setHelp] = useState(false);
  const [play, setPlay] = useState(false);
  const [drop, setDrop] = useState(false);
  const next = e.sets.findIndex((x) => !x.done);
  const [picked, setPicked] = useState<string | null>(null);
  const cur = e.sets.find((x) => x.id === picked) ?? e.sets[next];
  const edit = (fn: (ex: SessionExercise, d: Session) => void) => editSession((d) => { const x = d.exercises.find((y) => y.id === e.id); if (x) fn(x, d); });
  const setVal = (id: string, p: Partial<SessionSet>) => edit((x) => {
    const at = x.sets.findIndex((y) => y.id === id);
    Object.assign(x.sets[at]!, p);
    // A new weight carries on to the sets that are still to come.
    if ('weightKg' in p && !x.sets[at]!.warmup && !x.sets[at]!.done) for (const y of x.sets.slice(at + 1)) if (!y.done && !y.warmup) y.weightKg = p.weightKg!;
  });
  const isLastExercise = s.exercises.every((x, j) => j === i || complete(x));
  const finishSet = (seconds?: number) => {
    unlockSound();
    setPicked(null);
    edit((x, d) => {
      const t = x.sets.find((y) => y.id === cur!.id)!;
      t.done = true; t.doneAt = Date.now();
      if (seconds != null) t.seconds = seconds;
      const more = x.sets.some((y) => !y.done);
      const rest = t.warmup ? Math.min(60, x.target.restSec) : x.target.restSec;
      if (rest > 0 && (more || !isLastExercise)) { d.ui.restEndsAt = Date.now() + rest * 1000; d.ui.restTotal = rest; }
      if (d.status === 'paused') resume(d);
    });
  };
  const step = units === 'lb' ? Math.max(0.5, Math.round(fromKg(stepKg, 'lb') * 2) / 2) : fromKg(stepKg, 'kg');
  const number = cur && (cur.warmup ? e.sets.filter((x) => x.warmup).indexOf(cur) + 1 : working(e).indexOf(cur) + 1);
  return (
    <div className="stage">
      <div className="stage-top">
        <button type="button" className="stage-fig" aria-label={play ? 'Pause demonstration' : 'Play demonstration'} onClick={() => setPlay(!play)}>
          {e.image || !e.pose ? <ExerciseImage image={e.image} name={e.name} /> : <><AnimatedFigure pose={e.pose} playing={play} /><span>{play ? <Pause aria-hidden /> : <Play aria-hidden />}</span></>}
        </button>
        <div className="stage-title">
          <h2>{e.name}</h2>
          <p><b>{targetText(e.target, e.measure, e.perSide)}</b>{e.isMain && <Badge tone="accent">Main lift</Badge>}{s.deload && <Badge>Easy week</Badge>}</p>
          {e.exerciseId && <button type="button" className="linkish" onClick={() => setHelp(true)}><CircleHelp aria-hidden />How to do it</button>}
        </div>
      </div>
      {e.hint && (e.hint.lastSets.length > 0 || e.hint.reason) && (
        <div className="last">{e.hint.lastSets.length > 0 && <p><span>Last time, {dayShort(e.hint.lastDate!)}</span><b>{setsText(e.hint.lastSets, e.measure, units)}</b></p>}{e.hint.reason && e.measure === 'weight' && <p><span>Suggestion</span>{e.hint.reason}</p>}</div>
      )}
      {cur ? (
        <div className={cx('set-now', cur.warmup && 'warm')}>
          <h3>{cur.warmup ? `Warm-up set ${number}` : `Set ${number} of ${working(e).length}`}{cur.done && ' (done, editing)'}</h3>
          <div className="set-inputs">
            {(e.measure === 'weight' || (e.measure === 'reps' && cur.weightKg != null)) && <Stepper label="Weight" unit={units} value={cur.weightKg == null ? null : fromKg(cur.weightKg, units)} step={step} decimals={2} max={2000} onChange={(v) => setVal(cur.id, { weightKg: v == null ? null : toKg(v, units) })} />}
            {e.measure === 'time'
              ? <Stepper label="Seconds" value={cur.seconds} step={5} max={86400} onChange={(v) => setVal(cur.id, { seconds: v })} />
              : <Stepper label={e.perSide ? 'Reps per side' : 'Reps'} value={cur.reps} max={2000} onChange={(v) => setVal(cur.id, { reps: v })} />}
          </div>
          {cur.done
            ? <div className="wrap"><Button size="lg" variant="primary" icon={Check} onClick={() => setPicked(null)}>Done editing</Button><Button size="lg" icon={Undo2} onClick={() => { setVal(cur.id, { done: false, doneAt: null }); setPicked(null); }}>Mark not done</Button></div>
            : <>{e.measure === 'time' && <HoldTimer key={cur.id} target={e.target.secondsMax ?? cur.seconds ?? 30} onDone={(sec) => finishSet(sec)} />}
              <Button variant="primary" size="lg" block className="complete" icon={Check} onClick={() => finishSet()}>{cur.warmup ? 'Complete warm-up set' : `Complete set ${number}`}</Button></>}
        </div>
      ) : (
        <div className="set-done"><Check aria-hidden /><b>{e.sets.length ? 'All sets done' : 'No sets yet'}</b>
          {!e.sets.length ? null : isLastExercise ? <p>That was the last one. Finish when you are ready.</p> : <Button variant="primary" size="lg" block icon={ChevronRight} onClick={() => editSession((d) => { const n = d.exercises.findIndex((x, j) => j > i && !complete(x)); d.ui.index = n >= 0 ? n : d.exercises.findIndex((x) => !complete(x)); })}>Next exercise</Button>}</div>
      )}
      <ol className="sets">{e.sets.map((x) => {
        const n = x.warmup ? 'W' : working(e).indexOf(x) + 1;
        return <li key={x.id}><button type="button" className={cx(x.done && 'done', x.id === cur?.id && 'cur')} aria-current={x.id === cur?.id || undefined} onClick={() => setPicked(x.id)}><span>{n}</span><b>{setText(x, e.measure, units)}</b>{x.done ? <Check aria-label="Done" /> : <i />}</button></li>;
      })}</ol>
      <div className="wrap">
        <Button size="sm" icon={Plus} onClick={() => edit((x) => { const l = x.sets.at(-1); x.sets.push({ id: newId(), warmup: false, weightKg: l?.weightKg ?? null, reps: x.measure === 'time' ? null : l?.reps ?? 10, seconds: x.measure === 'time' ? l?.seconds ?? 30 : null, done: false, doneAt: null }); })}>Add set</Button>
        {next >= 0 && e.sets.length > 1 && <Button size="sm" onClick={() => edit((x) => { x.sets.splice(x.sets.findLastIndex((y) => !y.done), 1); })}>Remove set</Button>}
        <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDrop(true)}>Remove exercise</Button>
      </div>
      <Field label="Exercise note"><input className="input" value={e.notes} maxLength={1000} placeholder="Grip, seat height, how it felt" onChange={(ev) => edit((x) => { x.notes = ev.target.value; })} /></Field>
      {help && <Sheet open onClose={() => setHelp(false)} title={e.name} size="lg"><HelpBody id={e.exerciseId!} /></Sheet>}
      <Confirm open={drop} onClose={() => setDrop(false)} title="Remove this exercise?" confirm="Remove" onConfirm={() => { setDrop(false); editSession((d) => { d.exercises.splice(i, 1); d.ui.index = Math.max(0, Math.min(i, d.exercises.length - 1)); }); }}><p>{e.name} is removed from this workout only. Your routine does not change.</p></Confirm>
    </div>
  );
}
function HelpBody({ id }: { id: string }) {
  const q = useApi<Exercise>(`/exercises/${id}`);
  return q.data ? <ExerciseInfo e={q.data} /> : <p className="muted">{q.error?.message ?? 'Loading'}</p>;
}

const checklist = (s: Session, key: 'warmup' | 'cooldown') => s[key].map((c, i) => <CheckRow key={i} checked={c.done} onChange={(v) => editSession((d) => { d[key][i]!.done = v; })}>{c.text}</CheckRow>);

function FinishSheet({ s, onClose }: { s: Session; onClose: () => void }) {
  const nav = useNavigate();
  const { units } = useSettings();
  const [notes, setNotes] = useState(s.notes);
  const [effort, setEffort] = useState<number | null>(s.effort);
  const sets = s.exercises.flatMap(working);
  const done = sets.filter((x) => x.done);
  const vol = s.exercises.reduce((n, e) => n + working(e).filter((x) => x.done).reduce((m, x) => m + (x.weightKg ?? 0) * (x.reps ?? 0) * (e.perSide ? 2 : 1), 0), 0);
  const save = () => { const id = finishSession((d) => { d.notes = notes; d.effort = effort; }); nav(`/history/${id}?new=1`, { replace: true }); };
  return (
    <Sheet open onClose={onClose} title="Finish workout" footer={<><Button onClick={onClose}>Keep going</Button><Button variant="primary" onClick={save} disabled={!done.length}>Finish and save</Button></>}>
      <div className="stack">
        <div className="facts"><div><b>{clock(activeMs(s))}</b><span>active time</span></div><div><b>{done.length}/{sets.length}</b><span>sets done</span></div>{vol > 0 && <div><b>{Math.round(fromKg(vol, units)).toLocaleString()}</b><span>{units} lifted</span></div>}</div>
        {!done.length && <p className="notice warn">Complete at least one set to save this workout, or discard it.</p>}
        {done.length > 0 && done.length < sets.length && <p className="muted">{plural(sets.length - done.length, 'set')} not done. Only finished sets count toward your history.</p>}
        {s.cooldown.length > 0 && <div><h3>Cool-down</h3>{checklist(s, 'cooldown')}</div>}
        <Effort value={effort} onChange={setEffort} />
        <Field label="Notes (optional)"><textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}

export function WorkoutPage() {
  useTitle('Workout');
  const live = useLive();
  const s = live.session;
  const now = useNow(!!s && (s.status === 'active' || !!s.ui.restEndsAt), 500);
  useWakeLock(s?.status === 'active');
  const nav = useNavigate();
  const [sheet, setSheet] = useState<'finish' | 'list' | 'add' | 'discard' | null>(null);
  const [warm, setWarm] = useState(true);
  const { busy, error, run } = useAction();
  const picking = useAction();
  if (!s) return <div className="page"><Empty icon={Dumbbell} title="No workout in progress"><LinkButton variant="primary" to="/routines">Choose a routine</LinkButton></Empty></div>;
  const i = Math.min(s.ui.index ?? 0, Math.max(0, s.exercises.length - 1));
  const goTo = (n: number) => editSession((d) => { d.ui.index = n; });
  const total = s.exercises.flatMap(working).length, done = s.exercises.flatMap(working).filter((x) => x.done).length;
  const warmLeft = s.warmup.filter((w) => !w.done).length;
  const add = (e: Exercise) => picking.run(async () => {
    const hint = await api<Hint>('GET', `/exercises/${e.id}/hint`).catch(() => null);
    editSession((d) => {
      const time = e.measure === 'time';
      d.exercises.push({
        id: newId(), exerciseId: e.id, name: e.name, measure: e.measure, perSide: e.perSide, isMain: false, notes: '', pose: e.pose, image: e.image, hint,
        target: { sets: 3, repsMin: time ? null : 8, repsMax: time ? null : 12, secondsMin: time ? 30 : null, secondsMax: time ? 45 : null, restSec: 90 },
        sets: [0, 1, 2].map(() => ({ id: newId(), warmup: false, weightKg: e.measure === 'weight' ? hint?.suggestedKg ?? null : null, reps: time ? null : 10, seconds: time ? 30 : null, done: false, doneAt: null })),
      });
      d.ui.index = d.exercises.length - 1;
    });
    setSheet(null);
  });
  return (
    <div className="workout">
      <header className="wk-head">
        <IconButton icon={ChevronLeft} label="Leave workout running and go home" onClick={() => nav('/')} />
        <div><h1>{s.name}</h1><p><b role="timer" aria-label="Workout time">{clock(activeMs(s, now))}</b> · {done}/{total} sets{s.status === 'paused' && <Badge tone="warn">Paused</Badge>}</p></div>
        <IconButton icon={s.status === 'paused' ? Play : Pause} label={s.status === 'paused' ? 'Resume workout' : 'Pause workout'} onClick={() => editSession((d) => { if (d.status === 'paused') resume(d); else { pause(d); d.ui.restEndsAt = null; } })} />
        <Button variant="primary" icon={Flag} onClick={() => setSheet('finish')}>Finish</Button>
        <i className="bar" aria-hidden><i style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></i>
      </header>
      <div className="wk-body">
        {s.status === 'paused' && <button type="button" className="paused" onClick={() => editSession((d) => resume(d))}><Play aria-hidden />Paused. Tap to resume.</button>}
        {warm && done === 0 && s.warmup.length > 0 && warmLeft > 0 && i === 0 && (
          <section className="card warmup"><div className="card-head"><h2>Warm up first</h2><Button size="sm" variant="ghost" onClick={() => setWarm(false)}>Skip</Button></div>{checklist(s, 'warmup')}</section>
        )}
        {s.exercises.length ? <ExerciseStage key={s.exercises[i]!.id} s={s} i={i} /> : <Empty icon={Dumbbell} title="Add your first exercise"><Button variant="primary" size="lg" icon={Plus} onClick={() => setSheet('add')}>Add exercise</Button></Empty>}
        <Button variant="ghost" size="sm" icon={Trash2} className="discard" onClick={() => setSheet('discard')}>Discard workout</Button>
      </div>
      <div className="wk-foot">
        <RestBar s={s} now={now} />
        {s.exercises.length > 0 && <nav aria-label="Exercises">
          <IconButton icon={ChevronLeft} label="Previous exercise" disabled={i === 0} onClick={() => goTo(i - 1)} />
          <button type="button" className="wk-list" onClick={() => setSheet('list')}><List aria-hidden /><span>{i + 1} of {s.exercises.length}</span><span className="pips" aria-hidden>{s.exercises.map((e, j) => <i key={e.id} className={cx(complete(e) && 'done', j === i && 'cur')} />)}</span></button>
          <IconButton icon={ChevronRight} label="Next exercise" disabled={i >= s.exercises.length - 1} onClick={() => goTo(i + 1)} />
        </nav>}
      </div>
      {sheet === 'finish' && <FinishSheet s={s} onClose={() => setSheet(null)} />}
      <Sheet open={sheet === 'list'} onClose={() => setSheet(null)} title="All exercises" footer={<Button icon={Plus} onClick={() => setSheet('add')}>Add exercise</Button>}>
        <div className="list">{s.exercises.map((e, j) => <button type="button" key={e.id} className={cx('row', j === i && 'on')} onClick={() => { goTo(j); setSheet(null); }}><ExerciseImage pose={e.pose} image={e.image} name={e.name} /><span className="row-main"><b>{e.name}</b><small>{targetText(e.target, e.measure, e.perSide)} · {working(e).filter((x) => x.done).length}/{working(e).length} done</small></span>{complete(e) && <Check aria-label="Done" className="ok" />}</button>)}</div>
      </Sheet>
      <ExercisePicker open={sheet === 'add'} onClose={() => setSheet(null)} onPick={(e) => void add(e)} />
      <Confirm open={sheet === 'discard'} onClose={() => setSheet(null)} title="Discard this workout?" confirm="Discard" busy={busy} error={error} onConfirm={() => run(async () => { await discard('sessions'); nav('/', { replace: true }); })}><p>{done ? `The ${plural(done, 'set')} you finished will not be saved.` : 'Nothing will be saved.'}</p></Confirm>
    </div>
  );
}
