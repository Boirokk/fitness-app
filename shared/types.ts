export type Measure = 'weight' | 'reps' | 'time';
export type PlanType = 'workout' | 'walk' | 'cycle' | 'cardio' | 'rest';
export type LiveStatus = 'active' | 'paused' | 'completed';

export interface Exercise {
  id: string;
  slug: string | null;
  name: string;
  category: string;
  equipment: string;
  measure: Measure;
  perSide: boolean;
  primary: string[];
  secondary: string[];
  steps: string[];
  tips: string[];
  mistakes: string[];
  easier: string | null;
  harder: string | null;
  pose: string | null;
  image: string | null;
  isCustom: boolean;
}

export interface RoutineExercise {
  id: string;
  exerciseId: string;
  name: string;
  measure: Measure;
  pose: string | null;
  image: string | null;
  primary: string[];
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  secondsMin: number | null;
  secondsMax: number | null;
  weightKg: number | null;
  restSec: number;
  perSide: boolean;
  isMain: boolean;
  warmupSets: boolean;
  notes: string;
}

export interface Routine {
  id: string;
  slug: string | null;
  name: string;
  description: string;
  source: 'program' | 'custom' | 'sample';
  phase: number | null;
  warmup: string[];
  cooldown: string[];
  exercises: RoutineExercise[];
}

export interface Target {
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  secondsMin: number | null;
  secondsMax: number | null;
  restSec: number;
}

/** Reference numbers shown next to an exercise while training. */
export interface Hint {
  lastDate: string | null;
  lastSets: { weightKg: number | null; reps: number | null; seconds: number | null }[];
  suggestedKg: number | null;
  reason: string;
}

export interface SessionSet {
  id: string;
  warmup: boolean;
  weightKg: number | null;
  reps: number | null;
  seconds: number | null;
  done: boolean;
  doneAt: number | null;
}

export interface SessionExercise {
  id: string;
  exerciseId: string | null;
  name: string;
  measure: Measure;
  perSide: boolean;
  isMain: boolean;
  target: Target;
  hint: Hint | null;
  notes: string;
  pose?: string | null;
  image?: string | null;
  sets: SessionSet[];
}

export interface CheckItem {
  text: string;
  done: boolean;
}

export interface TimedDoc {
  id: string;
  status: LiveStatus;
  startedAt: number;
  endedAt: number | null;
  pausedAt: number | null;
  pausedMs: number;
}

export interface Session extends TimedDoc {
  plannedId: string | null;
  routineId: string | null;
  name: string;
  date: string;
  deload: boolean;
  notes: string;
  effort: number | null;
  warmup: CheckItem[];
  cooldown: CheckItem[];
  ui: { index?: number; restEndsAt?: number | null; restTotal?: number };
  isSample: boolean;
  rev: number;
  exercises: SessionExercise[];
}

export interface Activity extends TimedDoc {
  plannedId: string | null;
  type: 'walk' | 'cycle';
  date: string;
  manual: boolean;
  notes: string;
  effort: number | null;
  isSample: boolean;
  rev: number;
}

export type PlanState = 'planned' | 'completed' | 'missed' | 'skipped';

export interface Planned {
  id: string;
  date: string;
  originalDate: string;
  type: PlanType;
  routineId: string | null;
  title: string;
  targetMinutes: number | null;
  notes: string;
  deload: boolean;
  source: 'program' | 'rule' | 'manual' | 'sample';
  ruleId: string | null;
  programWeek: number | null;
  state: PlanState;
  sessionId: string | null;
  activityId: string | null;
}

export interface SessionSummary {
  id: string;
  kind: 'workout';
  name: string;
  date: string;
  startedAt: number;
  minutes: number;
  sets: number;
  volumeKg: number;
  effort: number | null;
  notes: string;
  isSample: boolean;
  plannedId: string | null;
}

export interface ActivitySummary {
  id: string;
  kind: 'walk' | 'cycle';
  date: string;
  startedAt: number;
  minutes: number;
  effort: number | null;
  notes: string;
  isSample: boolean;
  plannedId: string | null;
}

export type HistoryItem = SessionSummary | ActivitySummary;

export interface DayNote {
  date: string;
  soreness: number | null;
  energy: number | null;
  note: string;
}

export interface ScheduleRule {
  id: string;
  type: PlanType;
  routineId: string | null;
  title: string;
  weekdays: number[];
  startDate: string;
  endDate: string | null;
  intervalWeeks: number;
  targetMinutes: number | null;
  notes: string;
}

export interface Settings {
  units: 'lb' | 'kg';
  weekStart: 0 | 1;
  goalWorkouts: number;
  goalMinutes: number;
  goalWeightKg: number | null;
  stepKg: number;
  restSound: boolean;
  trackWeight: boolean;
}

export interface Period {
  start: string;
  label: string;
  workouts: number;
  workoutMinutes: number;
  cardio: number;
  cardioMinutes: number;
}

export interface Dashboard {
  today: Planned[];
  upcoming: Planned[];
  overdue: Planned[];
  week: Period & { planned: number; plannedDone: number; days: { date: string; done: boolean; planned: boolean; rest: boolean }[] };
  streakWeeks: number;
  streakSessions: number;
  recent: HistoryItem[];
  totalWorkouts: number;
  hasSample: boolean;
  program: ProgramInfo | null;
}

export interface ProgramInfo {
  week: number | null;
  phase: number | null;
  startDate: string | null;
  endDate: string | null;
}

export interface RecordRow {
  exerciseId: string;
  name: string;
  measure: Measure;
  pose: string | null;
  image: string | null;
  bestWeightKg: number | null;
  bestWeightReps: number | null;
  bestWeightDate: string | null;
  best1rmKg: number | null;
  best1rmDate: string | null;
  bestReps: number | null;
  bestRepsDate: string | null;
  bestSeconds: number | null;
  bestSecondsDate: string | null;
  sessions: number;
  lastDate: string;
  hasSample: boolean;
}

export interface ExerciseHistoryRow {
  sessionId: string;
  date: string;
  sessionName: string;
  isSample: boolean;
  topWeightKg: number | null;
  topReps: number | null;
  topSeconds: number | null;
  volumeKg: number;
  e1rmKg: number | null;
  sets: { weightKg: number | null; reps: number | null; seconds: number | null }[];
}

/** Active (un-paused) time of a workout or activity, from timestamps only. */
export function activeMs(d: TimedDoc, now = Date.now()): number {
  const end = d.endedAt ?? d.pausedAt ?? now;
  return Math.max(0, end - d.startedAt - d.pausedMs);
}
