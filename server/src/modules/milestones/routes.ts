import { FastifyPluginAsync } from 'fastify'
import { milestoneInputSchema } from '../../../../shared/schemas/milestone'
import { milestonesService } from './service'

export const milestonesRoutes: FastifyPluginAsync = async (app) => {
  app.get('/goals/:goalId/milestones', async (request) => {
    const goalId = Number((request.params as { goalId: string }).goalId)
    return milestonesService.listByGoal(goalId)
  })

  app.post('/milestones', async (request, reply) => {
    const input = milestoneInputSchema.parse(request.body)
    const m = await milestonesService.create(input)
    reply.code(201)
    return m
  })

  app.put('/milestones/:id', async (request) => {
    const id = Number((request.params as { id: string }).id)
    const patch = milestoneInputSchema.partial().parse(request.body)
    return milestonesService.update(id, patch)
  })

  app.delete('/milestones/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id)
    await milestonesService.remove(id)
    reply.code(204).send()
  })
}
