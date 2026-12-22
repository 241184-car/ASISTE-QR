import 'server-only'
import { getPrisma } from '@/backend/lib/db'
import { HttpError, type ServerActor } from '@/backend/lib/firebase/server-auth'
import { attendanceDocId, enrollmentDocId } from '@/shared/models/ids'
import type { AttendanceOrigin, AttendanceStatus } from '@/shared/models/academic'

function badRequest(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function notFound(message: string): never {
  throw new HttpError(404, 'not-found', message)
}

function conflict(message: string): never {
  throw new HttpError(409, 'conflict', message)
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

/**
 * Abre (o devuelve de forma idempotente) la sesión de una ocurrencia en
 * PostgreSQL usando el ID determinista `scheduleId_dateKey`.
 */
export async function openSessionSql(
  actor: ServerActor,
  input: { id: string; scheduleId: string; dateKey: string; startsAt: Date; closesAt: Date },
): Promise<{ id: string; created: boolean; status: string }> {
  const db = getPrisma()
  try {
    return await db.$transaction(async (transaction) => {
      const schedule = await transaction.schedule.findUnique({
        where: { id: input.scheduleId },
      })
      if (!schedule) notFound('El horario no existe.')
      const course = await transaction.course.findUnique({
        where: { id: schedule.courseId },
      })
      if (!course) notFound('El curso del horario no existe.')
      if (actor.role === 'docente' && course.teacherUid !== actor.uid) {
        throw new HttpError(403, 'forbidden', 'No eres el docente responsable de este curso.')
      }
      if (!course.teacherUid) notFound('El curso no tiene docente asignado.')

      const existing = await transaction.classSession.findUnique({
        where: { id: input.id },
      })
      if (existing) {
        return { id: input.id, created: false, status: existing.status }
      }

      const now = new Date()
      await transaction.classSession.create({
        data: {
          id: input.id,
          courseId: schedule.courseId,
          scheduleId: input.scheduleId,
          teacherUid: course.teacherUid,
          dateKey: input.dateKey,
          startsAt: input.startsAt,
          closesAt: input.closesAt,
          status: 'activa',
          openedBy: actor.uid,
          closedAt: null,
          automaticallyPrepared: false,
          createdAt: now,
          updatedAt: now,
        },
      })
      return { id: input.id, created: true, status: 'activa' }
    })
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error
    const existing = await db.classSession.findUnique({ where: { id: input.id } })
    if (!existing) throw error
    return { id: input.id, created: false, status: existing.status }
  }
}

export async function closeSessionSql(
  actor: ServerActor,
  sessionId: string,
): Promise<{ id: string; changed: boolean }> {
  const db = getPrisma()
  return db.$transaction(async (transaction) => {
    const session = await transaction.classSession.findUnique({ where: { id: sessionId } })
    if (!session) notFound('La sesión no existe.')
    const course = await transaction.course.findUnique({ where: { id: session.courseId } })
    if (!course) notFound('El curso no existe.')
    if (actor.role === 'docente' && course.teacherUid !== actor.uid) {
      throw new HttpError(403, 'forbidden', 'No eres el docente responsable de este curso.')
    }
    if (session.status === 'cerrada') return { id: sessionId, changed: false }

    const now = new Date()
    await transaction.classSession.update({
      where: { id: sessionId },
      data: { status: 'cerrada', closedAt: now, updatedAt: now },
    })
    return { id: sessionId, changed: true }
  })
}

export async function markAttendanceSql(
  actor: ServerActor,
  input: {
    sessionId: string
    studentId: string
    id: string
    status: AttendanceStatus
    origin: AttendanceOrigin
  },
): Promise<{ id: string; created: boolean }> {
  const { sessionId, studentId, id, status, origin } = input
  if (id !== attendanceDocId(sessionId, studentId)) {
    badRequest('El identificador de asistencia no coincide con la sesión y el estudiante.')
  }
  const db = getPrisma()
  try {
    return await db.$transaction(async (transaction) => {
      const session = await transaction.classSession.findUnique({ where: { id: sessionId } })
      if (!session) notFound('La sesión no existe.')
      if (session.status === 'cerrada') conflict('La sesión ya está cerrada.')
      const courseId = session.courseId
      const course = await transaction.course.findUnique({ where: { id: courseId } })
      if (!course) notFound('El curso no existe.')
      if (actor.role === 'docente' && course.teacherUid !== actor.uid) {
        throw new HttpError(403, 'forbidden', 'No eres el docente responsable de este curso.')
      }
      if (!course.teacherUid) notFound('El curso no tiene docente asignado.')

      const enrollment = await transaction.enrollment.findUnique({
        where: { id: enrollmentDocId(courseId, studentId) },
      })
      if (enrollment?.status !== 'activo') {
        conflict('El estudiante no está matriculado en este curso.')
      }

      const existing = await transaction.attendance.findUnique({ where: { id } })
      if (existing) return { id, created: false }

      const now = new Date()
      await transaction.attendance.create({
        data: {
          id,
          sessionId,
          courseId,
          studentId,
          teacherUid: course.teacherUid,
          status,
          origin,
          markedAt: now,
          validatedBy: actor.uid,
          createdAt: now,
        },
      })
      return { id, created: true }
    })
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error
    const existing = await db.attendance.findUnique({ where: { id } })
    if (!existing) throw error
    return { id, created: false }
  }
}
