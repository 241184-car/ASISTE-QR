import 'server-only'
import { FieldPath, FieldValue } from 'firebase-admin/firestore'
import { getPrisma } from '@/backend/lib/db'
import { getAdminAuth, getAdminFirestore } from '@/backend/lib/firebase/admin'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { logServerError } from '@/backend/lib/observability'
import {
  listStudentsPage,
  listTeachersPage,
  listUsersPage,
  readAppUser,
  readAppUsers,
  readStudentProfiles,
  readTeacherProfiles,
  requireActiveAccount,
} from '@/backend/lib/identity-store'
import {
  listCoursesPage,
  listEnrollmentsPage,
  readCoursesByIds,
} from '@/backend/lib/academic-store'
import { fromSqlSchedule } from '@/backend/lib/schedule-store'
import { listNotificationsPage, readAttendanceSettingsDocument } from '@/backend/lib/session-store'
import { saveAcademicProfileSql } from '@/backend/modules/identity/services/accounts-sql'
import {
  HttpError,
  requireRoles,
  requireVerifiedEmail,
  verifyRequestActor,
  type ServerActor,
} from '@/backend/lib/firebase/server-auth'
import {
  approveTeacherAccount,
  createCourse,
  createNotification,
  enrollStudent,
  regenerateEnrollmentCode,
  rejectTeacherAccount,
  updateAttendanceSettings,
} from '@/backend/modules/academic/services/admin-commands'
import {
  mapAppUser,
  mapAttendanceSettings,
  mapCourse,
  mapEnrollment,
  mapNotification,
  mapSchedule,
  mapStudent,
  mapTeacher,
} from '@/backend/modules/academic/services/mappers'
import {
  createSchedule,
  deleteSchedule,
  setScheduleStatus,
  updateSchedule,
} from '@/backend/modules/academic/services/schedule-commands'
import { LIMA_DAY_NAMES } from '@/shared/attendance/rules'
import { displayTeacherDepartment, resolveTeacherDepartment } from '@/shared/constants/departments'
import {
  ATTENDANCE_SETTINGS_DOC,
  ATTENDANCE_TICK_DOC,
  COLLECTIONS,
  SETTINGS_COLLECTION,
} from '@/shared/models/collections'
import { assertIdPart } from '@/shared/models/ids'
import { isAccountStatus } from '@/shared/models/academic'
import { normalizeText } from '@/shared/text/utf8'
import type {
  AdminPageData,
  AdminResource,
  AdminRow,
  AdminRowCourse,
  AdminRowRecipient,
  AdminRowStudent,
  AdminRowTeacher,
  AdminSchedule,
  AdminTickHealth,
} from '@/shared/contracts/admin'

export async function verifyPanelAdministrator(request: Request): Promise<ServerActor> {
  const actor = await verifyRequestActor(request, { checkRevoked: true })
  requireVerifiedEmail(actor)
  requireRoles(actor, ['administrador'])

  await requireActiveAccount(actor.uid, {
    role: 'administrador',
    message: 'La cuenta administrativa debe estar activa.',
  })
  return actor
}

type RowMapper = (id: string, data: unknown) => AdminRow | null
const rowMappers: Record<Exclude<AdminResource, 'settings'>, RowMapper> = {
  users(id, data) {
    const user = mapAppUser(id, data)
    return (
      user && { id, title: user.fullName, detail: user.email, status: user.status, role: user.role }
    )
  },
  teachers(id, data) {
    const teacher = mapTeacher(id, data)
    return (
      teacher && {
        id,
        title: normalizeText(teacher.fullName) || teacher.fullName,
        detail: teacher.code + ' · ' + displayTeacherDepartment(teacher.department),
        status: teacher.status,
      }
    )
  },
  students(id, data) {
    const student = mapStudent(id, data)
    return (
      student && {
        id,
        title: student.fullName,
        detail: student.code + ' · ' + student.program,
        status: student.status,
      }
    )
  },
  courses(id, data) {
    const course = mapCourse(id, data)
    return (
      course && {
        id,
        title: course.code + ' · ' + course.name,
        detail: course.period + ' · Docente: ' + course.teacherUid,
        status: course.status,
        code: course.enrollmentCode || undefined,
      }
    )
  },
  enrollments(id, data) {
    const enrollment = mapEnrollment(id, data)
    return (
      enrollment && {
        id,
        title: 'Estudiante: ' + enrollment.studentId,
        detail: 'Curso: ' + enrollment.courseId,
        status: enrollment.status,
      }
    )
  },
  notifications(id, data) {
    const notice = mapNotification(id, data)
    return (
      notice && {
        id,
        title: notice.title,
        detail: notice.body + ' · Destinatario: ' + notice.userUid,
        status: notice.read ? 'Leído' : 'Pendiente',
      }
    )
  },
  schedules(id, data) {
    const schedule = mapSchedule(id, data)
    return schedule ? scheduleAdminRow(id, schedule) : null
  },
}

