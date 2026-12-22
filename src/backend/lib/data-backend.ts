import 'server-only'
import { isFirebaseEmulator } from '@/backend/lib/firebase/admin'

/**
 * Interruptor de convivencia Firestore -> PostgreSQL.
 *
 * Mientras `DATA_BACKEND` no sea `postgres`, la aplicación sigue leyendo y
 * escribiendo Firestore exactamente como antes. Al activarlo en Vercel (con
 * `DATABASE_URL` configurada), los servicios ya migrados usan PostgreSQL y
 * caen a Firestore solo si el registro aún no existe en la base relacional.
 *
 * Las pruebas con emuladores nunca tocan PostgreSQL: el entorno de emulador
 * mantiene Firestore como fuente para no escribir en Neon desde las pruebas.
 */
export function isPostgresBackendEnabled(): boolean {
  return (
    process.env.DATA_BACKEND === 'postgres' &&
    Boolean(process.env.DATABASE_URL) &&
    !isFirebaseEmulator()
  )
}
