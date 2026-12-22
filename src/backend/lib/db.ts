import 'server-only'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/generated/prisma/client'

/**
 * Cliente Prisma de PostgreSQL para los servicios de servidor.
 *
 * Se crea de forma perezosa para que el build de Next.js no intente abrir una
 * conexión cuando aún no se ha ejecutado ninguna consulta, y se reutiliza en
 * desarrollo para no agotar el pool con el hot reload.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error('Falta configurar DATABASE_URL para conectar con PostgreSQL.')
  }

  const adapter = new PrismaPg({ connectionString, connectionTimeoutMillis: 10_000 })
  return new PrismaClient({
    adapter,
    // Neon puede tardar en despertar el cómputo; evita que la primera
    // transacción falle por el `maxWait` por defecto de 2 s.
    transactionOptions: { maxWait: 10_000, timeout: 15_000 },
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })
}

export function getPrisma(): PrismaClient {
  globalForPrisma.prisma ??= createPrismaClient()
  return globalForPrisma.prisma
}
