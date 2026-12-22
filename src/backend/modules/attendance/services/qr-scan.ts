import 'server-only'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import {
  fromSqlCourse,
  fromSqlEnrollment,
  readCourseWithLocation,
  readEnrollmentRecord,
} from '@/backend/lib/academic-store'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { readAccountRecord, readStudentProfile } from '@/backend/lib/identity-store'
import { fromSqlAttendance, fromSqlClassSession } from '@/backend/lib/session-store'
import { runSerializableTransaction } from '@/backend/lib/sql-transaction'
import {
  readAcademicCalendarByDate,
  readSchedule,
  readScheduleExceptionsByScheduleId,
  readScheduleVersionsByScheduleId,
} from '@/backend/lib/schedule-store'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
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
} from '@/backend/modules/academic/services/mappers'
import { prepareOccurrenceInputs } from '@/backend/modules/academic/services/occurrence-input'
import { isEnrollmentActiveAt } from '@/shared/attendance/enrollment'
import { isDateKey, resolveOccurrencesForDate } from '@/shared/attendance/occurrences'
import { evaluateQrScanTiming } from '@/shared/attendance/scan-window'
import type { ClassSession, Course } from '@/shared/models/academic'
import { COLLECTIONS } from '@/shared/models/collections'
import { attendanceDocId, enrollmentDocId } from '@/shared/models/ids'
import type {
  AcademicCalendarRecord,
  ScheduleExceptionRecord,
  ScheduleVersionRecord,
} from '@/shared/models/scheduling'
import type { AppRole } from '@/shared/types/roles'
import { QR_TOKEN_VERSION, QR_WINDOW_SECONDS, verifyQrToken } from '@/backend/qr/token'
import type { QrLocationInput, QrScanResponse } from '@/shared/contracts/attendance'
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
  throw new HttpError(400, 'invalid-token', 'El cÃ³digo no es vÃ¡lido o ya venciÃ³.')
}

function scheduleConflict(message: string): never {
  throw new HttpError(409, 'schedule-conflict', message)
}

/**
 * Revalida la sesiÃ³n contra el horario vigente, el calendario y las excepciones
 * con la hora del servidor. Una sesiÃ³n cancelada, que ya no estÃ¡ programada o
 * que dejÃ³ de coincidir con el horario vigente se bloquea antes de escribir.
 *
 * Las sesiones manuales sin documento de horario (flujo legado) se conservan;
 * las preparadas automÃ¡ticamente siempre exigen que su horario exista.
 */
