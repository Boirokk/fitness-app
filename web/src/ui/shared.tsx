import { useMemo, useState } from 'react';
import { Bike, ChevronRight, Dumbbell, Footprints, HeartPulse, Moon, Search, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import type { Exercise, HistoryItem, PlanType, Session } from '../../../shared/types.ts';
import { todayISO } from '../../../shared/dates.ts';
import { Figure } from '../figure/Figure.tsx';
import { api, useApi } from '../lib/api.ts';
import { mins, plural, relDay, volume } from '../lib/format.ts';
import { useSettings } from '../lib/hooks.ts';
import { newId, startSession } from '../lib/live.ts';
import { Badge, Load, Sheet, cx } from './kit.tsx';

export const ICONS: Record<PlanType, LucideIcon> = { workout: Dumbbell, walk: Footprints, cycle: Bike, cardio: HeartPulse, rest: Moon };
export const kindName = (k: HistoryItem['kind']) => (k === 'walk' ? 'Walk' : k === 'cycle' ? 'Bike ride' : 'Workout');

export function ExerciseImage({ pose, image, name, className }: { pose?: string | null; image?: string | null; name: string; className?: string }) {
  if (image) return <img src={`/uploads/${image}`} alt="" loading="lazy" className={cx('ex-img', className)} />;
  if (pose) return <span className={cx('ex-img', className)}><Figure pose={pose} /></span>;
  return <span className={cx('ex-img blank', className)} aria-hidden>{name.slice(0, 1).toUpperCase()}</span>;
}

export function HistoryRow({ h, showDate = true }: { h: HistoryItem; showDate?: boolean }) {
  const u = useSettings().units;
  const Icon = ICONS[h.kind];
  return (
    <Link className="row" to={h.kind === 'workout' ? `/history/${h.id}` : `/activity/${h.id}`}>
      <span className={cx('dot-icon', h.kind === 'workout' ? 'w' : 'c')}><Icon aria-hidden /></span>
      <span className="row-main"><b>{h.kind === 'workout' ? h.name : kindName(h.kind)}{h.isSample && <Badge tone="sample">Sample</Badge>}</b>
        <small>{[showDate && relDay(h.date), mins(h.minutes), h.kind === 'workout' && plural(h.sets, 'set'), h.kind === 'workout' && h.volumeKg > 0 && volume(h.volumeKg, u)].filter(Boolean).join(' · ')}</small></span>
      <ChevronRight aria-hidden className="chev" />
    </Link>
  );
}

export async function beginWorkout(routineId: string, plannedId?: string | null) {
  const built = await api<Session>('GET', `/routines/${routineId}/build${plannedId ? `?plannedId=${plannedId}` : ''}`);
  await startSession({ ...built, date: todayISO(), startedAt: Date.now() });
}
export async function beginEmptyWorkout() {
  await startSession({
    id: newId(), plannedId: null, routineId: null, name: 'Quick workout', status: 'active', date: todayISO(), startedAt: Date.now(), endedAt: null,
    pausedAt: null, pausedMs: 0, deload: false, notes: '', effort: null, warmup: [], cooldown: [], ui: { index: 0 }, isSample: false, rev: 0, exercises: [],
  });
}

export const CATEGORIES = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Full body', 'Mobility', 'Stretching'];
export const EQUIPMENT = ['Bodyweight', 'Dumbbell', 'Barbell', 'Resistance band', 'Machine'];

export function useExerciseFilter(all: Exercise[]) {
  const [text, setText] = useState('');
  const [cat, setCat] = useState('');
  const [eq, setEq] = useState('');
  const found = useMemo(() => {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((e) => (!cat || (cat === 'custom' ? e.isCustom : e.category === cat)) && (!eq || e.equipment === eq)
      && words.every((w) => `${e.name} ${e.category} ${e.equipment} ${e.primary.join(' ')} ${e.secondary.join(' ')}`.toLowerCase().includes(w)));
  }, [all, text, cat, eq]);
  const ui = (
    <div className="filters">
      <div className="search"><Search aria-hidden /><input type="search" placeholder="Search name or muscle" aria-label="Search exercises" value={text} onChange={(e) => setText(e.target.value)} /></div>
      <div className="filter-pair">
        <select className="input" aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}<option value="custom">My exercises</option></select>
        <select className="input" aria-label="Equipment" value={eq} onChange={(e) => setEq(e.target.value)}><option value="">Any equipment</option>{EQUIPMENT.map((c) => <option key={c}>{c}</option>)}</select>
      </div>
    </div>
  );
  return { found, ui };
}

function PickerBody({ onPick }: { onPick: (e: Exercise) => void }) {
  const q = useApi<Exercise[]>('/exercises');
  const { found, ui } = useExerciseFilter(q.data ?? []);
  return <>{ui}<Load q={q}>{() => <div className="list">{found.map((e) => (
    <button type="button" className="row" key={e.id} onClick={() => onPick(e)}><ExerciseImage pose={e.pose} image={e.image} name={e.name} /><span className="row-main"><b>{e.name}</b><small>{e.category} · {e.equipment}</small></span></button>
  ))}{!found.length && <p className="muted pad">No exercises match. Try fewer filters.</p>}</div>}</Load></>;
}
export function ExercisePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (e: Exercise) => void }) {
  return <Sheet open={open} onClose={onClose} title="Choose an exercise" size="lg"><PickerBody onPick={onPick} /></Sheet>;
}
