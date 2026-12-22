import 'server-only'
import { FieldValue } from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { getPrisma } from '@/backend/lib/db'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { fromSqlCourse, readCourse } from '@/backend/lib/academic-store'
import {
  fromSqlAcademicCalendar,
  fromSqlSchedule,
  fromSqlScheduleException,
  fromSqlScheduleVersion,
  readAcademicCalendarByDate,
  readSchedule,
  readScheduleExceptionsByScheduleId,
  readScheduleVersionsByScheduleId,
} from '@/backend/lib/schedule-store'
import {
  fromSqlAttendanceSettings,
  fromSqlClassSession,
  readAutomaticallyPreparedSessionsByDate,
} from '@/backend/lib/session-store'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import {
  mapAcademicCalendarRecord,
  mapAttendanceSettings,
  mapClassSession,
  mapCourse,
  mapLegacyScheduleVersion,
  mapSchedule,
  mapScheduleExceptionRecord,
  mapScheduleVersion,
} from '@/backend/modules/academic/services/mappers'
import { prepareOccurrenceInputs } from '@/backend/modules/academic/services/occurrence-input'
import { readOccurrencesForDate } from '@/backend/modules/academic/services/occurrence-queries'
import {
  deriveOccurrenceStatus,
  resolveOccurrencesForDate,
  type DayOccurrences,
  type Occurrence,
} from '@/shared/attendance/occurrences'
import { attendanceWindow, limaDateParts } from '@/shared/attendance/rules'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import {
  ATTENDANCE_SETTINGS_DOC,
  COLLECTIONS,
  SETTINGS_COLLECTION,
} from '@/shared/models/collections'
import type { ClassSession, SessionStatus } from '@/shared/models/academic'
import type {
  AcademicCalendarRecord,
  ScheduleExceptionRecord,
  ScheduleVersionRecord,
} from '@/shared/models/scheduling'
import { assertIdPart, scheduleVersionDocId, sessionDocId } from '@/shared/models/ids'

const TEACHER = ['docente'] as const
const QR_STAFF = ['administrador', 'docente', 'monitor'] as const
const MAX_VERSIONS_PER_SCHEDULE = 200
const MAX_EXCEPTIONS_PER_SCHEDULE = 500
const MAX_CALENDAR_ENTRIES = 500
const MAX_PREPARATIONS_PER_REQUEST = 100
const MAX_PREPARATIONS_PER_TICK = 500
const MAX_ADVANCE_SESSIONS = 300

/**
 * Identidad sintética del tick programado. Solo se usa en el servidor para
 * resolver todas las ocurrencias del día sin depender de un docente concreto;
 * el rol permite leer todos los cursos y esquivar el filtro por titular.
 */
const SYSTEM_TICK_ACTOR: ServerActor = {
  uid: 'system-attendance-tick',
  email: null,
  emailVerified: true,
  role: 'administrador',
  token: {} as ServerActor['token'],
}

export type SessionPreparationSummary = {
  dateKey: string
  created: number
  existing: number
  skipped: number
}

type PreparationOutcome = 'created' | 'existing' | 'skipped'

function conflict(message: string): never {
  throw new HttpError(409, 'scheduling-data-conflict', message)
}

function forbidden(message: string): never {
  throw new HttpError(403, 'forbidden', message)
}

function sessionDateIsValid(session: ClassSession): boolean {
  return (
    Number.isFinite(session.startsAt.getTime()) &&
    Number.isFinite(session.closesAt.getTime()) &&
    Number.isFinite(session.createdAt.getTime()) &&
    Number.isFinite(session.updatedAt.getTime()) &&
    (session.closedAt === null || Number.isFinite(session.closedAt.getTime()))
  )
}

function getSettings(data: unknown, exists: boolean) {
  const persisted = exists ? mapAttendanceSettings(data) : null
  if (exists && !persisted) {
    conflict('La configuración de asistencia persistida tiene datos inválidos.')
  }
  if (persisted && persisted.timezone !== ATTENDANCE_DEFAULTS.timezone) {
    conflict('La configuración de asistencia debe usar America/Lima.')
  }
  return persisted ?? ATTENDANCE_DEFAULTS
}

