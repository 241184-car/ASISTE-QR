import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Token QR determinista por franja de tiempo.
 *
 * Formato: `AQ1.<slotBase36>.<sessionId>.<macBase64Url>`
 *
 * El MAC es `HMAC-SHA256(secreto, "AQ1|<sessionId>|<slot>|<ventanaSegundos>")`.
 * El token no se guarda en Firestore: la validez se deriva de la firma y de la
 * franja actual calculada con la hora del servidor.
 */

export const QR_TOKEN_VERSION = 'AQ1' as const
export const QR_WINDOW_SECONDS = 30
export const QR_MIN_WINDOW_SECONDS = 5
export const QR_MAX_WINDOW_SECONDS = 300
export const QR_MIN_SECRET_BYTES = 32

const MAX_TOKEN_LENGTH = 256
const ID_PART = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/
const SLOT_PART = /^[0-9a-z]{1,12}$/
const MAC_PART = /^[A-Za-z0-9_-]{43}$/
const BASE64_PART = /^[A-Za-z0-9+/]+={0,2}$/
const BASE64URL_PART = /^[A-Za-z0-9_-]+={0,2}$/

export class QrSecretError extends Error {
  constructor(message = 'El secreto QR no es válido.') {
    super(message)
    this.name = 'QrSecretError'
  }
}

export type QrTokenFailureReason =
  | 'malformed'
  | 'unsupported-version'
  | 'invalid-session'
  | 'invalid-secret'
  | 'bad-signature'
  | 'expired'
  | 'future'

export type QrSlotState = {
  slot: number
  slotStart: Date
  expiresAt: Date
  windowSeconds: number
}

export type QrTokenIssue = QrSlotState & {
  version: typeof QR_TOKEN_VERSION
  sessionId: string
  token: string
}

export type QrTokenVerification =
  | ({ ok: true; sessionId: string } & QrSlotState)
  | { ok: false; reason: QrTokenFailureReason }

function assertWindowSeconds(value: number): number {
  if (!Number.isInteger(value) || value < QR_MIN_WINDOW_SECONDS || value > QR_MAX_WINDOW_SECONDS) {
    throw new RangeError(
      `La ventana QR debe ser un entero entre ${QR_MIN_WINDOW_SECONDS} y ${QR_MAX_WINDOW_SECONDS} segundos.`,
    )
  }
  return value
}

function assertValidDate(value: Date, label: string): Date {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new TypeError(`${label} no es una fecha válida.`)
  }
  return value
}

function assertSessionId(value: string): string {
  if (typeof value !== 'string' || !ID_PART.test(value)) {
    throw new TypeError('El identificador de sesión del token no es válido.')
  }
  return value
}

/**
 * Decodifica el secreto base64/base64url y exige al menos 32 bytes aleatorios.
 * El valor real solo debe existir en el servidor (`QR_TOKEN_SECRET`).
 */
export function decodeQrSecret(secret: string): Buffer {
  if (typeof secret !== 'string') {
    throw new QrSecretError('El secreto QR debe ser una cadena en base64.')
  }
  const value = secret.trim()
  if (value.length < 43 || value.length > 512) {
    throw new QrSecretError('El secreto QR debe tener al menos 32 bytes en base64.')
  }
  if (!BASE64_PART.test(value) && !BASE64URL_PART.test(value)) {
    throw new QrSecretError('El secreto QR no está codificado en base64/base64url.')
  }

  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const bytes = Buffer.from(normalized, 'base64')
  if (bytes.length < QR_MIN_SECRET_BYTES) {
    throw new QrSecretError('El secreto QR debe tener al menos 32 bytes en base64.')
  }
  return bytes
}

/** Franja actual y límites calculados con la hora del servidor. */
export function qrSlotState(now: Date, windowSeconds = QR_WINDOW_SECONDS): QrSlotState {
  const current = assertValidDate(now, 'La hora del servidor')
  const window = assertWindowSeconds(windowSeconds)
  const windowMs = window * 1000
  const slot = Math.floor(current.getTime() / windowMs)
  return {
    slot,
    slotStart: new Date(slot * windowMs),
    expiresAt: new Date((slot + 1) * windowMs),
    windowSeconds: window,
  }
}

function tokenMessage(sessionId: string, slot: number, windowSeconds: number): string {
  return `${QR_TOKEN_VERSION}|${sessionId}|${slot}|${windowSeconds}`
}

function signToken(key: Buffer, sessionId: string, slot: number, windowSeconds: number): string {
  return createHmac('sha256', key)
    .update(tokenMessage(sessionId, slot, windowSeconds), 'utf8')
    .digest('base64url')
}

export function createQrToken(input: {
  secret: string
  sessionId: string
  now?: Date
  windowSeconds?: number
}): QrTokenIssue {
  const key = decodeQrSecret(input.secret)
  const sessionId = assertSessionId(input.sessionId)
  const windowSeconds = input.windowSeconds ?? QR_WINDOW_SECONDS
  const now = input.now ?? new Date()
  const slotState = qrSlotState(now, windowSeconds)
  const mac = signToken(key, sessionId, slotState.slot, slotState.windowSeconds)

  return {
    version: QR_TOKEN_VERSION,
    sessionId,
    token: `${QR_TOKEN_VERSION}.${slotState.slot.toString(36)}.${sessionId}.${mac}`,
    ...slotState,
  }
}

function fail(reason: QrTokenFailureReason): QrTokenVerification {
  return { ok: false, reason }
}

/**
 * Verifica firma y franja. La política es estricta: solo se acepta la franja
 * actual; un token de la franja anterior o de una franja futura se rechaza.
 */
export function verifyQrToken(input: {
  secret: string
  token: string
  now?: Date
  windowSeconds?: number
}): QrTokenVerification {
  if (typeof input.token !== 'string' || input.token.length === 0) {
    return fail('malformed')
  }
  if (input.token.length > MAX_TOKEN_LENGTH) return fail('malformed')

  let key: Buffer
  try {
    key = decodeQrSecret(input.secret)
  } catch {
    return fail('invalid-secret')
  }

  const parts = input.token.split('.')
  if (parts.length !== 4) return fail('malformed')

  const [version, slotPart, sessionId, mac] = parts
  if (version !== QR_TOKEN_VERSION) return fail('unsupported-version')
  if (!ID_PART.test(sessionId)) return fail('invalid-session')
  if (!SLOT_PART.test(slotPart) || !MAC_PART.test(mac)) return fail('malformed')

  const slot = Number.parseInt(slotPart, 36)
  if (!Number.isSafeInteger(slot) || slot < 0) return fail('malformed')

  const windowSeconds = input.windowSeconds ?? QR_WINDOW_SECONDS
  let window: number
  try {
    window = assertWindowSeconds(windowSeconds)
  } catch {
    return fail('malformed')
  }

  const expected = signToken(key, sessionId, slot, window)
  const providedBuffer = Buffer.from(mac, 'base64url')
  const expectedBuffer = Buffer.from(expected, 'base64url')
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return fail('bad-signature')
  }

  const now = input.now ?? new Date()
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return fail('malformed')

  const current = qrSlotState(now, window)
  if (slot > current.slot) return fail('future')
  if (slot < current.slot) return fail('expired')
  if (now.getTime() >= current.expiresAt.getTime()) return fail('expired')

  return {
    ok: true,
    sessionId,
    slot,
    slotStart: current.slotStart,
    expiresAt: current.expiresAt,
    windowSeconds: current.windowSeconds,
  }
}
