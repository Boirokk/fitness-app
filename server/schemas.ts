import { z } from 'zod';
import { isDate } from '../shared/dates.ts';

export const id = z.string().regex(/^[A-Za-z0-9-]{8,64}$/, 'Invalid id');
export const date = z.string().refine(isDate, 'Use a real date in YYYY-MM-DD form');
const name = z.string().trim().min(1, 'A name is required').max(120);
const note = z.string().max(4000).default('');
const lines = z.array(z.string().trim().min(1).max(500)).max(30).default([]);
const stamp = z.number().int().min(946_684_800_000).max(4_102_444_800_000);
const kg = z.number().min(0).max(1000).nullable();
const reps = z.number().int().min(0).max(2000).nullable();
const seconds = z.number().int().min(0).max(86_400).nullable();
const effort = z.number().int().min(1).max(10).nullable();
export const planType = z.enum(['workout', 'walk', 'cycle', 'cardio', 'rest']);
const measure = z.enum(['weight', 'reps', 'time']);
const targetMinutes = z.number().int().min(1).max(1440).nullable().default(null);

export const exerciseBody = z.object({
  name,
  category: z.string().trim().min(1).max(40),
  equipment: z.string().trim().min(1).max(40),
  measure,
  perSide: z.boolean().default(false),
  primary: z.array(z.string().max(40)).max(10).default([]),
  secondary: z.array(z.string().max(40)).max(10).default([]),
  steps: lines, tips: lines, mistakes: lines,
  easier: z.string().trim().max(500).nullable().default(null),
  harder: z.string().trim().max(500).nullable().default(null),
  pose: z.string().max(60).nullable().default(null),
  image: z.string().regex(/^[a-f0-9-]{36}\.(jpg|png|webp|gif)$/).nullable().default(null),
});

const range = <T extends { repsMin: number | null; repsMax: number | null; secondsMin: number | null; secondsMax: number | null }>(v: T) =>
  (v.repsMin == null || v.repsMax == null || v.repsMin <= v.repsMax) &&
  (v.secondsMin == null || v.secondsMax == null || v.secondsMin <= v.secondsMax);

export const routineExerciseBody = z.object({
  exerciseId: id,
  sets: z.number().int().min(1).max(20),
  repsMin: reps.default(null), repsMax: reps.default(null),
  secondsMin: seconds.default(null), secondsMax: seconds.default(null),
  weightKg: kg.default(null),
  restSec: z.number().int().min(0).max(1800).default(90),
  perSide: z.boolean().default(false),
  isMain: z.boolean().default(false),
  warmupSets: z.boolean().default(false),
  notes: z.string().max(500).default(''),
}).refine(range, 'The low end of a range must not be above the high end');

export const routineBody = z.object({
  name,
  description: z.string().max(2000).default(''),
  warmup: lines, cooldown: lines,
  exercises: z.array(routineExerciseBody).max(40),
});

export const importBody = z.object({
  routines: z.array(z.object({
    name,
    description: z.string().max(2000).default(''),
    warmup: lines, cooldown: lines,
    exercises: z.array(z.object({
      exercise: name,
      sets: z.number().int().min(1).max(20).default(3),
      reps: z.union([z.string().regex(/^\d+(\s*[-–]\s*\d+)?$/), z.number().int().min(0).max(2000)]).optional(),
      seconds: z.union([z.string().regex(/^\d+(\s*[-–]\s*\d+)?$/), z.number().int().min(0).max(86_400)]).optional(),
      weight: z.number().min(0).max(2000).optional(),
      rest: z.number().int().min(0).max(1800).default(90),
      perSide: z.boolean().optional(),
      main: z.boolean().default(false),
      notes: z.string().max(500).default(''),
    })).min(1).max(40),
    days: z.array(z.enum(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])).max(7).optional(),
  })).min(1).max(50),
});

export const ruleBody = z.object({
  type: planType,
  routineId: id.nullable().default(null),
  title: z.string().trim().max(120).default(''),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, 'Pick at least one day').max(7),
  startDate: date,
  endDate: date.nullable().default(null),
  intervalWeeks: z.number().int().min(1).max(4).default(1),
  targetMinutes,
  notes: note,
}).refine((v) => v.type !== 'workout' || v.routineId, 'Choose a routine for this workout')
  .refine((v) => !v.endDate || v.endDate >= v.startDate, 'The end date must be after the start date');

