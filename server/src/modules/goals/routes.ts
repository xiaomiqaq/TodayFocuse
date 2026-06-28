import { FastifyPluginAsync } from 'fastify'
import { goalInputSchema } from '../../../../shared/schemas/goal'
import { goalsService } from './service'

export const goalsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/goals', async () => {
    return goalsService.list()
  })

  app.post('/goals', async (request, reply) => {
    const input = goalInputSchema.parse(request.body)
    const goal = await goalsService.create(input)
    reply.code(201)
    return goal
  })

  app.put('/goals/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id)
    if (!Number.isFinite(id)) {
      reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: '无效的 id' } })
      return
    }
    const patch = goalInputSchema.partial().parse(request.body)
    const goal = await goalsService.update(id, patch)
    return goal
  })

  app.delete('/goals/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id)
    if (!Number.isFinite(id)) {
      reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: '无效的 id' } })
      return
    }
    await goalsService.remove(id)
    reply.code(204).send()
  })
}
