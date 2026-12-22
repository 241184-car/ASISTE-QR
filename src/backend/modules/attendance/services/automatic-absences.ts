import 'server-only'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import type { Prisma } from '@/generated/prisma/client'
import { getPrisma } from '@/backend/lib/db'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import {
  fromSqlCourse,
  fromSqlEnrollment,
  readCourse,
  readCourseEnrollments,
} from '@/backend/lib/academic-store'
import {
  fromSqlAttendance,
  fromSqlAttendanceSettings,
  fromSqlClassSession,
} from '@/backend/lib/session-store'
import { runSerializableTransaction } from '@/backend/lib/sql-transaction'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import {
  mapAttendance,
  mapAttendanceSettings,
  mapClassSession,
  mapCourse,
  mapEnrollment,
} from '@/backend/modules/academic/services/mappers'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import { attendanceWindow } from '@/shared/attendance/rules'
import { isEnrollmentActiveAt } from '@/shared/attendance/enrollment'
import {
  ATTENDANCE_SETTINGS_DOC,
  COLLECTIONS,
  SETTINGS_COLLECTION,
} from '@/shared/models/collections'
import { attendanceDocId, enrollmentDocId, sessionDocId } from '@/shared/models/ids'
import type { AttendanceRecord, ClassSession, Course, Enrollment } from '@/shared/models/academic'

const STAFF = ['administrador', 'docente'] as const
const MAX_SESSION_ENROLLMENTS = 2000
const ENROLLMENTS_PER_TRANSACTION = 100

export type AutomaticAbsenceResult = {
  sessionId: string
  dateKey: string
  eligible: number
  created: number
  existing: number
  skipped: number
}

function conflict(message: string): never {
  throw new HttpError(409, 'attendance-conflict', message)
}

