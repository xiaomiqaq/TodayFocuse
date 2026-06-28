import { prisma } from '../../lib/prisma'
import type { Idea } from '@prisma/client'
import type { IdeaInput } from '../../../../shared/schemas/idea'

export const ideasService = {
  async list(): Promise<Idea[]> {
    return prisma.idea.findMany({ orderBy: { createdAt: 'desc' } })
  },

  async create(input: IdeaInput): Promise<Idea> {
    const now = new Date().toISOString()
    return prisma.idea.create({
      data: {
        content: input.content,
        color: input.color ?? '#6366f1',
        createdAt: now,
        updatedAt: now
      }
    })
  },

  async update(id: number, patch: Partial<IdeaInput>): Promise<Idea> {
    return prisma.idea.update({
      where: { id },
      data: { ...patch, updatedAt: new Date().toISOString() }
    })
  },

  async remove(id: number): Promise<void> {
    await prisma.idea.delete({ where: { id } })
  }
}
