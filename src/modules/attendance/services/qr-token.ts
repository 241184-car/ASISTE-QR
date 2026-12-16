import 'server-only'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { HttpError, requireRoles, type ServerActor } from '@/lib/firebase/server-auth'
import { mapClassSession, mapCourse } from '@/modules/academic/services/mappers'
import { advanceAutomaticallyPreparedSession } from '@/modules/academic/services/session-preparation'
import { attendanceWindow, classifyAttendance } from '@/shared/attendance/rules'
import { COLLECTIONS } from '@/shared/models/collections'
import { assertIdPart } from '@/shared/models/ids'
import type { AppRole } from '@/shared/types/roles'
import { QR_WINDOW_SECONDS, createQrToken } from '@/shared/qr/token'
import type { QrTokenResponse } from '../attendance-data'
import { readAttendanceWindowSettings } from './attendance-settings'
import { readQrLocationConfig } from './qr-location'
import { getQrTokenSecret } from './qr-secret'

const TEACHER: readonly AppRole[] = ['docente']

function safeId(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new HttpError(400, 'invalid-argument', `El identificador de ${label} es obligatorio.`)
  }
  try {
    return assertIdPart(value, label)
  } catch {
    throw new HttpError(400, 'invalid-argument', `El identificador de ${label} no es válido.`)
  }
}

/**
 * Emite el token QR de una sesión activa. Solo el docente propietario del curso
 * puede generarlo; el administrador no emite tokens en esta fase.
 */
export async function issueQrToken(
  actor: ServerActor,
  body: Record<string, unknown>,
): Promise<QrTokenResponse> {
  requireRoles(actor, TEACHER)

  const sessionId = safeId(body.sessionId, 'sesión')
  const db = getAdminFirestore()

  await advanceAutomaticallyPreparedSession(actor, sessionId)
  const sessionSnapshot = await db.collection(COLLECTIONS.sessions).doc(sessionId).get()
  const session = sessionSnapshot.exists
    ? mapClassSession(sessionSnapshot.id, sessionSnapshot.data())
    : null
  if (!session || session.teacherUid !== actor.uid) {
    throw new HttpError(404, 'not-found', 'La sesión no existe o no pertenece a tus cursos.')
  }
  const courseSnapshot = await db.collection(COLLECTIONS.courses).doc(session.courseId).get()
  const course = courseSnapshot.exists ? mapCourse(courseSnapshot.id, courseSnapshot.data()) : null
  if (!course) {
    throw new HttpError(404, 'not-found', 'El curso de la sesión no existe.')
  }
  if (course.teacherUid !== actor.uid) {
    throw new HttpError(403, 'forbidden', 'El curso no está asignado a tu cuenta.')
  }
  if (course.status !== 'activo') {
    throw new HttpError(409, 'course-closed', 'El curso está cerrado.')
  }

  const serverNow = new Date()
  const { presentMinutes, lateMinutes, qrWindowSeconds } = await readAttendanceWindowSettings()
  const classification = classifyAttendance(
    session.startsAt,
    serverNow,
    presentMinutes,
    lateMinutes,
  )
  if (classification === 'not_started') {
    throw new HttpError(409, 'not-started', 'La clase aún no inicia.')
  }
  if (classification === 'cerrado') {
    throw new HttpError(
      409,
      'window-closed',
      'La ventana de registro ya cerró. Cierra la sesión para finalizar.',
    )
  }
  if (session.status !== 'activa') {
    throw new HttpError(409, 'session-closed', 'La sesión no está activa.')
  }

  const issue = createQrToken({
    secret: getQrTokenSecret(),
    sessionId: session.id,
    now: serverNow,
    windowSeconds: qrWindowSeconds ?? QR_WINDOW_SECONDS,
  })
  const { presentUntil, registrationClosesAt } = attendanceWindow(
    session.startsAt,
    presentMinutes,
    lateMinutes,
  )
  const rawSession = sessionSnapshot.data() ?? {}
  const rawCourse = courseSnapshot.data() ?? {}
  const location =
    readQrLocationConfig(rawSession.location) ?? readQrLocationConfig(rawCourse.location)

  return {
    token: issue.token,
    slot: issue.slot,
    expiresAt: issue.expiresAt.toISOString(),
    serverTime: serverNow.toISOString(),
    windowSeconds: issue.windowSeconds,
    session: {
      id: session.id,
      courseId: session.courseId,
      courseName: course.name,
      dateKey: session.dateKey,
      startsAt: session.startsAt.toISOString(),
      closesAt: session.closesAt.toISOString(),
      presentUntil: presentUntil.toISOString(),
      registrationClosesAt: registrationClosesAt.toISOString(),
      status: session.status,
      locationMode: location?.mode ?? 'advisory',
    },
  }
}
