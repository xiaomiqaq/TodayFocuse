import 'dotenv/config'
import Database from 'better-sqlite3'
import { prisma } from '../src/lib/prisma'

const SQLITE_PATH = process.argv[2] ?? 'C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite'

interface SqlTask {
  id: number; title: string; notes: string | null
  goal_id: number | null; milestone_id: number | null
  due_date: string | null; scheduled_date: string | null
  priority: number; status: string; completed_at: string | null
  estimated_pomodoros: number; actual_pomodoros: number
  parent_increment: number; repeat_type: string; sort_order: number
  created_at: string; updated_at: string
}
interface SqlCompletion {
  id: number; task_id: number; completed_date: string; created_at: string
}
interface SqlFocus {
  date: string; task_id: number; is_manual: number; set_at: string
}

async function migrateTasks(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM tasks').all() as SqlTask[]
  console.log(`tasks: ${rows.length} 行`)
  if (rows.length === 0) return
  const existing = await prisma.task.count()
  if (existing > 0) { console.error(`tasks 已有 ${existing} 条,跳过`); return }

  const validStatus = new Set(['pending', 'completed', 'cancelled'])
  const validRepeat = new Set(['none', 'daily', 'weekdays', 'weekly'])
  for (const r of rows) {
    if (!validStatus.has(r.status)) throw new Error(`task ${r.id} 异常 status: ${r.status}`)
    if (!validRepeat.has(r.repeat_type)) throw new Error(`task ${r.id} 异常 repeat_type: ${r.repeat_type}`)
  }

  await prisma.$transaction(
    rows.map((r) => prisma.task.create({
      data: {
        id: r.id, title: r.title, notes: r.notes,
        goalId: r.goal_id, milestoneId: r.milestone_id,
        dueDate: r.due_date, scheduledDate: r.scheduled_date,
        priority: r.priority, status: r.status, completedAt: r.completed_at,
        estimatedPomodoros: r.estimated_pomodoros, actualPomodoros: r.actual_pomodoros,
        parentIncrement: r.parent_increment, repeatType: r.repeat_type,
        sortOrder: r.sort_order, createdAt: r.created_at, updatedAt: r.updated_at
      }
    }))
  )
  const maxId = rows.reduce((m, r) => Math.max(m, r.id), 0)
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('tasks', 'id'), ${maxId})`
  console.log(`tasks: 导入完成, max id=${maxId}`)
}

async function migrateCompletions(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM task_completions').all() as SqlCompletion[]
  console.log(`task_completions: ${rows.length} 行`)
  if (rows.length === 0) return
  const existing = await prisma.taskCompletion.count()
  if (existing > 0) { console.error(`task_completions 已有 ${existing} 条,跳过`); return }

  await prisma.$transaction(
    rows.map((r) => prisma.taskCompletion.create({
      data: {
        id: r.id, taskId: r.task_id,
        completedDate: r.completed_date, createdAt: r.created_at
      }
    }))
  )
  const maxId = rows.reduce((m, r) => Math.max(m, r.id), 0)
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('task_completions', 'id'), ${maxId})`
  console.log(`task_completions: 导入完成, max id=${maxId}`)
}

async function migrateFocus(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM daily_focus').all() as SqlFocus[]
  console.log(`daily_focus: ${rows.length} 行`)
  if (rows.length === 0) return
  const existing = await prisma.dailyFocus.count()
  if (existing > 0) { console.error(`daily_focus 已有 ${existing} 条,跳过`); return }

  await prisma.$transaction(
    rows.map((r) => prisma.dailyFocus.create({
      data: { date: r.date, taskId: r.task_id, isManual: r.is_manual, setAt: r.set_at }
    }))
  )
  console.log(`daily_focus: 导入完成`)
}

async function main() {
  const sqlite = new Database(SQLITE_PATH, { readonly: true })
  try {
    await migrateTasks(sqlite)
    await migrateCompletions(sqlite)
    await migrateFocus(sqlite)
  } finally {
    sqlite.close()
  }
  await prisma.$disconnect()
}

main().catch((e) => { console.error(e); process.exit(1) })
