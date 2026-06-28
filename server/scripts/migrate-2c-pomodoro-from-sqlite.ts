import 'dotenv/config'
import Database from 'better-sqlite3'
import { prisma } from '../src/lib/prisma'

const SQLITE_PATH = process.argv[2] ?? 'C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite'

interface SqlSession {
  id: number; task_id: number | null; goal_id: number | null
  started_at: string; completed_at: string | null
  duration_minutes: number; type: string; cancelled: number
}

async function main() {
  const sqlite = new Database(SQLITE_PATH, { readonly: true })
  const rows = sqlite.prepare('SELECT * FROM pomodoro_sessions').all() as SqlSession[]
  sqlite.close()

  console.log(`pomodoro_sessions: ${rows.length} 行`)
  if (rows.length === 0) { await prisma.$disconnect(); return }

  const existing = await prisma.pomodoroSession.count()
  if (existing > 0) {
    console.error(`pomodoro_sessions 已有 ${existing} 条,跳过`)
    process.exit(1)
  }

  const validTypes = new Set(['focus', 'short_break', 'long_break'])
  for (const r of rows) {
    if (!validTypes.has(r.type)) throw new Error(`session ${r.id} 异常 type: ${r.type}`)
  }

  await prisma.$transaction(
    rows.map((r) => prisma.pomodoroSession.create({
      data: {
        id: r.id,
        taskId: r.task_id,
        goalId: r.goal_id,
        startedAt: r.started_at,
        completedAt: r.completed_at,
        durationMinutes: r.duration_minutes,
        type: r.type,
        cancelled: r.cancelled
      }
    }))
  )
  const maxId = rows.reduce((m, r) => Math.max(m, r.id), 0)
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('pomodoro_sessions', 'id'), ${maxId})`
  console.log(`pomodoro_sessions: 导入完成, max id=${maxId}`)
  await prisma.$disconnect()
}

main().catch((e) => { console.error(e); process.exit(1) })
