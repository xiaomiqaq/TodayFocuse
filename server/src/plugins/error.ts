import { FastifyPluginAsync, FastifyError } from 'fastify'
import fp from 'fastify-plugin'
import { ZodError } from 'zod'

const plugin: FastifyPluginAsync = async (app) => {
  app.setErrorHandler((err: FastifyError | ZodError | Error, request, reply) => {
    if (err instanceof ZodError) {
      reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: err.errors[0]?.message ?? '校验失败',
          details: err.errors
        }
      })
      return
    }
    request.log.error(err)
    reply.code(500).send({
      error: { code: 'INTERNAL_ERROR', message: '服务端错误' }
    })
  })
}

export const errorPlugin = fp(plugin, { name: 'error' })
