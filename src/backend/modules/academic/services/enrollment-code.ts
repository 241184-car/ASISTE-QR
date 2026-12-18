import { randomBytes } from 'node:crypto'

/**
 * Alfabeto sin caracteres ambiguos (0/O, 1/I) para que el código de matrícula
 * se pueda dictar o escribir a mano sin confusiones. Su longitud (32) divide
 * exactamente 256, por lo que el muestreo con `randomBytes` no tiene sesgo.
 */
export const ENROLLMENT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const ENROLLMENT_CODE_LENGTH = 8
export const ENROLLMENT_CODE_MIN_LENGTH = 6
export const ENROLLMENT_CODE_MAX_LENGTH = 8

const ENROLLMENT_CODE_PATTERN = /^[A-Z0-9]{6,8}$/

/**
 * Normaliza el código recibido (sin espacios, guiones ni minúsculas) y lo
 * valida. Devuelve `null` si no cumple el formato de 6 a 8 alfanuméricos.
 */
export function normalizeEnrollmentCode(value: string): string | null {
  const normalized = value.trim().toUpperCase().replace(/[\s-]/g, '')
  return ENROLLMENT_CODE_PATTERN.test(normalized) ? normalized : null
}

/** Genera un código aleatorio criptográfico de 8 caracteres. */
export function generateEnrollmentCode(): string {
  const bytes = randomBytes(ENROLLMENT_CODE_LENGTH)
  let code = ''
  for (let index = 0; index < ENROLLMENT_CODE_LENGTH; index += 1) {
    code += ENROLLMENT_CODE_ALPHABET[bytes[index] % ENROLLMENT_CODE_ALPHABET.length]
  }
  return code
}
