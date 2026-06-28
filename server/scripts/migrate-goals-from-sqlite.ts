import 'dotenv/config'
import Database from 'better-sqlite3'
import { prisma } from '../src/lib/prisma'

const SQLITE_PATH = process.argv[2] ?? 'C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite'

interface SQLiteGoal {
  id: number
  title: string
  description: string | null
  level: string
  parent_id: number | null
  parent_weight: number
  target_value: number | null
  current_value: number
  start_date: string
  end_date: string
  status: string
  color: string
  created_at: string
  updated_at: string
}

async function main() {
  const sqlite = new Database(SQLITE_PATH, { readonly: true })
  const rows = sqlite.prepare('SELECT * FROM goals').all() as SQLiteGoal[]
  sqlite.close()

  console.log(`找到 ${rows.length} 个目标`)

  const existing = await prisma.goal.count()
  if (existing > 0) {
    console.error(`目标表已有 ${existing} 条数据,拒绝导入(避免重复)`)
    console.error('如需重导,先 TRUNCATE goals RESTART IDENTITY CASCADE')
    process.exit(1)
  }

  // 校验 level 值
  const badLevels = rows.filter((r) => r.level !== 'big' && r.level !== 'small')
  if (badLevels.length > 0) {
    console.error(`发现非 big/small 的 level 值:`, badLevels.map((r) => ({ id: r.id, level: r.level })))
    process.exit(1)
  }

  // 校验 status 值
  const badStatus = rows.filter((r) => !['active', 'completed', 'archived'].includes(r.status))
  if (badStatus.length > 0) {
    console.error(`发现异常 status:`, badStatus.map((r) => ({ id: r.id, status: r.status })))
    process.exit(1)
  }

  // 用事务批量插入,保留原始 id 和 parent_id
  await prisma.$transaction(
    rows.map((r) =>
      prisma.goal.create({
        data: {
          id: r.id,
          title: r.title,
          description: r.description,
          level: r.level as 'big' | 'small',
          parentId: r.parent_id,
          parentWeight: r.parent_weight,
          targetValue: r.target_value,
          currentValue: r.current_value,
          startDate: r.start_date,
          endDate: r.end_date,
          status: r.status,
          color: r.color,
          createdAt: r.created_at,
          updatedAt: r.updated_at
        }
      })
    )
  )

  // 重置 sequence 到 max(id)+1,避免后续 INSERT 冲突
  const maxId = rows.reduce((m, r) => Math.max(m, r.id), 0)
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('goals', 'id'), ${maxId})`

  console.log(`✓ 导入完成,共 ${rows.length} 条,max id = ${maxId}`)
  await prisma.$disconnect()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
