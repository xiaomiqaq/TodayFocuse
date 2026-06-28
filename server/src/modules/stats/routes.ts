import { FastifyPluginAsync } from 'fastify'
import { statsService } from './service'

export const statsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/stats', async (request) => {
    const { from, to } = request.query as { from?: string; to?: string }
    if (!from || !to) throw new Error('from 和 to 不能为空')
    return statsService.range(from, to)
  })
}