async function assertScheduleOccurrence(
  transaction: FirebaseFirestore.Transaction | null,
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
    scheduleConflict('La sesiÃ³n tiene una fecha invÃ¡lida.')
  }
  const useSql = isPostgresBackendEnabled()
  let schedule: ReturnType<typeof mapSchedule>
  let versions: ScheduleVersionRecord[]
  let calendar: AcademicCalendarRecord[]
  let exceptions: ScheduleExceptionRecord[]

  if (useSql) {
    schedule = await readSchedule(session.scheduleId)
    if (!schedule) {
      if (session.automaticallyPrepared) {
        throw new HttpError(
          409,
          'session-not-scheduled',
          'La clase ya no estÃ¡ programada en el horario vigente.',
        )
      }
      return
    }
    if (schedule.courseId !== session.courseId) {
      throw new HttpError(
        409,
        'session-mismatch',
        'La sesiÃ³n ya no coincide con el horario del curso.',
      )
    }
    const [versionRecords, calendarRecords, exceptionRecords] = await Promise.all([
      readScheduleVersionsByScheduleId(schedule.id, MAX_VERSIONS_PER_SCHEDULE + 1),
      readAcademicCalendarByDate(session.dateKey, MAX_CALENDAR_ENTRIES + 1),
      readScheduleExceptionsByScheduleId(schedule.id, MAX_EXCEPTIONS_PER_SCHEDULE + 1),
    ])
    if (
      versionRecords.length > MAX_VERSIONS_PER_SCHEDULE ||
      calendarRecords.length > MAX_CALENDAR_ENTRIES ||
      exceptionRecords.length > MAX_EXCEPTIONS_PER_SCHEDULE
    ) {
      scheduleConflict('Hay demasiados datos acadÃ©micos para validar la sesiÃ³n con seguridad.')
    }
    for (const version of versionRecords) {
      if (
        version.scheduleId !== schedule!.id ||
        version.courseId !== course.id ||
        version.teacherUid !== course.teacherUid
      ) {
        scheduleConflict('Hay una versiÃ³n de horario persistida con datos invÃ¡lidos.')
      }
    }
    versions = [...versionRecords]
    if (!versions.some((version) => version.version === 1)) {
      const legacy = mapLegacyScheduleVersion(schedule.id, schedule, course.teacherUid)
      if (!legacy)
        scheduleConflict('El horario legado no puede convertirse en una versiÃ³n vÃ¡lida.')
      versions.push(legacy)
    }
    calendar = calendarRecords
    exceptions = exceptionRecords
    if (exceptions.some((exception) => exception.scheduleId !== schedule!.id)) {
      scheduleConflict('Hay una excepciÃ³n persistida con datos invÃ¡lidos.')
    }
  } else {
    const firestoreTransaction = transaction
    if (!firestoreTransaction) {
      throw new HttpError(500, 'internal', 'La validación del horario requiere una transacción.')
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
        firestoreTransaction.get(scheduleRef),
        firestoreTransaction.get(versionsQuery),
        firestoreTransaction.get(calendarQuery),
        firestoreTransaction.get(exceptionsQuery),
      ])

    if (!scheduleSnapshot.exists) {
      if (session.automaticallyPrepared) {
        throw new HttpError(
          409,
          'session-not-scheduled',
          'La clase ya no estÃ¡ programada en el horario vigente.',
        )
      }
      return
    }

    schedule = mapSchedule(scheduleSnapshot.id, scheduleSnapshot.data())
    if (!schedule) scheduleConflict('El horario de la sesiÃ³n tiene datos invÃ¡lidos.')
    if (schedule.courseId !== session.courseId) {
      throw new HttpError(
        409,
        'session-mismatch',
        'La sesiÃ³n ya no coincide con el horario del curso.',
      )
    }
    if (
      versionsSnapshot.size > MAX_VERSIONS_PER_SCHEDULE ||
      calendarSnapshot.size > MAX_CALENDAR_ENTRIES ||
      exceptionsSnapshot.size > MAX_EXCEPTIONS_PER_SCHEDULE
    ) {
      scheduleConflict('Hay demasiados datos acadÃ©micos para validar la sesiÃ³n con seguridad.')
    }

    versions = versionsSnapshot.docs.map((document) => {
      const version = mapScheduleVersion(document.id, document.data())
      if (
        !version ||
        version.scheduleId !== schedule!.id ||
        version.courseId !== course.id ||
        version.teacherUid !== course.teacherUid
      ) {
        scheduleConflict('Hay una versiÃ³n de horario persistida con datos invÃ¡lidos.')
      }
      return version
    })
    if (!versions.some((version) => version.version === 1)) {
      const legacy = mapLegacyScheduleVersion(
        schedule.id,
        scheduleSnapshot.data(),
        course.teacherUid,
      )
      if (!legacy)
        scheduleConflict('El horario legado no puede convertirse en una versiÃ³n vÃ¡lida.')
      versions.push(legacy)
    }

    calendar = calendarSnapshot.docs.map((document) => {
      const entry = mapAcademicCalendarRecord(document.id, document.data())
      if (!entry) scheduleConflict('Hay una entrada de calendario persistida con datos invÃ¡lidos.')
      return entry
    })
    exceptions = exceptionsSnapshot.docs.map((document) => {
      const exception = mapScheduleExceptionRecord(document.id, document.data())
      if (!exception || exception.scheduleId !== schedule!.id) {
        scheduleConflict('Hay una excepciÃ³n persistida con datos invÃ¡lidos.')
      }
      return exception
    })
  }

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
    scheduleConflict('La sesiÃ³n tiene un conflicto de programaciÃ³n vigente.')
  }

  const occurrence = day.occurrences.find((item) => item.sessionKey === session.id)
  if (!occurrence || occurrence.status === 'cancelada') {
    const reason = occurrence?.cancellationReason?.trim()
    throw new HttpError(
      409,
      'session-cancelled',
      reason
        ? `La clase fue cancelada: ${reason}.`
        : 'La clase fue cancelada o ya no estÃ¡ programada.',
    )
  }
  if (occurrence.courseId !== session.courseId || occurrence.teacherUid !== session.teacherUid) {
    throw new HttpError(
      409,
      'session-mismatch',
      'La sesiÃ³n ya no coincide con el horario vigente.',
    )
  }
  if (
    session.automaticallyPrepared &&
    (occurrence.startsAt.getTime() !== session.startsAt.getTime() ||
      occurrence.endsAt.getTime() !== session.closesAt.getTime())
  ) {
    throw new HttpError(
      409,
      'session-mismatch',
      'El horario vigente cambiÃ³; la sesiÃ³n ya no coincide con la clase programada.',
    )
  }
}

