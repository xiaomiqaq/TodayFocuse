import { FastifyPluginAsync, FastifyError } from 'fastify'
import fp from 'fastify-plugin'

interface ZodErrorLike {
  name: 'ZodError'
  issues: Array<{ message: string }>
}

function isZodError(err: unknown): err is ZodErrorLike {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { name?: string }).name === 'ZodError' &&
    Array.isArray((err as { issues?: unknown }).issues)
  )
}

const plugin: FastifyPluginAsync = async (app) => {
  app.setErrorHandler((err: FastifyError | Error, request, reply) => {
    if (isZodError(err)) {
      reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: err.issues[0]?.message ?? '校验失败',
          details: err.issues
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
