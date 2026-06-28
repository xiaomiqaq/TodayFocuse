import { FastifyPluginAsync } from 'fastify'
import fp from 'fastify-plugin'
import { env } from '../lib/env'

const plugin: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('/api/v1/health')) return
    if (!request.url.startsWith('/api/')) return

    const auth = request.headers.authorization
    if (!auth || !auth.startsWith('Bearer ')) {
      reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: '缺少 Bearer token' } })
      return
    }
    const token = auth.slice(7)
    if (token !== env.API_TOKEN) {
      reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: 'token 不正确' } })
      return
    }
  })
}

export const authPlugin = fp(plugin, { name: 'auth' })