function invalid(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function requireSessionAccess(actor: ServerActor, session: ClassSession, course: Course): void {
  if (
    session.courseId !== course.id ||
    session.teacherUid !== course.teacherUid ||
    session.id !== sessionDocId(session.scheduleId, session.dateKey)
  ) {
    conflict('La sesión no coincide con el curso asignado.')
  }
  if (actor.role === 'docente' && course.teacherUid !== actor.uid) {
    throw new HttpError(403, 'forbidden', 'La sesión no pertenece a tus cursos.')
  }
}

function readWindowSettings(data: unknown, exists: boolean) {
  const settings = exists ? mapAttendanceSettings(data) : null
  if (exists && !settings) conflict('La configuración de asistencia tiene datos inválidos.')
  if (settings && settings.timezone !== ATTENDANCE_DEFAULTS.timezone) {
    conflict('La configuración de asistencia debe usar America/Lima.')
  }
  return {
    presentMinutes: settings?.presentMinutes ?? ATTENDANCE_DEFAULTS.presentMinutes,
    lateMinutes: settings?.lateMinutes ?? ATTENDANCE_DEFAULTS.lateMinutes,
  }
}

function validatedAttendance(id: string, data: unknown, session: ClassSession): AttendanceRecord {
  const record = mapAttendance(id, data)
  if (
    !record ||
    record.id !== attendanceDocId(session.id, record.studentId) ||
    record.sessionId !== session.id ||
    record.courseId !== session.courseId ||
    record.teacherUid !== session.teacherUid
  ) {
    conflict('Una asistencia existente tiene datos incompatibles con la sesión.')
  }
  return record
}

function sessionFromSnapshot(id: string, data: unknown): ClassSession {
  const session = mapClassSession(id, data)
  if (
    !session ||
    !Number.isFinite(session.startsAt.getTime()) ||
    !Number.isFinite(session.closesAt.getTime()) ||
    (session.closedAt !== null && !Number.isFinite(session.closedAt.getTime()))
  ) {
    conflict('La sesión tiene datos inválidos.')
  }
  return session
}

function courseFromSnapshot(id: string, data: unknown): Course {
  const course = mapCourse(id, data)
  if (!course) conflict('El curso tiene datos inválidos.')
  return course
}

function enrollmentFromSnapshot(id: string, data: unknown, courseId: string) {
  const enrollment = mapEnrollment(id, data)
  if (
    !enrollment ||
    enrollment.courseId !== courseId ||
    enrollment.id !== enrollmentDocId(courseId, enrollment.studentId)
  ) {
    conflict('Una matrícula del curso tiene datos inválidos.')
  }
  return enrollment
}

export async function generateSessionAbsences(
  actor: ServerActor,
  rawSessionId: string,
  now: Date = new Date(),
): Promise<AutomaticAbsenceResult> {
  requireRoles(actor, STAFF)
  if (Number.isNaN(now.getTime())) invalid('La hora de generación no es válida.')

  let sessionId: string
  try {
    sessionId = sessionDocId(
      rawSessionId.includes('_') ? rawSessionId.slice(0, rawSessionId.lastIndexOf('_')) : '',
      rawSessionId.includes('_') ? rawSessionId.slice(rawSessionId.lastIndexOf('_') + 1) : '',
    )
  } catch {
    invalid('El identificador de sesión no es válido.')
  }
  if (sessionId !== rawSessionId) invalid('El identificador de sesión no es válido.')

  if (isPostgresBackendEnabled()) {
    return generateSessionAbsencesSql(actor, sessionId, now)
  }

  const db = getAdminFirestore()
  const useSql = isPostgresBackendEnabled()
  const sessionRef = db.collection(COLLECTIONS.sessions).doc(sessionId)
  const initialSessionSnapshot = await sessionRef.get()
  if (!initialSessionSnapshot.exists) {
    throw new HttpError(404, 'not-found', 'La sesión no existe.')
  }
  const initialSession = sessionFromSnapshot(sessionId, initialSessionSnapshot.data())
  const courseRef = db.collection(COLLECTIONS.courses).doc(initialSession.courseId)
  let initialCourse: Course | null
  if (useSql) {
    initialCourse = await readCourse(initialSession.courseId)
    if (!initialCourse) {
      throw new HttpError(404, 'not-found', 'El curso de la sesión no existe.')
    }
  } else {
    const initialCourseSnapshot = await courseRef.get()
    if (!initialCourseSnapshot.exists) {
      throw new HttpError(404, 'not-found', 'El curso de la sesión no existe.')
    }
    initialCourse = courseFromSnapshot(initialCourseSnapshot.id, initialCourseSnapshot.data())
  }
  requireSessionAccess(actor, initialSession, initialCourse)

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(
      sessionRef,
      ...(useSql ? [] : [courseRef]),
      db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_SETTINGS_DOC),
    )
    const sessionSnapshot = snapshots[0]
    const settingsSnapshot = snapshots[useSql ? 1 : 2]
    const courseSnapshot = useSql ? null : snapshots[1]
    if (!sessionSnapshot.exists || (!useSql && !courseSnapshot?.exists)) {
      conflict('La sesión o el curso dejó de existir.')
    }
    const session = sessionFromSnapshot(sessionSnapshot.id, sessionSnapshot.data())
    let course: Course | null
    if (useSql) {
      course = await readCourse(session.courseId)
    } else {
      course = courseFromSnapshot(courseSnapshot!.id, courseSnapshot!.data())
    }
    if (!course) conflict('La sesión o el curso dejó de existir.')
    requireSessionAccess(actor, session, course)
    const settings = readWindowSettings(settingsSnapshot.data(), settingsSnapshot.exists)
    const { registrationClosesAt } = attendanceWindow(
      session.startsAt,
      settings.presentMinutes,
      settings.lateMinutes,
    )
    if (session.status !== 'cerrada' && now.getTime() < registrationClosesAt.getTime()) {
      conflict('La ventana de asistencia aún no ha cerrado.')
    }
    const closedAt = session.closedAt ?? (session.status === 'cerrada' ? now : registrationClosesAt)
    if (!Number.isFinite(closedAt.getTime()) || closedAt.getTime() > now.getTime()) {
      conflict('La fecha de cierre de la sesión no es válida.')
    }
    if (session.status !== 'cerrada' || session.closedAt === null) {
      transaction.update(sessionRef, {
        status: 'cerrada',
        closedAt: Timestamp.fromDate(closedAt),
        updatedAt: FieldValue.serverTimestamp(),
      })
    }
  })

  let enrollmentIds: string[]
  let storedEnrollments: Enrollment[] | null = null
  if (useSql) {
    storedEnrollments = await readCourseEnrollments(
      initialSession.courseId,
      MAX_SESSION_ENROLLMENTS + 1,
    )
    if (storedEnrollments.length > MAX_SESSION_ENROLLMENTS) {
      conflict('El curso supera el límite seguro de matrículas por sesión.')
    }
    enrollmentIds = storedEnrollments.map((enrollment) => enrollment.id)
  } else {
    const enrollmentsSnapshot = await db
      .collection(COLLECTIONS.enrollments)
      .where('courseId', '==', initialSession.courseId)
      .limit(MAX_SESSION_ENROLLMENTS + 1)
      .get()
    if (enrollmentsSnapshot.size > MAX_SESSION_ENROLLMENTS) {
      conflict('El curso supera el límite seguro de matrículas por sesión.')
    }
    enrollmentIds = enrollmentsSnapshot.docs.map((document) => document.id)
  }

  let created = 0
  let existing = 0
  let skipped = 0

  for (let offset = 0; offset < enrollmentIds.length; offset += ENROLLMENTS_PER_TRANSACTION) {
    const group = enrollmentIds.slice(offset, offset + ENROLLMENTS_PER_TRANSACTION)
    const enrollmentRefs = useSql
      ? []
      : group.map((id) => db.collection(COLLECTIONS.enrollments).doc(id))
    const attendanceRefs = group.map((id) => {
      const studentId = id.slice(initialSession.courseId.length + 1)
      return db.collection(COLLECTIONS.attendance).doc(attendanceDocId(sessionId, studentId))
    })

    const outcome = await db.runTransaction(async (transaction) => {
      const snapshots = await transaction.getAll(
        sessionRef,
        ...(useSql ? [] : [courseRef]),
        db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_SETTINGS_DOC),
        ...(useSql ? [] : enrollmentRefs),
        ...attendanceRefs,
      )
      const sessionSnapshot = snapshots[0]
      const courseSnapshot = useSql ? null : snapshots[1]
      const settingsIndex = useSql ? 1 : 2
      const settingsSnapshot = snapshots[settingsIndex]
      if (!sessionSnapshot.exists || (!useSql && !courseSnapshot?.exists)) {
        conflict('La sesión o el curso dejó de existir.')
      }

      const session = sessionFromSnapshot(sessionSnapshot.id, sessionSnapshot.data())
      let course: Course | null
      if (useSql) {
        course = await readCourse(session.courseId)
      } else {
        course = courseFromSnapshot(courseSnapshot!.id, courseSnapshot!.data())
      }
      if (!course) conflict('La sesión o el curso dejó de existir.')
      requireSessionAccess(actor, session, course)
      const settings = readWindowSettings(settingsSnapshot.data(), settingsSnapshot.exists)
      const { registrationClosesAt } = attendanceWindow(
        session.startsAt,
        settings.presentMinutes,
        settings.lateMinutes,
      )
      if (session.status !== 'cerrada' && now.getTime() < registrationClosesAt.getTime()) {
        conflict('La ventana de asistencia aún no ha cerrado.')
      }

      const enrollments = useSql
        ? (storedEnrollments ?? []).slice(offset, offset + group.length)
        : snapshots.slice(3, 3 + group.length)
      const attendance = snapshots.slice(useSql ? 2 : 3 + group.length)
      const closedAt = session.closedAt ?? registrationClosesAt
      if (!Number.isFinite(closedAt.getTime()) || closedAt.getTime() > now.getTime()) {
        conflict('La fecha de cierre de la sesión no es válida.')
      }

      let batchCreated = 0
      let batchExisting = 0
      let batchSkipped = 0
      for (let index = 0; index < group.length; index += 1) {
        let enrollment: Enrollment
        if (useSql) {
          const stored = enrollments[index] as Enrollment | undefined
          if (!stored) {
            batchSkipped += 1
            continue
          }
          if (
            stored.courseId !== session.courseId ||
            stored.id !== enrollmentDocId(session.courseId, stored.studentId)
          ) {
            conflict('Una matrícula del curso tiene datos inválidos.')
          }
          enrollment = stored
        } else {
          const enrollmentSnapshot = enrollments[index] as (typeof snapshots)[number] | undefined
          if (!enrollmentSnapshot?.exists) {
            batchSkipped += 1
            continue
          }
          enrollment = enrollmentFromSnapshot(
            enrollmentSnapshot.id,
            enrollmentSnapshot.data(),
            session.courseId,
          )
        }
        if (!isEnrollmentActiveAt(enrollment, session.startsAt)) {
          batchSkipped += 1
          continue
        }

        const attendanceSnapshot = attendance[index]
        if (attendanceSnapshot.exists) {
          validatedAttendance(attendanceSnapshot.id, attendanceSnapshot.data(), session)
          batchExisting += 1
          continue
        }

        transaction.create(attendanceRefs[index], {
          sessionId: session.id,
          courseId: session.courseId,
          studentId: enrollment.studentId,
          teacherUid: session.teacherUid,
          status: 'ausente',
          origin: 'automatico',
          markedAt: Timestamp.fromDate(closedAt),
          validatedBy: null,
          createdAt: FieldValue.serverTimestamp(),
        })
        batchCreated += 1
      }

      if (session.status !== 'cerrada') {
        transaction.update(sessionRef, {
          status: 'cerrada',
          closedAt: Timestamp.fromDate(closedAt),
          updatedAt: FieldValue.serverTimestamp(),
        })
      }
      return { created: batchCreated, existing: batchExisting, skipped: batchSkipped }
    })

    created += outcome.created
    existing += outcome.existing
    skipped += outcome.skipped
  }

  await db.runTransaction(async (transaction) => {
    const snapshots = await transaction.getAll(sessionRef, ...(useSql ? [] : [courseRef]))
    const sessionSnapshot = snapshots[0]
    const courseSnapshot = useSql ? null : snapshots[1]
    if (!sessionSnapshot.exists || (!useSql && !courseSnapshot?.exists)) {
      conflict('La sesión o el curso dejó de existir.')
    }
    const session = sessionFromSnapshot(sessionSnapshot.id, sessionSnapshot.data())
    let course: Course | null
    if (useSql) {
      course = await readCourse(session.courseId)
    } else {
      course = courseFromSnapshot(courseSnapshot!.id, courseSnapshot!.data())
    }
    if (!course) conflict('La sesión o el curso dejó de existir.')
    requireSessionAccess(actor, session, course)
    if (session.status !== 'cerrada') {
      conflict('La sesión debe estar cerrada antes de finalizar las ausencias.')
    }
    const generatedAt = sessionSnapshot.get('absencesGeneratedAt')
    if (generatedAt !== undefined && generatedAt !== null && !(generatedAt instanceof Timestamp)) {
      conflict('La marca de generación de ausencias no es válida.')
    }
    if (!generatedAt) {
      transaction.update(sessionRef, {
        absencesGeneratedAt: FieldValue.serverTimestamp(),
        absencesGeneratedBy: actor.uid,
        updatedAt: FieldValue.serverTimestamp(),
      })
    }
  })

  return {
    sessionId,
    dateKey: initialSession.dateKey,
    eligible: created + existing,
    created,
    existing,
    skipped,
  }
}

