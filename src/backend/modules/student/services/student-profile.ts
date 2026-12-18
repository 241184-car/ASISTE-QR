import 'server-only'
import { FieldValue } from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import { COLLECTIONS } from '@/shared/models/collections'

const STUDENT_ROLES = ['estudiante'] as const

function cleanText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'invalid-argument', `${label} es obligatorio.`)
  }
  const trimmed = value.trim().replace(/\s+/g, ' ')
  if (trimmed.length === 0 || trimmed.length > max) {
    throw new HttpError(400, 'invalid-argument', `${label} debe tener entre 1 y ${max} caracteres.`)
  }
  return trimmed
}

/**
 * Completa el perfil académico del estudiante que se acaba de registrar.
 *
 * El registro público no puede escribir `students/{uid}` (Security Rules lo
 * reservan al servidor), así que el formulario envía su código institucional y
 * programa a este comando autenticado. Solo el propio estudiante puede crear su
 * perfil, una vez, y los reintentos con los mismos datos son idempotentes.
 */
export async function createOwnStudentProfile(
  actor: ServerActor,
  input: Record<string, unknown>,
): Promise<{ id: string; created: boolean }> {
  requireRoles(actor, STUDENT_ROLES)
  const code = cleanText(input.code, 'El código institucional', 40)
  const program = cleanText(input.program, 'El programa', 120)
  const db = getAdminFirestore()
  const userRef = db.collection(COLLECTIONS.users).doc(actor.uid)
  const profileRef = db.collection(COLLECTIONS.students).doc(actor.uid)

  return db.runTransaction(async (transaction) => {
    const [user, profile] = await transaction.getAll(userRef, profileRef)
    const account = user.data()
    if (
      !user.exists ||
      account?.role !== 'estudiante' ||
      account?.status !== 'activo' ||
      typeof account?.fullName !== 'string' ||
      typeof account?.email !== 'string'
    ) {
      throw new HttpError(403, 'inactive-account', 'La cuenta estudiantil debe estar activa.')
    }

    if (profile.exists) {
      const existing = profile.data()
      if (existing?.code === code && existing?.program === program) {
        return { id: actor.uid, created: false }
      }
      throw new HttpError(
        409,
        'profile-exists',
        'El perfil académico ya existe; un administrador debe actualizarlo.',
      )
    }

    transaction.create(profileRef, {
      uid: actor.uid,
      code,
      fullName: account.fullName.trim(),
      email: account.email.trim().toLowerCase(),
      program,
      status: 'activo',
      legacyId: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { id: actor.uid, created: true }
  })
}
