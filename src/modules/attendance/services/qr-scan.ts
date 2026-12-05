import 'server-only'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { HttpError, requireRoles, type ServerActor } from '@/lib/firebase/server-auth'
import { mapAttendance, mapClassSession, mapCourse } from '@/modules/academic/services/mappers'
import { classifyAttendance } from '@/shared/attendance/rules'
import { COLLECTIONS } from '@/shared/models/collections'
import { attendanceDocId, enrollmentDocId } from '@/shared/models/ids'
import type { AppRole } from '@/shared/types/roles'
import { QR_TOKEN_VERSION, verifyQrToken } from '@/shared/qr/token'
import type { QrScanResponse } from '../attendance-data'
import { readAttendanceWindowSettings } from './attendance-settings'
import {
  assertQrLocationAllowed,
  classifyQrLocation,
  parseQrLocationInput,
  readQrLocationConfig,
} from './qr-location'
import { getQrTokenSecret } from './qr-secret'

const STUDENT: readonly AppRole[] = ['estudiante']
const RATE_WINDOW_MS = 60_000
const RATE_MAX_ATTEMPTS = 10

function invalidToken(): never {
  throw new HttpError(400, 'invalid-token', 'El código no es válido o ya venció.')
}

/**
 * Consume un intento por UID. La ventana se reinicia cada 60 s y el contador se
 * guarda en un documento por estudiante, sin datos personales adicionales.
 */
async function consumeRateLimit(uid: string, now: Date): Promise<void> {
  const db = getAdminFirestore()
  const ref = db.collection(COLLECTIONS.qrRateLimits).doc(uid)

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref)
    const nowMs = now.getTime()
    let windowStartedMs = nowMs
    let count = 0

    if (snapshot.exists) {
      const data = snapshot.data() ?? {}
      const started = data.windowStartedAt
      const startedMs =
        started instanceof Timestamp ? started.toMillis() : Number.NaN
      const elapsed = nowMs - startedMs
      if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < RATE_WINDOW_MS) {
        windowStartedMs = startedMs
        count = typeof data.count === 'number' ? data.count : 0
      }
    }

    const next = count + 1
    if (next > RATE_MAX_ATTEMPTS) {
      const retryAfter = Math.max(
        1,
        Math.ceil((windowStartedMs + RATE_WINDOW_MS - nowMs) / 1000),
      )
      throw new HttpError(
        429,
        'rate-limited',
        `Demasiados intentos. Espera ${retryAfter} segundos antes de volver a escanear.`,
      )
    }

    transaction.set(
      ref,
      {
        windowStartedAt: Timestamp.fromMillis(windowStartedMs),
        count: next,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    )
  })
}

/**
 * Registra la asistencia del estudiante autenticado a partir de un token QR.
 * El `studentId` se deriva siempre de `actor.uid`; nunca del cuerpo o del token.
 */
export async function scanQrAttendance(
  actor: ServerActor,
  body: Record<string, unknown>,
): Promise<QrScanResponse> {
  requireRoles(actor, STUDENT)

  const token = body.token
  if (typeof token !== 'string' || token.length === 0 || token.length > 256) {
    invalidToken()
  }

  const locationInput = parseQrLocationInput(body.location)
  const serverNow = new Date()

  await consumeRateLimit(actor.uid, serverNow)

  const verification = verifyQrToken({
    secret: getQrTokenSecret(),
    token,
    now: serverNow,
  })
  if (!verification.ok) {
    if (verification.reason === 'invalid-secret') {
      throw new HttpError(500, 'internal', 'No se pudo validar el código QR.')
    }
    if (verification.reason === 'expired') {
      throw new HttpError(410, 'token-expired', 'El código no es válido o ya venció.')
    }
    invalidToken()
  }
  const sessionId = verification.sessionId
  const slot = verification.slot

  const { presentMinutes, lateMinutes } = await readAttendanceWindowSettings()
  const db = getAdminFirestore()

  return db.runTransaction(async (transaction) => {
    const sessionSnap = await transaction.get(
      db.collection(COLLECTIONS.sessions).doc(sessionId),
    )
    if (!sessionSnap.exists) {
      throw new HttpError(404, 'not-found', 'La sesión no existe.')
    }
    const session = mapClassSession(sessionSnap.id, sessionSnap.data())
    if (!session) {
      throw new HttpError(404, 'not-found', 'La sesión no es válida.')
    }

    const courseSnap = await transaction.get(
      db.collection(COLLECTIONS.courses).doc(session.courseId),
    )
    const course = courseSnap.exists ? mapCourse(courseSnap.id, courseSnap.data()) : null
    if (!course) {
      throw new HttpError(404, 'not-found', 'El curso de la sesión no existe.')
    }
    if (session.teacherUid !== course.teacherUid) {
      throw new HttpError(409, 'conflict', 'La sesión no coincide con el curso.')
    }
    if (session.status !== 'activa') {
      throw new HttpError(409, 'session-closed', 'La sesión ya está cerrada.')
    }
    if (course.status !== 'activo') {
      throw new HttpError(409, 'course-closed', 'El curso está cerrado.')
    }

    const enrollmentSnap = await transaction.get(
      db
        .collection(COLLECTIONS.enrollments)
        .doc(enrollmentDocId(session.courseId, actor.uid)),
    )
    if (!enrollmentSnap.exists || enrollmentSnap.get('status') !== 'activo') {
      throw new HttpError(403, 'not-enrolled', 'No estás matriculado en este curso.')
    }

    const attendanceId = attendanceDocId(session.id, actor.uid)
    const attendanceRef = db.collection(COLLECTIONS.attendance).doc(attendanceId)
    const attendanceSnap = await transaction.get(attendanceRef)

    const rawSession = sessionSnap.data() ?? {}
    const rawCourse = courseSnap.data() ?? {}
    const locationConfig =
      readQrLocationConfig(rawSession.location) ?? readQrLocationConfig(rawCourse.location)
    const location = classifyQrLocation(locationConfig, locationInput)

    if (attendanceSnap.exists) {
      const existing = mapAttendance(attendanceSnap.id, attendanceSnap.data())
      if (!existing) {
        throw new HttpError(409, 'conflict', 'La asistencia existente no es válida.')
      }
      return {
        ok: true,
        alreadyRegistered: true,
        attendanceId,
        status: existing.status,
        markedAt: existing.markedAt.toISOString(),
        message: 'Tu asistencia ya estaba registrada.',
        locationStatus: location.status,
      }
    }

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
      throw new HttpError(409, 'window-closed', 'La ventana de registro ya cerró.')
    }

    assertQrLocationAllowed(locationConfig, location.status)

    transaction.set(attendanceRef, {
      sessionId: session.id,
      courseId: session.courseId,
      studentId: actor.uid,
      teacherUid: course.teacherUid,
      status: classification,
      origin: 'qr',
      markedAt: Timestamp.fromDate(serverNow),
      validatedBy: course.teacherUid,
      createdAt: FieldValue.serverTimestamp(),
      qrVersion: QR_TOKEN_VERSION,
      tokenSlot: slot,
      locationStatus: location.status,
      ...(location.accuracyMeters !== null
        ? { locationAccuracyMeters: location.accuracyMeters }
        : {}),
    })

    return {
      ok: true,
      alreadyRegistered: false,
      attendanceId,
      status: classification,
      markedAt: serverNow.toISOString(),
      message:
        classification === 'presente'
          ? 'Asistencia registrada como presente.'
          : 'Asistencia registrada con tardanza.',
      locationStatus: location.status,
    }
  })
}
