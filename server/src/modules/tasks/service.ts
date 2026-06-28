import { Prisma } from '@prisma/client'
import { prisma } from '../../lib/prisma'
import type { Task, Goal } from '@prisma/client'
import type { TaskInput, TaskFilter } from '../../../../shared/schemas/task'

// Server-side DTO: includes joined goal_title/goal_color and completed_today flag
export interface TaskDTO {
  id: number
  title: string
  notes: string | null
  goalId: number | null
  milestoneId: number | null
  dueDate: string | null
  scheduledDate: string | null
  priority: number
  status: string
  completedAt: string | null
  estimatedPomodoros: number
  actualPomodoros: number
  parentIncrement: number
  repeatType: string
  sortOrder: number
  createdAt: string
  updatedAt: string
  goalTitle: string | null
  goalColor: string | null
  completedToday: boolean | null
}

function toDTO(
  t: Task & { goal: Goal | null },
  completedToday: boolean | null = null
): TaskDTO {
  return {
    id: t.id, title: t.title, notes: t.notes,
    goalId: t.goalId, milestoneId: t.milestoneId,
    dueDate: t.dueDate, scheduledDate: t.scheduledDate,
    priority: t.priority, status: t.status, completedAt: t.completedAt,
    estimatedPomodoros: t.estimatedPomodoros, actualPomodoros: t.actualPomodoros,
    parentIncrement: t.parentIncrement, repeatType: t.repeatType,
    sortOrder: t.sortOrder, createdAt: t.createdAt, updatedAt: t.updatedAt,
    goalTitle: t.goal?.title ?? null,
    goalColor: t.goal?.color ?? null,
    completedToday
  }
}

