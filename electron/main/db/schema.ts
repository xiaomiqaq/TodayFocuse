// 内联 schema,避免打包后找不到 .sql 文件
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  level TEXT NOT NULL DEFAULT 'big' CHECK(level IN ('big','small')),
  parent_id INTEGER,
  parent_weight INTEGER NOT NULL DEFAULT 0,
  target_value INTEGER,
  current_value INTEGER NOT NULL DEFAULT 0,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','completed','archived')),
  color TEXT DEFAULT '#6366f1',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_goals_level ON goals(level);
CREATE INDEX IF NOT EXISTS idx_goals_status ON goals(status);
CREATE INDEX IF NOT EXISTS idx_goals_parent ON goals(parent_id);

CREATE TABLE IF NOT EXISTS milestones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  goal_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  due_date TEXT,
  completed INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT,
  FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_milestones_goal ON milestones(goal_id);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  notes TEXT,
  goal_id INTEGER,
  milestone_id INTEGER,
  due_date TEXT,
  scheduled_date TEXT,
  priority INTEGER DEFAULT 1 CHECK(priority IN (0,1,2)),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','completed','cancelled')),
  completed_at TEXT,
  estimated_pomodoros INTEGER DEFAULT 0,
  actual_pomodoros INTEGER DEFAULT 0,
  goal_weight INTEGER NOT NULL DEFAULT 0,
  parent_increment INTEGER NOT NULL DEFAULT 0,
  repeat_type TEXT NOT NULL DEFAULT 'none' CHECK(repeat_type IN ('none','daily','weekdays','weekly')),
  sort_order INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT,
  FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE SET NULL,
  FOREIGN KEY (milestone_id) REFERENCES milestones(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_scheduled ON tasks(scheduled_date);
CREATE INDEX IF NOT EXISTS idx_tasks_goal ON tasks(goal_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_repeat ON tasks(repeat_type);

CREATE TABLE IF NOT EXISTS task_completions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  completed_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT,
  UNIQUE(task_id, completed_date),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_completions_task ON task_completions(task_id);
CREATE INDEX IF NOT EXISTS idx_completions_date ON task_completions(completed_date);

CREATE TABLE IF NOT EXISTS pomodoro_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER,
  goal_id INTEGER,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  duration_minutes INTEGER NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('focus','short_break','long_break')),
  cancelled INTEGER DEFAULT 0,
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL,
  FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_pomo_started ON pomodoro_sessions(started_at);
CREATE INDEX IF NOT EXISTS idx_pomo_task ON pomodoro_sessions(task_id);

CREATE TABLE IF NOT EXISTS daily_reviews (
  date TEXT PRIMARY KEY,
  mood INTEGER,
  content TEXT,
  updated_at TEXT NOT NULL,
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS daily_focus (
  date TEXT PRIMARY KEY,
  task_id INTEGER NOT NULL,
  is_manual INTEGER NOT NULL DEFAULT 0,
  set_at TEXT NOT NULL,
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_daily_focus_task ON daily_focus(task_id);

CREATE TABLE IF NOT EXISTS ideas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  content TEXT NOT NULL,
  color TEXT DEFAULT '#6366f1',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ideas_created ON ideas(created_at);

CREATE INDEX IF NOT EXISTS idx_goals_deleted ON goals(deleted_at);
CREATE INDEX IF NOT EXISTS idx_tasks_deleted ON tasks(deleted_at);
CREATE INDEX IF NOT EXISTS idx_milestones_deleted ON milestones(deleted_at);
CREATE INDEX IF NOT EXISTS idx_ideas_deleted ON ideas(deleted_at);
CREATE INDEX IF NOT EXISTS idx_pomodoro_deleted ON pomodoro_sessions(deleted_at);
CREATE INDEX IF NOT EXISTS idx_reviews_deleted ON daily_reviews(deleted_at);
CREATE INDEX IF NOT EXISTS idx_daily_focus_deleted ON daily_focus(deleted_at);
CREATE INDEX IF NOT EXISTS idx_completions_deleted ON task_completions(deleted_at);

CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`
