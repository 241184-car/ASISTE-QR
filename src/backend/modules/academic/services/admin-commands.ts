import 'server-only'
import { randomUUID } from 'node:crypto'
import { FieldValue, Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore'
import { getPrisma } from '@/backend/lib/db'
import { getAdminAuth, getAdminFirestore } from '@/backend/lib/firebase/admin'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { readCourse, readEnrollmentRecord } from '@/backend/lib/academic-store'
import { readSchedule } from '@/backend/lib/schedule-store'
import { readStudentProfile, readTeacherProfile } from '@/backend/lib/identity-store'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import {
  assignUserRoleSql,
  setTeacherAccountStatusSql,
} from '@/backend/modules/identity/services/accounts-sql'
import {
  createCourseSql,
  enrollStudentSql,
  regenerateEnrollmentCodeSql,
} from '@/backend/modules/academic/services/catalog-sql'
import {
  closeSessionSql,
  markAttendanceSql,
  openSessionSql,
} from '@/backend/modules/academic/services/session-sql'
import { mapEnrollment } from '@/backend/modules/academic/services/mappers'
import {
  generateEnrollmentCode,
  normalizeEnrollmentCode,
} from '@/backend/modules/academic/services/enrollment-code'
import { isAppRole, type AppRole } from '@/shared/types/roles'
import {
  ACCOUNT_STATUSES,
  ATTENDANCE_ORIGINS,
  ATTENDANCE_STATUSES,
  NOTIFICATION_TYPES,
  isAccountStatus,
  isAttendanceOrigin,
  isAttendanceStatus,
  isNotificationType,
  type AccountStatus,
  type AttendanceOrigin,
  type AttendanceStatus,
  type NotificationType,
} from '@/shared/models/academic'
import {
  ATTENDANCE_SETTINGS_DOC,
  COLLECTIONS,
  SETTINGS_COLLECTION,
} from '@/shared/models/collections'
import { assertIdPart, attendanceDocId, enrollmentDocId, sessionDocId } from '@/shared/models/ids'

const ADMIN_ONLY: readonly AppRole[] = ['administrador']
const STAFF: readonly AppRole[] = ['administrador', 'docente']

function badRequest(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function notFound(message: string): never {
  throw new HttpError(404, 'not-found', message)
}

function conflict(message: string): never {
  throw new HttpError(409, 'conflict', message)
}

function assertDate(value: unknown, label: string): Date {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    badRequest(`${label} no es una fecha válida.`)
  }
  return value
}

function assertText(value: unknown, label: string, max = 200): string {
  if (typeof value !== 'string') badRequest(`${label} es obligatorio.`)
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > max) {
    badRequest(`${label} debe tener entre 1 y ${max} caracteres.`)
  }
  return trimmed
}

function courseOf(snapshot: { data: () => Record<string, unknown> | undefined }): string {
  const data = snapshot.data()
  const courseId = data?.courseId
  if (typeof courseId !== 'string' || !courseId) {
    throw new HttpError(409, 'invalid-document', 'El horario no tiene un curso válido.')
  }
  return courseId
}

/**
 * Cambia el rol y el estado de un usuario.
 *
 * El documento se actualiza primero: la autorización depende de los custom
 * claims, así que nunca se concede un privilegio que la auditoría no registre.
 * La operación es idempotente y se puede reintentar sin efectos dobles.
 */
export async function assignUserRole(
  actor: ServerActor,
  input: { uid: string; role: AppRole; status: AccountStatus },
): Promise<{ uid: string; role: AppRole; status: AccountStatus }> {
  requireRoles(actor, ADMIN_ONLY)

  if (!isAppRole(input.role) || !isAccountStatus(input.status)) {
    badRequest('El rol o el estado no son válidos.')
  }

  const uid = assertIdPart(input.uid, 'uid')
  if (isPostgresBackendEnabled()) {
    const result = await assignUserRoleSql(actor, { uid, role: input.role, status: input.status })
    const auth = getAdminAuth()
    await auth.setCustomUserClaims(uid, { role: input.role })
    await auth.revokeRefreshTokens(uid)
    return result
  }

  const db = getAdminFirestore()
  const userRef = db.collection(COLLECTIONS.users).doc(uid)

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(userRef)
    if (!snapshot.exists) notFound('El usuario no existe.')
    transaction.update(userRef, {
      role: input.role,
      status: input.status,
      updatedAt: FieldValue.serverTimestamp(),
    })
  })

  const auth = getAdminAuth()
  await auth.setCustomUserClaims(uid, { role: input.role })
  await auth.revokeRefreshTokens(uid)

  return { uid, role: input.role, status: input.status }
}

