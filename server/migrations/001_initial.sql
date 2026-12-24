CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE exercises (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  equipment TEXT NOT NULL,
  measure TEXT NOT NULL CHECK (measure IN ('weight', 'reps', 'time')),
  per_side INTEGER NOT NULL DEFAULT 0,
  primary_muscles TEXT NOT NULL DEFAULT '[]',
  secondary_muscles TEXT NOT NULL DEFAULT '[]',
  steps TEXT NOT NULL DEFAULT '[]',
  tips TEXT NOT NULL DEFAULT '[]',
  mistakes TEXT NOT NULL DEFAULT '[]',
  easier TEXT,
  harder TEXT,
  pose TEXT,
  image TEXT,
  is_custom INTEGER NOT NULL DEFAULT 0,
  deleted_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE routines (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'custom' CHECK (source IN ('program', 'custom', 'sample')),
  phase INTEGER,
  warmup TEXT NOT NULL DEFAULT '[]',
  cooldown TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE routine_exercises (
  id TEXT PRIMARY KEY,
  routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  position INTEGER NOT NULL,
  sets INTEGER NOT NULL,
  reps_min INTEGER,
  reps_max INTEGER,
  seconds_min INTEGER,
  seconds_max INTEGER,
  weight_kg REAL,
  rest_sec INTEGER NOT NULL DEFAULT 90,
  per_side INTEGER NOT NULL DEFAULT 0,
  is_main INTEGER NOT NULL DEFAULT 0,
  warmup_sets INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_routine_exercises_routine ON routine_exercises(routine_id, position);

-- Recurring weekly rules. Each rule is expanded into dated rows in "planned".
CREATE TABLE schedule_rules (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('workout', 'walk', 'cycle', 'cardio', 'rest')),
  routine_id TEXT REFERENCES routines(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  weekdays TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT,
  interval_weeks INTEGER NOT NULL DEFAULT 1,
  target_minutes INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  generated_until TEXT,
  created_at INTEGER NOT NULL
);

-- One row per dated plan entry. original_date is kept when an entry is moved.
CREATE TABLE planned (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  original_date TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('workout', 'walk', 'cycle', 'cardio', 'rest')),
  routine_id TEXT REFERENCES routines(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  target_minutes INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  deload INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'skipped', 'removed')),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('program', 'rule', 'manual', 'sample')),
  rule_id TEXT REFERENCES schedule_rules(id) ON DELETE SET NULL,
  program_week INTEGER,
  UNIQUE (rule_id, original_date)
);
CREATE INDEX idx_planned_date ON planned(date);
CREATE INDEX idx_planned_original ON planned(original_date);

-- Workout history. Names and targets are copied in, never read from routines.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  planned_id TEXT REFERENCES planned(id) ON DELETE SET NULL,
  routine_id TEXT REFERENCES routines(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'completed')),
  date TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  paused_at INTEGER,
  paused_ms INTEGER NOT NULL DEFAULT 0,
  deload INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  effort INTEGER,
  warmup TEXT NOT NULL DEFAULT '[]',
  cooldown TEXT NOT NULL DEFAULT '[]',
  ui TEXT NOT NULL DEFAULT '{}',
  is_sample INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL DEFAULT 1,
  writer TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_sessions_date ON sessions(date);
CREATE INDEX idx_sessions_status ON sessions(status);

CREATE TABLE session_exercises (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  exercise_id TEXT REFERENCES exercises(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  measure TEXT NOT NULL,
  position INTEGER NOT NULL,
  per_side INTEGER NOT NULL DEFAULT 0,
  is_main INTEGER NOT NULL DEFAULT 0,
  target TEXT NOT NULL DEFAULT '{}',
  hint TEXT,
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_session_exercises_session ON session_exercises(session_id, position);
CREATE INDEX idx_session_exercises_exercise ON session_exercises(exercise_id);

CREATE TABLE session_sets (
  id TEXT PRIMARY KEY,
  session_exercise_id TEXT NOT NULL REFERENCES session_exercises(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  warmup INTEGER NOT NULL DEFAULT 0,
  weight_kg REAL,
  reps INTEGER,
  seconds INTEGER,
  done INTEGER NOT NULL DEFAULT 0,
  done_at INTEGER
);
CREATE INDEX idx_session_sets_exercise ON session_sets(session_exercise_id, position);

CREATE TABLE activities (
  id TEXT PRIMARY KEY,
  planned_id TEXT REFERENCES planned(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('walk', 'cycle')),
  status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'completed')),
  date TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  paused_at INTEGER,
  paused_ms INTEGER NOT NULL DEFAULT 0,
  manual INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  effort INTEGER,
  is_sample INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL DEFAULT 1,
  writer TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_activities_date ON activities(date);

CREATE TABLE body_weights (
  date TEXT PRIMARY KEY,
  weight_kg REAL NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  is_sample INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE day_notes (
  date TEXT PRIMARY KEY,
  soreness INTEGER,
  energy INTEGER,
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE test_results (
  test TEXT NOT NULL,
  week INTEGER NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (test, week)
);
