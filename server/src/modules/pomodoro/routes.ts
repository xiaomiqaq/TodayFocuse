import { FastifyPluginAsync } from 'fastify'
import { pomodoroInputSchema, pomodoroFilterSchema } from '../../../../shared/schemas/pomodoro'
import { pomodoroService } from './service'

export const pomodoroRoutes: FastifyPluginAsync = async (app) => {
  app.get('/pomodoro', async (request) => {
    const filter = pomodoroFilterSchema.parse(request.query)
    return pomodoroService.list(filter)
  })

  app.post('/pomodoro', async (request, reply) => {
    const input = pomodoroInputSchema.parse(request.body)
    const session = await pomodoroService.save(input)
    reply.code(201)
    return session
  })
}
