import { FastifyPluginAsync, FastifyError } from 'fastify'
import { ZodError } from 'zod'

export const errorPlugin: FastifyPluginAsync = async (app) => {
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