function scheduleAdminRow(id: string, schedule: AdminSchedule & { status: string }): AdminRow {
  return {
    id,
    title:
      schedule.courseId +
      ' · ' +
      (LIMA_DAY_NAMES[schedule.dayOfWeek] ?? String(schedule.dayOfWeek)) +
      ' ' +
      schedule.startTime +
      '–' +
      schedule.endTime,
    detail:
      'Aula: ' +
      (schedule.classroom || 'Sin aula') +
      ' · Vigencia: ' +
      schedule.validFrom +
      ' a ' +
      (schedule.validTo ?? 'indefinida'),
    status: schedule.status,
    schedule: {
      courseId: schedule.courseId,
      dayOfWeek: schedule.dayOfWeek,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      classroom: schedule.classroom,
      validFrom: schedule.validFrom,
      validTo: schedule.validTo,
    },
  }
}

async function loadCourseMeta(courseIds: string[]): Promise<Map<string, AdminRowCourse>> {
  const unique = [...new Set(courseIds)]
  const result = new Map<string, AdminRowCourse>()
  if (unique.length === 0) return result

  try {
    const courses = await readCoursesByIds(unique)
    const teacherUids = [...new Set([...courses.values()].map((course) => course.teacherUid))]
    const teachers = await readTeacherProfiles(teacherUids)
    for (const [id, course] of courses) {
      const teacher = teachers.get(course.teacherUid)
      const teacherName = teacher ? normalizeText(teacher.fullName) || teacher.fullName : undefined
      result.set(id, {
        id,
        code: course.code,
        name: course.name,
        teacherUid: course.teacherUid,
        ...(teacherName && { teacherName }),
      })
    }
  } catch (error) {
    // Los metadatos de curso son aditivos: un fallo de lectura no debe impedir
    // listar los registros administrativos.
    logServerError('admin-panel:course-meta', error, { count: unique.length })
  }
  return result
}

async function loadStudentMeta(uids: string[]): Promise<Map<string, AdminRowStudent>> {
  const unique = [...new Set(uids)]
  const result = new Map<string, AdminRowStudent>()
  if (unique.length === 0) return result

  try {
    const students = await readStudentProfiles(unique)
    for (const [id, student] of students) {
      result.set(id, {
        id,
        code: student.code,
        fullName: student.fullName,
        email: student.email,
        program: student.program,
        status: student.status,
      })
    }
  } catch (error) {
    logServerError('admin-panel:student-meta', error, { count: unique.length })
  }
  return result
}

async function loadTeacherMeta(uids: string[]): Promise<Map<string, AdminRowTeacher>> {
  const unique = [...new Set(uids)]
  const result = new Map<string, AdminRowTeacher>()
  if (unique.length === 0) return result

  try {
    const teachers = await readTeacherProfiles(unique)
    for (const [id, teacher] of teachers) {
      result.set(id, {
        id,
        code: teacher.code,
        fullName: teacher.fullName,
        email: teacher.email,
        department: teacher.department,
        status: teacher.status,
      })
    }
  } catch (error) {
    logServerError('admin-panel:teacher-meta', error, { count: unique.length })
  }
  return result
}

async function loadRecipientMeta(uids: string[]): Promise<Map<string, AdminRowRecipient>> {
  const unique = [...new Set(uids)]
  const result = new Map<string, AdminRowRecipient>()
  if (unique.length === 0) return result

  try {
    const users = await readAppUsers(unique)
    for (const [id, user] of users) {
      result.set(id, {
        id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        status: user.status,
      })
    }
  } catch (error) {
    logServerError('admin-panel:recipient-meta', error, { count: unique.length })
  }
  return result
}

function prefixedId(value: string, prefix: string): string | undefined {
  if (!value.startsWith(prefix)) return undefined
  return value.slice(prefix.length).trim() || undefined
}

