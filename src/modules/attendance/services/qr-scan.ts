import 'server-only'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/lib/firebase/admin'
import { HttpError, requireRoles, type ServerActor } from '@/lib/firebase/server-auth'
import {
  mapAcademicCalendarRecord,
  mapAttendance,
  mapClassSession,
  mapCourse,
  mapEnrollment,
  mapLegacyScheduleVersion,
  mapSchedule,
  mapScheduleExceptionRecord,
  mapScheduleVersion,
} from '@/modules/academic/services/mappers'
import { prepareOccurrenceInputs } from '@/modules/academic/services/occurrence-input'
import { isEnrollmentActiveAt } from '@/shared/attendance/enrollment'
import { isDateKey, resolveOccurrencesForDate } from '@/shared/attendance/occurrences'
import { classifyAttendance } from '@/shared/attendance/rules'
import type { ClassSession, Course } from '@/shared/models/academic'
import { COLLECTIONS } from '@/shared/models/collections'
import { attendanceDocId, enrollmentDocId } from '@/shared/models/ids'
import type {
  AcademicCalendarRecord,
  ScheduleExceptionRecord,
  ScheduleVersionRecord,
} from '@/shared/models/scheduling'
import type { AppRole } from '@/shared/types/roles'
import { QR_TOKEN_VERSION, QR_WINDOW_SECONDS, verifyQrToken } from '@/shared/qr/token'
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
const MAX_VERSIONS_PER_SCHEDULE = 200
const MAX_EXCEPTIONS_PER_SCHEDULE = 500
const MAX_CALENDAR_ENTRIES = 500

function invalidToken(): never {
  throw new HttpError(400, 'invalid-token', 'El código no es válido o ya venció.')
}

function scheduleConflict(message: string): never {
  throw new HttpError(409, 'schedule-conflict', message)
}

/**
 * Revalida la sesión contra el horario vigente, el calendario y las excepciones
 * con la hora del servidor. Una sesión cancelada, que ya no está programada o
 * que dejó de coincidir con el horario vigente se bloquea antes de escribir.
 *
 * Las sesiones manuales sin documento de horario (flujo legado) se conservan;
 * las preparadas automáticamente siempre exigen que su horario exista.
 */
