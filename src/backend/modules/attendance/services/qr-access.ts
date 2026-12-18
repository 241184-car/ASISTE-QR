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

  const account = await getAdminFirestore().collection(COLLECTIONS.users).doc(actor.uid).get()
  if (account.get('status') !== 'activo' || account.get('role') !== actor.role) {
    throw new HttpError(
      403,
      'inactive-account',
      'La cuenta debe estar activa y conservar su rol vigente para emitir o monitorear el código QR.',
    )
  }
  return actor
}
