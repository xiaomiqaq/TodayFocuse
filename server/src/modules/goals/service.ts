import { prisma } from '../../lib/prisma'
import type { Goal } from '@prisma/client'
import type { GoalInput } from '../../../../shared/schemas/goal'

export const goalsService = {
  async list(): Promise<Goal[]> {
    return prisma.goal.findMany({
      orderBy: [{ status: 'asc' }, { endDate: 'asc' }]
    })
  },

  async getById(id: number): Promise<Goal | null> {
    return prisma.goal.findUnique({ where: { id } })
  },

  async create(input: GoalInput): Promise<Goal> {
    const now = new Date().toISOString()
    return prisma.goal.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        level: input.level,
        parentId: input.parentId ?? null,
        parentWeight: input.parentWeight ?? 0,
        targetValue: input.targetValue ?? null,
        currentValue: input.currentValue ?? 0,
        startDate: input.startDate,
        endDate: input.endDate,
        color: input.color,
        createdAt: now,
        updatedAt: now
      }
    })
  },

  async update(id: number, patch: Partial<GoalInput>): Promise<Goal> {
    return prisma.goal.update({
      where: { id },
      data: {
        ...patch,
        updatedAt: new Date().toISOString()
      }
    })
  },

  async remove(id: number): Promise<void> {
    await prisma.goal.delete({ where: { id } })
  }
}
