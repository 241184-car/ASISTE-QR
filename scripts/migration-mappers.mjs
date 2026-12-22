/**
 * Conversores puros de documentos de Firestore al modelo relacional de Prisma.
 *
 * Se separan del script de migración para poder probarlos sin emuladores ni
 * base de datos. Reutilizan los mappers de la aplicación para que la migración
 * acepte exactamente los mismos documentos que los servicios actuales y
 * reporte como inválidos los que la app ya ignora.
 */
import {
  mapAcademicCalendarRecord,
  mapAppUser,
  mapAttendance,
  mapAttendanceCorrectionAudit,
  mapAttendanceSettings,
  mapClassSession,
  mapCourse,
  mapEnrollment,
  mapNotification,
  mapSchedule,
  mapScheduleAuditEntry,
  mapScheduleExceptionRecord,
  mapScheduleVersion,
  mapStudent,
  mapTeacher,
} from '../src/backend/modules/academic/services/mappers.ts'

export class MigrationDataError extends Error {
  constructor(message) {
    super(message)
    this.name = 'MigrationDataError'
  }
}

function invalid(table, id, detail) {
  throw new MigrationDataError(`${table}/${id}: ${detail}`)
}

function requireRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Convierte Timestamp de Firestore, Date, milisegundos o ISO a Date. */
export function toDate(value, label = 'fecha') {
  let date = null
  if (value instanceof Date) {
    date = value
  } else if (typeof value === 'number') {
    date = new Date(value)
  } else if (typeof value === 'string') {
    date = new Date(value)
  } else if (requireRecord(value)) {
    if (typeof value.toDate === 'function') {
      date = value.toDate()
    } else if (typeof value.seconds === 'number') {
      date = new Date(
        value.seconds * 1000 + Math.floor((Number(value.nanoseconds) || 0) / 1_000_000),
      )
    } else if (typeof value._seconds === 'number') {
      date = new Date(
        value._seconds * 1000 + Math.floor((Number(value._nanoseconds) || 0) / 1_000_000),
      )
    }
  }
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new MigrationDataError(`Campo de fecha inválido: ${label}`)
  }
  return date
}

export function optionalDate(value, label = 'fecha') {
  if (value === undefined || value === null) return null
  return toDate(value, label)
}

function optionalString(value, label) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') throw new MigrationDataError(`Campo de texto inválido: ${label}`)
  return value
}

function optionalInteger(value, label) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new MigrationDataError(`Campo entero inválido: ${label}`)
  }
  return value
}

/** Normaliza datos JSON de Firestore (ubicación, contadores) a JSON plano. */
export function toPlainJson(value) {
  if (value === undefined || value === null) return null
  try {
    return JSON.parse(
      JSON.stringify(value, (_key, item) => {
        if (typeof item === 'object' && item !== null && typeof item.toDate === 'function') {
          return item.toDate().toISOString()
        }
        return item
      }),
    )
  } catch {
    throw new MigrationDataError('El campo JSON no se puede serializar')
  }
}

function mapOrFail(table, id, mapper, data) {
  const result = mapper(id, data)
  if (!result) invalid(table, id, 'no cumple el contrato de la aplicación')
  return result
}

export function convertUser(id, raw) {
  const user = mapOrFail('users', id, mapAppUser, { ...raw, uid: raw.uid ?? id })
  return {
    uid: user.uid,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    status: user.status,
    emailVerified: user.emailVerified,
    legacyId: user.legacyId,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  }
}

export function convertStudent(id, raw) {
  const student = mapOrFail('students', id, mapStudent, { ...raw, uid: raw.uid ?? id })
  return {
    uid: student.uid,
    code: student.code,
    fullName: student.fullName,
    email: student.email,
    program: student.program,
    status: student.status,
    legacyId: student.legacyId,
    createdAt: student.createdAt,
    updatedAt: student.updatedAt,
  }
}

export function convertTeacher(id, raw) {
  const teacher = mapOrFail('teachers', id, mapTeacher, { ...raw, uid: raw.uid ?? id })
  return {
    uid: teacher.uid,
    code: teacher.code,
    fullName: teacher.fullName,
    email: teacher.email,
    department: teacher.department,
    status: teacher.status,
    legacyId: teacher.legacyId,
    createdAt: teacher.createdAt,
    updatedAt: teacher.updatedAt,
  }
}

