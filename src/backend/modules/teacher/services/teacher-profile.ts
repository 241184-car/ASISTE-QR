import 'server-only'
import { FieldValue } from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import { resolveTeacherDepartment } from '@/shared/constants/departments'
import { COLLECTIONS } from '@/shared/models/collections'
import { normalizeText } from '@/shared/text/utf8'

const TEACHER_ROLES = ['docente'] as const

function cleanCode(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'invalid-argument', 'El código institucional es obligatorio.')
  }
  const code = normalizeText(value)
  if (code.length === 0 || code.length > 40) {
    throw new HttpError(
      400,
      'invalid-argument',
      'El código institucional debe tener entre 1 y 40 caracteres.',
    )
  }
  return code
}

/**
 * Completa el perfil académico del docente que se acaba de registrar.
 *
 * El registro público no puede escribir `teachers/{uid}` (Security Rules lo
 * reservan al servidor), así que el formulario envía su código institucional y
 * departamento a este comando autenticado. Solo el propio docente puede crear
 * su perfil, una vez, con un departamento de la lista cerrada y el mismo
 * estado (`pendiente` o `activo`) de su cuenta. Los reintentos idénticos son
 * idempotentes.
 */
export async function createOwnTeacherProfile(
  actor: ServerActor,
  input: Record<string, unknown>,
): Promise<{ id: string; created: boolean }> {
  requireRoles(actor, TEACHER_ROLES)
  const code = cleanCode(input.code)
  const department = resolveTeacherDepartment(input.department)
  if (!department) {
    throw new HttpError(400, 'invalid-argument', 'Selecciona un departamento académico válido.')
  }

  const db = getAdminFirestore()
  const userRef = db.collection(COLLECTIONS.users).doc(actor.uid)
  const profileRef = db.collection(COLLECTIONS.teachers).doc(actor.uid)

  return db.runTransaction(async (transaction) => {
    const [user, profile] = await transaction.getAll(userRef, profileRef)
    const account = user.data()
    if (
      !user.exists ||
      account?.role !== 'docente' ||
      (account?.status !== 'pendiente' && account?.status !== 'activo') ||
      typeof account?.fullName !== 'string' ||
      typeof account?.email !== 'string'
    ) {
      throw new HttpError(
        403,
        'inactive-account',
        'La cuenta docente debe estar pendiente o activa para completar su perfil.',
      )
    }

    if (profile.exists) {
      const existing = profile.data()
      if (existing?.code === code && existing?.department === department) {
        return { id: actor.uid, created: false }
      }
      throw new HttpError(
        409,
        'profile-exists',
        'El perfil docente ya existe; un administrador debe actualizarlo.',
      )
    }

    transaction.create(profileRef, {
      uid: actor.uid,
      code,
      fullName: normalizeText(account.fullName) || account.fullName.trim(),
      email: account.email.trim().toLowerCase(),
      department,
      status: account.status,
      legacyId: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { id: actor.uid, created: true }
  })
}