async function assertScheduleOccurrence(
  transaction: FirebaseFirestore.Transaction,
  input: {
    session: ClassSession
    course: Course
    now: Date
    presentMinutes: number
    lateMinutes: number
  },
): Promise<void> {
  const { session, course, now, presentMinutes, lateMinutes } = input
  if (!isDateKey(session.dateKey)) {
    scheduleConflict('La sesión tiene una fecha inválida.')
  }
  const db = getAdminFirestore()
  const scheduleRef = db.collection(COLLECTIONS.schedules).doc(session.scheduleId)
  const versionsQuery = db
    .collection(COLLECTIONS.scheduleVersions)
    .where('scheduleId', '==', session.scheduleId)
    .limit(MAX_VERSIONS_PER_SCHEDULE + 1)
  const calendarQuery = db
    .collection(COLLECTIONS.academicCalendar)
    .where('dateKey', '==', session.dateKey)
    .limit(MAX_CALENDAR_ENTRIES + 1)
  const exceptionsQuery = db
    .collection(COLLECTIONS.scheduleExceptions)
    .where('scheduleId', '==', session.scheduleId)
    .limit(MAX_EXCEPTIONS_PER_SCHEDULE + 1)

  const [scheduleSnapshot, versionsSnapshot, calendarSnapshot, exceptionsSnapshot] =
    await Promise.all([
      transaction.get(scheduleRef),
      transaction.get(versionsQuery),
      transaction.get(calendarQuery),
      transaction.get(exceptionsQuery),
    ])

  if (!scheduleSnapshot.exists) {
    if (session.automaticallyPrepared) {
      throw new HttpError(
        409,
        'session-not-scheduled',
        'La clase ya no está programada en el horario vigente.',
      )
    }
    return
  }

  const schedule = mapSchedule(scheduleSnapshot.id, scheduleSnapshot.data())
  if (!schedule) scheduleConflict('El horario de la sesión tiene datos inválidos.')
  if (schedule.courseId !== session.courseId) {
    throw new HttpError(409, 'session-mismatch', 'La sesión ya no coincide con el horario del curso.')
  }
  if (
    versionsSnapshot.size > MAX_VERSIONS_PER_SCHEDULE ||
    calendarSnapshot.size > MAX_CALENDAR_ENTRIES ||
    exceptionsSnapshot.size > MAX_EXCEPTIONS_PER_SCHEDULE
  ) {
    scheduleConflict('Hay demasiados datos académicos para validar la sesión con seguridad.')
  }

  const versions: ScheduleVersionRecord[] = versionsSnapshot.docs.map((document) => {
    const version = mapScheduleVersion(document.id, document.data())
    if (
      !version ||
      version.scheduleId !== schedule.id ||
      version.courseId !== course.id ||
      version.teacherUid !== course.teacherUid
    ) {
      scheduleConflict('Hay una versión de horario persistida con datos inválidos.')
    }
    return version
  })
  if (!versions.some((version) => version.version === 1)) {
    const legacy = mapLegacyScheduleVersion(
      schedule.id,
      scheduleSnapshot.data(),
      course.teacherUid,
    )
    if (!legacy) scheduleConflict('El horario legado no puede convertirse en una versión válida.')
    versions.push(legacy)
  }

  const calendar: AcademicCalendarRecord[] = calendarSnapshot.docs.map((document) => {
    const entry = mapAcademicCalendarRecord(document.id, document.data())
    if (!entry) scheduleConflict('Hay una entrada de calendario persistida con datos inválidos.')
    return entry
  })
  const exceptions: ScheduleExceptionRecord[] = exceptionsSnapshot.docs.map((document) => {
    const exception = mapScheduleExceptionRecord(document.id, document.data())
    if (!exception || exception.scheduleId !== schedule.id) {
      scheduleConflict('Hay una excepción persistida con datos inválidos.')
    }
    return exception
  })

  const prepared = prepareOccurrenceInputs({ versions, calendar, exceptions })
  if (!prepared.ok) {
    scheduleConflict('Los datos de horario, calendario o excepciones contienen conflictos.')
  }

  const day = resolveOccurrencesForDate({
    dateKey: session.dateKey,
    versions: prepared.versions,
    calendar: prepared.calendar,
    exceptions: prepared.exceptions,
    settings: { presentMinutes, lateMinutes },
    now,
    courseIds: [course.id],
    teacherUid: session.teacherUid,
    scheduleIds: [schedule.id],
  })
  if (day.conflicts.some((item) => item.sessionKey === session.id)) {
    scheduleConflict('La sesión tiene un conflicto de programación vigente.')
  }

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
    throw new HttpError(409, 'session-mismatch', 'La sesión ya no coincide con el horario vigente.')
  }
  if (
    session.automaticallyPrepared &&
    (occurrence.startsAt.getTime() !== session.startsAt.getTime() ||
      occurrence.endsAt.getTime() !== session.closesAt.getTime())
  ) {
    throw new HttpError(
      409,
      'session-mismatch',
      'El horario vigente cambió; la sesión ya no coincide con la clase programada.',
    )
  }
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

  const { presentMinutes, lateMinutes, qrWindowSeconds } = await readAttendanceWindowSettings()
  const verification = verifyQrToken({
    secret: getQrTokenSecret(),
    token,
    now: serverNow,
    windowSeconds: qrWindowSeconds ?? QR_WINDOW_SECONDS,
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

    // Revalida contra el horario vigente, calendario y excepciones con la hora
    // del servidor: una clase cancelada o que ya no aplica no admite escaneos.
    await assertScheduleOccurrence(transaction, {
      session,
      course,
      now: serverNow,
      presentMinutes,
      lateMinutes,
    })

    const [userSnap, studentSnap] = await Promise.all([
      transaction.get(db.collection(COLLECTIONS.users).doc(actor.uid)),
      transaction.get(db.collection(COLLECTIONS.students).doc(actor.uid)),
    ])
    if (
      !userSnap.exists ||
      userSnap.get('status') !== 'activo' ||
      !studentSnap.exists ||
      studentSnap.get('status') !== 'activo'
    ) {
      throw new HttpError(
        403,
        'account-suspended',
        'Tu cuenta o perfil de estudiante está suspendido o inactivo.',
      )
    }

    const enrollmentSnap = await transaction.get(
      db
        .collection(COLLECTIONS.enrollments)
        .doc(enrollmentDocId(session.courseId, actor.uid)),
    )
    if (!enrollmentSnap.exists) {
      throw new HttpError(403, 'not-enrolled', 'No estás matriculado en este curso.')
    }
    const enrollment = mapEnrollment(enrollmentSnap.id, enrollmentSnap.data())
    if (
      !enrollment ||
      enrollment.courseId !== session.courseId ||
      enrollment.studentId !== actor.uid
    ) {
      throw new HttpError(409, 'conflict', 'La matrícula del curso tiene datos inválidos.')
    }
    if (
      enrollment.status !== 'activo' ||
      !isEnrollmentActiveAt(enrollment, serverNow)
    ) {
      throw new HttpError(
        403,
        'not-enrolled',
        'No estás matriculado en este curso o tu matrícula ya no está vigente.',
      )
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

    if (
      !Number.isFinite(session.closesAt.getTime()) ||
      serverNow.getTime() < session.startsAt.getTime()
    ) {
      throw new HttpError(409, 'not-started', 'La clase aún no inicia.')
    }
    if (serverNow.getTime() >= session.closesAt.getTime()) {
      throw new HttpError(409, 'window-closed', 'El bloque de clase ya cerró.')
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
