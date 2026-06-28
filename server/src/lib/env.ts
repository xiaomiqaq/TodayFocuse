import { z } from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  // 本地 localhost 免鉴权;部署到外网时必须设,否则外部请求被拒
  API_TOKEN: z.string().default(''),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGIN: z.string().default('*'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development')
})

export const env = envSchema.parse(process.env)
