import { prisma } from '../../lib/prisma'
import type { PomodoroSession } from '@prisma/client'
import type { PomodoroInput, PomodoroFilter } from '../../../../shared/schemas/pomodoro'

export interface PomodoroSessionDTO {
  id: number
  taskId: number | null
  goalId: number | null
  startedAt: string
  completedAt: string | null
  durationMinutes: number
  type: 'focus' | 'short_break' | 'long_break'
  cancelled: boolean
}

function toDTO(p: PomodoroSession): PomodoroSessionDTO {
  return {
    id: p.id,
    taskId: p.taskId,
    goalId: p.goalId,
    startedAt: p.startedAt,
    completedAt: p.completedAt,
    durationMinutes: p.durationMinutes,
    type: p.type as PomodoroSessionDTO['type'],
    cancelled: p.cancelled !== 0
  }
}

export const pomodoroService = {
  async list(filter: PomodoroFilter): Promise<PomodoroSessionDTO[]> {
    const rows = await prisma.pomodoroSession.findMany({
      where: {
        ...(filter.from ? { startedAt: { gte: filter.from } } : {}),
        ...(filter.to ? { startedAt: { lte: filter.to } } : {})
      },
      orderBy: { startedAt: 'desc' }
    })
    return rows.map(toDTO)
  },

  async save(input: PomodoroInput): Promise<PomodoroSessionDTO> {
    // started_at 由 duration 反推 (matches electron/main/ipc/pomodoro.ts:33)
    const startedAt = new Date(Date.now() - input.durationMinutes * 60 * 1000).toISOString()
    const cancelled = input.cancelled ? 1 : 0

    const created = await prisma.$transaction(async (tx) => {
      const session = await tx.pomodoroSession.create({
        data: {
          taskId: input.taskId ?? null,
          goalId: input.goalId ?? null,
          startedAt,
          completedAt: input.completedAt,
          durationMinutes: input.durationMinutes,
          type: input.type,
          cancelled
        }
      })
      // 同步累加任务的实际番茄钟数 (matches electron/main/ipc/pomodoro.ts:47-50)
      if (input.taskId && !input.cancelled && input.type === 'focus') {
        await tx.task.update({
          where: { id: input.taskId },
          data: { actualPomodoros: { increment: 1 } }
        })
      }
      return session
    })

    return toDTO(created)
  }
}
