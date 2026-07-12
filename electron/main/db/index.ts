import Database from 'better-sqlite3'
import { app } from 'electron'
import { join } from 'path'
import { mkdirSync } from 'fs'
import { SCHEMA_SQL } from './schema'

let db: Database.Database | null = null

export function getDb(): Database.Database {
  if (!db) throw new Error('Database not initialized')
  return db
}

export function initDb(): Database.Database {
  const userData = app.getPath('userData')
  const dir = join(userData, 'TodayFocuse')
  mkdirSync(dir, { recursive: true })
  const dbPath = join(dir, 'db.sqlite')

  db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  db.exec(SCHEMA_SQL)

  return db
}

export function closeDb(): void {
  if (db) {
    db.close()
    db = null
  }
}

interface ColumnInfo { name: string }

function tableColumns(db: Database.Database, table: string): ColumnInfo[] {
  return db.prepare(`PRAGMA table_info(${table})`).all() as ColumnInfo[]
}

function tableSql(db: Database.Database, table: string): string {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(table) as { sql: string } | undefined
  return row?.sql ?? ''
}

function runMigrations(db: Database.Database): void {
  migrateGoalsLevelV3(db)
  migrateTasksGoalWeight(db)
  migrateTasksRepeat(db)
  migrateGoalsParent(db)
  migrateGoalsQuantity(db)
  migrateGoalsLevelV4(db)
  migrateTasksParentIncrement(db)
  migrateDailyFocus(db)
  migrateSyncColumns(db)
}

// 把 goals.level 收敛到 ('short','long');兼容历史 v1(type 列) 与 v2(year/mid/far)
function migrateGoalsLevelV3(db: Database.Database): void {
  const cols = tableColumns(db, 'goals')
  if (cols.length === 0) return // 表不存在,schema.sql 创建

  const sql = tableSql(db, 'goals')
  // 表已是 v3(short/long) 或 v4(big/small) 状态,跳过 — 否则会重建表丢失 parent_id 等列
  if (sql.includes("'short'") || sql.includes("'big'")) return

  const levelExpr = cols.some((c) => c.name === 'type')
    ? `CASE type WHEN 'week' THEN 'short' WHEN 'month' THEN 'short' WHEN 'year' THEN 'long' ELSE 'long' END`
    : `CASE level WHEN 'year' THEN 'long' WHEN 'mid' THEN 'long' WHEN 'far' THEN 'long' WHEN 'short' THEN 'short' ELSE 'long' END`

  db.exec(`
    DROP TABLE IF EXISTS goals_new;
    CREATE TABLE goals_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      level TEXT NOT NULL DEFAULT 'long' CHECK(level IN ('short','long')),
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','completed','archived')),
      color TEXT DEFAULT '#6366f1',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT INTO goals_new (id, title, description, level, start_date, end_date, status, color, created_at, updated_at)
      SELECT id, title, description, ${levelExpr}, start_date, end_date, status, color, created_at, updated_at
      FROM goals;
    DROP TABLE goals;
    ALTER TABLE goals_new RENAME TO goals;
    CREATE INDEX IF NOT EXISTS idx_goals_level ON goals(level);
    CREATE INDEX IF NOT EXISTS idx_goals_status ON goals(status);
  `)
}

// 把 goals.level 从 ('short','long') 收敛到 ('big','small')
function migrateGoalsLevelV4(db: Database.Database): void {
  const cols = tableColumns(db, 'goals')
  if (cols.length === 0) return // 表不存在,schema.sql 创建

  const sql = tableSql(db, 'goals')
  if (sql.includes("'big'") && sql.includes("'small'")) return // 已是最新

  const levelExpr = `CASE level WHEN 'short' THEN 'small' WHEN 'long' THEN 'big' ELSE 'big' END`

  db.exec(`
    DROP TABLE IF EXISTS goals_new;
    CREATE TABLE goals_new (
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
      updated_at TEXT NOT NULL
    );
    INSERT INTO goals_new (id, title, description, level, parent_id, parent_weight, target_value, current_value, start_date, end_date, status, color, created_at, updated_at)
      SELECT id, title, description, ${levelExpr}, parent_id, parent_weight, target_value, current_value, start_date, end_date, status, color, created_at, updated_at
      FROM goals;
    DROP TABLE goals;
    ALTER TABLE goals_new RENAME TO goals;
    CREATE INDEX IF NOT EXISTS idx_goals_level ON goals(level);
    CREATE INDEX IF NOT EXISTS idx_goals_status ON goals(status);
    CREATE INDEX IF NOT EXISTS idx_goals_parent ON goals(parent_id);
  `)
}