export const plannedBody = z.object({
  date,
  type: planType,
  routineId: id.nullable().default(null),
  title: z.string().trim().max(120).default(''),
  targetMinutes,
  notes: note,
  deload: z.boolean().default(false),
}).refine((v) => v.type !== 'workout' || v.routineId, 'Choose a routine for this workout');

export const plannedPatch = z.object({
  date: date.optional(),
  title: z.string().trim().min(1).max(120).optional(),
  type: planType.optional(),
  routineId: id.nullable().optional(),
  targetMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  notes: z.string().max(4000).optional(),
  deload: z.boolean().optional(),
  status: z.enum(['planned', 'skipped']).optional(),
});

const timed = {
  plannedId: id.nullable().default(null),
  status: z.enum(['active', 'paused', 'completed']),
  date,
  startedAt: stamp,
  endedAt: stamp.nullable().default(null),
  pausedAt: stamp.nullable().default(null),
  pausedMs: z.number().int().min(0).default(0),
  notes: note,
  effort: effort.default(null),
  rev: z.number().int().min(0).default(0),
  writer: z.string().max(64).default(''),
};
type Timed = { status: string; startedAt: number; endedAt: number | null; pausedAt: number | null; pausedMs: number };
const timeOk = (v: Timed, ctx: z.RefinementCtx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
  if (v.status === 'completed' && v.endedAt == null) fail('A finished session needs an end time');
  if (v.status !== 'completed' && v.endedAt != null) fail('Only a finished session can have an end time');
  if (v.status === 'paused' && v.pausedAt == null) fail('A paused session needs a pause time');
  if (v.endedAt != null && v.endedAt < v.startedAt) fail('The end time is before the start time');
  if (v.endedAt != null && v.pausedMs > v.endedAt - v.startedAt) fail('Paused time is longer than the session');
  if (v.endedAt != null && v.endedAt - v.startedAt - v.pausedMs > 86_400_000) fail('A session cannot be longer than 24 hours');
};
const checks = z.array(z.object({ text: z.string().max(500), done: z.boolean() })).max(30).default([]);

export const sessionBody = z.object({
  ...timed,
  routineId: id.nullable().default(null),
  name,
  deload: z.boolean().default(false),
  warmup: checks, cooldown: checks,
  ui: z.object({
    index: z.number().int().min(0).max(100).optional(),
    restEndsAt: stamp.nullable().optional(),
    restTotal: z.number().min(0).max(3600).optional(),
  }).default({}),
  exercises: z.array(z.object({
    id,
    exerciseId: id.nullable(),
    name,
    measure,
    perSide: z.boolean().default(false),
    isMain: z.boolean().default(false),
    target: z.object({
      sets: z.number().int().min(0).max(40),
      repsMin: reps, repsMax: reps, secondsMin: seconds, secondsMax: seconds,
      restSec: z.number().int().min(0).max(1800),
    }),
    hint: z.object({
      lastDate: z.string().nullable(),
      lastSets: z.array(z.object({ weightKg: kg, reps, seconds })).max(40),
      suggestedKg: kg,
      reason: z.string().max(300),
    }).nullable().default(null),
    notes: z.string().max(1000).default(''),
    sets: z.array(z.object({
      id, warmup: z.boolean().default(false),
      weightKg: kg, reps, seconds,
      done: z.boolean(), doneAt: stamp.nullable().default(null),
    })).max(40),
  })).max(60),
}).superRefine(timeOk);

export const activityBody = z.object({
  ...timed,
  type: z.enum(['walk', 'cycle']),
  manual: z.boolean().default(false),
}).superRefine(timeOk);

export const settingsPatch = z.object({
  units: z.enum(['lb', 'kg']),
  weekStart: z.union([z.literal(0), z.literal(1)]),
  goalWorkouts: z.number().int().min(1).max(14),
  goalMinutes: z.number().int().min(0).max(3000),
  goalWeightKg: z.number().min(20).max(500).nullable(),
  stepKg: z.number().min(0.25).max(20),
  restSound: z.boolean(),
  trackWeight: z.boolean(),
}).partial().strict();

export const weightBody = z.object({ date, weightKg: z.number().min(20).max(500), notes: z.string().max(500).default('') });
export const dayBody = z.object({
  soreness: z.number().int().min(1).max(5).nullable().default(null),
  energy: z.number().int().min(1).max(5).nullable().default(null),
  note: z.string().max(2000).default(''),
});
export type SessionBody = z.infer<typeof sessionBody>;
export type ActivityBody = z.infer<typeof activityBody>;
