import { FastifyPluginAsync } from 'fastify'
import { taskInputSchema, taskFilterSchema } from '../../../../shared/schemas/task'
import { tasksService } from './service'

export const tasksRoutes: FastifyPluginAsync = async (app) => {
  app.get('/tasks', async (request) => {
    const query = request.query as Record<string, unknown>
    if (typeof query.goalId === 'string' && query.goalId !== '') {
      query.goalId = Number(query.goalId)
    }
    const filter = taskFilterSchema.parse(query)
    return tasksService.list(filter)
  })

  app.post('/tasks', async (request, reply) => {
    const input = taskInputSchema.parse(request.body)
    const task = await tasksService.create(input)
    reply.code(201)
    return task
  })

  app.put('/tasks/:id', async (request) => {
    const id = Number((request.params as { id: string }).id)
    const patch = taskInputSchema.partial().parse(request.body)
    return tasksService.update(id, patch)
  })

  app.delete('/tasks/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id)
    await tasksService.remove(id)
    reply.code(204).send()
  })

  app.post('/tasks/reorder', async (request) => {
    const { ids } = request.body as { ids: number[] }
    if (!Array.isArray(ids)) throw new Error('ids 必须是数组')
    await tasksService.reorder(ids)
    return { ok: true }
  })

  app.post('/tasks/:id/toggle-completion', async (request) => {
    const id = Number((request.params as { id: string }).id)
    const { dateKey } = request.body as { dateKey: string }
    if (!dateKey) throw new Error('dateKey 不能为空')
    return tasksService.toggleCompletion(id, dateKey)
  })

  app.get('/daily-focus/:date', async (request) => {
    const date = (request.params as { date: string }).date
    return tasksService.ensureDailyFocus(date)
  })

  app.put('/daily-focus', async (request) => {
    const input = request.body as { date: string; taskId: number | null }
    await tasksService.setDailyFocus(input)
    return { ok: true }
  })
}
