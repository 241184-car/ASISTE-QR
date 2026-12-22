import 'server-only'
import { requireActiveAccount } from '@/backend/lib/identity-store'
import {
  requireRoles,
  requireVerifiedEmail,
  verifyRequestActor,
  type ServerActor,
} from '@/backend/lib/firebase/server-auth'

const STAFF = ['administrador', 'docente'] as const

export async function verifyAttendanceReportActor(request: Request): Promise<ServerActor> {
  const actor = await verifyRequestActor(request, { checkRevoked: true })
  requireVerifiedEmail(actor)
  requireRoles(actor, STAFF)

  await requireActiveAccount(actor.uid, {
    role: actor.role,
    message: 'La cuenta de personal debe estar activa.',
  })
  return actor
}