function notificationRecipientId(detail: string): string | undefined {
  const marker = ' · Destinatario: '
  const index = detail.lastIndexOf(marker)
  if (index === -1) return undefined
  return detail.slice(index + marker.length).trim() || undefined
}

async function attachMeta(resource: AdminResource, rows: AdminRow[]): Promise<AdminRow[]> {
  if (rows.length === 0) return rows
  if (resource === 'courses') {
    const meta = await loadCourseMeta(rows.map((row) => row.id))
    return rows.map((row) => {
      const course = meta.get(row.id)
      return course ? { ...row, course } : row
    })
  }
  if (resource === 'schedules') {
    const meta = await loadCourseMeta(
      rows.flatMap((row) => (row.schedule ? [row.schedule.courseId] : [])),
    )
    return rows.map((row) => {
      const course = row.schedule ? meta.get(row.schedule.courseId) : undefined
      return course ? { ...row, course } : row
    })
  }
  if (resource === 'teachers') {
    const meta = await loadTeacherMeta(rows.map((row) => row.id))
    return rows.map((row) => {
      const teacher = meta.get(row.id)
      return teacher ? { ...row, teacher } : row
    })
  }
  if (resource === 'students') {
    const meta = await loadStudentMeta(rows.map((row) => row.id))
    return rows.map((row) => {
      const student = meta.get(row.id)
      return student ? { ...row, student } : row
    })
  }
  if (resource === 'enrollments') {
    const studentIds = rows.flatMap((row) => {
      const id = prefixedId(row.title, 'Estudiante: ')
      return id ? [id] : []
    })
    const courseIds = rows.flatMap((row) => {
      const id = prefixedId(row.detail, 'Curso: ')
      return id ? [id] : []
    })
    const [courses, students] = await Promise.all([
      loadCourseMeta(courseIds),
      loadStudentMeta(studentIds),
    ])
    return rows.map((row) => {
      const studentId = prefixedId(row.title, 'Estudiante: ')
      const courseId = prefixedId(row.detail, 'Curso: ')
      const course = courseId ? courses.get(courseId) : undefined
      const student = studentId ? students.get(studentId) : undefined
      return {
        ...row,
        ...(course && { course }),
        ...(student && { student }),
      }
    })
  }
  if (resource === 'notifications') {
    const recipients = await loadRecipientMeta(
      rows.flatMap((row) => {
        const id = notificationRecipientId(row.detail)
        return id ? [id] : []
      }),
    )
    return rows.map((row) => {
      const id = notificationRecipientId(row.detail)
      const recipient = id ? recipients.get(id) : undefined
      return recipient ? { ...row, recipient } : row
    })
  }
  return rows
}

const PAGE_SIZE = 25
const TICK_STALE_AFTER_MS = 26 * 60 * 60 * 1000

function toTickDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    const date = (value as { toDate: () => unknown }).toDate()
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }
  return null
}

/**
 * Salud del tick programado: última fecha registrada y si supera el umbral
 * diario esperado. Un fallo de lectura nunca impide cargar los ajustes.
 */
async function readAttendanceTickHealth(): Promise<AdminTickHealth | null> {
  try {
    let lastTickAt: Date | null = null
    let runs = 0
    if (isPostgresBackendEnabled()) {
      const row = await getPrisma().attendanceTick.findUnique({
        where: { id: ATTENDANCE_TICK_DOC },
      })
      if (!row) return null
      lastTickAt = toTickDate(row.lastTickAt)
      runs = Number.isInteger(row.runs) ? row.runs : 0
    } else {
      const snapshot = await getAdminFirestore()
        .collection(SETTINGS_COLLECTION)
        .doc(ATTENDANCE_TICK_DOC)
        .get()
      if (!snapshot.exists) return null
      lastTickAt = toTickDate(snapshot.get('lastTickAt'))
      const storedRuns = snapshot.get('runs')
      runs = typeof storedRuns === 'number' && Number.isInteger(storedRuns) ? storedRuns : 0
    }
    if (!lastTickAt) return null
    return {
      lastTickAt: lastTickAt.toISOString(),
      stale: Date.now() - lastTickAt.getTime() > TICK_STALE_AFTER_MS,
      runs,
    }
  } catch (error) {
    logServerError('admin-panel:tick-health', error)
    return null
  }
}