export type TeacherReviewResult = {
  uid: string
  status: 'activo' | 'inactivo'
  changed: boolean
}

async function setTeacherAccountStatus(
  actor: ServerActor,
  rawUid: string,
  nextStatus: 'activo' | 'inactivo',
): Promise<TeacherReviewResult> {
  requireRoles(actor, ADMIN_ONLY)
  const uid = assertIdPart(rawUid, 'uid')
  const db = getAdminFirestore()
  const userRef = db.collection(COLLECTIONS.users).doc(uid)
  const teacherRef = db.collection(COLLECTIONS.teachers).doc(uid)

  let changed: boolean
  if (isPostgresBackendEnabled()) {
    changed = (await setTeacherAccountStatusSql(actor, uid, nextStatus)).changed
  } else {
    const result = await db.runTransaction(async (transaction) => {
      const [user, teacher] = await transaction.getAll(userRef, teacherRef)
      if (!user.exists) notFound('El usuario no existe.')
      if (user.get('role') !== 'docente') {
        throw new HttpError(
          409,
          'account-role-mismatch',
          'La cuenta no tiene rol docente; no se puede aprobar ni desactivar como docente.',
        )
      }
      let updated = false
      if (user.get('status') !== nextStatus) {
        transaction.update(userRef, {
          status: nextStatus,
          updatedAt: FieldValue.serverTimestamp(),
        })
        updated = true
      }
      if (teacher.exists && teacher.get('status') !== nextStatus) {
        transaction.update(teacherRef, {
          status: nextStatus,
          updatedAt: FieldValue.serverTimestamp(),
        })
        updated = true
      }
      return { changed: updated }
    })
    changed = result.changed
  }

  const auth = getAdminAuth()
  if (nextStatus === 'activo') {
    await auth.setCustomUserClaims(uid, { role: 'docente' })
  } else {
    // Un docente rechazado o desactivado conserva su perfil histórico, pero
    // pierde el claim que habilita las reglas de personal hasta nueva revisión.
    await auth.setCustomUserClaims(uid, null)
  }
  await auth.revokeRefreshTokens(uid)

  return { uid, status: nextStatus, changed }
}

/**
 * Aprueba a un docente pendiente (o reactiva uno inactivo): activa la cuenta y
 * su perfil académico, sincroniza el custom claim y revoca tokens previos.
 */
export async function approveTeacherAccount(
  actor: ServerActor,
  input: { uid: string },
): Promise<TeacherReviewResult> {
  return setTeacherAccountStatus(actor, input.uid, 'activo')
}

/**
 * Rechaza a un docente pendiente o desactiva uno activo, en la cuenta y en su
 * perfil docente, retirando el claim de personal.
 */
export async function rejectTeacherAccount(
  actor: ServerActor,
  input: { uid: string },
): Promise<TeacherReviewResult> {
  return setTeacherAccountStatus(actor, input.uid, 'inactivo')
}

