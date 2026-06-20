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
}

// 把 goals.level 收敛到 ('short','long');兼容历史 v1(type 列) 与 v2(year/mid/far)
function migrateGoalsLevelV3(db: Database.Database): void {
  const cols = tableColumns(db, 'goals')
  if (cols.length === 0) return // 表不存在,schema.sql 创建

  const sql = tableSql(db, 'goals')
  const hasShortCheck = sql.includes("'short'") && sql.includes("'long'")
  if (hasShortCheck && !cols.some((c) => c.name === 'type')) return // 已是最新

  const levelExpr = cols.some((c) => c.name === 'type')
    ? `CASE type WHEN 'week' THEN 'short' WHEN 'month' THEN 'short' WHEN 'year' THEN 'long' ELSE 'long' END`
    : `CASE level WHEN 'year' THEN 'long' WHEN 'mid' THEN 'long' WHEN 'far' THEN 'long' WHEN 'short' THEN 'short' ELSE 'long' END`

  db.exec(`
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
