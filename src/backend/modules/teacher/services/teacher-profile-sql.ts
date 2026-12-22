import 'server-only'
import { getPrisma } from '@/backend/lib/db'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import { resolveTeacherDepartment } from '@/shared/constants/departments'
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
 * Equivalente SQL de `createOwnTeacherProfile`: completa el perfil académico
 * del docente recién registrado usando la tabla `teachers` de PostgreSQL.
 *
 * Mantiene las mismas reglas que la versión Firestore: solo el propio docente,
 * departamento de la lista cerrada, estado `pendiente` o `activo` y reintentos
 * idénticos idempotentes. Es un ejemplo funcional para migrar el resto de
 * servicios de Firestore a Prisma.
 */
export async function createOwnTeacherProfileSql(
  actor: ServerActor,
  input: Record<string, unknown>,
): Promise<{ id: string; created: boolean }> {
  requireRoles(actor, TEACHER_ROLES)
  const code = cleanCode(input.code)
  const department = resolveTeacherDepartment(input.department)
  if (!department) {
    throw new HttpError(400, 'invalid-argument', 'Selecciona un departamento académico válido.')
  }

  const db = getPrisma()

  return db.$transaction(async (transaction) => {
    const user = await transaction.user.findUnique({ where: { uid: actor.uid } })
    if (
      !user ||
      user.role !== 'docente' ||
      (user.status !== 'pendiente' && user.status !== 'activo')
    ) {
      throw new HttpError(
        403,
        'inactive-account',
        'La cuenta docente debe estar pendiente o activa para completar su perfil.',
      )
    }

    const existing = await transaction.teacher.findUnique({ where: { uid: actor.uid } })
    if (existing) {
      if (existing.code === code && existing.department === department) {
        return { id: actor.uid, created: false }
      }
      throw new HttpError(
        409,
        'profile-exists',
        'El perfil docente ya existe; un administrador debe actualizarlo.',
      )
    }

    await transaction.teacher.create({
      data: {
        uid: actor.uid,
        code,
        fullName: normalizeText(user.fullName) || user.fullName.trim(),
        email: user.email.trim().toLowerCase(),
        department,
        status: user.status,
        legacyId: null,
      },
    })
    return { id: actor.uid, created: true }
  })
}
