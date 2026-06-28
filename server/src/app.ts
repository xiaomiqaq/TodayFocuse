import Fastify, { FastifyInstance } from 'fastify'
import { authPlugin } from './plugins/auth'
import { errorPlugin } from './plugins/error'
import { corsPlugin } from './plugins/cors'
import { goalsRoutes } from './modules/goals/routes'
import { ideasRoutes } from './modules/ideas/routes'
import { milestonesRoutes } from './modules/milestones/routes'
import { pomodoroRoutes } from './modules/pomodoro/routes'
import { reviewsRoutes } from './modules/reviews/routes'
import { statsRoutes } from './modules/stats/routes'
import { tasksRoutes } from './modules/tasks/routes'

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: process.env.NODE_ENV === 'production' ? 'info' : 'debug'
    }
  })

  await app.register(errorPlugin)
  await app.register(corsPlugin)
  await app.register(authPlugin)

  app.get('/api/v1/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString()
  }))

  await app.register(goalsRoutes, { prefix: '/api/v1' })
  await app.register(ideasRoutes, { prefix: '/api/v1' })
  await app.register(milestonesRoutes, { prefix: '/api/v1' })
  await app.register(pomodoroRoutes, { prefix: '/api/v1' })
  await app.register(reviewsRoutes, { prefix: '/api/v1' })
  await app.register(statsRoutes, { prefix: '/api/v1' })
  await app.register(tasksRoutes, { prefix: '/api/v1' })

  return app
}
