import { FastifyPluginAsync } from 'fastify'
import fp from 'fastify-plugin'
import cors from '@fastify/cors'
import { env } from '../lib/env'

const plugin: FastifyPluginAsync = async (app) => {
  await app.register(cors, {
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',')
  })
}

export const corsPlugin = fp(plugin, { name: 'cors' })
