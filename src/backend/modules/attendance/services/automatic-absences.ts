import 'server-only'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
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
import type { AttendanceRecord, ClassSession, Course } from '@/shared/models/academic'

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

  const db = getAdminFirestore()
  const sessionRef = db.collection(COLLECTIONS.sessions).doc(sessionId)
  const initialSessionSnapshot = await sessionRef.get()
  if (!initialSessionSnapshot.exists) {
    throw new HttpError(404, 'not-found', 'La sesión no existe.')
  }
  const initialSession = sessionFromSnapshot(sessionId, initialSessionSnapshot.data())
  const courseRef = db.collection(COLLECTIONS.courses).doc(initialSession.courseId)
  const initialCourseSnapshot = await courseRef.get()
  if (!initialCourseSnapshot.exists) {
    throw new HttpError(404, 'not-found', 'El curso de la sesión no existe.')
  }
  const initialCourse = courseFromSnapshot(initialCourseSnapshot.id, initialCourseSnapshot.data())
  requireSessionAccess(actor, initialSession, initialCourse)

  await db.runTransaction(async (transaction) => {
    const [sessionSnapshot, courseSnapshot, settingsSnapshot] = await transaction.getAll(
      sessionRef,
      courseRef,
      db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_SETTINGS_DOC),
    )
    if (!sessionSnapshot.exists || !courseSnapshot.exists) {
      conflict('La sesión o el curso dejó de existir.')
    }
    const session = sessionFromSnapshot(sessionSnapshot.id, sessionSnapshot.data())
    const course = courseFromSnapshot(courseSnapshot.id, courseSnapshot.data())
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

  const enrollmentsSnapshot = await db
    .collection(COLLECTIONS.enrollments)
    .where('courseId', '==', initialSession.courseId)
    .limit(MAX_SESSION_ENROLLMENTS + 1)
    .get()
  if (enrollmentsSnapshot.size > MAX_SESSION_ENROLLMENTS) {
    conflict('El curso supera el límite seguro de matrículas por sesión.')
  }

  const enrollmentIds = enrollmentsSnapshot.docs.map((document) => document.id)
  let created = 0
  let existing = 0
  let skipped = 0

  for (let offset = 0; offset < enrollmentIds.length; offset += ENROLLMENTS_PER_TRANSACTION) {
    const group = enrollmentIds.slice(offset, offset + ENROLLMENTS_PER_TRANSACTION)
    const enrollmentRefs = group.map((id) => db.collection(COLLECTIONS.enrollments).doc(id))
    const attendanceRefs = group.map((id) => {
      const studentId = id.slice(initialSession.courseId.length + 1)
      return db.collection(COLLECTIONS.attendance).doc(attendanceDocId(sessionId, studentId))
    })

    const outcome = await db.runTransaction(async (transaction) => {
      const snapshots = await transaction.getAll(
        sessionRef,
        courseRef,
        db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_SETTINGS_DOC),
        ...enrollmentRefs,
        ...attendanceRefs,
      )
      const sessionSnapshot = snapshots[0]
      const courseSnapshot = snapshots[1]
      const settingsSnapshot = snapshots[2]
      if (!sessionSnapshot.exists || !courseSnapshot.exists) {
        conflict('La sesión o el curso dejó de existir.')
      }

      const session = sessionFromSnapshot(sessionSnapshot.id, sessionSnapshot.data())
      const course = courseFromSnapshot(courseSnapshot.id, courseSnapshot.data())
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

      const enrollments = snapshots.slice(3, 3 + group.length)
      const attendance = snapshots.slice(3 + group.length)
      const closedAt = session.closedAt ?? registrationClosesAt
      if (!Number.isFinite(closedAt.getTime()) || closedAt.getTime() > now.getTime()) {
        conflict('La fecha de cierre de la sesión no es válida.')
      }

      let batchCreated = 0
      let batchExisting = 0
      let batchSkipped = 0
      for (let index = 0; index < group.length; index += 1) {
        const enrollmentSnapshot = enrollments[index]
        if (!enrollmentSnapshot.exists) {
          batchSkipped += 1
          continue
        }
        const enrollment = enrollmentFromSnapshot(
          enrollmentSnapshot.id,
          enrollmentSnapshot.data(),
          session.courseId,
        )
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
    const [sessionSnapshot, courseSnapshot] = await transaction.getAll(sessionRef, courseRef)
    if (!sessionSnapshot.exists || !courseSnapshot.exists) {
      conflict('La sesión o el curso dejó de existir.')
    }
    const session = sessionFromSnapshot(sessionSnapshot.id, sessionSnapshot.data())
    const course = courseFromSnapshot(courseSnapshot.id, courseSnapshot.data())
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
