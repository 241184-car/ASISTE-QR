import 'server-only'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import { mapClassSession, mapCourse } from '@/backend/modules/academic/services/mappers'
import { readOccurrencesForDate } from '@/backend/modules/academic/services/occurrence-queries'
import { advanceAutomaticallyPreparedSession } from '@/backend/modules/academic/services/session-preparation'
import { attendanceWindow, classifyAttendance, limaDateParts } from '@/shared/attendance/rules'
import { COLLECTIONS } from '@/shared/models/collections'
import { assertIdPart } from '@/shared/models/ids'
import type { ClassSession } from '@/shared/models/academic'
import type { AppRole } from '@/shared/types/roles'
import { QR_WINDOW_SECONDS, createQrToken } from '@/backend/qr/token'
import type { QrTokenResponse } from '@/shared/contracts/attendance'
import { readAttendanceWindowSettings } from './attendance-settings'
import { readQrLocationConfig } from './qr-location'
import { getQrTokenSecret } from './qr-secret'

const QR_STAFF: readonly AppRole[] = ['administrador', 'docente', 'monitor']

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
 * Revalida una sesión automática contra el horario vigente, el calendario y las
 * excepciones. Las sesiones manuales legadas se conservan para no romper el
 * respaldo histórico; el escaneo sigue aplicando su propia validación.
 */
async function assertScheduledSession(
  actor: ServerActor,
  session: ClassSession,
  now: Date,
): Promise<void> {
  if (!session.automaticallyPrepared) return

  const day = await readOccurrencesForDate(actor, session.dateKey, session.courseId, now)
  const occurrence = day.occurrences.find((item) => item.sessionKey === session.id)
  if (!occurrence || occurrence.status === 'cancelada') {
    const reason = occurrence?.cancellationReason?.trim()
    throw new HttpError(
      409,
      'session-cancelled',
      reason
        ? `La clase fue cancelada: ${reason}.`
        : 'La clase fue cancelada o ya no está programada.',
    )
  }
  if (occurrence.courseId !== session.courseId || occurrence.teacherUid !== session.teacherUid) {
    throw new HttpError(
      409,
      'session-mismatch',
      'La sesión ya no coincide con el curso o el docente del horario vigente.',
    )
  }
  if (
    occurrence.startsAt.getTime() !== session.startsAt.getTime() ||
    occurrence.endsAt.getTime() !== session.closesAt.getTime()
  ) {
    throw new HttpError(
      409,
      'session-mismatch',
      'El horario vigente cambió; la sesión ya no coincide con la clase programada.',
    )
  }
}

/**
 * Emite el token QR de una sesión activa. Puede hacerlo el docente propietario
 * del curso, un administrador activo o el rol de sala `monitor`, que no tiene
 * un ámbito docente propio. En todos los casos el servidor comprueba el estado
 * persistido, la ventana de asistencia en `America/Lima` y, para sesiones
 * automáticas, el horario vigente.
 */
export async function issueQrToken(
  actor: ServerActor,
  body: Record<string, unknown>,
): Promise<QrTokenResponse> {
  const role = requireRoles(actor, QR_STAFF)
  const hasGlobalScope = role === 'administrador' || role === 'monitor'
  const isMonitor = role === 'monitor'

  const sessionId = safeId(body.sessionId, 'sesión')
  const db = getAdminFirestore()

  await advanceAutomaticallyPreparedSession(actor, sessionId)
  const sessionSnapshot = await db.collection(COLLECTIONS.sessions).doc(sessionId).get()
  const session = sessionSnapshot.exists
    ? mapClassSession(sessionSnapshot.id, sessionSnapshot.data())
    : null
  if (!session || (!hasGlobalScope && session.teacherUid !== actor.uid)) {
    throw new HttpError(404, 'not-found', 'La sesión no existe o no pertenece a tus cursos.')
  }
  const courseSnapshot = await db.collection(COLLECTIONS.courses).doc(session.courseId).get()
  const course = courseSnapshot.exists ? mapCourse(courseSnapshot.id, courseSnapshot.data()) : null
  if (!course) {
    throw new HttpError(404, 'not-found', 'El curso de la sesión no existe.')
  }
  if (session.teacherUid !== course.teacherUid) {
    throw new HttpError(409, 'session-mismatch', 'La sesión no coincide con el curso asignado.')
  }
  if (!hasGlobalScope && course.teacherUid !== actor.uid) {
    throw new HttpError(403, 'forbidden', 'El curso no está asignado a tu cuenta.')
  }
  if (course.status !== 'activo') {
    throw new HttpError(409, 'course-closed', 'El curso está cerrado.')
  }

  const serverNow = new Date()
  if (isMonitor && session.dateKey !== limaDateParts(serverNow).dateKey) {
    throw new HttpError(
      409,
      'session-closed',
      'El monitor de sala solo puede emitir QR para sesiones activas de la fecha actual en America/Lima.',
    )
  }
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
  await assertScheduledSession(actor, session, serverNow)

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
