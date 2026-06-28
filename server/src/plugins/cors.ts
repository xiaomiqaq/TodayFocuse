import { FastifyPluginAsync } from 'fastify'
import cors from '@fastify/cors'
import { env } from '../lib/env'

export const corsPlugin: FastifyPluginAsync = async (app) => {
  await app.register(cors, {
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',')
  })
}
