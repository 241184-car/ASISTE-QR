import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { getPrisma } from '@/backend/lib/db'

/**
 * Errores transitorios de concurrencia en PostgreSQL/Prisma: conflicto de
 * serialización o una clave única creada en paralelo (IDs deterministas).
 */
export function isRetryableSqlConflict(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false
  const code = (error as { code?: unknown }).code
  return code === 'P2034' || code === 'P2002'
}

/**
 * Ejecuta una transacción serializable con reintentos acotados para que dos
 * solicitudes simultáneas con IDs deterministas se resuelvan de forma idempotente.
 */
export async function runSerializableTransaction<T>(
  fn: (transaction: Prisma.TransactionClient) => Promise<T>,
  attempts = 4,
): Promise<T> {
  const db = getPrisma()
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await db.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      })
    } catch (error) {
      lastError = error
      if (!isRetryableSqlConflict(error) || attempt === attempts - 1) throw error
    }
  }
  throw lastError
}