export async function readAdminPage(
  actor: ServerActor,
  resource: AdminResource,
  cursor?: string,
): Promise<AdminPageData> {
  requireRoles(actor, ['administrador'])
  if (resource === 'settings') {
    const [snapshot, tickHealth] = await Promise.all([
      readAttendanceSettingsDocument(),
      readAttendanceTickHealth(),
    ])
    return {
      rows: [],
      nextCursor: null,
      settings: snapshot.exists && snapshot.data ? mapAttendanceSettings(snapshot.data) : null,
      tickHealth,
    }
  }

  if (isPostgresBackendEnabled() && resource === 'users') {
    const page = await listUsersPage(cursor, PAGE_SIZE)
    return {
      rows: page.items.map((user) => ({
        id: user.uid,
        title: user.fullName,
        detail: user.email,
        status: user.status,
        role: user.role,
      })),
      nextCursor: page.nextCursor,
    }
  }
  if (isPostgresBackendEnabled() && resource === 'teachers') {
    const page = await listTeachersPage(cursor, PAGE_SIZE)
    const rows: AdminRow[] = page.items.map((teacher) => ({
      id: teacher.uid,
      title: normalizeText(teacher.fullName) || teacher.fullName,
      detail: teacher.code + ' · ' + displayTeacherDepartment(teacher.department),
      status: teacher.status,
    }))
    return {
      rows: await attachMeta(resource, rows),
      nextCursor: page.nextCursor,
    }
  }
  if (isPostgresBackendEnabled() && resource === 'students') {
    const page = await listStudentsPage(cursor, PAGE_SIZE)
    const rows: AdminRow[] = page.items.map((student) => ({
      id: student.uid,
      title: student.fullName,
      detail: student.code + ' · ' + student.program,
      status: student.status,
    }))
    return {
      rows: await attachMeta(resource, rows),
      nextCursor: page.nextCursor,
    }
  }
  if (isPostgresBackendEnabled() && resource === 'courses') {
    const page = await listCoursesPage(cursor, PAGE_SIZE)
    const rows: AdminRow[] = page.items.map((course) => ({
      id: course.id,
      title: course.code + ' · ' + course.name,
      detail: course.period + ' · Docente: ' + course.teacherUid,
      status: course.status,
      code: course.enrollmentCode || undefined,
    }))
    return {
      rows: await attachMeta(resource, rows),
      nextCursor: page.nextCursor,
    }
  }
  if (isPostgresBackendEnabled() && resource === 'enrollments') {
    const page = await listEnrollmentsPage(cursor, PAGE_SIZE)
    const rows: AdminRow[] = page.items.map((enrollment) => ({
      id: enrollment.id,
      title: 'Estudiante: ' + enrollment.studentId,
      detail: 'Curso: ' + enrollment.courseId,
      status: enrollment.status,
    }))
    return {
      rows: await attachMeta(resource, rows),
      nextCursor: page.nextCursor,
    }
  }
  if (isPostgresBackendEnabled() && resource === 'notifications') {
    const page = await listNotificationsPage(cursor, PAGE_SIZE)
    const rows: AdminRow[] = page.items.map((notice) => ({
      id: notice.id,
      title: notice.title,
      detail: notice.body + ' · Destinatario: ' + notice.userUid,
      status: notice.read ? 'Leído' : 'Pendiente',
    }))
    return {
      rows: await attachMeta(resource, rows),
      nextCursor: page.nextCursor,
    }
  }
  if (isPostgresBackendEnabled() && resource === 'schedules') {
    const prisma = getPrisma()
    const rows = await prisma.schedule.findMany({
      where: cursor ? { id: { gt: cursor } } : undefined,
      orderBy: { id: 'asc' },
      take: PAGE_SIZE + 1,
    })
    const page = rows.slice(0, PAGE_SIZE)
    const items = page.flatMap((row) => {
      const schedule = fromSqlSchedule(row)
      return schedule ? [scheduleAdminRow(schedule.id, schedule)] : []
    })
    return {
      rows: await attachMeta(resource, items),
      nextCursor: rows.length > PAGE_SIZE ? page.at(-1)!.id : null,
    }
  }

  const db = getAdminFirestore()
  let query = db
    .collection(COLLECTIONS[resource])
    .orderBy(FieldPath.documentId())
    .limit(PAGE_SIZE + 1)
  if (cursor) query = query.startAfter(cursor)
  const snapshot = await query.get()
  const page = snapshot.docs.slice(0, PAGE_SIZE)
  const rows = page.flatMap((document) => {
    const row = rowMappers[resource](document.id, document.data())
    return row ? [row] : []
  })
  return {
    rows: await attachMeta(resource, rows),
    nextCursor: snapshot.docs.length > PAGE_SIZE ? page.at(-1)!.id : null,
  }
}

