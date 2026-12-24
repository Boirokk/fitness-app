import { useState } from 'react';
import { addDays, todayISO } from '../../../shared/dates.ts';
import type { Planned, PlanType, Routine, ScheduleRule } from '../../../shared/types.ts';
import { api, useAction, useApi } from '../lib/api.ts';
import { WEEKDAYS, relDay, weekOrder } from '../lib/format.ts';
import { useSettings } from '../lib/hooks.ts';
import { toast } from '../lib/toast.ts';
import { Button, Confirm, ErrorText, Field, Input, NumberInput, Segmented, Sheet, Toggle, cx } from '../ui/kit.tsx';

export function RescheduleSheet({ p, onClose }: { p: Planned; onClose: () => void }) {
  const [date, setDate] = useState(p.date < todayISO() ? todayISO() : addDays(p.date, 1));
  const { busy, error, run } = useAction();
  const save = async (d: string) => { if (await run(() => api('PATCH', `/planned/${p.id}`, { date: d }))) { toast(`Moved to ${relDay(d)}`); onClose(); } };
  const base = p.date < todayISO() ? todayISO() : p.date;
  const quick = [...new Set([todayISO(), addDays(todayISO(), 1), addDays(base, 1), addDays(base, 2), addDays(base, 7)])].filter((d) => d !== p.date).sort();
  return (
    <Sheet open onClose={onClose} title="Move to another day" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} disabled={!date} onClick={() => save(date)}>Move</Button></>}>
      <div className="stack"><p><b>{p.title}</b>, currently {relDay(p.date)}</p>
        <div className="chips">{quick.map((d) => <button type="button" key={d} className={cx('chip', d === date && 'on')} onClick={() => setDate(d)}>{relDay(d)}</button>)}</div>
        <Field label="Or pick a date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field><ErrorText>{error}</ErrorText></div>
    </Sheet>
  );
}

const TYPES: { value: PlanType; label: string }[] = [
  { value: 'workout', label: 'Workout' }, { value: 'walk', label: 'Walk' }, { value: 'cycle', label: 'Cycle' }, { value: 'cardio', label: 'Either' }, { value: 'rest', label: 'Rest' },
];

/** Adds or edits one calendar entry, or a weekly repeating schedule. */
export function PlanForm({ date, edit, rule, routineId, onClose }: { date: string; edit?: Planned; rule?: ScheduleRule; routineId?: string; onClose: () => void }) {
  const start = useSettings().weekStart;
  const routines = useApi<Routine[]>('/routines').data ?? [];
  const src = edit ?? rule;
  const [type, setType] = useState<PlanType>(src?.type ?? 'workout');
  const [routine, setRoutine] = useState(src?.routineId ?? routineId ?? '');
  const [on, setOn] = useState(rule?.startDate ?? edit?.date ?? date);
  const [minutes, setMinutes] = useState<number | null>(src ? src.targetMinutes : 30);
  const [notes, setNotes] = useState(src?.notes ?? '');
  const [deload, setDeload] = useState(edit?.deload ?? false);
  const [repeat, setRepeat] = useState(!!rule);
  const [days, setDays] = useState<number[]>(rule?.weekdays ?? [new Date(`${date}T12:00:00`).getDay()]);
  const [every, setEvery] = useState(rule?.intervalWeeks ?? 1);
  const [end, setEnd] = useState(rule?.endDate ?? '');
  const [del, setDel] = useState(false);
  const { busy, error, run, setError } = useAction();
  const save = async () => {
    if (type === 'workout' && !routine) return setError('Choose a routine for this workout.');
    if (!on) return setError('Choose a date.');
    if (repeat && !days.length) return setError('Pick at least one day.');
    const base = { type, routineId: type === 'workout' ? routine : null, targetMinutes: type === 'workout' || type === 'rest' ? null : minutes, notes };
    const ok = await run(() => repeat
      ? api(rule ? 'PUT' : 'POST', `/rules${rule ? `/${rule.id}` : ''}`, { ...base, weekdays: days, startDate: on, endDate: end || null, intervalWeeks: every })
      : edit ? api('PATCH', `/planned/${edit.id}`, { ...base, date: on, deload: type === 'workout' && deload }) : api('POST', '/planned', { ...base, date: on, deload: type === 'workout' && deload }));
    if (ok) { toast(repeat ? 'Weekly schedule saved' : 'Calendar updated'); onClose(); }
  };
  return (
    <Sheet open onClose={onClose} title={rule ? 'Edit weekly schedule' : edit ? 'Edit calendar entry' : 'Add to calendar'}
      footer={<>{rule && <Button variant="danger" onClick={() => setDel(true)}>Delete</Button>}<Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={save}>Save</Button></>}>
      <div className="stack">
        <Segmented label="Type" value={type} onChange={setType} options={TYPES} />
        {type === 'workout' && <Field label="Routine"><select className="input" value={routine} onChange={(e) => setRoutine(e.target.value)}><option value="">Choose a routine</option>
          {(['custom', 'program', 'sample'] as const).map((s) => { const l = routines.filter((r) => r.source === s); return l.length > 0 && <optgroup key={s} label={s === 'custom' ? 'My routines' : s === 'program' ? 'My program' : 'Sample'}>{l.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>; })}</select></Field>}
        {type !== 'workout' && type !== 'rest' && <Field label="Target minutes"><NumberInput value={minutes} onChange={setMinutes} min={1} max={1440} placeholder="No target" /></Field>}
        {!edit && !rule && <Toggle checked={repeat} onChange={setRepeat} label="Repeat every week" />}
        {repeat && <div className="field"><span>Days</span><div className="days">{weekOrder(start).map((d) => <button type="button" key={d} aria-pressed={days.includes(d)} onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>{WEEKDAYS[d]}</button>)}</div></div>}
        <div className="grid2"><Field label={repeat ? 'Starts' : 'Date'}><Input type="date" value={on} onChange={(e) => setOn(e.target.value)} /></Field>
          {repeat && <Field label="Ends (optional)"><Input type="date" min={on} value={end} onChange={(e) => setEnd(e.target.value)} /></Field>}</div>
        {repeat && <Field label="How often"><select className="input" value={every} onChange={(e) => setEvery(Number(e.target.value))}><option value={1}>Every week</option><option value={2}>Every 2 weeks</option><option value={3}>Every 3 weeks</option><option value={4}>Every 4 weeks</option></select></Field>}
        {!repeat && type === 'workout' && <Toggle checked={deload} onChange={setDeload} label="Easy session (deload)" hint="Suggests about 60% weight and 2 sets" />}
        <Field label="Notes (optional)"><textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        {rule && <p className="muted">Changes apply from today. Finished and moved days stay as they are.</p>}
        <ErrorText>{error}</ErrorText>
      </div>
      {rule && <Confirm open={del} onClose={() => setDel(false)} title="Delete this weekly schedule?" confirm="Delete schedule" busy={busy} error={error} onConfirm={async () => { if (await run(() => api('DELETE', `/rules/${rule.id}`))) onClose(); }}><p>Its upcoming days leave your calendar. Workouts you have done stay in your history.</p></Confirm>}
    </Sheet>
  );
}