export function convertCourse(id, raw) {
  const course = mapOrFail('courses', id, mapCourse, raw)
  return {
    id: course.id,
    code: course.code,
    name: course.name,
    period: course.period,
    cycle: course.cycle,
    section: course.section,
    teacherUid: course.teacherUid,
    enrollmentCode: course.enrollmentCode,
    location: toPlainJson(raw.location),
    status: course.status,
    createdAt: course.createdAt,
    updatedAt: course.updatedAt,
  }
}

export function convertEnrollment(id, raw) {
  const enrollment = mapOrFail('enrollments', id, mapEnrollment, raw)
  return {
    id: enrollment.id,
    courseId: enrollment.courseId,
    studentId: enrollment.studentId,
    teacherUid: enrollment.teacherUid,
    status: enrollment.status,
    enrolledAt: enrollment.enrolledAt,
    createdAt: enrollment.createdAt,
    updatedAt: enrollment.updatedAt,
    activePeriods: enrollment.activePeriods.map((period) => ({
      startedAt: period.startedAt,
      endedAt: period.endedAt,
    })),
  }
}

export function convertEnrollmentCode(id, raw) {
  if (typeof raw.courseId !== 'string' || raw.courseId.trim().length === 0) {
    return invalid('enrollment_codes', id, 'courseId es obligatorio')
  }
  return {
    code: id,
    courseId: raw.courseId,
    createdAt: optionalDate(raw.createdAt, 'createdAt') ?? new Date(),
  }
}

export function convertEnrollmentRateLimit(id, raw) {
  return {
    key: id,
    windowStartedAt: optionalDate(raw.windowStartedAt, 'windowStartedAt'),
    count: Number.isInteger(raw.count) ? raw.count : 0,
    updatedAt: optionalDate(raw.updatedAt, 'updatedAt') ?? new Date(),
  }
}

export function convertQrRateLimit(id, raw) {
  const windowStartedAt = optionalDate(raw.windowStartedAt, 'windowStartedAt')
  if (!windowStartedAt) {
    return invalid('qr_rate_limits', id, 'windowStartedAt es obligatorio')
  }
  return {
    uid: id,
    windowStartedAt,
    count: Number.isInteger(raw.count) ? raw.count : 0,
    updatedAt: optionalDate(raw.updatedAt, 'updatedAt') ?? new Date(),
  }
}

export function convertSchedule(id, raw) {
  const schedule = mapOrFail('schedules', id, mapSchedule, raw)
  return {
    id: schedule.id,
    courseId: schedule.courseId,
    dayOfWeek: schedule.dayOfWeek,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    classroom: schedule.classroom,
    validFrom: schedule.validFrom,
    validTo: schedule.validTo,
    status: schedule.status,
    createdAt: schedule.createdAt,
    updatedAt: schedule.updatedAt,
  }
}

export function convertScheduleVersion(id, raw) {
  const version = mapOrFail('schedule_versions', id, mapScheduleVersion, raw)
  return {
    id: version.id,
    scheduleId: version.scheduleId,
    version: version.version,
    courseId: version.courseId,
    teacherUid: version.teacherUid,
    dayOfWeek: version.dayOfWeek,
    startTime: version.startTime,
    endTime: version.endTime,
    classroom: version.classroom,
    validFrom: version.validFrom,
    validTo: version.validTo,
    status: version.status,
    createdAt: version.createdAt,
    createdBy: version.createdBy,
    updatedAt: version.updatedAt,
    updatedBy: version.updatedBy,
  }
}

export function convertAcademicCalendar(id, raw) {
  const entry = mapOrFail('academic_calendar', id, mapAcademicCalendarRecord, raw)
  return {
    id: entry.id,
    dateKey: entry.dateKey,
    // El enum de Prisma usa guion bajo y `@map` guarda el valor con guion.
    kind: entry.kind === 'no-laborable' ? 'no_laborable' : entry.kind,
    courseIds: entry.courseIds,
    reason: entry.reason,
    active: entry.active,
    createdAt: entry.createdAt,
    createdBy: entry.createdBy,
    updatedAt: entry.updatedAt,
    updatedBy: entry.updatedBy,
  }
}

export function convertScheduleException(id, raw) {
  const exception = mapOrFail('schedule_exceptions', id, mapScheduleExceptionRecord, raw)
  return {
    id: exception.id,
    scheduleId: exception.scheduleId,
    dateKey: exception.dateKey,
    type: exception.type,
    newDateKey: exception.newDateKey,
    newStartTime: exception.newStartTime,
    newEndTime: exception.newEndTime,
    classroom: exception.classroom,
    reason: exception.reason,
    createdAt: exception.createdAt,
    createdBy: exception.createdBy,
  }
}