function invalid(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function text(data: Record<string, unknown>, key: string, max: number, optional = false): string {
  const value = data[key]
  if (optional && value === undefined) return ''
  if (typeof value !== 'string' || value.trim().length > max || (!optional && !value.trim())) {
    return invalid('Revisa el campo ' + key + '.')
  }
  return value.trim()
}

function id(data: Record<string, unknown>, key: string): string {
  try {
    return assertIdPart(text(data, key, 128), key)
  } catch {
    return invalid('Identificador inválido para ' + key + '.')
  }
}

function number(data: Record<string, unknown>, key: string): number {
  const value = data[key]
  if (typeof value !== 'number' || !Number.isInteger(value))
    return invalid('Revisa el campo ' + key + '.')
  return value
}

function optionalText(data: Record<string, unknown>, key: string, max: number): string | undefined {
  const value = data[key]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string' || value.trim().length > max) {
    return invalid('Revisa el campo ' + key + '.')
  }
  return value.trim()
}

function optionalNumber(data: Record<string, unknown>, key: string): number | undefined {
  if (data[key] === undefined) return undefined
  return number(data, key)
}

function nullableText(
  data: Record<string, unknown>,
  key: string,
  max: number,
): string | null | undefined {
  if (data[key] === undefined) return undefined
  if (data[key] === null) return null
  const value = optionalText(data, key, max)
  return value === '' ? null : value
}

function optionalId(data: Record<string, unknown>, key: string): string | undefined {
  if (data[key] === undefined) return undefined
  return id(data, key)
}

async function saveAcademicProfile(actor: ServerActor, data: Record<string, unknown>) {
  if (isPostgresBackendEnabled()) {
    return saveAcademicProfileSql(actor, data)
  }
  const uid = id(data, 'uid')
  const code = normalizeText(text(data, 'code', 40))
  if (!code) return invalid('Revisa el campo code.')
  const rawArea = normalizeText(text(data, 'area', 120))
  const kind = data.kind
  if (kind !== 'teachers' && kind !== 'students') return invalid('El tipo de perfil no es válido.')

  const account = await getAdminAuth()
    .getUser(uid)
    .catch((error: unknown) => {
      if ((error as { code?: string }).code === 'auth/user-not-found') {
        throw new HttpError(404, 'not-found', 'La cuenta no existe en Authentication.')
      }
      throw error
    })
  const claim = account.customClaims?.role
  const role = kind === 'teachers' ? 'docente' : 'estudiante'
  if (account.disabled || (claim !== role && !(claim === undefined && role === 'estudiante'))) {
    throw new HttpError(
      409,
      'account-role-mismatch',
      'La cuenta debe estar habilitada y tener el rol del perfil.',
    )
  }

  const area = kind === 'teachers' ? resolveTeacherDepartment(rawArea) : rawArea
  if (!area) {
    return invalid('Selecciona un departamento académico válido de la lista.')
  }

  const db = getAdminFirestore()
  const userRef = db.collection(COLLECTIONS.users).doc(uid)
  const profileRef = db.collection(COLLECTIONS[kind]).doc(uid)
  await db.runTransaction(async (transaction) => {
    const [user, profile] = await transaction.getAll(userRef, profileRef)
    const status = user.get('status')
    const fullName = user.get('fullName')
    if (
      !user.exists ||
      user.get('role') !== role ||
      !isAccountStatus(status) ||
      typeof fullName !== 'string' ||
      !account.email
    ) {
      throw new HttpError(
        409,
        'invalid-account',
        'La cuenta necesita un perfil de aplicación válido y del mismo rol.',
      )
    }
    transaction.set(
      profileRef,
      {
        uid,
        code,
        fullName,
        email: account.email,
        status,
        [kind === 'teachers' ? 'department' : 'program']: area,
        updatedAt: FieldValue.serverTimestamp(),
        ...(!profile.exists && { createdAt: FieldValue.serverTimestamp(), legacyId: null }),
        updatedBy: actor.uid,
      },
      { merge: true },
    )
  })
}

