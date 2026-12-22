import 'server-only'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { getPrisma } from '@/backend/lib/db'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import {
  fromSqlCourse,
  fromSqlEnrollment,
  readCourse,
  readEnrollmentRecord,
} from '@/backend/lib/academic-store'
import {
  fromSqlAttendance,
  fromSqlAttendanceAudit,
  fromSqlClassSession,
} from '@/backend/lib/session-store'
import { runSerializableTransaction } from '@/backend/lib/sql-transaction'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import {
  mapAttendance,
  mapAttendanceCorrectionAudit,
  mapClassSession,
  mapCourse,
  mapEnrollment,
} from '@/backend/modules/academic/services/mappers'
import { isEnrollmentActiveAt } from '@/shared/attendance/enrollment'
import { isAttendanceStatus } from '@/shared/models/academic'
import { COLLECTIONS } from '@/shared/models/collections'
import {
  attendanceAuditDocId,
  attendanceDocId,
  enrollmentDocId,
  assertIdPart,
} from '@/shared/models/ids'
import type { AttendanceStatus } from '@/shared/models/academic'
import type { AppRole } from '@/shared/types/roles'

const STAFF = ['administrador', 'docente'] as const

export type CorrectAttendanceInput = {
  sessionId: unknown
  studentId: unknown
  status: unknown
  reason: unknown
  requestId: unknown
}

export type CorrectAttendanceResult = {
  attendanceId: string
  auditId: string
  changed: boolean
}

