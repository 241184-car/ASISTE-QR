import 'server-only'
import { requireActiveAccount } from '@/backend/lib/identity-store'
import {
  requireRoles,
  requireVerifiedEmail,
  verifyRequestActor,
  type ServerActor,
} from '@/backend/lib/firebase/server-auth'
import type { AppRole } from '@/shared/types/roles'

const QR_STAFF: readonly AppRole[] = ['administrador', 'docente', 'monitor']

/**
 * Verifica al personal autorizado a emitir tokens QR y consultar el monitor.
 *
 * El rol se toma del custom claim ya reconciliado por `verifyRequestActor` con
 * `users/{uid}.role`; nunca de datos enviados por el navegador. La cuenta debe
 * estar activa y conservar el rol vigente incluso si el claim sigue vigente.
 */
export async function verifyQrStaff(request: Request): Promise<ServerActor> {
  const actor = await verifyRequestActor(request, { checkRevoked: true })
  const role = requireRoles(actor, QR_STAFF)
  if (role !== 'monitor') requireVerifiedEmail(actor)

  await requireActiveAccount(actor.uid, {
    role: actor.role,
    message:
      'La cuenta debe estar activa y conservar su rol vigente para emitir o monitorear el código QR.',
  })
  return actor
}
