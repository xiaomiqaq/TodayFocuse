import { FastifyPluginAsync } from 'fastify'
import { reviewInputSchema } from '../../../../shared/schemas/review'
import { reviewsService } from './service'

export const reviewsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/reviews/:date', async (request) => {
    const date = (request.params as { date: string }).date
    return (await reviewsService.getByDate(date)) ?? null
  })

  app.put('/reviews', async (request) => {
    const input = reviewInputSchema.parse(request.body)
    return reviewsService.upsert(input)
  })
}
