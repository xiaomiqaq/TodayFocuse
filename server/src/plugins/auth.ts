import { FastifyPluginAsync } from 'fastify'
import fp from 'fastify-plugin'
import { env } from '../lib/env'

// 本地回环地址跳过鉴权,部署到外网时所有请求都校验
const LOCAL_HOSTNAMES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
function isLocal(ip: string | undefined): boolean {
  if (!ip) return false
  if (LOCAL_HOSTNAMES.has(ip)) return true
  // 容器/内网部署时,docker 网段也算本地(可选,生产环境 nginx 转发场景)
  return false
}

const plugin: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('/api/v1/health')) return
    if (!request.url.startsWith('/api/')) return

    // 本地开发:localhost 请求跳过鉴权
    if (isLocal(request.ip)) return

    // API_TOKEN 未设:任何外部请求都拒绝(避免误开放)
    if (!env.API_TOKEN) {
      reply.code(503).send({
        error: { code: 'SERVER_MISCONFIGURED', message: 'API_TOKEN 未配置,外部访问被拒' }
      })
      return
    }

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
