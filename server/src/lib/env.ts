import { z } from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  API_TOKEN: z.string().min(16, 'API_TOKEN must be at least 16 chars'),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGIN: z.string().default('*'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development')
})

export const env = envSchema.parse(process.env)
