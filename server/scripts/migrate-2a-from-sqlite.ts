import 'dotenv/config'
import Database from 'better-sqlite3'
import { prisma } from '../src/lib/prisma'

const SQLITE_PATH = process.argv[2] ?? 'C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite'

interface SqlIdea {
  id: number; content: string; color: string; created_at: string; updated_at: string
}
interface SqlMilestone {
  id: number; goal_id: number; title: string; due_date: string | null
  completed: number; sort_order: number; created_at: string
}
interface SqlReview {
  date: string; mood: number | null; content: string | null; updated_at: string
}

async function migrateIdeas(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM ideas').all() as SqlIdea[]
  if (rows.length === 0) { console.log('ideas: 0 rows'); return }
  const existing = await prisma.idea.count()
  if (existing > 0) { console.error(`ideas 已有 ${existing} 条,跳过`); return }
  await prisma.$transaction(
    rows.map((r) => prisma.idea.create({
      data: {
        id: r.id, content: r.content, color: r.color,
        createdAt: r.created_at, updatedAt: r.updated_at
      }
    }))
  )
  const maxId = rows.reduce((m, r) => Math.max(m, r.id), 0)
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('ideas', 'id'), ${maxId})`
  console.log(`ideas: 导入 ${rows.length} 条, max id=${maxId}`)
}

async function migrateMilestones(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM milestones').all() as SqlMilestone[]
  if (rows.length === 0) { console.log('milestones: 0 rows'); return }
  const existing = await prisma.milestone.count()
  if (existing > 0) { console.error(`milestones 已有 ${existing} 条,跳过`); return }
  await prisma.$transaction(
    rows.map((r) => prisma.milestone.create({
      data: {
        id: r.id, goalId: r.goal_id, title: r.title, dueDate: r.due_date,
        completed: r.completed, sortOrder: r.sort_order, createdAt: r.created_at
      }
    }))
  )
  const maxId = rows.reduce((m, r) => Math.max(m, r.id), 0)
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('milestones', 'id'), ${maxId})`
  console.log(`milestones: 导入 ${rows.length} 条, max id=${maxId}`)
}

async function migrateReviews(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM daily_reviews').all() as SqlReview[]
  if (rows.length === 0) { console.log('daily_reviews: 0 rows'); return }
  const existing = await prisma.dailyReview.count()
  if (existing > 0) { console.error(`daily_reviews 已有 ${existing} 条,跳过`); return }
  await prisma.$transaction(
    rows.map((r) => prisma.dailyReview.create({
      data: { date: r.date, mood: r.mood, content: r.content, updatedAt: r.updated_at }
    }))
  )
  console.log(`daily_reviews: 导入 ${rows.length} 条`)
}

async function main() {
  const sqlite = new Database(SQLITE_PATH, { readonly: true })
  try {
    await migrateIdeas(sqlite)
    await migrateMilestones(sqlite)
    await migrateReviews(sqlite)
  } finally {
    sqlite.close()
  }
  await prisma.$disconnect()
}

main().catch((e) => { console.error(e); process.exit(1) })
