import { prisma } from '../../lib/prisma'

interface StatsRow {
  focusMinutes: number
  pomodoroCount: number
  taskCompleted: number
  taskCreated: number
  byDay: Array<{ date: string; focus: number; completed: number; created: number }>
}

export const statsService = {
  async range(from: string, to: string): Promise<StatsRow> {
    // 1) 总番茄钟数 + 总专注分钟数
    const pomoAgg = await prisma.$queryRaw<{ focusminutes: bigint; pomodorocount: bigint }[]>`
      SELECT
        COALESCE(SUM(CASE WHEN cancelled = 0 THEN duration_minutes ELSE 0 END), 0) AS focusminutes,
        COUNT(CASE WHEN cancelled = 0 AND type = 'focus' THEN 1 END) AS pomodorocount
      FROM pomodoro_sessions
      WHERE started_at >= ${from} AND started_at <= ${to}
    `
    const focusMinutes = Number(pomoAgg[0]?.focusminutes ?? 0)
    const pomodoroCount = Number(pomoAgg[0]?.pomodorocount ?? 0)

    // 2) 任务完成数 + 创建数 (在区间内)
    const taskAgg = await prisma.$queryRaw<{ taskcompleted: bigint; taskcreated: bigint }[]>`
      SELECT
        COUNT(CASE WHEN completed_at IS NOT NULL AND completed_at >= ${from} AND completed_at <= ${to} THEN 1 END) AS taskcompleted,
        COUNT(CASE WHEN created_at >= ${from} AND created_at <= ${to} THEN 1 END) AS taskcreated
      FROM tasks
    `
    const taskCompleted = Number(taskAgg[0]?.taskcompleted ?? 0)
    const taskCreated = Number(taskAgg[0]?.taskcreated ?? 0)

    // 3) 按天分组 (focus / completed / created)
    const focusByDay = await prisma.$queryRaw<{ date: string; focus: bigint }[]>`
      SELECT substr(started_at, 1, 10) AS date,
        SUM(CASE WHEN cancelled = 0 THEN duration_minutes ELSE 0 END) AS focus
      FROM pomodoro_sessions
      WHERE started_at >= ${from} AND started_at <= ${to}
      GROUP BY substr(started_at, 1, 10)
    `
    const completedByDay = await prisma.$queryRaw<{ date: string; completed: bigint }[]>`
      SELECT substr(completed_at, 1, 10) AS date, COUNT(*) AS completed
      FROM tasks
      WHERE completed_at IS NOT NULL AND completed_at >= ${from} AND completed_at <= ${to}
      GROUP BY substr(completed_at, 1, 10)
    `
    const createdByDay = await prisma.$queryRaw<{ date: string; created: bigint }[]>`
      SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS created
      FROM tasks
      WHERE created_at >= ${from} AND created_at <= ${to}
      GROUP BY substr(created_at, 1, 10)
    `

    const map = new Map<string, { focus: number; completed: number; created: number }>()
    for (const r of focusByDay) {
      map.set(r.date, { focus: Number(r.focus), completed: 0, created: 0 })
    }
    for (const r of completedByDay) {
      const e = map.get(r.date) ?? { focus: 0, completed: 0, created: 0 }
      e.completed = Number(r.completed)
      map.set(r.date, e)
    }
    for (const r of createdByDay) {
      const e = map.get(r.date) ?? { focus: 0, completed: 0, created: 0 }
      e.created = Number(r.created)
      map.set(r.date, e)
    }

    return {
      focusMinutes,
      pomodoroCount,
      taskCompleted,
      taskCreated,
      byDay: Array.from(map.entries())
        .map(([date, v]) => ({ date, ...v }))
        .sort((a, b) => a.date.localeCompare(b.date))
    }
  }
}
