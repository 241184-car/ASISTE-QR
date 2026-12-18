import 'server-only'
import { isFirebaseEmulator } from '@/backend/lib/firebase/admin'
import { EMULATOR_QR_SECRET } from '@/backend/qr/emulator-secret'
import { decodeQrSecret } from '@/backend/qr/token'

/**
 * Secreto de emuladores. No es un secreto de producción: solo se usa cuando
 * Firestore/Auth apuntan a un emulador local o fuera de producción.
 */
export { EMULATOR_QR_SECRET }

/**
 * Devuelve el secreto HMAC del token QR. En producción exige
 * `QR_TOKEN_SECRET` (base64, mínimo 32 bytes) y falla cerrado si falta.
 */
export function getQrTokenSecret(): string {
  const configured = process.env.QR_TOKEN_SECRET?.trim()
  if (configured) {
    decodeQrSecret(configured)
    return configured
  }

  if (isFirebaseEmulator() || process.env.NODE_ENV !== 'production') {
    return EMULATOR_QR_SECRET
  }

  throw new Error('QR_TOKEN_SECRET no está configurado en el servidor.')
}