export async function runAdminPanelCommand(
  actor: ServerActor,
  data: Record<string, unknown>,
): Promise<string> {
  requireRoles(actor, ['administrador'])
  switch (data.operation) {
    case 'profile':
      await saveAcademicProfile(actor, data)
      return 'Perfil académico guardado.'
    case 'approve-teacher': {
      const result = await approveTeacherAccount(actor, { uid: id(data, 'uid') })
      return result.changed
        ? 'Docente aprobado y activado.'
        : 'El docente ya estaba activo; se sincronizaron sus permisos.'
    }
    case 'reject-teacher': {
      const result = await rejectTeacherAccount(actor, { uid: id(data, 'uid') })
      return result.changed ? 'Docente rechazado o desactivado.' : 'El docente ya estaba inactivo.'
    }
    case 'course': {
      const result = await createCourse(actor, {
        courseId: id(data, 'requestId'),
        code: text(data, 'code', 40),
        name: text(data, 'name', 160),
        period: text(data, 'period', 20),
        cycle: text(data, 'cycle', 20, true),
        section: text(data, 'section', 20, true),
        teacherUid: id(data, 'teacherUid'),
        enrollmentCode: text(data, 'enrollmentCode', 16, true),
      })
      return 'Curso creado. Código de matrícula: ' + result.enrollmentCode
    }
    case 'regenerate-code': {
      const result = await regenerateEnrollmentCode(actor, {
        courseId: id(data, 'courseId'),
      })
      return 'Código de matrícula actualizado: ' + result.enrollmentCode
    }
    case 'enrollment': {
      const result = await enrollStudent(actor, {
        courseId: id(data, 'courseId'),
        studentId: id(data, 'studentId'),
      })
      if (result.reactivated) return 'Matrícula reactivada.'
      return result.created ? 'Estudiante matriculado.' : 'La matrícula ya está activa.'
    }
    case 'notification': {
      const userUid = id(data, 'userUid')
      const user = await readAppUser(userUid)
      if (!user) throw new HttpError(404, 'not-found', 'El destinatario no existe.')
      await createNotification(actor, {
        userUid,
        title: text(data, 'title', 120),
        body: text(data, 'body', 2000),
        notificationId: id(data, 'requestId'),
      })
      return 'Aviso enviado a la bandeja del usuario.'
    }
    case 'schedule':
    case 'create-schedule': {
      const result = await createSchedule(actor, {
        requestId: id(data, 'requestId'),
        courseId: id(data, 'courseId'),
        dayOfWeek: number(data, 'dayOfWeek'),
        startTime: text(data, 'startTime', 8),
        endTime: text(data, 'endTime', 8),
        classroom: optionalText(data, 'classroom', 120) ?? '',
        validFrom: text(data, 'validFrom', 10),
        validTo: nullableText(data, 'validTo', 10),
        status: optionalText(data, 'status', 20) ?? 'activo',
      })
      return result.created ? 'Horario creado.' : 'El horario ya está registrado.'
    }
    case 'update-schedule':
    case 'edit-schedule': {
      const result = await updateSchedule(actor, {
        scheduleId: id(data, 'scheduleId'),
        courseId: optionalId(data, 'courseId'),
        dayOfWeek: optionalNumber(data, 'dayOfWeek'),
        startTime: optionalText(data, 'startTime', 8),
        endTime: optionalText(data, 'endTime', 8),
        classroom: optionalText(data, 'classroom', 120),
        validFrom: optionalText(data, 'validFrom', 10),
        validTo: nullableText(data, 'validTo', 10),
        status: optionalText(data, 'status', 20),
      })
      return result.updated ? 'Horario actualizado.' : 'El horario ya tenía esos datos.'
    }
    case 'schedule-status':
    case 'set-schedule-status': {
      const status = text(data, 'status', 20)
      const result = await setScheduleStatus(actor, {
        scheduleId: id(data, 'scheduleId'),
        status,
      })
      return result.updated
        ? status === 'activo'
          ? 'Horario activado.'
          : 'Horario desactivado.'
        : 'El horario ya tenía ese estado.'
    }
    case 'delete-schedule': {
      await deleteSchedule(actor, { scheduleId: id(data, 'scheduleId') })
      return 'Horario eliminado.'
    }
    case 'settings':
      await updateAttendanceSettings(actor, {
        presentMinutes: number(data, 'presentMinutes'),
        lateMinutes: number(data, 'lateMinutes'),
        qrWindowSeconds: number(data, 'qrWindowSeconds'),
      })
      return 'Ajustes guardados.'
    default:
      return invalid('La operación solicitada no existe.')
  }
}