export async function createCourse(
  actor: ServerActor,
  input: {
    courseId?: string
    code: string
    name: string
    period: string
    cycle?: string
    section?: string
    teacherUid: string
    enrollmentCode?: string
  },
): Promise<{ id: string; enrollmentCode: string }> {
  requireRoles(actor, ADMIN_ONLY)
  if (isPostgresBackendEnabled()) return createCourseSql(actor, input)

  const db = getAdminFirestore()
  const code = assertText(input.code, 'El código', 40)
  const name = assertText(input.name, 'El nombre', 160)
  const period = assertText(input.period, 'El periodo', 20)
  const teacherUid = assertIdPart(input.teacherUid, 'teacherUid')
  const rawEnrollmentCode = input.enrollmentCode?.trim() ?? ''
  const requestedEnrollmentCode = rawEnrollmentCode
    ? normalizeEnrollmentCode(rawEnrollmentCode)
    : null
  if (rawEnrollmentCode && !requestedEnrollmentCode) {
    badRequest('El código de matrícula debe tener entre 6 y 8 caracteres alfanuméricos.')
  }

  const teacher = await readTeacherProfile(teacherUid)
  if (!teacher) notFound('El docente no existe.')
  if (teacher.status !== 'activo') conflict('El docente debe estar activo.')

  const collection = db.collection(COLLECTIONS.courses)
  const ref = input.courseId
    ? collection.doc(assertIdPart(input.courseId, 'courseId'))
    : collection.doc()

  const fields = {
    code,
    name,
    period,
    cycle: input.cycle?.trim() ?? '',
    section: input.section?.trim() ?? '',
    teacherUid,
  }
  async function createWithEnrollmentCode(enrollmentCode: string) {
    return db.runTransaction(async (transaction) => {
      const courseSnapshot = await transaction.get(ref)
      if (courseSnapshot.exists) {
        const existing = courseSnapshot.data() ?? {}
        const sameFields = Object.entries(fields).every(([key, value]) => existing[key] === value)
        if (!sameFields) conflict('Ya existe un curso distinto con ese identificador.')
        const stored = typeof existing.enrollmentCode === 'string' ? existing.enrollmentCode : ''
        if (stored) {
          if (requestedEnrollmentCode && stored !== requestedEnrollmentCode) {
            conflict('El curso existente tiene otro código de matrícula.')
          }
          return { id: ref.id, enrollmentCode: stored }
        }
        // Curso legado sin código: se asigna el mismo en la transacción.
        const codeRef = db.collection(COLLECTIONS.enrollmentCodes).doc(enrollmentCode)
        const codeSnapshot = await transaction.get(codeRef)
        if (codeSnapshot.exists && codeSnapshot.get('courseId') !== ref.id) {
          throw new HttpError(
            409,
            'enrollment-code-taken',
            'El código de matrícula ya está en uso por otro curso.',
          )
        }
        transaction.update(ref, {
          enrollmentCode,
          updatedAt: FieldValue.serverTimestamp(),
        })
        transaction.set(codeRef, {
          courseId: ref.id,
          createdAt: FieldValue.serverTimestamp(),
        })
        return { id: ref.id, enrollmentCode }
      }

      const codeRef = db.collection(COLLECTIONS.enrollmentCodes).doc(enrollmentCode)
      const codeSnapshot = await transaction.get(codeRef)
      if (codeSnapshot.exists && codeSnapshot.get('courseId') !== ref.id) {
        throw new HttpError(
          409,
          'enrollment-code-taken',
          'El código de matrícula ya está en uso por otro curso.',
        )
      }

      transaction.create(ref, {
        ...fields,
        enrollmentCode,
        status: 'activo',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })
      transaction.set(codeRef, {
        courseId: ref.id,
        createdAt: FieldValue.serverTimestamp(),
      })
      return { id: ref.id, enrollmentCode }
    })
  }

  const maxAttempts = requestedEnrollmentCode ? 1 : 5
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const enrollmentCode = requestedEnrollmentCode ?? generateEnrollmentCode()
    try {
      return await createWithEnrollmentCode(enrollmentCode)
    } catch (error) {
      const collision = error instanceof HttpError && error.code === 'enrollment-code-taken'
      if (!collision || attempt + 1 >= maxAttempts) throw error
    }
  }
  conflict('No se pudo generar un código de matrícula único; intenta de nuevo.')
}

/**
 * Regenera el código de matrícula de un curso. El código anterior deja de ser
 * válido y el nuevo se reserva en la misma transacción para evitar colisiones.
 */