/**
 * Consume un intento por UID. La ventana se reinicia cada 60 s y el contador se
 * guarda en un documento por estudiante, sin datos personales adicionales.
 */
async function consumeRateLimit(uid: string, now: Date): Promise<void> {
  if (isPostgresBackendEnabled()) return consumeQrRateLimitSql(uid, now)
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
      const startedMs = started instanceof Timestamp ? started.toMillis() : Number.NaN
      const elapsed = nowMs - startedMs
      if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < RATE_WINDOW_MS) {
        windowStartedMs = startedMs
        count = typeof data.count === 'number' ? data.count : 0
      }
    }

    const next = count + 1
    if (next > RATE_MAX_ATTEMPTS) {
      const retryAfter = Math.max(1, Math.ceil((windowStartedMs + RATE_WINDOW_MS - nowMs) / 1000))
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
      throw new HttpError(500, 'internal', 'No se pudo validar el cÃ³digo QR.')
    }
    if (verification.reason === 'expired') {
      throw new HttpError(410, 'token-expired', 'El cÃ³digo no es vÃ¡lido o ya venciÃ³.')
    }
    invalidToken()
  }
  const sessionId = verification.sessionId
  const slot = verification.slot

  if (isPostgresBackendEnabled()) {
    return scanQrAttendanceSql(actor, {
      sessionId,
      slot,
      serverNow,
      presentMinutes,
      lateMinutes,
      locationInput,
    })
  }

  const db = getAdminFirestore()
  const useSqlIdentity = isPostgresBackendEnabled()
  const [postgresAccount, postgresStudent] = useSqlIdentity
    ? await Promise.all([readAccountRecord(actor.uid), readStudentProfile(actor.uid)])
    : [null, null]

  return db.runTransaction(async (transaction) => {
    const sessionSnap = await transaction.get(db.collection(COLLECTIONS.sessions).doc(sessionId))
    if (!sessionSnap.exists) {
      throw new HttpError(404, 'not-found', 'La sesiÃ³n no existe.')
    }
    const session = mapClassSession(sessionSnap.id, sessionSnap.data())
    if (!session) {
      throw new HttpError(404, 'not-found', 'La sesiÃ³n no es vÃ¡lida.')
    }

    let course: Course | null
    let rawCourse: Record<string, unknown> = {}
    if (useSqlIdentity) {
      const stored = await readCourseWithLocation(session.courseId)
      course = stored?.course ?? null
      rawCourse = stored?.raw ?? {}
    } else {
      const courseSnap = await transaction.get(
        db.collection(COLLECTIONS.courses).doc(session.courseId),
      )
      course = courseSnap.exists ? mapCourse(courseSnap.id, courseSnap.data()) : null
      rawCourse = courseSnap.data() ?? {}
    }
    if (!course) {
      throw new HttpError(404, 'not-found', 'El curso de la sesiÃ³n no existe.')
    }
    if (session.teacherUid !== course.teacherUid) {
      throw new HttpError(409, 'conflict', 'La sesiÃ³n no coincide con el curso.')
    }
    if (session.status !== 'activa') {
      throw new HttpError(409, 'session-closed', 'La sesiÃ³n ya estÃ¡ cerrada.')
    }
    if (course.status !== 'activo') {
      throw new HttpError(409, 'course-closed', 'El curso estÃ¡ cerrado.')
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
      useSqlIdentity
        ? Promise.resolve(null)
        : transaction.get(db.collection(COLLECTIONS.users).doc(actor.uid)),
      useSqlIdentity
        ? Promise.resolve(null)
        : transaction.get(db.collection(COLLECTIONS.students).doc(actor.uid)),
    ])
    const userActive = useSqlIdentity
      ? postgresAccount?.status === 'activo'
      : Boolean(userSnap?.exists && userSnap.get('status') === 'activo')
    const studentActive = useSqlIdentity
      ? postgresStudent?.status === 'activo'
      : Boolean(studentSnap?.exists && studentSnap.get('status') === 'activo')
    if (!userActive || !studentActive) {
      throw new HttpError(
        403,
        'account-suspended',
        'Tu cuenta o perfil de estudiante estÃ¡ suspendido o inactivo.',
      )
    }

    let enrollmentExists: boolean
    let enrollment: ReturnType<typeof mapEnrollment>
    if (useSqlIdentity) {
      const record = await readEnrollmentRecord(session.courseId, actor.uid)
      enrollmentExists = record.exists
      enrollment = record.enrollment
    } else {
      const enrollmentSnap = await transaction.get(
        db.collection(COLLECTIONS.enrollments).doc(enrollmentDocId(session.courseId, actor.uid)),
      )
      enrollmentExists = enrollmentSnap.exists
      enrollment = enrollmentSnap.exists
        ? mapEnrollment(enrollmentSnap.id, enrollmentSnap.data())
        : null
    }
    if (!enrollmentExists) {
      throw new HttpError(403, 'not-enrolled', 'No estÃ¡s matriculado en este curso.')
    }
    if (
      !enrollment ||
      enrollment.courseId !== session.courseId ||
      enrollment.studentId !== actor.uid
    ) {
      throw new HttpError(409, 'conflict', 'La matrÃ­cula del curso tiene datos invÃ¡lidos.')
    }
    if (enrollment.status !== 'activo' || !isEnrollmentActiveAt(enrollment, serverNow)) {
      throw new HttpError(
        403,
        'not-enrolled',
        'No estÃ¡s matriculado en este curso o tu matrÃ­cula ya no estÃ¡ vigente.',
      )
    }

    const attendanceId = attendanceDocId(session.id, actor.uid)
    const attendanceRef = db.collection(COLLECTIONS.attendance).doc(attendanceId)
    const attendanceSnap = await transaction.get(attendanceRef)

    const rawSession = sessionSnap.data() ?? {}
    const locationConfig =
      readQrLocationConfig(rawSession.location) ?? readQrLocationConfig(rawCourse.location)
    const location = classifyQrLocation(locationConfig, locationInput)

    if (attendanceSnap.exists) {
      const existing = mapAttendance(attendanceSnap.id, attendanceSnap.data())
      if (!existing) {
        throw new HttpError(409, 'conflict', 'La asistencia existente no es vÃ¡lida.')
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

    const timing = evaluateQrScanTiming({
      startsAt: session.startsAt,
      closesAt: session.closesAt,
      now: serverNow,
      presentMinutes,
      lateMinutes,
    })
    if (!timing.ok) {
      if (timing.reason === 'not-started') {
        throw new HttpError(409, 'not-started', 'La clase aÃºn no inicia.')
      }
      throw new HttpError(
        409,
        'window-closed',
        timing.reason === 'block-closed'
          ? 'El bloque de clase ya cerrÃ³.'
          : 'La ventana de registro ya cerrÃ³.',
      )
    }
    const classification = timing.classification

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

async function consumeQrRateLimitSql(uid: string, now: Date): Promise<void> {
  const nowMs = now.getTime()
  await runSerializableTransaction(async (transaction) => {
    const row = await transaction.qrRateLimit.findUnique({ where: { uid } })
    let windowStartedMs = nowMs
    let count = 0
    if (row) {
      const startedMs = row.windowStartedAt.getTime()
      const elapsed = nowMs - startedMs
      if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < RATE_WINDOW_MS) {
        windowStartedMs = startedMs
        count = row.count
      }
    }

    const next = count + 1
    if (next > RATE_MAX_ATTEMPTS) {
      const retryAfter = Math.max(1, Math.ceil((windowStartedMs + RATE_WINDOW_MS - nowMs) / 1000))
      throw new HttpError(
        429,
        'rate-limited',
        `Demasiados intentos. Espera ${retryAfter} segundos antes de volver a escanear.`,
      )
    }

    const windowStartedAt = new Date(windowStartedMs)
    await transaction.qrRateLimit.upsert({
      where: { uid },
      create: { uid, windowStartedAt, count: next },
      update: { windowStartedAt, count: next },
    })
  })
}

async function scanQrAttendanceSql(
  actor: ServerActor,
  input: {
    sessionId: string
    slot: number
    serverNow: Date
    presentMinutes: number
    lateMinutes: number
    locationInput: QrLocationInput | null
  },
): Promise<QrScanResponse> {
  const { sessionId, slot, serverNow, presentMinutes, lateMinutes, locationInput } = input
  const [postgresAccount, postgresStudent] = await Promise.all([
    readAccountRecord(actor.uid),
    readStudentProfile(actor.uid),
  ])

  return runSerializableTransaction(async (transaction) => {
    const sessionRow = await transaction.classSession.findUnique({ where: { id: sessionId } })
    if (!sessionRow) {
      throw new HttpError(404, 'not-found', 'La sesión no existe.')
    }
    const session = fromSqlClassSession(sessionRow)
    if (!session) {
      throw new HttpError(404, 'not-found', 'La sesión no es válida.')
    }

    const courseRow = await transaction.course.findUnique({ where: { id: session.courseId } })
    if (!courseRow) {
      throw new HttpError(404, 'not-found', 'El curso de la sesión no existe.')
    }
    const course = fromSqlCourse(courseRow)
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

    await assertScheduleOccurrence(null, {
      session,
      course,
      now: serverNow,
      presentMinutes,
      lateMinutes,
    })

    const userActive = postgresAccount?.status === 'activo'
    const studentActive = postgresStudent?.status === 'activo'
    if (!userActive || !studentActive) {
      throw new HttpError(
        403,
        'account-suspended',
        'Tu cuenta o perfil de estudiante está suspendido o inactivo.',
      )
    }

    const enrollmentRow = await transaction.enrollment.findUnique({
      where: { id: enrollmentDocId(session.courseId, actor.uid) },
      include: { activePeriods: { orderBy: { id: 'asc' } } },
    })
    if (!enrollmentRow) {
      throw new HttpError(403, 'not-enrolled', 'No estás matriculado en este curso.')
    }
    const enrollment = fromSqlEnrollment(enrollmentRow)
    if (
      !enrollment ||
      enrollment.courseId !== session.courseId ||
      enrollment.studentId !== actor.uid
    ) {
      throw new HttpError(409, 'conflict', 'La matrícula del curso tiene datos inválidos.')
    }
    if (enrollment.status !== 'activo' || !isEnrollmentActiveAt(enrollment, serverNow)) {
      throw new HttpError(
        403,
        'not-enrolled',
        'No estás matriculado en este curso o tu matrícula ya no está vigente.',
      )
    }

    const attendanceId = attendanceDocId(session.id, actor.uid)
    const existingRow = await transaction.attendance.findUnique({
      where: { id: attendanceId },
    })
    const locationConfig =
      readQrLocationConfig(sessionRow.location) ?? readQrLocationConfig(courseRow.location)
    const location = classifyQrLocation(locationConfig, locationInput)

    if (existingRow) {
      const existing = fromSqlAttendance(existingRow)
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

    const timing = evaluateQrScanTiming({
      startsAt: session.startsAt,
      closesAt: session.closesAt,
      now: serverNow,
      presentMinutes,
      lateMinutes,
    })
    if (!timing.ok) {
      if (timing.reason === 'not-started') {
        throw new HttpError(409, 'not-started', 'La clase aún no inicia.')
      }
      throw new HttpError(
        409,
        'window-closed',
        timing.reason === 'block-closed'
          ? 'El bloque de clase ya cerró.'
          : 'La ventana de registro ya cerró.',
      )
    }
    const classification = timing.classification

    assertQrLocationAllowed(locationConfig, location.status)

    await transaction.attendance.create({
      data: {
        id: attendanceId,
        sessionId: session.id,
        courseId: session.courseId,
        studentId: actor.uid,
        teacherUid: course.teacherUid,
        status: classification,
        origin: 'qr',
        markedAt: serverNow,
        validatedBy: course.teacherUid,
        createdAt: serverNow,
        qrVersion: QR_TOKEN_VERSION,
        tokenSlot: slot,
        locationStatus: location.status,
        locationAccuracyMeters: location.accuracyMeters,
      },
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
