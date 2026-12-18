import 'server-only'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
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
  const db = getAdminFirestore()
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
    const courseRef = db.collection(COLLECTIONS.courses).doc(session.courseId)
    const enrollmentRef = db
      .collection(COLLECTIONS.enrollments)
      .doc(enrollmentDocId(session.courseId, input.studentId))
    const [courseSnapshot, enrollmentSnapshot] = await transaction.getAll(courseRef, enrollmentRef)
    if (!courseSnapshot.exists || !enrollmentSnapshot.exists) {
      throw new HttpError(404, 'not-found', 'El curso o la matrícula no existe.')
    }

    const course = mapCourse(courseSnapshot.id, courseSnapshot.data())
    const enrollment = mapEnrollment(enrollmentSnapshot.id, enrollmentSnapshot.data())
    if (
      !course ||
      !enrollment ||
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