export async function regenerateEnrollmentCode(
  actor: ServerActor,
  input: { courseId: string },
): Promise<{ courseId: string; enrollmentCode: string }> {
  requireRoles(actor, ADMIN_ONLY)
  if (isPostgresBackendEnabled()) return regenerateEnrollmentCodeSql(actor, input)

  const db = getAdminFirestore()
  const courseId = assertIdPart(input.courseId, 'courseId')
  const courseRef = db.collection(COLLECTIONS.courses).doc(courseId)

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const enrollmentCode = generateEnrollmentCode()
    try {
      return await db.runTransaction(async (transaction) => {
        const courseSnapshot = await transaction.get(courseRef)
        if (!courseSnapshot.exists) notFound('El curso no existe.')
        const previous = courseSnapshot.get('enrollmentCode')
        if (previous === enrollmentCode) {
          throw new HttpError(
            409,
            'enrollment-code-taken',
            'No se pudo generar un código de matrícula distinto; intenta de nuevo.',
          )
        }

        const codeRef = db.collection(COLLECTIONS.enrollmentCodes).doc(enrollmentCode)
        const codeSnapshot = await transaction.get(codeRef)
        if (codeSnapshot.exists && codeSnapshot.get('courseId') !== courseId) {
          throw new HttpError(
            409,
            'enrollment-code-taken',
            'El código de matrícula ya está en uso por otro curso.',
          )
        }

        transaction.update(courseRef, {
          enrollmentCode,
          updatedAt: FieldValue.serverTimestamp(),
        })
        transaction.set(codeRef, {
          courseId,
          createdAt: FieldValue.serverTimestamp(),
        })
        if (typeof previous === 'string' && previous && previous !== enrollmentCode) {
          transaction.delete(db.collection(COLLECTIONS.enrollmentCodes).doc(previous))
        }
        return { courseId, enrollmentCode }
      })
    } catch (error) {
      const collision = error instanceof HttpError && error.code === 'enrollment-code-taken'
      if (!collision || attempt === 4) throw error
    }
  }
  conflict('No se pudo regenerar el código de matrícula; intenta de nuevo.')
}

/**
 * Matricula a un estudiante. El ID determinista hace que un reintento no
 * duplique la matrícula y que una matrícula retirada pueda reactivarse.
 */
export type EnrollmentOutcome = { id: string; created: boolean; reactivated: boolean }

/**
 * Aplica la matrícula dentro de una transacción. Se comparte entre la
 * matrícula administrativa y la auto-matrícula del estudiante para conservar
 * las mismas validaciones, ID determinista e idempotencia.
 */