function statusRank(status: SessionStatus): number {
  return status === 'programada' ? 0 : status === 'activa' ? 1 : 2
}

function sameResolvedOccurrence(current: Occurrence, expected: Occurrence): boolean {
  return (
    current.sessionKey === expected.sessionKey &&
    current.scheduleId === expected.scheduleId &&
    current.scheduleVersion === expected.scheduleVersion &&
    current.courseId === expected.courseId &&
    current.teacherUid === expected.teacherUid &&
    current.dateKey === expected.dateKey &&
    current.startsAt.getTime() === expected.startsAt.getTime() &&
    current.endsAt.getTime() === expected.endsAt.getTime() &&
    current.source === expected.source &&
    current.movedFromDateKey === expected.movedFromDateKey
  )
}

async function prepareOneOccurrence(expected: Occurrence, now: Date): Promise<PreparationOutcome> {
  const db = getAdminFirestore()
  const useSql = isPostgresBackendEnabled()
  const id = sessionDocId(expected.scheduleId, expected.dateKey)
  if (id !== expected.sessionKey) {
    conflict('La ocurrencia no coincide con el identificador histórico de sesión.')
  }

  const sessionRef = db.collection(COLLECTIONS.sessions).doc(id)
  const scheduleRef = db.collection(COLLECTIONS.schedules).doc(expected.scheduleId)
  const courseRef = db.collection(COLLECTIONS.courses).doc(expected.courseId)
  const versionsQuery = db
    .collection(COLLECTIONS.scheduleVersions)
    .where('scheduleId', '==', expected.scheduleId)
    .limit(MAX_VERSIONS_PER_SCHEDULE + 1)
  const calendarQuery = db
    .collection(COLLECTIONS.academicCalendar)
    .where('dateKey', '==', expected.dateKey)
    .limit(MAX_CALENDAR_ENTRIES + 1)
  const exceptionsQuery = db
    .collection(COLLECTIONS.scheduleExceptions)
    .where('scheduleId', '==', expected.scheduleId)
    .limit(MAX_EXCEPTIONS_PER_SCHEDULE + 1)
  const settingsRef = db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_SETTINGS_DOC)
  const attendanceQuery = db
    .collection(COLLECTIONS.attendance)
    .where('sessionId', '==', id)
    .limit(1)

  return db.runTransaction(async (transaction) => {
    const existingSnapshot = await transaction.get(sessionRef)
    if (existingSnapshot.exists) {
      const existing = mapClassSession(existingSnapshot.id, existingSnapshot.data())
      if (!existing || !sessionDateIsValid(existing)) {
        conflict('La sesión persistida tiene datos inválidos.')
      }
      if (
        existing.id !== id ||
        existing.scheduleId !== expected.scheduleId ||
        existing.courseId !== expected.courseId ||
        existing.dateKey !== expected.dateKey ||
        existing.teacherUid !== expected.teacherUid
      ) {
        conflict('La sesión existente no coincide con el curso asignado.')
      }
      if (!existing.automaticallyPrepared || existing.status === 'cerrada') {
        return 'existing'
      }

      const settingsSnapshot = await transaction.get(settingsRef)
      const settings = getSettings(settingsSnapshot.data(), settingsSnapshot.exists)
      const { registrationClosesAt } = attendanceWindow(
        existing.startsAt,
        settings.presentMinutes,
        settings.lateMinutes,
      )
      const nextStatus = deriveOccurrenceStatus(existing.startsAt, registrationClosesAt, now)
      if (statusRank(nextStatus) <= statusRank(existing.status)) {
        return 'existing'
      }

      transaction.update(sessionRef, {
        status: nextStatus,
        closedAt: nextStatus === 'cerrada' ? registrationClosesAt : null,
        updatedAt: FieldValue.serverTimestamp(),
      })
      return 'existing'
    }

    const [
      scheduleSnapshot,
      storedCourseSnapshot,
      versionsSnapshot,
      calendarSnapshot,
      exceptionsSnapshot,
      settingsSnapshot,
      attendanceSnapshot,
    ] = await Promise.all([
      useSql ? Promise.resolve(null) : transaction.get(scheduleRef),
      useSql ? Promise.resolve(null) : transaction.get(courseRef),
      useSql ? Promise.resolve(null) : transaction.get(versionsQuery),
      useSql ? Promise.resolve(null) : transaction.get(calendarQuery),
      useSql ? Promise.resolve(null) : transaction.get(exceptionsQuery),
      transaction.get(settingsRef),
      transaction.get(attendanceQuery),
    ])

    if (!useSql && (!scheduleSnapshot?.exists || !storedCourseSnapshot?.exists)) {
      return 'skipped'
    }
    const schedule = useSql
      ? await readSchedule(expected.scheduleId)
      : scheduleSnapshot?.exists
        ? mapSchedule(scheduleSnapshot.id, scheduleSnapshot.data())
        : null
    const course = useSql
      ? await readCourse(expected.courseId)
      : storedCourseSnapshot?.exists
        ? mapCourse(storedCourseSnapshot.id, storedCourseSnapshot.data())
        : null
    if (useSql && (!schedule || !course)) return 'skipped'
    if (!schedule || !course) {
      conflict('El curso o el horario persistido tiene datos inválidos.')
    }
    if (
      schedule.id !== expected.scheduleId ||
      schedule.courseId !== course.id ||
      course.id !== expected.courseId
    ) {
      conflict('El horario ya no coincide con la ocurrencia resuelta.')
    }
    if (course.teacherUid !== expected.teacherUid) {
      forbidden('El curso ya no está asignado al docente de la ocurrencia.')
    }
    if (course.status !== 'activo' || schedule.status !== 'activo') {
      return 'skipped'
    }
    if (
      !useSql &&
      (versionsSnapshot!.size > MAX_VERSIONS_PER_SCHEDULE ||
        calendarSnapshot!.size > MAX_CALENDAR_ENTRIES ||
        exceptionsSnapshot!.size > MAX_EXCEPTIONS_PER_SCHEDULE)
    ) {
      conflict('Hay demasiados datos académicos para validar la sesión con seguridad.')
    }
    if (!attendanceSnapshot.empty) {
      conflict('Hay asistencias asociadas a una sesión que todavía no existe.')
    }

    let versions: ScheduleVersionRecord[]
    let calendar: AcademicCalendarRecord[]
    let exceptions: ScheduleExceptionRecord[]
    if (useSql) {
      const [versionRecords, calendarRecords, exceptionRecords] = await Promise.all([
        readScheduleVersionsByScheduleId(schedule.id, MAX_VERSIONS_PER_SCHEDULE + 1),
        readAcademicCalendarByDate(expected.dateKey, MAX_CALENDAR_ENTRIES + 1),
        readScheduleExceptionsByScheduleId(schedule.id, MAX_EXCEPTIONS_PER_SCHEDULE + 1),
      ])
      if (
        versionRecords.length > MAX_VERSIONS_PER_SCHEDULE ||
        calendarRecords.length > MAX_CALENDAR_ENTRIES ||
        exceptionRecords.length > MAX_EXCEPTIONS_PER_SCHEDULE
      ) {
        conflict('Hay demasiados datos académicos para validar la sesión con seguridad.')
      }
      for (const version of versionRecords) {
        if (
          version.scheduleId !== schedule.id ||
          version.courseId !== course.id ||
          version.teacherUid !== course.teacherUid
        ) {
          conflict('Hay una versión de horario persistida con datos inválidos.')
        }
      }
      versions = [...versionRecords]
      if (!versions.some((version) => version.version === 1)) {
        const legacy = mapLegacyScheduleVersion(schedule.id, schedule, course.teacherUid)
        if (!legacy) conflict('El horario legado no puede convertirse en una versión válida.')
        versions.push(legacy)
      }
      calendar = calendarRecords
      exceptions = exceptionRecords
      if (exceptions.some((exception) => exception.scheduleId !== schedule.id)) {
        conflict('Hay una excepción persistida con datos inválidos.')
      }
    } else {
      versions = versionsSnapshot!.docs.map((document) => {
        const version = mapScheduleVersion(document.id, document.data())
        if (
          !version ||
          version.scheduleId !== schedule.id ||
          version.courseId !== course.id ||
          version.teacherUid !== course.teacherUid
        ) {
          conflict('Hay una versión de horario persistida con datos inválidos.')
        }
        return version
      })
      if (!versions.some((version) => version.version === 1)) {
        const legacy = mapLegacyScheduleVersion(
          schedule.id,
          scheduleSnapshot!.data(),
          course.teacherUid,
        )
        if (!legacy) conflict('El horario legado no puede convertirse en una versión válida.')
        versions.push(legacy)
      }

      calendar = calendarSnapshot!.docs.map((document) => {
        const entry = mapAcademicCalendarRecord(document.id, document.data())
        if (!entry) conflict('Hay una entrada de calendario persistida con datos inválidos.')
        return entry
      })
      exceptions = exceptionsSnapshot!.docs.map((document) => {
        const exception = mapScheduleExceptionRecord(document.id, document.data())
        if (!exception || exception.scheduleId !== schedule.id) {
          conflict('Hay una excepción persistida con datos inválidos.')
        }
        return exception
      })
    }
    const prepared = prepareOccurrenceInputs({ versions, calendar, exceptions })
    if (!prepared.ok) {
      conflict('Los datos de horario, calendario o excepciones contienen conflictos.')
    }

    const settings = getSettings(settingsSnapshot.data(), settingsSnapshot.exists)
    const currentDay = resolveOccurrencesForDate({
      dateKey: expected.dateKey,
      versions: prepared.versions,
      calendar: prepared.calendar,
      exceptions: prepared.exceptions,
      settings: {
        presentMinutes: settings.presentMinutes,
        lateMinutes: settings.lateMinutes,
      },
      now,
      courseIds: [course.id],
      teacherUid: expected.teacherUid,
      scheduleIds: [schedule.id],
    })
    if (currentDay.conflicts.some((item) => item.sessionKey === expected.sessionKey)) {
      return 'skipped'
    }
    const current = currentDay.occurrences.find(
      (occurrence) => occurrence.sessionKey === expected.sessionKey,
    )
    if (!current || current.status === 'cancelada' || !sameResolvedOccurrence(current, expected)) {
      return 'skipped'
    }

    transaction.create(sessionRef, {
      courseId: current.courseId,
      scheduleId: current.scheduleId,
      teacherUid: current.teacherUid,
      dateKey: current.dateKey,
      startsAt: current.startsAt,
      closesAt: current.endsAt,
      status: current.status,
      openedBy: null,
      closedAt: current.status === 'cerrada' ? current.registrationClosesAt : null,
      automaticallyPrepared: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    return 'created'
  })
}

async function prepareResolvedDay(
  day: DayOccurrences,
  now: Date,
  maxOccurrences: number,
): Promise<SessionPreparationSummary> {
  if (day.occurrences.length > maxOccurrences) {
    conflict('Hay demasiadas ocurrencias para preparar en una sola solicitud.')
  }

  const conflictedSessionKeys = new Set(day.conflicts.map((item) => item.sessionKey))
  const leadTimeMs = ATTENDANCE_DEFAULTS.preparationLeadMinutes * 60_000
  const useSql = isPostgresBackendEnabled()
  let created = 0
  let existing = 0
  let skipped = 0

  for (const occurrence of day.occurrences) {
    if (
      occurrence.status === 'cancelada' ||
      conflictedSessionKeys.has(occurrence.sessionKey) ||
      occurrence.startsAt.getTime() > now.getTime() + leadTimeMs
    ) {
      skipped += 1
      continue
    }

    const outcome = useSql
      ? await prepareOneOccurrenceSql(occurrence, now)
      : await prepareOneOccurrence(occurrence, now)
    if (outcome === 'created') created += 1
    else if (outcome === 'existing') existing += 1
    else skipped += 1
  }

  return { dateKey: day.dateKey, created, existing, skipped }
}

export async function prepareTeacherSessions(
  actor: ServerActor,
  now: Date = new Date(),
): Promise<SessionPreparationSummary> {
  requireRoles(actor, TEACHER)
  if (Number.isNaN(now.getTime())) {
    throw new HttpError(400, 'invalid-argument', 'La hora de preparación no es válida.')
  }

  const dateKey = limaDateParts(now).dateKey
  const day = await readOccurrencesForDate(actor, dateKey, undefined, now)
  return prepareResolvedDay(day, now, MAX_PREPARATIONS_PER_REQUEST)
}

/**
 * Prepara las sesiones de hoy para todos los cursos activos, sin depender de
 * que un docente abra su panel. Se usa únicamente desde el tick programado.
 */
export async function prepareAllSessions(
  now: Date = new Date(),
): Promise<SessionPreparationSummary> {
  if (Number.isNaN(now.getTime())) {
    throw new HttpError(400, 'invalid-argument', 'La hora de preparación no es válida.')
  }

  const dateKey = limaDateParts(now).dateKey
  const day = await readOccurrencesForDate(SYSTEM_TICK_ACTOR, dateKey, undefined, now)
  return prepareResolvedDay(day, now, MAX_PREPARATIONS_PER_TICK)
}

async function advancePreparedSessionById(
  sessionId: string,
  now: Date,
  ownerUid: string | null,
): Promise<boolean> {
  if (isPostgresBackendEnabled()) return advancePreparedSessionByIdSql(sessionId, now, ownerUid)
  const db = getAdminFirestore()
  const useSql = isPostgresBackendEnabled()
  const sessionRef = db.collection(COLLECTIONS.sessions).doc(sessionId)
  const courseRef = db.collection(COLLECTIONS.courses)
  const settingsRef = db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_SETTINGS_DOC)

  return db.runTransaction(async (transaction) => {
    const sessionSnapshot = await transaction.get(sessionRef)
    if (!sessionSnapshot.exists) return false
    const session = mapClassSession(sessionSnapshot.id, sessionSnapshot.data())
    if (!session || !sessionDateIsValid(session)) {
      conflict('La sesión persistida tiene datos inválidos.')
    }
    if (ownerUid !== null && session.teacherUid !== ownerUid) return false
    if (!session.automaticallyPrepared) return false
    if (session.status === 'cerrada') return false

    const [storedCourseSnapshot, settingsSnapshot] = await Promise.all([
      useSql ? Promise.resolve(null) : transaction.get(courseRef.doc(session.courseId)),
      transaction.get(settingsRef),
    ])
    const course = useSql
      ? await readCourse(session.courseId)
      : storedCourseSnapshot?.exists
        ? mapCourse(storedCourseSnapshot.id, storedCourseSnapshot.data())
        : null
    if (
      !course ||
      course.teacherUid !== session.teacherUid ||
      (ownerUid !== null && course.teacherUid !== ownerUid) ||
      course.status !== 'activo'
    ) {
      return false
    }

    const settings = getSettings(settingsSnapshot.data(), settingsSnapshot.exists)
    const { registrationClosesAt } = attendanceWindow(
      session.startsAt,
      settings.presentMinutes,
      settings.lateMinutes,
    )
    const nextStatus = deriveOccurrenceStatus(session.startsAt, registrationClosesAt, now)
    if (statusRank(nextStatus) <= statusRank(session.status)) return false

    transaction.update(sessionRef, {
      status: nextStatus,
      closedAt: nextStatus === 'cerrada' ? registrationClosesAt : null,
      updatedAt: FieldValue.serverTimestamp(),
    })
    return true
  })
}