export const tasksService = {
  async list(filter: TaskFilter): Promise<TaskDTO[]> {
    // Build WHERE fragments via Prisma.sql — Postgres only accepts positional $1/$2/...
    // params via tagged template; Prisma.join composes them with AND.
    const whereFragments: Prisma.Sql[] = [Prisma.sql`tasks.status != 'cancelled'`]
    if (filter.goalId) {
      whereFragments.push(Prisma.sql`tasks.goal_id = ${filter.goalId}`)
    }
    if (filter.status) {
      whereFragments.push(Prisma.sql`tasks.status = ${filter.status}`)
    }
    const whereClause = Prisma.join(whereFragments, ' AND ')

    // scheduledDate-specific fragments (repeat expansion + completed_today)
    let repeatFragment: Prisma.Sql = Prisma.empty
    let completedTodaySelect: Prisma.Sql = Prisma.sql`NULL::boolean AS completed_today`

    if (filter.scheduledDate) {
      const date = filter.scheduledDate
      const dow = new Date(date + 'T00:00:00').getDay()
      const isWeekday = dow !== 0 && dow !== 6
      // Postgres EXTRACT(DOW FROM ...) returns 0=Sunday..6=Saturday, matching SQLite %w.
      // Must be a Prisma.sql fragment — a plain string would be bound as a literal value,
      // silently breaking weekly-repeat matching. Qualify columns because the LEFT JOIN to
      // goals brings goals.created_at into scope, making bare created_at ambiguous.
      const refDowSql = Prisma.sql`COALESCE(NULLIF(tasks.scheduled_date, ''), substr(tasks.created_at, 1, 10))`

      // dow and isWeekday are number/boolean literals — safe as bound values.
      // We use Prisma.sql`TRUE`/`FALSE` to inline the boolean literal as SQL syntax.
      const appliesToday = Prisma.sql`(
        (repeat_type = 'daily')
        OR (repeat_type = 'weekdays' AND ${isWeekday ? Prisma.sql`TRUE` : Prisma.sql`FALSE`})
        OR (repeat_type = 'weekly' AND EXTRACT(DOW FROM (${refDowSql})::date)::int = ${dow})
      )`

      // If a specific status filter is set, don't expand repeats (matches legacy behavior
      // where repeatClause was wiped when filter.status was present).
      repeatFragment = filter.status
        ? Prisma.empty
        : Prisma.sql` OR (repeat_type != 'none' AND (${appliesToday}))`

      completedTodaySelect = Prisma.sql`CASE WHEN repeat_type != 'none' THEN
        EXISTS(SELECT 1 FROM task_completions tc WHERE tc.task_id = tasks.id AND tc.completed_date = ${date})
      ELSE FALSE END AS completed_today`
    }

    const rawRows = await prisma.$queryRaw<any[]>`
      SELECT tasks.*, ${completedTodaySelect},
        g.title AS goal_title, g.color AS goal_color
      FROM tasks
      LEFT JOIN goals g ON g.id = tasks.goal_id
      WHERE (${whereClause}) ${repeatFragment}
      ORDER BY tasks.sort_order, tasks.created_at DESC
    `
    return rawRows.map((r) => ({
      id: r.id, title: r.title, notes: r.notes,
      goalId: r.goal_id, milestoneId: r.milestone_id,
      dueDate: r.due_date, scheduledDate: r.scheduled_date,
      priority: r.priority, status: r.status, completedAt: r.completed_at,
      estimatedPomodoros: r.estimated_pomodoros, actualPomodoros: r.actual_pomodoros,
      parentIncrement: r.parent_increment, repeatType: r.repeat_type,
      sortOrder: r.sort_order, createdAt: r.created_at, updatedAt: r.updated_at,
      goalTitle: r.goal_title ?? null,
      goalColor: r.goal_color ?? null,
      completedToday: r.completed_today === null ? null : !!r.completed_today
    }))
  },

  async create(input: TaskInput): Promise<TaskDTO> {
    if (input.goalId != null) {
      const g = await prisma.goal.findUnique({ where: { id: input.goalId } })
      if (!g) throw new Error('关联目标不存在')
      if (g.level !== 'small') throw new Error('任务只能关联到小目标')
    }
    const now = new Date().toISOString()
    const created = await prisma.task.create({
      data: {
        title: input.title,
        notes: input.notes ?? null,
        goalId: input.goalId ?? null,
        milestoneId: input.milestoneId ?? null,
        dueDate: input.dueDate ?? null,
        scheduledDate: input.scheduledDate ?? null,
        priority: input.priority ?? 1,
        status: 'pending',
        estimatedPomodoros: input.estimatedPomodoros ?? 0,
        actualPomodoros: 0,
        parentIncrement: input.parentIncrement ?? 0,
        repeatType: input.repeatType ?? 'none',
        sortOrder: 0,
        createdAt: now,
        updatedAt: now
      },
      include: { goal: true }
    })
    return toDTO(created)
  },

  async update(id: number, patch: Partial<TaskInput> & { status?: string }): Promise<TaskDTO> {
    const current = await prisma.task.findUnique({ where: { id } })
    if (!current) throw new Error('Task not found')
    if (patch.goalId !== undefined && patch.goalId !== null) {
      const g = await prisma.goal.findUnique({ where: { id: patch.goalId } })
      if (!g) throw new Error('关联目标不存在')
      if (g.level !== 'small') throw new Error('任务只能关联到小目标')
    }

    const nextCompletedAt =
      patch.status === 'completed' && current.status !== 'completed'
        ? new Date().toISOString()
        : patch.status === 'pending'
          ? null
          : current.completedAt

    const updated = await prisma.$transaction(async (tx) => {
      const updated = await tx.task.update({
        where: { id },
        data: {
          title: patch.title ?? current.title,
          notes: patch.notes !== undefined ? patch.notes : current.notes,
          goalId: patch.goalId !== undefined ? patch.goalId ?? null : current.goalId,
          milestoneId: patch.milestoneId !== undefined ? patch.milestoneId ?? null : current.milestoneId,
          dueDate: patch.dueDate !== undefined ? patch.dueDate ?? null : current.dueDate,
          scheduledDate: patch.scheduledDate !== undefined ? patch.scheduledDate ?? null : current.scheduledDate,
          priority: patch.priority !== undefined ? patch.priority : current.priority,
          status: patch.status ?? current.status,
          completedAt: nextCompletedAt,
          estimatedPomodoros: patch.estimatedPomodoros !== undefined ? patch.estimatedPomodoros : current.estimatedPomodoros,
          actualPomodoros: current.actualPomodoros,
          parentIncrement: patch.parentIncrement !== undefined ? patch.parentIncrement : current.parentIncrement,
          repeatType: patch.repeatType ?? current.repeatType,
          sortOrder: patch.sortOrder !== undefined ? patch.sortOrder : current.sortOrder,
          updatedAt: new Date().toISOString()
        },
        include: { goal: true }
      })

      // 一次性任务:status 翻转时同步父目标 current_value
      if (
        updated.repeatType === 'none' &&
        updated.parentIncrement > 0 &&
        updated.goalId
      ) {
        if (patch.status === 'completed' && current.status !== 'completed') {
          await tx.goal.update({
            where: { id: updated.goalId },
            data: { currentValue: { increment: updated.parentIncrement } }
          })
        } else if (patch.status === 'pending' && current.status === 'completed') {
          await tx.goal.update({
            where: { id: updated.goalId },
            data: { currentValue: { decrement: updated.parentIncrement } }
          })
        }
      }

      return updated
    })

    return toDTO(updated)
  },

  async remove(id: number): Promise<void> {
    await prisma.task.delete({ where: { id } })
  },

  async reorder(ids: number[]): Promise<void> {
    await prisma.$transaction(
      ids.map((id, idx) =>
        prisma.task.update({ where: { id }, data: { sortOrder: idx } })
      )
    )
  },

  async toggleCompletion(taskId: number, dateKey: string): Promise<{ completed: boolean }> {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: { goalId: true, parentIncrement: true }
    })
    if (!task) throw new Error('Task not found')

    const existing = await prisma.taskCompletion.findUnique({
      where: { taskId_completedDate: { taskId, completedDate: dateKey } }
    })

    if (existing) {
      await prisma.$transaction(async (tx) => {
        await tx.taskCompletion.delete({ where: { id: existing.id } })
        if (task.parentIncrement > 0 && task.goalId) {
          await tx.goal.update({
            where: { id: task.goalId },
            data: { currentValue: { decrement: task.parentIncrement } }
          })
        }
      })
      return { completed: false }
    }

    await prisma.$transaction(async (tx) => {
      await tx.taskCompletion.create({
        data: { taskId, completedDate: dateKey, createdAt: new Date().toISOString() }
      })
      if (task.parentIncrement > 0 && task.goalId) {
        await tx.goal.update({
          where: { id: task.goalId },
          data: { currentValue: { increment: task.parentIncrement } }
        })
      }
    })
    return { completed: true }
  },

  async ensureDailyFocus(date: string): Promise<{ taskId: number | null; isManual: boolean }> {
    const existing = await prisma.dailyFocus.findUnique({ where: { date } })
    if (existing) {
      if (existing.isManual === 1) {
        return { taskId: existing.taskId, isManual: true }
      }
      const t = await prisma.task.findUnique({
        where: { id: existing.taskId },
        select: { status: true, scheduledDate: true }
      })
      if (t && t.status === 'pending' && t.scheduledDate === date) {
        return { taskId: existing.taskId, isManual: false }
      }
    }

    // 推荐新任务:有目标 > 高优先级 > 早截止日
    const candidates = await prisma.$queryRaw<{ id: number }[]>`
      SELECT t.id FROM tasks t
      LEFT JOIN goals g ON g.id = t.goal_id AND g.status = 'active'
      WHERE t.scheduled_date = ${date} AND t.status = 'pending'
      ORDER BY
        (t.goal_id IS NOT NULL) DESC,
        t.priority DESC,
        t.due_date IS NULL, t.due_date,
        t.id ASC
      LIMIT 1
    `
    const candidate = candidates[0]

    if (!candidate) {
      await prisma.dailyFocus.deleteMany({ where: { date } })
      return { taskId: null, isManual: false }
    }

    await prisma.dailyFocus.upsert({
      where: { date },
      create: { date, taskId: candidate.id, isManual: 0, setAt: new Date().toISOString() },
      update: { taskId: candidate.id, isManual: 0, setAt: new Date().toISOString() }
    })
    return { taskId: candidate.id, isManual: false }
  },

  async setDailyFocus(input: { date: string; taskId: number | null }): Promise<void> {
    if (input.taskId == null) {
      await prisma.dailyFocus.deleteMany({ where: { date: input.date } })
      return
    }
    await prisma.dailyFocus.upsert({
      where: { date: input.date },
      create: { date: input.date, taskId: input.taskId, isManual: 1, setAt: new Date().toISOString() },
      update: { taskId: input.taskId, isManual: 1, setAt: new Date().toISOString() }
    })
  }
}
