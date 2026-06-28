import { FastifyPluginAsync } from 'fastify'
import { ideaInputSchema } from '../../../../shared/schemas/idea'
import { ideasService } from './service'

export const ideasRoutes: FastifyPluginAsync = async (app) => {
  app.get('/ideas', async () => ideasService.list())

  app.post('/ideas', async (request, reply) => {
    const input = ideaInputSchema.parse(request.body)
    const idea = await ideasService.create(input)
    reply.code(201)
    return idea
  })

  app.put('/ideas/:id', async (request) => {
    const id = Number((request.params as { id: string }).id)
    const patch = ideaInputSchema.partial().parse(request.body)
    return ideasService.update(id, patch)
  })

  app.delete('/ideas/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id)
    await ideasService.remove(id)
    reply.code(204).send()
  })
}
