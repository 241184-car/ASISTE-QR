/**
 * Credenciales de Firebase Admin provenientes de variables de entorno.
 *
 * Vercel y otros paneles guardan el JSON de la cuenta de servicio de formas
 * distintas: en una sola línea, "stringificado" (con comillas envolventes) o
 * con la clave privada en `\n` literales. Aquí se normaliza todo antes de
 * pasarlo a `cert()`, para evitar errores de OpenSSL poco claros en runtime.
 */

export type ServiceAccountInput = {
  projectId: string | null
  clientEmail: string
  privateKey: string
}

export type ServiceAccountSource = 'service-account-json' | 'split-env'

export type ServiceAccountCredentials = {
  account: ServiceAccountInput
  source: ServiceAccountSource
}

export class ServiceAccountError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ServiceAccountError'
  }
}

function stripBom(value: string): string {
  return value.charCodeAt(0) === 0xfeff ? value.slice(1) : value
}

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length < 2) return trimmed
  const first = trimmed[0]
  const last = trimmed[trimmed.length - 1]
  if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseJsonObject(raw: string): Record<string, unknown> {
  const text = stripBom(raw).trim()
  if (!text) {
    throw new ServiceAccountError('Firebase Admin: FIREBASE_SERVICE_ACCOUNT_JSON está vacío.')
  }

  for (const candidate of [text, stripOuterQuotes(text)]) {
    try {
      const parsed: unknown = JSON.parse(candidate)
      if (isRecord(parsed)) return parsed
      // JSON "stringificado": el valor es otro JSON en texto.
      if (typeof parsed === 'string') {
        const nested: unknown = JSON.parse(stripOuterQuotes(parsed))
        if (isRecord(nested)) return nested
      }
    } catch {
      // Se prueba el siguiente candidato.
    }
  }

  throw new ServiceAccountError(
    'Firebase Admin: FIREBASE_SERVICE_ACCOUNT_JSON no contiene JSON válido. Revisa comillas y saltos de línea.',
  )
}

function pickString(record: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim().length > 0) return value.trim()
  }
  return null
}

/** Convierte saltos de línea escapados (`\n`) o CRLF en saltos reales. */
export function normalizePrivateKey(value: string): string {
  const unquoted = stripOuterQuotes(stripBom(value))
  const unescaped = unquoted.replace(/\\r\\n|\\n|\\r/g, '\n').replace(/\r\n?/g, '\n')
  return unescaped.endsWith('\n') ? unescaped : `${unescaped}\n`
}

function parsePrivateKey(value: string): string {
  const privateKey = normalizePrivateKey(value)
  if (!privateKey.includes('-----BEGIN') || !privateKey.includes('PRIVATE KEY-----')) {
    throw new ServiceAccountError(
      'Firebase Admin: private_key no parece una clave PEM (se espera "-----BEGIN PRIVATE KEY-----").',
    )
  }
  return privateKey
}

/** Acepta JSON plano, JSON con comillas envolventes o JSON doblemente codificado. */
export function parseServiceAccountJson(raw: string): ServiceAccountInput {
  const record = parseJsonObject(raw)
  const clientEmail = pickString(record, ['client_email', 'clientEmail'])
  const privateKeyRaw = pickString(record, ['private_key', 'privateKey'])

  if (!clientEmail) {
    throw new ServiceAccountError('Firebase Admin: la cuenta de servicio no incluye client_email.')
  }
  if (!privateKeyRaw) {
    throw new ServiceAccountError('Firebase Admin: la cuenta de servicio no incluye private_key.')
  }

  return {
    projectId: pickString(record, ['project_id', 'projectId']),
    clientEmail,
    privateKey: parsePrivateKey(privateKeyRaw),
  }
}

/**
 * Prioriza `FIREBASE_SERVICE_ACCOUNT_JSON`; si no existe, acepta las variables
 * separadas `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`. Devuelve `null`
 * cuando no hay credenciales explícitas y corresponde usar ADC o el emulador.
 */
export function readServiceAccountFromEnv(
  env: Record<string, string | undefined> = process.env,
): ServiceAccountCredentials | null {
  const json = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()
  if (json) {
    return {
      source: 'service-account-json',
      account: parseServiceAccountJson(json),
    }
  }

  const clientEmail = env.FIREBASE_CLIENT_EMAIL?.trim() ?? ''
  const privateKey = env.FIREBASE_PRIVATE_KEY?.trim() ?? ''
  if (clientEmail || privateKey) {
    if (!clientEmail || !privateKey) {
      throw new ServiceAccountError(
        'Firebase Admin: FIREBASE_CLIENT_EMAIL y FIREBASE_PRIVATE_KEY deben configurarse juntas.',
      )
    }
    return {
      source: 'split-env',
      account: {
        projectId: env.FIREBASE_PROJECT_ID?.trim() || null,
        clientEmail,
        privateKey: parsePrivateKey(privateKey),
      },
    }
  }

  return null
}
