import 'server-only'
import { getAdminAuth } from '@/backend/lib/firebase/admin'
import { getPrisma } from '@/backend/lib/db'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import { resolveTeacherDepartment } from '@/shared/constants/departments'
import { isAccountStatus, type AccountStatus } from '@/shared/models/academic'
import { assertIdPart } from '@/shared/models/ids'
import { normalizeText } from '@/shared/text/utf8'
import { isAppRole, type AppRole } from '@/shared/types/roles'
import { isRegistrationRole, type RegistrationRole } from '@/shared/validation/registration'

const ADMIN_ONLY: readonly AppRole[] = ['administrador']
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function badRequest(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function conflict(message: string): never {
  throw new HttpError(409, 'conflict', message)
}

function isUniqueError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

/**
 * Cuenta de aplicación almacenada en PostgreSQL junto con su perfil académico.
 * Conserva el mismo contrato que los mappers de Firestore (`AppUser`,
 * `TeacherProfile`, `StudentProfile`).
 */
export async function getAccountSql(uid: string) {
  return getPrisma().user.findUnique({
    where: { uid },
    include: { teacher: true, student: true },
  })
}

/**
 * Devuelve el perfil mínimo que consume la sesión del cliente (`AppProfile`).
 */
export async function loadAccountProfileSql(uid: string) {
  const account = await getPrisma().user.findUnique({ where: { uid } })
  if (!account || !isAppRole(account.role)) return null
  return {
    uid: account.uid,
    fullName: account.fullName,
    email: account.email,
    role: account.role,
    status: account.status,
    emailVerified: account.emailVerified,
  }
}

function cleanRegistrationCode(value: unknown): string {
  if (typeof value !== 'string')
    badRequest('Ingresa tu código institucional (entre 1 y 40 caracteres).')
  const code = normalizeText(value)
  if (code.length === 0 || code.length > 40) {
    badRequest('Ingresa tu código institucional (entre 1 y 40 caracteres).')
  }
  return code
}

/**
 * Registra en PostgreSQL la cuenta de aplicación y su perfil académico a
 * partir de la identidad ya verificada de Firebase Auth.
 *
 * Reemplaza la escritura directa del cliente en `users/{uid}` y la llamada
 * posterior a `students/{uid}` / `teachers/{uid}`. Los docentes quedan
 * `pendiente` de aprobación administrativa y los estudiantes `activo`; los
 * reintentos idénticos son idempotentes.
 */
export async function registerAccountSql(
  actor: ServerActor,
  input: Record<string, unknown>,
): Promise<{
  uid: string
  role: RegistrationRole
  status: 'activo' | 'pendiente'
  created: boolean
}> {
  if (!isRegistrationRole(input.role)) {
    badRequest('Selecciona un rol válido (estudiante o docente).')
  }
  const role = input.role
  const fullName = normalizeText(typeof input.fullName === 'string' ? input.fullName : '')
  if (fullName.length < 2 || fullName.length > 120) {
    badRequest('Escribe tu nombre completo (entre 2 y 120 caracteres).')
  }
  const code = cleanRegistrationCode(input.code)
  const email = (actor.email ?? '').trim().toLowerCase()
  if (!EMAIL_PATTERN.test(email)) {
    badRequest('El correo no tiene un formato válido.')
  }

  let areaField: 'program' | 'department'
  let area: string
  if (role === 'docente') {
    const department = resolveTeacherDepartment(input.department)
    if (!department) badRequest('Selecciona un departamento académico válido.')
    areaField = 'department'
    area = department
  } else {
    const program = normalizeText(typeof input.program === 'string' ? input.program : '')
    if (program.length < 2 || program.length > 120) {
      badRequest('Escribe tu programa o carrera (entre 2 y 120 caracteres).')
    }
    areaField = 'program'
    area = program
  }

  const status: 'activo' | 'pendiente' = role === 'docente' ? 'pendiente' : 'activo'
  const db = getPrisma()

  try {
    return await db.$transaction(async (transaction) => {
      const existing = await transaction.user.findUnique({
        where: { uid: actor.uid },
        include: { teacher: true, student: true },
      })

      if (existing) {
        const sameAccount =
          existing.email === email &&
          existing.fullName === fullName &&
          existing.role === role &&
          existing.status === status
        if (!sameAccount) conflict('La cuenta ya existe con datos distintos.')
        const profile = role === 'docente' ? existing.teacher : existing.student
        if (profile) {
          const sameProfile =
            profile.code === code &&
            profile.fullName === fullName &&
            profile.email === email &&
            (role === 'docente'
              ? (profile as typeof existing.teacher)?.department === area
              : (profile as typeof existing.student)?.program === area)
          if (!sameProfile) conflict('El perfil académico ya existe con otros datos.')
          return { uid: actor.uid, role, status, created: false }
        }
      }

      if (!existing) {
        await transaction.user.create({
          data: {
            uid: actor.uid,
            fullName,
            email,
            role,
            status,
            emailVerified: actor.emailVerified,
            legacyId: null,
          },
        })
      }

      if (role === 'docente') {
        await transaction.teacher.create({
          data: {
            uid: actor.uid,
            code,
            fullName,
            email,
            department: area,
            status,
            legacyId: null,
          },
        })
      } else {
        await transaction.student.create({
          data: {
            uid: actor.uid,
            code,
            fullName,
            email,
            program: area,
            status,
            legacyId: null,
          },
        })
      }

      return { uid: actor.uid, role, status, created: true }
    })
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (isUniqueError(error)) conflict('Ya existe una cuenta con ese correo electrónico.')
    throw error
  }
}

/**
 * Equivalente SQL de `createOwnStudentProfile`: completa el perfil académico
 * del estudiante recién registrado con las mismas reglas e idempotencia.
 */
export async function createOwnStudentProfileSql(
  actor: ServerActor,
  input: Record<string, unknown>,
): Promise<{ id: string; created: boolean }> {
  requireRoles(actor, ['estudiante'])
  const code = typeof input.code === 'string' ? normalizeText(input.code) : ''
  if (code.length === 0 || code.length > 40) {
    badRequest('El código institucional debe tener entre 1 y 40 caracteres.')
  }
  const program = typeof input.program === 'string' ? normalizeText(input.program) : ''
  if (program.length === 0 || program.length > 120) {
    badRequest('El programa debe tener entre 1 y 120 caracteres.')
  }

  const db = getPrisma()
  return db.$transaction(async (transaction) => {
    const user = await transaction.user.findUnique({ where: { uid: actor.uid } })
    if (!user || user.role !== 'estudiante' || user.status !== 'activo') {
      throw new HttpError(403, 'inactive-account', 'La cuenta estudiantil debe estar activa.')
    }

    const existing = await transaction.student.findUnique({ where: { uid: actor.uid } })
    if (existing) {
      if (existing.code === code && existing.program === program) {
        return { id: actor.uid, created: false }
      }
      throw new HttpError(
        409,
        'profile-exists',
        'El perfil académico ya existe; un administrador debe actualizarlo.',
      )
    }

    await transaction.student.create({
      data: {
        uid: actor.uid,
        code,
        fullName: user.fullName.trim(),
        email: user.email.trim().toLowerCase(),
        program,
        status: 'activo',
        legacyId: null,
      },
    })
    return { id: actor.uid, created: true }
  })
}

/**
 * Cambia rol y estado de una cuenta (solo el llamador debe sincronizar los
 * custom claims y revocar tokens en Firebase Auth).
 */
export async function assignUserRoleSql(
  actor: ServerActor,
  input: { uid: string; role: AppRole; status: AccountStatus },
): Promise<{ uid: string; role: AppRole; status: AccountStatus }> {
  requireRoles(actor, ADMIN_ONLY)
  if (!isAppRole(input.role) || !isAccountStatus(input.status)) {
    badRequest('El rol o el estado no son válidos.')
  }
  const uid = assertIdPart(input.uid, 'uid')
  const db = getPrisma()
  return db.$transaction(async (transaction) => {
    const user = await transaction.user.findUnique({ where: { uid } })
    if (!user) throw new HttpError(404, 'not-found', 'El usuario no existe.')
    await transaction.user.update({
      where: { uid },
      data: { role: input.role, status: input.status },
    })
    return { uid, role: input.role, status: input.status }
  })
}

export type TeacherReviewSqlResult = {
  uid: string
  status: 'activo' | 'inactivo'
  changed: boolean
}

/**
 * Activa o desactiva a un docente en `users` y su perfil `teachers` dentro de
 * una transacción. La sincronización de claims queda en el servicio llamador.
 */
export async function setTeacherAccountStatusSql(
  actor: ServerActor,
  rawUid: string,
  nextStatus: 'activo' | 'inactivo',
): Promise<TeacherReviewSqlResult> {
  requireRoles(actor, ADMIN_ONLY)
  const uid = assertIdPart(rawUid, 'uid')
  const db = getPrisma()

  const changed = await db.$transaction(async (transaction) => {
    const user = await transaction.user.findUnique({
      where: { uid },
      include: { teacher: true },
    })
    if (!user) throw new HttpError(404, 'not-found', 'El usuario no existe.')
    if (user.role !== 'docente') {
      throw new HttpError(
        409,
        'account-role-mismatch',
        'La cuenta no tiene rol docente; no se puede aprobar ni desactivar como docente.',
      )
    }
    let updated = false
    if (user.status !== nextStatus) {
      await transaction.user.update({ where: { uid }, data: { status: nextStatus } })
      updated = true
    }
    if (user.teacher && user.teacher.status !== nextStatus) {
      await transaction.teacher.update({ where: { uid }, data: { status: nextStatus } })
      updated = true
    }
    return updated
  })

  return { uid, status: nextStatus, changed }
}

/**
 * Equivalente SQL de `saveAcademicProfile` del panel administrador. Mantiene
 * las comprobaciones contra Firebase Auth (cuenta habilitada y rol del claim)
 * y valida que la cuenta de aplicación tenga el mismo rol.
 */
export async function saveAcademicProfileSql(
  actor: ServerActor,
  data: Record<string, unknown>,
): Promise<void> {
  requireRoles(actor, ADMIN_ONLY)
  const uidRaw = typeof data.uid === 'string' ? data.uid.trim() : ''
  let uid: string
  try {
    uid = assertIdPart(uidRaw, 'uid')
  } catch {
    return badRequest('Revisa el campo uid.')
  }
  const codeRaw = typeof data.code === 'string' ? normalizeText(data.code) : ''
  if (!codeRaw || codeRaw.length > 40) return badRequest('Revisa el campo code.')
  const rawArea = typeof data.area === 'string' ? normalizeText(data.area) : ''
  if (!rawArea || rawArea.length > 120) return badRequest('Revisa el campo area.')
  const kind = data.kind
  if (kind !== 'teachers' && kind !== 'students') {
    return badRequest('El tipo de perfil no es válido.')
  }

  const authUser = await getAdminAuth()
    .getUser(uid)
    .catch((error: unknown) => {
      if ((error as { code?: string }).code === 'auth/user-not-found') {
        throw new HttpError(404, 'not-found', 'La cuenta no existe en Authentication.')
      }
      throw error
    })
  const claim = authUser.customClaims?.role
  const role = kind === 'teachers' ? 'docente' : 'estudiante'
  if (authUser.disabled || (claim !== role && !(claim === undefined && role === 'estudiante'))) {
    throw new HttpError(
      409,
      'account-role-mismatch',
      'La cuenta debe estar habilitada y tener el rol del perfil.',
    )
  }

  const area = kind === 'teachers' ? resolveTeacherDepartment(rawArea) : rawArea
  if (!area) return badRequest('Selecciona un departamento académico válido de la lista.')
  if (!authUser.email) {
    throw new HttpError(
      409,
      'invalid-account',
      'La cuenta necesita un perfil de aplicación válido y del mismo rol.',
    )
  }

  const db = getPrisma()
  await db.$transaction(async (transaction) => {
    const user = await transaction.user.findUnique({ where: { uid } })
    if (
      !user ||
      user.role !== role ||
      !isAccountStatus(user.status) ||
      typeof user.fullName !== 'string'
    ) {
      throw new HttpError(
        409,
        'invalid-account',
        'La cuenta necesita un perfil de aplicación válido y del mismo rol.',
      )
    }
    if (kind === 'teachers') {
      await transaction.teacher.upsert({
        where: { uid },
        create: {
          uid,
          code: codeRaw,
          fullName: user.fullName,
          email: authUser.email!,
          department: area,
          status: user.status,
          legacyId: null,
        },
        update: {
          code: codeRaw,
          fullName: user.fullName,
          email: authUser.email!,
          department: area,
          status: user.status,
        },
      })
    } else {
      await transaction.student.upsert({
        where: { uid },
        create: {
          uid,
          code: codeRaw,
          fullName: user.fullName,
          email: authUser.email!,
          program: area,
          status: user.status,
          legacyId: null,
        },
        update: {
          code: codeRaw,
          fullName: user.fullName,
          email: authUser.email!,
          program: area,
          status: user.status,
        },
      })
    }
  })
}