const SQL_ENROLLMENT_INCLUDE = {
  activePeriods: { orderBy: { id: 'asc' as const } },
}

function validatedSessionRow(row: Parameters<typeof fromSqlClassSession>[0]): ClassSession {
  const session = fromSqlClassSession(row)
  if (
    !session ||
    !Number.isFinite(session.startsAt.getTime()) ||
    !Number.isFinite(session.closesAt.getTime()) ||
    (session.closedAt !== null && !Number.isFinite(session.closedAt.getTime()))
  ) {
    conflict('La sesión tiene datos inválidos.')
  }
  return session
}

function validatedCourseRow(row: Parameters<typeof fromSqlCourse>[0]): Course {
  const course = fromSqlCourse(row)
  if (!course) conflict('El curso tiene datos inválidos.')
  return course
}

async function readSqlWindowSettings(
  transaction: Prisma.TransactionClient,
): Promise<{ presentMinutes: number; lateMinutes: number }> {
  const row = await transaction.attendanceSettings.findUnique({
    where: { id: 'attendance' },
  })
  if (!row) {
    return {
      presentMinutes: ATTENDANCE_DEFAULTS.presentMinutes,
      lateMinutes: ATTENDANCE_DEFAULTS.lateMinutes,
    }
  }
  const settings = fromSqlAttendanceSettings(row)
  if (!settings) conflict('La configuración de asistencia tiene datos inválidos.')
  if (settings.timezone !== ATTENDANCE_DEFAULTS.timezone) {
    conflict('La configuración de asistencia debe usar America/Lima.')
  }
  return { presentMinutes: settings.presentMinutes, lateMinutes: settings.lateMinutes }
}

