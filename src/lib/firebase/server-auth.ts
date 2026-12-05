import 'server-only'
import type { DecodedIdToken } from 'firebase-admin/auth'
import { isAppRole, type AppRole } from '@/shared/types/roles'
import { getAdminAuth } from './admin'

export class HttpError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
  }
}

/**
 * Identidad ya verificada en el servidor. El rol proviene EXCLUSIVAMENTE del
 * custom claim del token, nunca del cuerpo de la petición.
 */
export type ServerActor = {
  uid: string
  email: string | null
  emailVerified: boolean
  role: AppRole | null
  token: DecodedIdToken
}

function readBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  return match?.[1]?.trim() || null
}

export async function verifyRequestActor(
  request: Request,
  { checkRevoked = false }: { checkRevoked?: boolean } = {},
): Promise<ServerActor> {
  const token = readBearerToken(request)
  if (!token) {
    throw new HttpError(401, 'unauthenticated', 'Falta el token de sesión.')
  }

  let decoded: DecodedIdToken
  try {
    decoded = await getAdminAuth().verifyIdToken(token, checkRevoked)
  } catch {
    throw new HttpError(401, 'invalid-token', 'La sesión no es válida o expiró.')
  }

  return {
    uid: decoded.uid,
    email: decoded.email ?? null,
    emailVerified: decoded.email_verified === true,
    role: isAppRole(decoded.role) ? decoded.role : null,
    token: decoded,
  }
}

export function requireRoles(actor: ServerActor, roles: readonly AppRole[]): AppRole {
  if (!actor.role || !roles.includes(actor.role)) {
    throw new HttpError(403, 'forbidden', 'No tienes permisos para realizar esta operación.')
  }
  return actor.role
}

export function requireVerifiedEmail(actor: ServerActor): void {
  if (!actor.emailVerified) {
    throw new HttpError(403, 'email-not-verified', 'Debes verificar tu correo antes de continuar.')
  }
}
