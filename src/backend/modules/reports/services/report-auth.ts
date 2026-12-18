import 'server-only'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import {
  HttpError,
  requireRoles,
  requireVerifiedEmail,
  verifyRequestActor,
  type ServerActor,
} from '@/backend/lib/firebase/server-auth'
import { COLLECTIONS } from '@/shared/models/collections'

const STAFF = ['administrador', 'docente'] as const

export async function verifyAttendanceReportActor(request: Request): Promise<ServerActor> {
  const actor = await verifyRequestActor(request, { checkRevoked: true })
  requireVerifiedEmail(actor)
  requireRoles(actor, STAFF)

  const account = await getAdminFirestore().collection(COLLECTIONS.users).doc(actor.uid).get()
  if (account.get('status') !== 'activo' || account.get('role') !== actor.role) {
    throw new HttpError(403, 'inactive-account', 'La cuenta de personal debe estar activa.')
  }
  return actor
}
