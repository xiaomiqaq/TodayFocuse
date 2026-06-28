import 'dotenv/config'
import { buildApp } from './app'
import { env } from './lib/env'

async function main() {
  const app = await buildApp()
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' })
    app.log.info(`server listening on http://localhost:${env.PORT}`)
  } catch (err) {
    app.log.error(err)
    process.exit(1)
  }
}

main()