export async function advanceAutomaticallyPreparedSession(
  actor: ServerActor,
  rawSessionId: string,
  now: Date = new Date(),
): Promise<void> {
  const role = requireRoles(actor, QR_STAFF)
  let sessionId: string
  try {
    sessionId = assertIdPart(rawSessionId, 'sessionId')
  } catch {
    throw new HttpError(400, 'invalid-argument', 'El identificador de sesión no es válido.')
  }
  if (Number.isNaN(now.getTime())) {
    throw new HttpError(400, 'invalid-argument', 'La hora de preparación no es válida.')
  }

  await advancePreparedSessionById(sessionId, now, role === 'docente' ? actor.uid : null)
}

export type BatchAdvanceSummary = {
  dateKey: string
  checked: number
  updated: number
  truncated: boolean
}

/**
 * Avanza el estado de todas las sesiones preparadas automáticamente para la
 * fecha del servidor. Las sesiones manuales se conservan intactas.
 */
export async function advanceAllPreparedSessions(
  now: Date = new Date(),
): Promise<BatchAdvanceSummary> {
  if (Number.isNaN(now.getTime())) {
    throw new HttpError(400, 'invalid-argument', 'La hora de preparación no es válida.')
  }
  const dateKey = limaDateParts(now).dateKey
  if (isPostgresBackendEnabled()) {
    const rows = await readAutomaticallyPreparedSessionsByDate(dateKey, MAX_ADVANCE_SESSIONS + 1)
    const truncated = rows.length > MAX_ADVANCE_SESSIONS
    const selected = rows.slice(0, MAX_ADVANCE_SESSIONS)
    let updated = 0
    for (const session of selected) {
      let sessionId: string
      try {
        sessionId = assertIdPart(session.id, 'sessionId')
      } catch {
        continue
      }
      if (await advancePreparedSessionByIdSql(sessionId, now, null)) updated += 1
    }
    return { dateKey, checked: selected.length, updated, truncated }
  }
  const db = getAdminFirestore()
  const snapshot = await db
    .collection(COLLECTIONS.sessions)
    .where('dateKey', '==', dateKey)
    .where('automaticallyPrepared', '==', true)
    .limit(MAX_ADVANCE_SESSIONS + 1)
    .get()

  const truncated = snapshot.size > MAX_ADVANCE_SESSIONS
  const documents = snapshot.docs.slice(0, MAX_ADVANCE_SESSIONS)
  let updated = 0
  for (const document of documents) {
    let sessionId: string
    try {
      sessionId = assertIdPart(document.id, 'sessionId')
    } catch {
      continue
    }
    if (await advancePreparedSessionById(sessionId, now, null)) updated += 1
  }

  return { dateKey, checked: documents.length, updated, truncated }
}

