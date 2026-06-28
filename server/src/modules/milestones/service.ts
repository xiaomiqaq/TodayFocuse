import { prisma } from '../../lib/prisma'
import type { Milestone } from '@prisma/client'
import type { MilestoneInput } from '../../../../shared/schemas/milestone'

// Prisma model uses Int (0/1); renderer expects boolean. Convert at the boundary.
export interface MilestoneDTO {
  id: number
  goalId: number
  title: string
  dueDate: string | null
  completed: boolean
  sortOrder: number
  createdAt: string
}

function toDTO(m: Milestone): MilestoneDTO {
  return {
    id: m.id,
    goalId: m.goalId,
    title: m.title,
    dueDate: m.dueDate,
    completed: m.completed !== 0,
    sortOrder: m.sortOrder,
    createdAt: m.createdAt
  }
}

export const milestonesService = {
  async listByGoal(goalId: number): Promise<MilestoneDTO[]> {
    const rows = await prisma.milestone.findMany({
      where: { goalId },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }]
    })
    return rows.map(toDTO)
  },

  async create(input: MilestoneInput): Promise<MilestoneDTO> {
    const created = await prisma.milestone.create({
      data: {
        goalId: input.goalId,
        title: input.title,
        dueDate: input.dueDate ?? null,
        completed: input.completed ? 1 : 0,
        sortOrder: input.sortOrder ?? 0,
        createdAt: new Date().toISOString()
      }
    })
    return toDTO(created)
  },

  async update(id: number, patch: Partial<MilestoneInput>): Promise<MilestoneDTO> {
    const data: Record<string, unknown> = {}
    if (patch.title !== undefined) data.title = patch.title
    if (patch.dueDate !== undefined) data.dueDate = patch.dueDate
    if (patch.sortOrder !== undefined) data.sortOrder = patch.sortOrder
    if (patch.completed !== undefined) data.completed = patch.completed ? 1 : 0
    const updated = await prisma.milestone.update({ where: { id }, data })
    return toDTO(updated)
  },

  async remove(id: number): Promise<void> {
    await prisma.milestone.delete({ where: { id } })
  }
}
