/** Reference content for the 20-week dumbbell strength program. Shared by the seed and the app. */
export interface Phase {
  n: number;
  name: string;
  weeks: [number, number];
  level: string;
  summary: string;
  setsReps: string;
  rir: string;
  rest: string;
  cardio: string;
}

export const PHASES: Phase[] = [
  { n: 1, name: 'Foundation', weeks: [1, 4], level: 'Beginner', summary: 'Learn every movement. Leave each session feeling you could do more.', setsReps: '2 × 10–12', rir: '4+', rest: '60–90 s', cardio: '2 × 20–25 min easy + daily walks' },
  { n: 2, name: 'Build', weeks: [5, 8], level: 'Beginner+', summary: 'Add a third set and the two new leg moves. Raise the weight when all sets feel easy.', setsReps: '3 × 10–12', rir: '3', rest: '90 s', cardio: '2–3 × 25–35 min easy' },
  { n: 3, name: 'Strength Base', weeks: [9, 12], level: 'Moderate', summary: 'Heavier weights, fewer reps. Week 12 is an easy week, then test your readiness.', setsReps: '3 × 8–10', rir: '2–3', rest: '90 s–2 min', cardio: '2 easy × 30–40 min + 1 interval day' },
  { n: 4, name: 'Heavy Intro', weeks: [13, 16], level: 'Moderate to heavy', summary: 'Only start after passing the readiness check. Week 16 is a lighter (deload) week.', setsReps: '4 × 6–8 main, 3 × 10–15 accessory', rir: '2', rest: '2 min main lifts', cardio: '150 min/week incl. 1 interval day' },
  { n: 5, name: 'Heavy Strength', weeks: [17, 20], level: 'Heavy', summary: 'Lift heavy with perfect form. Week 20 is a deload, then retest.', setsReps: '4 × 4–6 main, 3 × 10–15 accessory', rir: '1–2', rest: '2–3 min main lifts', cardio: '150 min/week incl. 1 interval day' },
];

export const PROGRAM_WEEKS = 20;
export const DELOAD_WEEKS = [12, 16, 20];
export const phaseOf = (week: number) => PHASES.find((p) => week >= p.weeks[0] && week <= p.weeks[1]) ?? null;

export const WARMUP = [
  'Brisk walk or march, 2 min',
  'Arm circles, 10 each way',
  'Bodyweight squats, 10',
  'Hip hinges with hands on hips, 10',
  'One light set of your first exercise',
];

export const COOLDOWN = [
  'Easy walk, 2 min',
  'Hamstring stretch, 30 s',
  'Hip flexor stretch, 30 s',
  'Quad stretch, 30 s',
  'Calf stretch, 30 s',
  'Chest stretch, 30 s',
];

export const READINESS = [
  'Completed at least 10 of 12 weeks (80%+ of sessions)',
  'No joint pain during or after any exercise (normal muscle soreness is fine)',
  'Goblet squat 3 × 10 to chair height or lower, heels down, chest up',
  'Romanian deadlift 3 × 10 with a flat back the whole time',
  'Bulgarian split squat 3 × 8 each leg with control',
  '10 good push-ups (from the floor or a low surface)',
  'Plank held for 45 seconds with a straight body',
  'Balance on one leg for 30 seconds each side',
  'You recover from workouts within 48 hours',
  'You can breathe steadily through effort (no breath holding), and your doctor is OK with heavier lifting if you have blood-pressure concerns',
];

export const SAFETY = [
  'Form first: if technique slips, end the set.',
  'Never to failure on squats, split squats or deadlifts.',
  'Breathe: brace, lower, then breathe out as you push.',
  'Deload in weeks 12, 16 and 20: same exercises, about 60% of usual weight, fewer sets.',
  'Sleep 7–8 hours and eat about 25–35 g protein per meal.',
  'Before heavy main lifts, do 2 lighter sets (50% × 8, 75% × 4).',
  'Stop and seek help for chest pain, dizziness, sharp joint pain or unusual shortness of breath.',
];

export const TEST_WEEKS = [1, 12, 20];
export const TESTS = [
  { key: 'chair-stands', name: 'Chair stands in 30 seconds', hint: 'reps' },
  { key: 'push-ups', name: 'Push-ups with good form (note surface)', hint: '12, floor' },
  { key: 'plank', name: 'Plank hold', hint: 'seconds' },
  { key: 'balance', name: 'Single-leg balance, left / right', hint: '30 / 28 s' },
  { key: 'walk-20', name: 'Distance walked in 20 minutes', hint: '1.1 mi' },
  { key: 'goblet-8', name: 'Goblet squat weight × 8 reps', hint: '35 lb' },
  { key: 'rdl-8', name: 'Romanian deadlift weight × 8 reps', hint: '35 lb' },
  { key: 'resting-hr', name: 'Resting heart rate', hint: 'bpm' },
];