function invalid(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function conflict(message: string): never {
  throw new HttpError(409, 'attendance-conflict', message)
}

function validateInput(input: CorrectAttendanceInput) {
  let sessionId: string
  let studentId: string
  let requestId: string
  try {
    if (
      typeof input.sessionId !== 'string' ||
      typeof input.studentId !== 'string' ||
      typeof input.requestId !== 'string'
    ) {
      invalid('El identificador de sesión, estudiante o solicitud no es válido.')
    }
    sessionId = assertIdPart(input.sessionId, 'sessionId')
    studentId = assertIdPart(input.studentId, 'studentId')
    requestId = assertIdPart(input.requestId, 'requestId')
  } catch {
    invalid('El identificador de sesión, estudiante o solicitud no es válido.')
  }
  if (!isAttendanceStatus(input.status)) invalid('El estado de asistencia no es válido.')
  if (
    typeof input.reason !== 'string' ||
    input.reason.trim().length < 5 ||
    input.reason.trim().length > 500
  ) {
    invalid('El motivo debe tener entre 5 y 500 caracteres.')
  }
  return {
    sessionId,
    studentId,
    requestId,
    status: input.status,
    reason: input.reason.trim(),
  }
}

export async function correctAttendanceStatus(
  actor: ServerActor,
  rawInput: CorrectAttendanceInput,
  now: Date = new Date(),
): Promise<CorrectAttendanceResult> {
  const actorRole = requireRoles(actor, STAFF)
  if (Number.isNaN(now.getTime())) invalid('La hora de corrección no es válida.')
  const input = validateInput(rawInput)
  const attendanceId = attendanceDocId(input.sessionId, input.studentId)
  const auditId = attendanceAuditDocId(attendanceId, input.requestId)
  if (isPostgresBackendEnabled()) {
    return correctAttendanceStatusSql(actor, actorRole, input, now, attendanceId, auditId)
  }
  const db = getAdminFirestore()
  const useSql = isPostgresBackendEnabled()
  const sessionRef = db.collection(COLLECTIONS.sessions).doc(input.sessionId)
  const attendanceRef = db.collection(COLLECTIONS.attendance).doc(attendanceId)
  const auditRef = db.collection(COLLECTIONS.attendanceAudit).doc(auditId)

  return db.runTransaction(async (transaction) => {
    const [sessionSnapshot, attendanceSnapshot, auditSnapshot] = await transaction.getAll(
      sessionRef,
      attendanceRef,
      auditRef,
    )
    if (!sessionSnapshot.exists) {
      throw new HttpError(404, 'not-found', 'La sesión no existe.')
    }

    const session = mapClassSession(sessionSnapshot.id, sessionSnapshot.data())
    if (!session || !Number.isFinite(session.startsAt.getTime())) {
      conflict('La sesión tiene datos inválidos.')
    }
    let course: ReturnType<typeof mapCourse>
    let enrollmentExists: boolean
    let enrollment: ReturnType<typeof mapEnrollment>
    if (useSql) {
      const [storedCourse, record] = await Promise.all([
        readCourse(session.courseId),
        readEnrollmentRecord(session.courseId, input.studentId),
      ])
      course = storedCourse
      enrollmentExists = record.exists
      enrollment = record.enrollment
    } else {
      const courseRef = db.collection(COLLECTIONS.courses).doc(session.courseId)
      const enrollmentRef = db
        .collection(COLLECTIONS.enrollments)
        .doc(enrollmentDocId(session.courseId, input.studentId))
      const [courseSnapshot, enrollmentSnapshot] = await transaction.getAll(
        courseRef,
        enrollmentRef,
      )
      course =
        courseSnapshot.exists && enrollmentSnapshot.exists
          ? mapCourse(courseSnapshot.id, courseSnapshot.data())
          : null
      enrollmentExists = enrollmentSnapshot.exists
      enrollment = enrollmentSnapshot.exists
        ? mapEnrollment(enrollmentSnapshot.id, enrollmentSnapshot.data())
        : null
      if (!courseSnapshot.exists || !enrollmentSnapshot.exists) {
        throw new HttpError(404, 'not-found', 'El curso o la matrícula no existe.')
      }
    }
    if (!course || !enrollmentExists || !enrollment) {
      throw new HttpError(404, 'not-found', 'El curso o la matrícula no existe.')
    }
    if (
      course.id !== session.courseId ||
      course.teacherUid !== session.teacherUid ||
      enrollment.courseId !== session.courseId ||
      enrollment.studentId !== input.studentId ||
      !isEnrollmentActiveAt(enrollment, session.startsAt)
    ) {
      conflict('La asistencia no corresponde a una matrícula vigente en la fecha de clase.')
    }
    if (actor.role === 'docente' && course.teacherUid !== actor.uid) {
      throw new HttpError(403, 'forbidden', 'La sesión no pertenece a tus cursos.')
    }

    const existing = attendanceSnapshot.exists
      ? mapAttendance(attendanceSnapshot.id, attendanceSnapshot.data())
      : null
    if (
      attendanceSnapshot.exists &&
      (!existing ||
        existing.sessionId !== session.id ||
        existing.courseId !== session.courseId ||
        existing.studentId !== input.studentId ||
        existing.teacherUid !== session.teacherUid)
    ) {
      conflict('La asistencia existente tiene datos incompatibles con la sesión.')
    }

    if (auditSnapshot.exists) {
      const audit = mapAttendanceCorrectionAudit(auditSnapshot.id, auditSnapshot.data())
      if (
        !audit ||
        audit.actorUid !== actor.uid ||
        audit.sessionId !== input.sessionId ||
        audit.studentId !== input.studentId ||
        audit.newStatus !== input.status ||
        audit.reason !== input.reason
      ) {
        conflict('El identificador de solicitud ya fue usado para otra corrección.')
      }
      return { attendanceId, auditId, changed: false }
    }

    const previousStatus = existing?.status ?? 'pendiente'
    if (existing) {
      transaction.update(attendanceRef, {
        status: input.status,
        validatedBy: actor.uid,
        updatedAt: FieldValue.serverTimestamp(),
      })
    } else {
      transaction.create(attendanceRef, {
        sessionId: session.id,
        courseId: session.courseId,
        studentId: input.studentId,
        teacherUid: session.teacherUid,
        status: input.status,
        origin: 'manual',
        markedAt: Timestamp.fromDate(now),
        validatedBy: actor.uid,
        createdAt: FieldValue.serverTimestamp(),
      })
    }

    transaction.create(auditRef, {
      attendanceId,
      sessionId: session.id,
      courseId: session.courseId,
      studentId: input.studentId,
      requestId: input.requestId,
      previousStatus,
      newStatus: input.status,
      reason: input.reason,
      actorUid: actor.uid,
      actorRole,
      createdAt: FieldValue.serverTimestamp(),
    })
    return { attendanceId, auditId, changed: true }
  })
}

type ValidatedCorrection = ReturnType<typeof validateInput>

async function correctAttendanceStatusSql(
  actor: ServerActor,
  actorRole: AppRole,
  input: ValidatedCorrection,
  now: Date,
  attendanceId: string,
  auditId: string,
): Promise<CorrectAttendanceResult> {
  if (actorRole !== 'administrador' && actorRole !== 'docente') {
    throw new HttpError(403, 'forbidden', 'No tienes permisos para corregir asistencias.')
  }
  return runSerializableTransaction(async (transaction) => {
    const sessionRow = await transaction.classSession.findUnique({
      where: { id: input.sessionId },
    })
    if (!sessionRow) {
      throw new HttpError(404, 'not-found', 'La sesión no existe.')
    }
    const session = fromSqlClassSession(sessionRow)
    if (!session || !Number.isFinite(session.startsAt.getTime())) {
      conflict('La sesión tiene datos inválidos.')
    }

    const courseRow = await transaction.course.findUnique({ where: { id: session.courseId } })
    const enrollmentRow = await transaction.enrollment.findUnique({
      where: { id: enrollmentDocId(session.courseId, input.studentId) },
      include: { activePeriods: { orderBy: { id: 'asc' } } },
    })
    const course = courseRow ? fromSqlCourse(courseRow) : null
    const enrollment = enrollmentRow ? fromSqlEnrollment(enrollmentRow) : null
    if (!course || !enrollmentRow || !enrollment) {
      throw new HttpError(404, 'not-found', 'El curso o la matrícula no existe.')
    }
    if (
      course.id !== session.courseId ||
      course.teacherUid !== session.teacherUid ||
      enrollment.courseId !== session.courseId ||
      enrollment.studentId !== input.studentId ||
      !isEnrollmentActiveAt(enrollment, session.startsAt)
    ) {
      conflict('La asistencia no corresponde a una matrícula vigente en la fecha de clase.')
    }
    if (actor.role === 'docente' && course.teacherUid !== actor.uid) {
      throw new HttpError(403, 'forbidden', 'La sesión no pertenece a tus cursos.')
    }

    const attendanceRow = await transaction.attendance.findUnique({ where: { id: attendanceId } })
    const existing = attendanceRow ? fromSqlAttendance(attendanceRow) : null
    if (
      attendanceRow &&
      (!existing ||
        existing.sessionId !== session.id ||
        existing.courseId !== session.courseId ||
        existing.studentId !== input.studentId ||
        existing.teacherUid !== session.teacherUid)
    ) {
      conflict('La asistencia existente tiene datos incompatibles con la sesión.')
    }

    const auditRow = await transaction.attendanceAudit.findUnique({ where: { id: auditId } })
    if (auditRow) {
      const audit = fromSqlAttendanceAudit(auditRow)
      if (
        !audit ||
        audit.actorUid !== actor.uid ||
        audit.sessionId !== input.sessionId ||
        audit.studentId !== input.studentId ||
        audit.newStatus !== input.status ||
        audit.reason !== input.reason
      ) {
        conflict('El identificador de solicitud ya fue usado para otra corrección.')
      }
      return { attendanceId, auditId, changed: false }
    }

    const previousStatus = existing?.status ?? 'pendiente'
    if (existing) {
      await transaction.attendance.update({
        where: { id: attendanceId },
        data: { status: input.status, validatedBy: actor.uid },
      })
    } else {
      await transaction.attendance.create({
        data: {
          id: attendanceId,
          sessionId: session.id,
          courseId: session.courseId,
          studentId: input.studentId,
          teacherUid: session.teacherUid,
          status: input.status,
          origin: 'manual',
          markedAt: now,
          validatedBy: actor.uid,
          createdAt: now,
        },
      })
    }

    await transaction.attendanceAudit.create({
      data: {
        id: auditId,
        attendanceId,
        sessionId: session.id,
        courseId: session.courseId,
        studentId: input.studentId,
        requestId: input.requestId,
        actorUid: actor.uid,
        actorRole,
        previousStatus,
        newStatus: input.status,
        reason: input.reason,
        createdAt: now,
      },
    })
    return { attendanceId, auditId, changed: true }
  })
}