function validatedAttendanceRow(
  row: Parameters<typeof fromSqlAttendance>[0] | undefined,
  session: ClassSession,
  studentId: string,
): AttendanceRecord {
  const record = row ? fromSqlAttendance(row) : null
  if (
    !record ||
    record.studentId !== studentId ||
    record.id !== attendanceDocId(session.id, record.studentId) ||
    record.sessionId !== session.id ||
    record.courseId !== session.courseId ||
    record.teacherUid !== session.teacherUid
  ) {
    conflict('Una asistencia existente tiene datos incompatibles con la sesión.')
  }
  return record
}

async function generateSessionAbsencesSql(
  actor: ServerActor,
  sessionId: string,
  now: Date,
): Promise<AutomaticAbsenceResult> {
  const db = getPrisma()

  // Fase 1: valida acceso y cierra la sesión si la ventana ya terminó.
  const initial = await runSerializableTransaction(async (transaction) => {
    const sessionRow = await transaction.classSession.findUnique({ where: { id: sessionId } })
    if (!sessionRow) {
      throw new HttpError(404, 'not-found', 'La sesión no existe.')
    }
    const session = validatedSessionRow(sessionRow)
    const courseRow = await transaction.course.findUnique({ where: { id: session.courseId } })
    if (!courseRow) {
      throw new HttpError(404, 'not-found', 'El curso de la sesión no existe.')
    }
    const course = validatedCourseRow(courseRow)
    requireSessionAccess(actor, session, course)
    const settings = await readSqlWindowSettings(transaction)
    const { registrationClosesAt } = attendanceWindow(
      session.startsAt,
      settings.presentMinutes,
      settings.lateMinutes,
    )
    if (session.status !== 'cerrada' && now.getTime() < registrationClosesAt.getTime()) {
      conflict('La ventana de asistencia aún no ha cerrado.')
    }
    const closedAt = session.closedAt ?? (session.status === 'cerrada' ? now : registrationClosesAt)
    if (!Number.isFinite(closedAt.getTime()) || closedAt.getTime() > now.getTime()) {
      conflict('La fecha de cierre de la sesión no es válida.')
    }
    if (session.status !== 'cerrada' || session.closedAt === null) {
      await transaction.classSession.update({
        where: { id: sessionId },
        data: { status: 'cerrada', closedAt, updatedAt: now },
      })
    }
    return { dateKey: session.dateKey, courseId: session.courseId }
  })

  const enrollmentRows = await db.enrollment.findMany({
    where: { courseId: initial.courseId },
    orderBy: { id: 'asc' },
    take: MAX_SESSION_ENROLLMENTS + 1,
    include: SQL_ENROLLMENT_INCLUDE,
  })
  if (enrollmentRows.length > MAX_SESSION_ENROLLMENTS) {
    conflict('El curso supera el límite seguro de matrículas por sesión.')
  }
  const enrollmentIds = enrollmentRows.flatMap((row) => {
    const enrollment = fromSqlEnrollment(row)
    if (
      !enrollment ||
      enrollment.courseId !== initial.courseId ||
      enrollment.id !== enrollmentDocId(initial.courseId, enrollment.studentId)
    ) {
      conflict('Una matrícula del curso tiene datos inválidos.')
    }
    return [enrollment.id]
  })

  let created = 0
  let existing = 0
  let skipped = 0

  // Fase 2: lotes acotados de 100 matrículas por transacción.
  for (let offset = 0; offset < enrollmentIds.length; offset += ENROLLMENTS_PER_TRANSACTION) {
    const group = enrollmentIds.slice(offset, offset + ENROLLMENTS_PER_TRANSACTION)
    const outcome = await runSerializableTransaction(async (transaction) => {
      const sessionRow = await transaction.classSession.findUnique({ where: { id: sessionId } })
      if (!sessionRow) conflict('La sesión o el curso dejó de existir.')
      const courseRow = await transaction.course.findUnique({
        where: { id: sessionRow.courseId },
      })
      if (!courseRow) conflict('La sesión o el curso dejó de existir.')
      const session = validatedSessionRow(sessionRow)
      const course = validatedCourseRow(courseRow)
      requireSessionAccess(actor, session, course)
      const settings = await readSqlWindowSettings(transaction)
      const { registrationClosesAt } = attendanceWindow(
        session.startsAt,
        settings.presentMinutes,
        settings.lateMinutes,
      )
      if (session.status !== 'cerrada' && now.getTime() < registrationClosesAt.getTime()) {
        conflict('La ventana de asistencia aún no ha cerrado.')
      }
      const closedAt = session.closedAt ?? registrationClosesAt
      if (!Number.isFinite(closedAt.getTime()) || closedAt.getTime() > now.getTime()) {
        conflict('La fecha de cierre de la sesión no es válida.')
      }

      const rows = await transaction.enrollment.findMany({
        where: { id: { in: group } },
        include: SQL_ENROLLMENT_INCLUDE,
      })
      const rowById = new Map(rows.map((row) => [row.id, row]))
      const attendanceIds = group.map((enrollmentId) => {
        const studentId = enrollmentId.slice(session.courseId.length + 1)
        return attendanceDocId(session.id, studentId)
      })
      const attendanceRows = await transaction.attendance.findMany({
        where: { id: { in: attendanceIds } },
      })
      const attendanceById = new Map(attendanceRows.map((row) => [row.id, row]))

      let batchCreated = 0
      let batchExisting = 0
      let batchSkipped = 0
      const toCreate: Prisma.AttendanceCreateManyInput[] = []

      for (let index = 0; index < group.length; index += 1) {
        const enrollmentRow = rowById.get(group[index])
        if (!enrollmentRow) {
          batchSkipped += 1
          continue
        }
        const enrollment = fromSqlEnrollment(enrollmentRow)
        if (
          !enrollment ||
          enrollment.courseId !== session.courseId ||
          enrollment.id !== enrollmentDocId(session.courseId, enrollment.studentId)
        ) {
          conflict('Una matrícula del curso tiene datos inválidos.')
        }
        if (!isEnrollmentActiveAt(enrollment, session.startsAt)) {
          batchSkipped += 1
          continue
        }
        const studentId = enrollment.studentId
        const attendanceId = attendanceDocId(session.id, studentId)
        const attendanceRow = attendanceById.get(attendanceId)
        if (attendanceRow) {
          validatedAttendanceRow(attendanceRow, session, studentId)
          batchExisting += 1
          continue
        }
        toCreate.push({
          id: attendanceId,
          sessionId: session.id,
          courseId: session.courseId,
          studentId,
          teacherUid: session.teacherUid,
          status: 'ausente',
          origin: 'automatico',
          markedAt: closedAt,
          validatedBy: null,
          createdAt: now,
        })
        batchCreated += 1
      }

      if (toCreate.length > 0) {
        await transaction.attendance.createMany({ data: toCreate })
      }
      if (session.status !== 'cerrada') {
        await transaction.classSession.update({
          where: { id: sessionId },
          data: { status: 'cerrada', closedAt, updatedAt: now },
        })
      }
      return { created: batchCreated, existing: batchExisting, skipped: batchSkipped }
    })
    created += outcome.created
    existing += outcome.existing
    skipped += outcome.skipped
  }

  // Fase 3: marca la generación de ausencias de forma idempotente.
  await runSerializableTransaction(async (transaction) => {
    const sessionRow = await transaction.classSession.findUnique({ where: { id: sessionId } })
    if (!sessionRow) conflict('La sesión o el curso dejó de existir.')
    const courseRow = await transaction.course.findUnique({ where: { id: sessionRow.courseId } })
    if (!courseRow) conflict('La sesión o el curso dejó de existir.')
    const session = validatedSessionRow(sessionRow)
    const course = validatedCourseRow(courseRow)
    requireSessionAccess(actor, session, course)
    if (session.status !== 'cerrada') {
      conflict('La sesión debe estar cerrada antes de finalizar las ausencias.')
    }
    if (sessionRow.absencesGeneratedAt === null) {
      await transaction.classSession.update({
        where: { id: sessionId },
        data: {
          absencesGeneratedAt: now,
          absencesGeneratedBy: actor.uid,
          updatedAt: now,
        },
      })
    }
  })

  return {
    sessionId,
    dateKey: initial.dateKey,
    eligible: created + existing,
    created,
    existing,
    skipped,
  }
}