function getSqlSettings(row: Parameters<typeof fromSqlAttendanceSettings>[0] | null) {
  const persisted = row ? fromSqlAttendanceSettings(row) : null
  if (row && !persisted) {
    conflict('La configuración de asistencia persistida tiene datos inválidos.')
  }
  if (persisted && persisted.timezone !== ATTENDANCE_DEFAULTS.timezone) {
    conflict('La configuración de asistencia debe usar America/Lima.')
  }
  return persisted ?? ATTENDANCE_DEFAULTS
}

/**
 * Materializa en PostgreSQL una sesión a partir de una ocurrencia ya resuelta.
 * Repite las mismas validaciones de consistencia que la rama Firestore para que
 * ambas fuentes rechacen datos académicos corruptos o inconsistentes.
 */
async function prepareOneOccurrenceSql(
  expected: Occurrence,
  now: Date,
): Promise<PreparationOutcome> {
  const db = getPrisma()
  const id = sessionDocId(expected.scheduleId, expected.dateKey)
  if (id !== expected.sessionKey) {
    conflict('La ocurrencia no coincide con el identificador histórico de sesión.')
  }

  return db.$transaction(async (transaction) => {
    const existingRow = await transaction.classSession.findUnique({ where: { id } })
    if (existingRow) {
      const existing = fromSqlClassSession(existingRow)
      if (!existing || !sessionDateIsValid(existing)) {
        conflict('La sesión persistida tiene datos inválidos.')
      }
      if (
        existing.id !== id ||
        existing.scheduleId !== expected.scheduleId ||
        existing.courseId !== expected.courseId ||
        existing.dateKey !== expected.dateKey ||
        existing.teacherUid !== expected.teacherUid
      ) {
        conflict('La sesión existente no coincide con el curso asignado.')
      }
      if (!existing.automaticallyPrepared || existing.status === 'cerrada') {
        return 'existing'
      }

      const settingsRow = await transaction.attendanceSettings.findUnique({
        where: { id: 'attendance' },
      })
      const settings = getSqlSettings(settingsRow)
      const { registrationClosesAt } = attendanceWindow(
        existing.startsAt,
        settings.presentMinutes,
        settings.lateMinutes,
      )
      const nextStatus = deriveOccurrenceStatus(existing.startsAt, registrationClosesAt, now)
      if (statusRank(nextStatus) <= statusRank(existing.status)) {
        return 'existing'
      }

      await transaction.classSession.update({
        where: { id },
        data: {
          status: nextStatus,
          closedAt: nextStatus === 'cerrada' ? registrationClosesAt : null,
          updatedAt: now,
        },
      })
      return 'existing'
    }

    const [scheduleRow, courseRow] = [
      await transaction.schedule.findUnique({ where: { id: expected.scheduleId } }),
      await transaction.course.findUnique({ where: { id: expected.courseId } }),
    ]
    const schedule = scheduleRow ? fromSqlSchedule(scheduleRow) : null
    const course = courseRow ? fromSqlCourse(courseRow) : null
    if (!schedule || !course) return 'skipped'
    if (
      schedule.id !== expected.scheduleId ||
      schedule.courseId !== course.id ||
      course.id !== expected.courseId
    ) {
      conflict('El horario ya no coincide con la ocurrencia resuelta.')
    }
    if (course.teacherUid !== expected.teacherUid) {
      forbidden('El curso ya no está asignado al docente de la ocurrencia.')
    }
    if (course.status !== 'activo' || schedule.status !== 'activo') {
      return 'skipped'
    }

    const versionRows = await transaction.scheduleVersion.findMany({
      where: { scheduleId: schedule.id },
      orderBy: [{ version: 'asc' }, { id: 'asc' }],
      take: MAX_VERSIONS_PER_SCHEDULE + 1,
    })
    const calendarRows = await transaction.academicCalendarEntry.findMany({
      where: { dateKey: expected.dateKey },
      take: MAX_CALENDAR_ENTRIES + 1,
    })
    const exceptionRows = await transaction.scheduleException.findMany({
      where: { scheduleId: schedule.id },
      take: MAX_EXCEPTIONS_PER_SCHEDULE + 1,
    })
    const attendanceRow = await transaction.attendance.findFirst({
      where: { sessionId: id },
      select: { id: true },
    })
    if (
      versionRows.length > MAX_VERSIONS_PER_SCHEDULE ||
      calendarRows.length > MAX_CALENDAR_ENTRIES ||
      exceptionRows.length > MAX_EXCEPTIONS_PER_SCHEDULE
    ) {
      conflict('Hay demasiados datos académicos para validar la sesión con seguridad.')
    }
    if (attendanceRow) {
      conflict('Hay asistencias asociadas a una sesión que todavía no existe.')
    }

    const versions: ScheduleVersionRecord[] = []
    for (const row of versionRows) {
      const version = fromSqlScheduleVersion(row)
      if (
        !version ||
        version.scheduleId !== schedule.id ||
        version.courseId !== course.id ||
        version.teacherUid !== course.teacherUid
      ) {
        conflict('Hay una versión de horario persistida con datos inválidos.')
      }
      versions.push(version)
    }
    if (!versions.some((version) => version.version === 1)) {
      const legacy = mapLegacyScheduleVersion(schedule.id, schedule, course.teacherUid)
      if (!legacy) {
        conflict('El horario legado no puede convertirse en una versión válida.')
      }
      versions.push(legacy)
    }

    const calendar: AcademicCalendarRecord[] = []
    for (const row of calendarRows) {
      const entry = fromSqlAcademicCalendar(row)
      if (!entry) {
        conflict('Hay una entrada de calendario persistida con datos inválidos.')
      }
      calendar.push(entry)
    }
    const exceptions: ScheduleExceptionRecord[] = []
    for (const row of exceptionRows) {
      const exception = fromSqlScheduleException(row)
      if (!exception || exception.scheduleId !== schedule.id) {
        conflict('Hay una excepción persistida con datos inválidos.')
      }
      exceptions.push(exception)
    }

    const prepared = prepareOccurrenceInputs({ versions, calendar, exceptions })
    if (!prepared.ok) {
      conflict('Los datos de horario, calendario o excepciones contienen conflictos.')
    }
    const settingsRow = await transaction.attendanceSettings.findUnique({
      where: { id: 'attendance' },
    })
    const settings = getSqlSettings(settingsRow)
    const currentDay = resolveOccurrencesForDate({
      dateKey: expected.dateKey,
      versions: prepared.versions,
      calendar: prepared.calendar,
      exceptions: prepared.exceptions,
      settings: {
        presentMinutes: settings.presentMinutes,
        lateMinutes: settings.lateMinutes,
      },
      now,
      courseIds: [course.id],
      teacherUid: expected.teacherUid,
      scheduleIds: [schedule.id],
    })
    if (currentDay.conflicts.some((item) => item.sessionKey === expected.sessionKey)) {
      return 'skipped'
    }
    const current = currentDay.occurrences.find(
      (occurrence) => occurrence.sessionKey === expected.sessionKey,
    )
    if (!current || current.status === 'cancelada' || !sameResolvedOccurrence(current, expected)) {
      return 'skipped'
    }

    await transaction.classSession.create({
      data: {
        id,
        courseId: current.courseId,
        scheduleId: current.scheduleId,
        teacherUid: current.teacherUid,
        dateKey: current.dateKey,
        startsAt: current.startsAt,
        closesAt: current.endsAt,
        status: current.status,
        openedBy: null,
        closedAt: current.status === 'cerrada' ? current.registrationClosesAt : null,
        automaticallyPrepared: true,
        createdAt: now,
        updatedAt: now,
      },
    })
    return 'created'
  })
}

