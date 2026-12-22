import { existsSync } from 'node:fs'
import { config } from 'dotenv'
import { defineConfig } from 'prisma/config'

// En desarrollo la URL real vive en .env.local (como en Next.js) y Prisma init
// crea un .env de ejemplo; le damos prioridad a .env.local sin machacar las
// variables de entorno que Vercel inyecta en producción.
if (existsSync('.env.local')) {
  config({ path: '.env.local', override: true })
}
config()

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  // La CLI (db push / migrate) usa la conexión directa si está disponible;
  // el runtime de la app usa DATABASE_URL (pooled) mediante el adaptador pg.
  datasource: {
    url: process.env['DATABASE_URL_UNPOOLED'] || process.env['DATABASE_URL'],
  },
})
