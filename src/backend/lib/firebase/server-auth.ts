import 'server-only'
import type { DecodedIdToken } from 'firebase-admin/auth'
import { isAppRole, type AppRole } from '@/shared/types/roles'
import { logServerError } from '@/backend/lib/observability'
import { COLLECTIONS } from '@/shared/models/collections'
import { getAdminAuth, getAdminFirestore } from './admin'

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
 * Identidad ya verificada en el servidor. El rol se lee del custom claim del
 * token; si falta o difiere del perfil administrativo `users/{uid}`, el
 * servidor reconcilia el claim y aplica el rol vigente del perfil.
 */
export type ServerActor = {
  uid: string
  email: string | null
  emailVerified: boolean
  role: AppRole | null
  token: DecodedIdToken
}

/**
 * El registro público crea `users/{uid}` como estudiante activo o docente
 * pendiente sin poder fijar custom claims, y los cambios de rol del
 * administrador escriben primero el perfil. Reconciliar evita exigir un paso
 * manual con Admin SDK: el documento (solo modificable por el administrador o
 * el servidor) es la fuente del rol y el claim se mantiene alineado para
 * Firestore Security Rules. Las cuentas no activas (por ejemplo, docentes
 * pendientes de aprobación) no reciben custom claim de docente.
 */
async function reconcileRoleClaim(
  uid: string,
  claimedRole: AppRole | null,
): Promise<AppRole | null> {
  let profileRole: AppRole | null = null
  let active = false
  try {
    const snapshot = await getAdminFirestore().collection(COLLECTIONS.users).doc(uid).get()
    const stored = snapshot.exists ? snapshot.get('role') : null
    profileRole = isAppRole(stored) ? stored : null
    active = snapshot.exists && snapshot.get('status') === 'activo'
  } catch (error) {
    logServerError('server-auth', error, { uid })
  }

  if (!profileRole || profileRole === claimedRole) return claimedRole
  if (!active) return profileRole

  try {
    await getAdminAuth().setCustomUserClaims(uid, { role: profileRole })
    console.info('[server-auth] custom claim sincronizado con el perfil', {
      uid,
      role: profileRole,
    })
  } catch (error) {
    logServerError('server-auth', error, { uid, action: 'set-custom-claims' })
  }
  return profileRole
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

  const claimedRole = isAppRole(decoded.role) ? decoded.role : null
  const role = await reconcileRoleClaim(decoded.uid, claimedRole)

  return {
    uid: decoded.uid,
    email: decoded.email ?? null,
    emailVerified: decoded.email_verified === true,
    role,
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