async function advancePreparedSessionByIdSql(
  sessionId: string,
  now: Date,
  ownerUid: string | null,
): Promise<boolean> {
  const db = getPrisma()
  return db.$transaction(async (transaction) => {
    const row = await transaction.classSession.findUnique({ where: { id: sessionId } })
    if (!row) return false
    const session = fromSqlClassSession(row)
    if (!session || !sessionDateIsValid(session)) {
      conflict('La sesión persistida tiene datos inválidos.')
    }
    if (ownerUid !== null && session.teacherUid !== ownerUid) return false
    if (!session.automaticallyPrepared) return false
    if (session.status === 'cerrada') return false

    const courseRow = await transaction.course.findUnique({ where: { id: session.courseId } })
    const course = courseRow ? fromSqlCourse(courseRow) : null
    if (
      !course ||
      course.teacherUid !== session.teacherUid ||
      (ownerUid !== null && course.teacherUid !== ownerUid) ||
      course.status !== 'activo'
    ) {
      return false
    }

    const settingsRow = await transaction.attendanceSettings.findUnique({
      where: { id: 'attendance' },
    })
    const settings = getSqlSettings(settingsRow)
    const { registrationClosesAt } = attendanceWindow(
      session.startsAt,
      settings.presentMinutes,
      settings.lateMinutes,
    )
    const nextStatus = deriveOccurrenceStatus(session.startsAt, registrationClosesAt, now)
    if (statusRank(nextStatus) <= statusRank(session.status)) return false

    await transaction.classSession.update({
      where: { id: sessionId },
      data: {
        status: nextStatus,
        closedAt: nextStatus === 'cerrada' ? registrationClosesAt : null,
        updatedAt: now,
      },
    })
    return true
  })
}