const AUDIT_TARGETS = {
  'schedule-version': 'schedule_version',
  'schedule-exception': 'schedule_exception',
  'academic-calendar': 'academic_calendar',
}

const AUDIT_ACTIONS = {
  'version-created': 'version_created',
  'exception-created': 'exception_created',
  'calendar-entry-created': 'calendar_entry_created',
}

export function convertScheduleAudit(id, raw) {
  const entry = mapOrFail('schedule_audit', id, mapScheduleAuditEntry, raw)
  return {
    id: entry.id,
    target: AUDIT_TARGETS[entry.target] ?? entry.target,
    targetId: entry.targetId,
    action: AUDIT_ACTIONS[entry.action] ?? entry.action,
    actorUid: entry.actorUid,
    actorRole: entry.actorRole,
    scheduleId: entry.scheduleId,
    courseId: entry.courseId,
    previousVersion: entry.previousVersion,
    version: entry.version,
    effectiveFrom: entry.effectiveFrom,
    dateKey: entry.dateKey,
    reason: entry.reason,
    createdAt: entry.createdAt,
  }
}

export function convertSession(id, raw) {
  const session = mapOrFail('sessions', id, mapClassSession, raw)
  return {
    id: session.id,
    courseId: session.courseId,
    scheduleId: session.scheduleId,
    teacherUid: session.teacherUid,
    dateKey: session.dateKey,
    startsAt: session.startsAt,
    closesAt: session.closesAt,
    status: session.status,
    openedBy: session.openedBy,
    closedAt: session.closedAt,
    automaticallyPrepared: session.automaticallyPrepared,
    absencesGeneratedAt: optionalDate(raw.absencesGeneratedAt, 'absencesGeneratedAt'),
    absencesGeneratedBy: optionalString(raw.absencesGeneratedBy, 'absencesGeneratedBy'),
    location: toPlainJson(raw.location),
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  }
}

export function convertAttendance(id, raw) {
  const record = mapOrFail('attendance', id, mapAttendance, raw)
  return {
    id: record.id,
    sessionId: record.sessionId,
    courseId: record.courseId,
    studentId: record.studentId,
    teacherUid: record.teacherUid,
    status: record.status,
    origin: record.origin,
    markedAt: record.markedAt,
    validatedBy: record.validatedBy,
    qrVersion: optionalString(raw.qrVersion, 'qrVersion'),
    tokenSlot: optionalInteger(raw.tokenSlot, 'tokenSlot'),
    locationStatus: optionalString(raw.locationStatus, 'locationStatus'),
    locationAccuracyMeters: optionalInteger(raw.locationAccuracyMeters, 'locationAccuracyMeters'),
    createdAt: record.createdAt,
  }
}

export function convertAttendanceAudit(id, raw) {
  const audit = mapOrFail('attendance_audit', id, mapAttendanceCorrectionAudit, raw)
  return {
    id: audit.id,
    attendanceId: audit.attendanceId,
    sessionId: audit.sessionId,
    courseId: audit.courseId,
    studentId: audit.studentId,
    requestId: audit.requestId,
    actorUid: audit.actorUid,
    actorRole: audit.actorRole,
    previousStatus: audit.previousStatus,
    newStatus: audit.newStatus,
    reason: audit.reason,
    createdAt: audit.createdAt,
  }
}

export function convertNotification(id, raw) {
  const notice = mapOrFail('notifications', id, mapNotification, raw)
  return {
    id: notice.id,
    userUid: notice.userUid,
    title: notice.title,
    body: notice.body,
    type: notice.type,
    read: notice.read,
    createdAt: notice.createdAt,
  }
}

export function convertAttendanceSettings(id, raw) {
  const settings = mapAttendanceSettings(raw)
  if (!settings) invalid('attendance_settings', id, 'no cumple el contrato de la aplicación')
  return {
    id: 'attendance',
    presentMinutes: settings.presentMinutes,
    lateMinutes: settings.lateMinutes,
    qrWindowSeconds: settings.qrWindowSeconds,
    timezone: settings.timezone,
    updatedAt: settings.updatedAt,
  }
}

export function convertAttendanceTick(id, raw) {
  const lastTickAt = toDate(raw.lastTickAt, 'lastTickAt')
  return {
    id: 'attendance-tick',
    lastTickAt,
    lastDateKey: optionalString(raw.lastDateKey, 'lastDateKey'),
    lastCounters: toPlainJson(raw.lastCounters),
    runs: Number.isInteger(raw.runs) ? raw.runs : 0,
    updatedAt: optionalDate(raw.updatedAt, 'updatedAt') ?? new Date(),
  }
}