export async function applyEnrollment(
  db: Firestore,
  transaction: Transaction,
  courseIdInput: string,
  studentIdInput: string,
): Promise<EnrollmentOutcome> {
  const courseId = assertIdPart(courseIdInput, 'courseId')
  const studentId = assertIdPart(studentIdInput, 'studentId')
  const id = enrollmentDocId(courseId, studentId)

  const courseSnapshot = await transaction.get(db.collection(COLLECTIONS.courses).doc(courseId))
  if (!courseSnapshot.exists) notFound('El curso no existe.')
  if (courseSnapshot.get('status') !== 'activo') conflict('El curso debe estar activo.')
  const teacherUid = courseSnapshot.data()?.teacherUid
  if (typeof teacherUid !== 'string' || !teacherUid) {
    notFound('El curso no tiene docente asignado.')
  }

  let studentStatus: string | null
  if (isPostgresBackendEnabled()) {
    const student = await readStudentProfile(studentId)
    if (!student) notFound('El estudiante no existe.')
    studentStatus = student.status
  } else {
    const studentSnapshot = await transaction.get(
      db.collection(COLLECTIONS.students).doc(studentId),
    )
    if (!studentSnapshot.exists) notFound('El estudiante no existe.')
    const storedStatus = studentSnapshot.get('status')
    studentStatus = typeof storedStatus === 'string' ? storedStatus : null
  }
  if (studentStatus !== 'activo') conflict('El estudiante debe estar activo.')

  const enrollmentRef = db.collection(COLLECTIONS.enrollments).doc(id)
  const enrollmentSnapshot = await transaction.get(enrollmentRef)

  if (enrollmentSnapshot.exists) {
    const enrollment = mapEnrollment(enrollmentSnapshot.id, enrollmentSnapshot.data())
    if (!enrollment) conflict('La matrícula existente tiene datos inválidos.')
    if (enrollment.status === 'activo') return { id, created: false, reactivated: false }
    if (enrollment.activePeriods.length >= 100) {
      conflict('El historial de matrícula alcanzó su límite de periodos.')
    }
    const reactivatedAt = Timestamp.now()
    transaction.update(enrollmentRef, {
      status: 'activo',
      teacherUid,
      enrolledAt: reactivatedAt,
      activePeriods: [...enrollment.activePeriods, { startedAt: reactivatedAt, endedAt: null }],
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { id, created: false, reactivated: true }
  }

  const enrolledAt = Timestamp.now()
  transaction.set(enrollmentRef, {
    courseId,
    studentId,
    teacherUid,
    status: 'activo',
    enrolledAt,
    activePeriods: [{ startedAt: enrolledAt, endedAt: null }],
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  })
  return { id, created: true, reactivated: false }
}

/**
 * Matricula a un estudiante. El ID determinista hace que un reintento no
 * duplique la matrícula y que una matrícula retirada pueda reactivarse.
 */
export async function enrollStudent(
  actor: ServerActor,
  input: { courseId: string; studentId: string },
): Promise<EnrollmentOutcome> {
  requireRoles(actor, ADMIN_ONLY)
  if (isPostgresBackendEnabled()) return enrollStudentSql(actor, input)

  const courseId = assertIdPart(input.courseId, 'courseId')
  const studentId = assertIdPart(input.studentId, 'studentId')
  const db = getAdminFirestore()

  return db.runTransaction((transaction) => applyEnrollment(db, transaction, courseId, studentId))
}

/**
 * Abre la sesión de una ocurrencia concreta. Una sola sesión por horario y día
 * gracias al ID determinista; repetir la llamada devuelve la existente.
 */
export async function openSession(
  actor: ServerActor,
  input: { scheduleId: string; dateKey: string; startsAt: Date; closesAt: Date },
): Promise<{ id: string; created: boolean; status: string }> {
  requireRoles(actor, STAFF)

  const scheduleId = assertIdPart(input.scheduleId, 'scheduleId')
  const id = sessionDocId(scheduleId, input.dateKey)
  const startsAt = assertDate(input.startsAt, 'startsAt')
  const closesAt = assertDate(input.closesAt, 'closesAt')
  if (closesAt.getTime() <= startsAt.getTime()) {
    badRequest('El cierre debe ser posterior al inicio.')
  }

  const useSql = isPostgresBackendEnabled()
  if (useSql) {
    return openSessionSql(actor, {
      id,
      scheduleId,
      dateKey: input.dateKey,
      startsAt,
      closesAt,
    })
  }
  const db = getAdminFirestore()

  return db.runTransaction(async (transaction) => {
    let courseId: string
    if (useSql) {
      const schedule = await readSchedule(scheduleId)
      if (!schedule) notFound('El horario no existe.')
      courseId = schedule.courseId
    } else {
      const scheduleSnapshot = await transaction.get(
        db.collection(COLLECTIONS.schedules).doc(scheduleId),
      )
      if (!scheduleSnapshot.exists) notFound('El horario no existe.')
      courseId = courseOf(scheduleSnapshot)
    }
    let courseTeacherUid: unknown
    if (useSql) {
      const course = await readCourse(courseId)
      if (!course) notFound('El curso del horario no existe.')
      courseTeacherUid = course.teacherUid
    } else {
      const courseSnapshot = await transaction.get(db.collection(COLLECTIONS.courses).doc(courseId))
      if (!courseSnapshot.exists) notFound('El curso del horario no existe.')
      courseTeacherUid = courseSnapshot.data()?.teacherUid
    }

    if (actor.role === 'docente' && courseTeacherUid !== actor.uid) {
      throw new HttpError(403, 'forbidden', 'No eres el docente responsable de este curso.')
    }
    if (typeof courseTeacherUid !== 'string' || !courseTeacherUid) {
      notFound('El curso no tiene docente asignado.')
    }

    const sessionRef = db.collection(COLLECTIONS.sessions).doc(id)
    const sessionSnapshot = await transaction.get(sessionRef)
    if (sessionSnapshot.exists) {
      const status = sessionSnapshot.data()?.status
      return { id, created: false, status: typeof status === 'string' ? status : 'desconocido' }
    }

    transaction.set(sessionRef, {
      courseId,
      scheduleId,
      teacherUid: courseTeacherUid,
      dateKey: input.dateKey,
      startsAt,
      closesAt,
      status: 'activa',
      openedBy: actor.uid,
      closedAt: null,
      automaticallyPrepared: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })

    return { id, created: true, status: 'activa' }
  })
}

export async function closeSession(
  actor: ServerActor,
  sessionId: string,
): Promise<{ id: string; changed: boolean }> {
  requireRoles(actor, STAFF)

  const id = assertIdPart(sessionId, 'sessionId')
  if (isPostgresBackendEnabled()) return closeSessionSql(actor, id)
  const db = getAdminFirestore()

  return db.runTransaction(async (transaction) => {
    const sessionRef = db.collection(COLLECTIONS.sessions).doc(id)
    const sessionSnapshot = await transaction.get(sessionRef)
    if (!sessionSnapshot.exists) notFound('La sesión no existe.')

    const courseId = sessionSnapshot.data()?.courseId
    if (typeof courseId !== 'string') notFound('La sesión no tiene curso asociado.')

    let courseTeacherUid: unknown
    if (isPostgresBackendEnabled()) {
      const course = await readCourse(courseId)
      if (!course) notFound('El curso no existe.')
      courseTeacherUid = course.teacherUid
    } else {
      const courseSnapshot = await transaction.get(db.collection(COLLECTIONS.courses).doc(courseId))
      if (!courseSnapshot.exists) notFound('El curso no existe.')
      courseTeacherUid = courseSnapshot.data()?.teacherUid
    }

    if (actor.role === 'docente' && courseTeacherUid !== actor.uid) {
      throw new HttpError(403, 'forbidden', 'No eres el docente responsable de este curso.')
    }

    if (sessionSnapshot.data()?.status === 'cerrada') {
      return { id, changed: false }
    }

    transaction.update(sessionRef, {
      status: 'cerrada',
      closedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { id, changed: true }
  })
}

/**
 * Registra asistencia desde el servidor. Los estudiantes no pueden escribir
 * esta colección: el ID determinista impide duplicados y el curso se verifica
 * contra el docente autenticado.
 */
export async function markAttendance(
  actor: ServerActor,
  input: {
    sessionId: string
    studentId: string
    status: AttendanceStatus
    origin: AttendanceOrigin
  },
): Promise<{ id: string; created: boolean }> {
  requireRoles(actor, STAFF)

  if (!isAttendanceStatus(input.status) || !isAttendanceOrigin(input.origin)) {
    badRequest('El estado o el origen de la asistencia no son válidos.')
  }

  const sessionId = assertIdPart(input.sessionId, 'sessionId')
  const studentId = assertIdPart(input.studentId, 'studentId')
  const id = attendanceDocId(sessionId, studentId)
  const useSql = isPostgresBackendEnabled()
  if (useSql) {
    return markAttendanceSql(actor, {
      sessionId,
      studentId,
      id,
      status: input.status,
      origin: input.origin,
    })
  }
  const db = getAdminFirestore()

  return db.runTransaction(async (transaction) => {
    const sessionSnapshot = await transaction.get(
      db.collection(COLLECTIONS.sessions).doc(sessionId),
    )
    if (!sessionSnapshot.exists) notFound('La sesión no existe.')

    const session = sessionSnapshot.data() ?? {}
    const courseId = session.courseId
    if (typeof courseId !== 'string') notFound('La sesión no tiene curso asociado.')
    if (session.status === 'cerrada') conflict('La sesión ya está cerrada.')

    let courseTeacherUid: unknown
    let enrollmentActive: boolean
    if (useSql) {
      const course = await readCourse(courseId)
      if (!course) notFound('El curso no existe.')
      courseTeacherUid = course.teacherUid
      const record = await readEnrollmentRecord(courseId, studentId)
      enrollmentActive = record.enrollment?.status === 'activo'
    } else {
      const courseSnapshot = await transaction.get(db.collection(COLLECTIONS.courses).doc(courseId))
      if (!courseSnapshot.exists) notFound('El curso no existe.')
      const course = courseSnapshot.data() ?? {}
      courseTeacherUid = course.teacherUid
      const enrollmentSnapshot = await transaction.get(
        db.collection(COLLECTIONS.enrollments).doc(enrollmentDocId(courseId, studentId)),
      )
      enrollmentActive = Boolean(
        enrollmentSnapshot.exists && enrollmentSnapshot.data()?.status === 'activo',
      )
    }
    if (actor.role === 'docente' && courseTeacherUid !== actor.uid) {
      throw new HttpError(403, 'forbidden', 'No eres el docente responsable de este curso.')
    }
    if (typeof courseTeacherUid !== 'string' || !courseTeacherUid) {
      notFound('El curso no tiene docente asignado.')
    }
    if (!enrollmentActive) {
      conflict('El estudiante no está matriculado en este curso.')
    }

    const attendanceRef = db.collection(COLLECTIONS.attendance).doc(id)
    const attendanceSnapshot = await transaction.get(attendanceRef)
    if (attendanceSnapshot.exists) {
      return { id, created: false }
    }

    transaction.set(attendanceRef, {
      sessionId,
      courseId,
      studentId,
      teacherUid: courseTeacherUid,
      status: input.status,
      origin: input.origin,
      markedAt: FieldValue.serverTimestamp(),
      validatedBy: actor.uid,
      createdAt: FieldValue.serverTimestamp(),
    })

    return { id, created: true }
  })
}

export async function createNotification(
  actor: ServerActor,
  input: {
    userUid: string
    title: string
    body: string
    type?: NotificationType
    notificationId?: string
  },
): Promise<{ id: string }> {
  requireRoles(actor, ADMIN_ONLY)

  const userUid = assertIdPart(input.userUid, 'userUid')
  const title = assertText(input.title, 'El título', 120)
  const body = assertText(input.body, 'El mensaje', 2000)
  const type = input.type ?? 'sistema'
  if (!isNotificationType(type)) badRequest('El tipo de notificación no es válido.')
  const notificationId = input.notificationId
    ? assertIdPart(input.notificationId, 'notificationId')
    : undefined

  if (isPostgresBackendEnabled()) {
    return createNotificationSql({ userUid, title, body, type, notificationId })
  }

  const db = getAdminFirestore()
  const collection = db.collection(COLLECTIONS.notifications)
  const ref = notificationId ? collection.doc(notificationId) : collection.doc()
  try {
    await ref.create({
      userUid,
      title,
      body,
      type,
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    })
  } catch (error) {
    if (!notificationId || (error as { code?: number }).code !== 6) throw error
    const existing = (await ref.get()).data()
    if (
      existing?.userUid !== userUid ||
      existing.title !== title ||
      existing.body !== body ||
      existing.type !== type
    ) {
      conflict('El identificador del aviso ya está en uso.')
    }
  }

  return { id: ref.id }
}

export async function updateAttendanceSettings(
  actor: ServerActor,
  input: { presentMinutes: number; lateMinutes: number; qrWindowSeconds: number },
): Promise<void> {
  requireRoles(actor, ADMIN_ONLY)

  const values = [input.presentMinutes, input.lateMinutes, input.qrWindowSeconds]
  if (values.some((value) => !Number.isInteger(value) || value < 1 || value > 120)) {
    badRequest('Las duraciones deben ser enteros entre 1 y 120.')
  }

  if (isPostgresBackendEnabled()) {
    return updateAttendanceSettingsSql(input)
  }

  const db = getAdminFirestore()
  await db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_SETTINGS_DOC).set(
    {
      presentMinutes: input.presentMinutes,
      lateMinutes: input.lateMinutes,
      qrWindowSeconds: input.qrWindowSeconds,
      timezone: 'America/Lima',
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )
}

async function isUniqueNotificationError(error: unknown): Promise<boolean> {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

async function createNotificationSql(input: {
  userUid: string
  title: string
  body: string
  type: NotificationType
  notificationId?: string
}): Promise<{ id: string }> {
  const db = getPrisma()
  const { userUid, title, body, type, notificationId } = input
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const id = notificationId ?? randomUUID()
    try {
      await db.notification.create({
        data: {
          id,
          userUid,
          title,
          body,
          type,
          read: false,
          createdAt: new Date(),
        },
      })
      return { id }
    } catch (error) {
      if (!(await isUniqueNotificationError(error))) throw error
      if (!notificationId) continue
      const existing = await db.notification.findUnique({ where: { id } })
      if (
        !existing ||
        existing.userUid !== userUid ||
        existing.title !== title ||
        existing.body !== body ||
        existing.type !== type
      ) {
        conflict('El identificador del aviso ya está en uso.')
      }
      return { id }
    }
  }
  conflict('No se pudo generar un identificador único para el aviso.')
}

async function updateAttendanceSettingsSql(input: {
  presentMinutes: number
  lateMinutes: number
  qrWindowSeconds: number
}): Promise<void> {
  const db = getPrisma()
  const now = new Date()
  const data = {
    presentMinutes: input.presentMinutes,
    lateMinutes: input.lateMinutes,
    qrWindowSeconds: input.qrWindowSeconds,
    timezone: 'America/Lima',
    updatedAt: now,
  }
  await db.attendanceSettings.upsert({
    where: { id: 'attendance' },
    create: { id: 'attendance', ...data },
    update: data,
  })
}

export const ADMIN_COMMAND_CONSTANTS = {
  accountStatuses: ACCOUNT_STATUSES,
  attendanceStatuses: ATTENDANCE_STATUSES,
  attendanceOrigins: ATTENDANCE_ORIGINS,
  notificationTypes: NOTIFICATION_TYPES,
} as const