// 给 tasks 增加 goal_weight 列(0 表示等权重)
function migrateTasksGoalWeight(db: Database.Database): void {
  const cols = tableColumns(db, 'tasks')
  if (cols.length === 0) return
  if (cols.some((c) => c.name === 'goal_weight')) return
  db.exec('ALTER TABLE tasks ADD COLUMN goal_weight INTEGER NOT NULL DEFAULT 0')
}

// 给 tasks 增加 repeat_type 列(默认 'none')
function migrateTasksRepeat(db: Database.Database): void {
  const cols = tableColumns(db, 'tasks')
  if (cols.length === 0) return
  if (cols.some((c) => c.name === 'repeat_type')) return
  db.exec("ALTER TABLE tasks ADD COLUMN repeat_type TEXT NOT NULL DEFAULT 'none'")
}

// 给 goals 增加 parent_id 与 parent_weight 列
function migrateGoalsParent(db: Database.Database): void {
  const cols = tableColumns(db, 'goals')
  if (cols.length === 0) return
  if (!cols.some((c) => c.name === 'parent_id')) {
    db.exec('ALTER TABLE goals ADD COLUMN parent_id INTEGER')
  }
  if (!cols.some((c) => c.name === 'parent_weight')) {
    db.exec('ALTER TABLE goals ADD COLUMN parent_weight INTEGER NOT NULL DEFAULT 0')
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_goals_parent ON goals(parent_id)')
}

// daily_focus 表(今日聚焦任务记录) - 仅在表不存在时建表 + 索引
function migrateDailyFocus(db: Database.Database): void {
  const cols = tableColumns(db, 'daily_focus')
  if (cols.length === 0) return // 将由 schema.sql 创建
  db.exec('CREATE INDEX IF NOT EXISTS idx_daily_focus_task ON daily_focus(task_id)')
}

// 给 goals 增加 target_value 与 current_value(数量型进度)
function migrateGoalsQuantity(db: Database.Database): void {
  const cols = tableColumns(db, 'goals')
  if (cols.length === 0) return
  if (!cols.some((c) => c.name === 'target_value')) {
    db.exec('ALTER TABLE goals ADD COLUMN target_value INTEGER')
  }
  if (!cols.some((c) => c.name === 'current_value')) {
    db.exec('ALTER TABLE goals ADD COLUMN current_value INTEGER NOT NULL DEFAULT 0')
  }
}

// 给 tasks 增加 parent_increment 列(完成时父目标 current += N)
function migrateTasksParentIncrement(db: Database.Database): void {
  const cols = tableColumns(db, 'tasks')
  if (cols.length === 0) return
  if (!cols.some((c) => c.name === 'parent_increment')) {
    db.exec('ALTER TABLE tasks ADD COLUMN parent_increment INTEGER NOT NULL DEFAULT 0')
  }
}

// Phase A local-first sync: 给每张业务表追加 uid + deleted_at(已存在则跳过)
function migrateSyncColumns(db: Database.Database): void {
  const tables = [
    'goals', 'tasks', 'milestones', 'ideas',
    'pomodoro_sessions', 'daily_reviews', 'daily_focus', 'task_completions'
  ]
  for (const t of tables) {
    const cols = tableColumns(db, t)
    if (cols.length === 0) continue // 表不存在,由 SCHEMA_SQL 创建
    if (!cols.some((c) => c.name === 'uid')) {
      db.exec(`ALTER TABLE ${t} ADD COLUMN uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))))`)
    }
    if (!cols.some((c) => c.name === 'deleted_at')) {
      db.exec(`ALTER TABLE ${t} ADD COLUMN deleted_at TEXT`)
    }
    db.exec(`CREATE INDEX IF NOT EXISTS idx_${t}_deleted ON ${t}(deleted_at)`)
  }
}
