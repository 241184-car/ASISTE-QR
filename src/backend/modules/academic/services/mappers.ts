import { isAppRole } from '@/shared/types/roles'
import {
  isAccountStatus,
  isAttendanceOrigin,
  isAttendanceStatus,
  isCourseStatus,
  isEnrollmentStatus,
  isNotificationType,
  isScheduleStatus,
  isSessionStatus,
  type AppNotification,
  type AppUser,
  type AttendanceCorrectionAudit,
  type AttendanceRecord,
  type AttendanceSettings,
  type ClassSession,
  type Course,
  type Enrollment,
  type EnrollmentPeriod,
  type Schedule,
  type StudentProfile,
  type TeacherProfile,
} from '@/shared/models/academic'
import {
  isAcademicCalendarKind,
  isScheduleAuditAction,
  isScheduleAuditRole,
  isScheduleAuditTarget,
  isScheduleExceptionType,
  type AcademicCalendarRecord,
  type ScheduleAuditEntry,
  type ScheduleExceptionRecord,
  type ScheduleVersionRecord,
} from '@/shared/models/scheduling'
import { isDateKey, isTime } from '@/shared/attendance/occurrences'
import {
  assertIdPart,
  attendanceAuditDocId,
  attendanceDocId,
  scheduleExceptionDocId,
  scheduleVersionDocId,
} from '@/shared/models/ids'

type Raw = Record<string, unknown>
type Guard<T> = (value: unknown) => value is T

function isRaw(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null
}

function attempt<T>(build: () => T): T | null {
  try {
    return build()
  } catch {
    return null
  }
}

function text(raw: Raw, key: string): string | null {
  const value = raw[key]
  return typeof value === 'string' ? value : null
}

function nullableText(raw: Raw, key: string): string | null {
  const value = raw[key]
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') throw new Error(`Campo de texto inválido: ${key}`)
  return value
}

function requiredText(raw: Raw, key: string): string {
  const value = text(raw, key)
  if (value === null) throw new Error(`Campo de texto faltante: ${key}`)
  return value
}

function requiredReason(raw: Raw, key: string): string {
  const value = requiredText(raw, key)
  if (!value.trim() || value.length > 500) throw new Error(`Campo de motivo inválido: ${key}`)
  return value.trim()
}

function boolean(raw: Raw, key: string, fallback = false): boolean {
  const value = raw[key]
  return typeof value === 'boolean' ? value : fallback
}

function integer(raw: Raw, key: string): number {
  const value = raw[key]
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error(`Campo entero inválido: ${key}`)
  }
  return value
}

function secondsOfDay(value: string): number {
  const [hours, minutes, seconds = '0'] = value.split(':')
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
}

function date(raw: Raw, key: string): Date {
  const value = raw[key]
  if (value instanceof Date) return value
  if (typeof value === 'number') return new Date(value)
  if (typeof value === 'string') {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) return parsed
  }
  if (isRaw(value) && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate()
  }
  throw new Error(`Campo de fecha inválido: ${key}`)
}

function validDate(raw: Raw, key: string): Date {
  const value = date(raw, key)
  if (Number.isNaN(value.getTime())) throw new Error(`Campo de fecha inválido: ${key}`)
  return value
}

function requiredEnum<T>(raw: Raw, key: string, guard: Guard<T>, label: string): T {
  const value = raw[key]
  if (!guard(value)) throw new Error(`Valor inválido en ${label}`)
  return value
}

export function mapAppUser(id: string, data: unknown): AppUser | null {
  if (!isRaw(data)) return null
  return attempt(() => ({
    uid: requiredText(data, 'uid') || id,
    fullName: requiredText(data, 'fullName'),
    email: requiredText(data, 'email'),
    role: requiredEnum(data, 'role', isAppRole, 'rol'),
    status: requiredEnum(data, 'status', isAccountStatus, 'estado'),
    emailVerified: boolean(data, 'emailVerified'),
    legacyId: text(data, 'legacyId'),
    createdAt: date(data, 'createdAt'),
    updatedAt: date(data, 'updatedAt'),
  }))
}

export function mapStudent(id: string, data: unknown): StudentProfile | null {
  if (!isRaw(data)) return null
  return attempt(() => ({
    uid: requiredText(data, 'uid') || id,
    code: requiredText(data, 'code'),
    fullName: requiredText(data, 'fullName'),
    email: requiredText(data, 'email'),
    program: text(data, 'program') ?? '',
    status: requiredEnum(data, 'status', isAccountStatus, 'estado'),
    legacyId: text(data, 'legacyId'),
    createdAt: date(data, 'createdAt'),
    updatedAt: date(data, 'updatedAt'),
  }))
}

export function mapTeacher(id: string, data: unknown): TeacherProfile | null {
  if (!isRaw(data)) return null
  return attempt(() => ({
    uid: requiredText(data, 'uid') || id,
    code: requiredText(data, 'code'),
    fullName: requiredText(data, 'fullName'),
    email: requiredText(data, 'email'),
    department: text(data, 'department') ?? '',
    status: requiredEnum(data, 'status', isAccountStatus, 'estado'),
    legacyId: text(data, 'legacyId'),
    createdAt: date(data, 'createdAt'),
    updatedAt: date(data, 'updatedAt'),
  }))
}

export function mapCourse(id: string, data: unknown): Course | null {
  if (!isRaw(data)) return null
  return attempt(() => ({
    id,
    code: requiredText(data, 'code'),
    name: requiredText(data, 'name'),
    period: requiredText(data, 'period'),
    cycle: text(data, 'cycle') ?? '',
    section: text(data, 'section') ?? '',
    teacherUid: requiredText(data, 'teacherUid'),
    enrollmentCode: text(data, 'enrollmentCode') ?? '',
    status: requiredEnum(data, 'status', isCourseStatus, 'estado'),
    createdAt: date(data, 'createdAt'),
    updatedAt: date(data, 'updatedAt'),
  }))
}

export function mapEnrollment(id: string, data: unknown): Enrollment | null {
  if (!isRaw(data)) return null
  return attempt(() => {
    const status = requiredEnum(data, 'status', isEnrollmentStatus, 'estado')
    const enrolledAt = validDate(data, 'enrolledAt')
    const createdAt = validDate(data, 'createdAt')
    const updatedAt = validDate(data, 'updatedAt')
    const rawPeriods = data.activePeriods
    let activePeriods: EnrollmentPeriod[]

    if (rawPeriods === undefined) {
      const endedAt =
        status === 'retirado' && updatedAt.getTime() > enrolledAt.getTime() ? updatedAt : null
      activePeriods = status === 'activo' || endedAt ? [{ startedAt: enrolledAt, endedAt }] : []
    } else {
      if (!Array.isArray(rawPeriods) || rawPeriods.length > 100) {
        throw new Error('Historial de matrícula inválido')
      }
      activePeriods = rawPeriods.map((value) => {
        if (!isRaw(value)) throw new Error('Intervalo de matrícula inválido')
        const startedAt = validDate(value, 'startedAt')
        const endedAt = value.endedAt === null ? null : validDate(value, 'endedAt')
        if (endedAt && endedAt.getTime() <= startedAt.getTime()) {
          throw new Error('Intervalo de matrícula inválido')
        }
        return { startedAt, endedAt }
      })
      for (let index = 1; index < activePeriods.length; index += 1) {
        const previous = activePeriods[index - 1]
        if (!previous.endedAt || previous.endedAt > activePeriods[index].startedAt) {
          throw new Error('Intervalos de matrícula solapados')
        }
      }
      const openPeriods = activePeriods.filter((period) => period.endedAt === null)
      if (
        (status === 'activo' &&
          (openPeriods.length !== 1 || activePeriods.at(-1)?.endedAt !== null)) ||
        (status === 'retirado' && openPeriods.length !== 0)
      ) {
        throw new Error('Estado e historial de matrícula incompatibles')
      }
    }

    return {
      id,
      courseId: requiredText(data, 'courseId'),
      studentId: requiredText(data, 'studentId'),
      teacherUid: requiredText(data, 'teacherUid'),
      status,
      enrolledAt,
      activePeriods,
      createdAt,
      updatedAt,
    }
  })
}

export function mapSchedule(id: string, data: unknown): Schedule | null {
  if (!isRaw(data)) return null
  return attempt(() => ({
    id,
    courseId: requiredText(data, 'courseId'),
    dayOfWeek: integer(data, 'dayOfWeek'),
    startTime: requiredText(data, 'startTime'),
    endTime: requiredText(data, 'endTime'),
    classroom: text(data, 'classroom') ?? '',
    validFrom: requiredText(data, 'validFrom'),
    validTo: text(data, 'validTo'),
    status: requiredEnum(data, 'status', isScheduleStatus, 'estado'),
    createdAt: date(data, 'createdAt'),
    updatedAt: date(data, 'updatedAt'),
  }))
}

export function mapScheduleVersion(id: string, data: unknown): ScheduleVersionRecord | null {
  if (!isRaw(data)) return null
  return attempt(() => {
    const scheduleId = requiredText(data, 'scheduleId')
    const version = integer(data, 'version')
    if (version < 1 || id !== scheduleVersionDocId(scheduleId, version)) {
      throw new Error('ID o versión del horario inválidos')
    }
    assertIdPart(scheduleId, 'scheduleId')
    assertIdPart(requiredText(data, 'courseId'), 'courseId')
    assertIdPart(requiredText(data, 'teacherUid'), 'teacherUid')
    const createdBy = nullableText(data, 'createdBy')
    const updatedBy = nullableText(data, 'updatedBy')
    if (createdBy !== null) assertIdPart(createdBy, 'createdBy')
    if (updatedBy !== null) assertIdPart(updatedBy, 'updatedBy')

    const dayOfWeek = integer(data, 'dayOfWeek')
    if (dayOfWeek < 0 || dayOfWeek > 6) throw new Error('Día del horario inválido')

    const startTime = requiredText(data, 'startTime')
    const endTime = requiredText(data, 'endTime')
    if (
      !isTime(startTime) ||
      !isTime(endTime) ||
      secondsOfDay(endTime) <= secondsOfDay(startTime)
    ) {
      throw new Error('Rango de horas del horario inválido')
    }

    const validFrom = requiredText(data, 'validFrom')
    const rawValidTo = data.validTo
    const validTo = rawValidTo === null ? null : requiredText(data, 'validTo')
    if (
      !isDateKey(validFrom) ||
      (validTo !== null && (!isDateKey(validTo) || validTo < validFrom))
    ) {
      throw new Error('Vigencia del horario inválida')
    }

    return {
      id,
      scheduleId,
      version,
      courseId: requiredText(data, 'courseId'),
      teacherUid: requiredText(data, 'teacherUid'),
      dayOfWeek,
      startTime,
      endTime,
      classroom: text(data, 'classroom') ?? '',
      validFrom,
      validTo,
      status: requiredEnum(data, 'status', isScheduleStatus, 'estado'),
      createdAt: validDate(data, 'createdAt'),
      createdBy,
      updatedAt: validDate(data, 'updatedAt'),
      updatedBy,
    }
  })
}

/** Adapta el documento de horario legado a la versión inicial del nuevo contrato. */
export function mapLegacyScheduleVersion(
  id: string,
  data: unknown,
  teacherUid: string,
): ScheduleVersionRecord | null {
  const schedule = mapSchedule(id, data)
  if (
    !schedule ||
    !teacherUid ||
    schedule.dayOfWeek < 0 ||
    schedule.dayOfWeek > 6 ||
    !isDateKey(schedule.validFrom) ||
    (schedule.validTo !== null &&
      (!isDateKey(schedule.validTo) || schedule.validTo < schedule.validFrom)) ||
    !isTime(schedule.startTime) ||
    !isTime(schedule.endTime) ||
    secondsOfDay(schedule.endTime) <= secondsOfDay(schedule.startTime) ||
    Number.isNaN(schedule.createdAt.getTime()) ||
    Number.isNaN(schedule.updatedAt.getTime())
  ) {
    return null
  }
  try {
    assertIdPart(schedule.id, 'scheduleId')
    assertIdPart(schedule.courseId, 'courseId')
    assertIdPart(teacherUid, 'teacherUid')
  } catch {
    return null
  }
  return {
    id: scheduleVersionDocId(schedule.id, 1),
    scheduleId: schedule.id,
    version: 1,
    courseId: schedule.courseId,
    teacherUid,
    dayOfWeek: schedule.dayOfWeek,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    classroom: schedule.classroom,
    validFrom: schedule.validFrom,
    validTo: schedule.validTo,
    status: schedule.status,
    createdAt: schedule.createdAt,
    createdBy: null,
    updatedAt: schedule.updatedAt,
    updatedBy: null,
  }
}

export function mapAcademicCalendarRecord(
  id: string,
  data: unknown,
): AcademicCalendarRecord | null {
  if (!isRaw(data)) return null
  return attempt(() => {
    const dateKey = requiredText(data, 'dateKey')
    const courseIdsValue = data.courseIds
    const courseIds =
      courseIdsValue === undefined
        ? []
        : Array.isArray(courseIdsValue) &&
            courseIdsValue.every((value) => typeof value === 'string')
          ? courseIdsValue
          : (() => {
              throw new Error('Cursos del calendario inválidos')
            })()
    if (!isDateKey(dateKey)) throw new Error('Fecha de calendario inválida')
    if (new Set(courseIds).size !== courseIds.length) {
      throw new Error('Cursos duplicados en la entrada de calendario')
    }
    assertIdPart(id, 'id')
    for (const courseId of courseIds) assertIdPart(courseId, 'courseId')

    if (typeof data.active !== 'boolean') throw new Error('Estado de calendario inválido')
    const createdBy = requiredText(data, 'createdBy')
    const updatedBy = requiredText(data, 'updatedBy')
    assertIdPart(createdBy, 'createdBy')
    assertIdPart(updatedBy, 'updatedBy')

    return {
      id,
      dateKey,
      kind: requiredEnum(data, 'kind', isAcademicCalendarKind, 'tipo de calendario'),
      courseIds: [...courseIds],
      reason: requiredReason(data, 'reason'),
      active: data.active,
      createdAt: validDate(data, 'createdAt'),
      createdBy,
      updatedAt: validDate(data, 'updatedAt'),
      updatedBy,
    }
  })
}

export function mapScheduleExceptionRecord(
  id: string,
  data: unknown,
): ScheduleExceptionRecord | null {
  if (!isRaw(data)) return null
  return attempt(() => {
    const scheduleId = requiredText(data, 'scheduleId')
    const dateKey = requiredText(data, 'dateKey')
    assertIdPart(scheduleId, 'scheduleId')
    if (!isDateKey(dateKey) || id !== scheduleExceptionDocId(scheduleId, dateKey)) {
      throw new Error('ID o fecha de excepción inválidos')
    }

    const newDateKey = nullableText(data, 'newDateKey')
    if (newDateKey !== null && !isDateKey(newDateKey)) {
      throw new Error('Fecha destino de excepción inválida')
    }
    const newStartTime = nullableText(data, 'newStartTime')
    const newEndTime = nullableText(data, 'newEndTime')
    const type = requiredEnum(data, 'type', isScheduleExceptionType, 'tipo de excepción')
    if (
      type === 'cancelada' &&
      (newDateKey !== null ||
        newStartTime !== null ||
        newEndTime !== null ||
        nullableText(data, 'classroom') !== null)
    ) {
      throw new Error('Una cancelación no puede incluir datos de reprogramación')
    }
    if (
      (newStartTime !== null && !isTime(newStartTime)) ||
      (newEndTime !== null && !isTime(newEndTime)) ||
      (newStartTime !== null &&
        newEndTime !== null &&
        secondsOfDay(newEndTime) <= secondsOfDay(newStartTime))
    ) {
      throw new Error('Hora de reprogramación inválida')
    }

    const createdBy = requiredText(data, 'createdBy')
    assertIdPart(createdBy, 'createdBy')
    return {
      id,
      scheduleId,
      dateKey,
      type,
      newDateKey,
      newStartTime,
      newEndTime,
      classroom: nullableText(data, 'classroom'),
      reason: requiredReason(data, 'reason'),
      createdAt: validDate(data, 'createdAt'),
      createdBy,
    }
  })
}

export function mapScheduleAuditEntry(id: string, data: unknown): ScheduleAuditEntry | null {
  if (!isRaw(data)) return null
  return attempt(() => {
    const nullableInteger = (key: string) => {
      const value = data[key]
      if (value === null) return null
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
        throw new Error(`Campo de versión inválido: ${key}`)
      }
      return value
    }

    const nullableDateKey = (key: string) => {
      const value = nullableText(data, key)
      if (value !== null && !isDateKey(value)) throw new Error(`Fecha inválida: ${key}`)
      return value
    }

    const target = requiredEnum(data, 'target', isScheduleAuditTarget, 'recurso de auditoría')
    const action = requiredEnum(data, 'action', isScheduleAuditAction, 'acción de auditoría')
    const targetId = requiredText(data, 'targetId')
    const actorUid = requiredText(data, 'actorUid')
    const scheduleId = nullableText(data, 'scheduleId')
    const courseId = nullableText(data, 'courseId')
    const previousVersion = nullableInteger('previousVersion')
    const version = nullableInteger('version')
    const effectiveFrom = nullableDateKey('effectiveFrom')
    const dateKey = nullableDateKey('dateKey')
    assertIdPart(targetId, 'targetId')
    assertIdPart(actorUid, 'actorUid')
    if (targetId !== id) throw new Error('El ID de auditoría no coincide con su objetivo')
    if (scheduleId !== null) assertIdPart(scheduleId, 'scheduleId')
    if (courseId !== null) assertIdPart(courseId, 'courseId')
    if (
      (target === 'schedule-version' && action !== 'version-created') ||
      (target === 'schedule-exception' && action !== 'exception-created') ||
      (target === 'academic-calendar' && action !== 'calendar-entry-created')
    ) {
      throw new Error('La acción de auditoría no corresponde al recurso')
    }
    if (
      (target === 'schedule-version' &&
        (!scheduleId ||
          !courseId ||
          !previousVersion ||
          !version ||
          version !== previousVersion + 1 ||
          !effectiveFrom ||
          dateKey !== null)) ||
      (target === 'schedule-exception' &&
        (!scheduleId ||
          !courseId ||
          previousVersion !== null ||
          version !== null ||
          effectiveFrom !== null ||
          !dateKey)) ||
      (target === 'academic-calendar' &&
        (scheduleId !== null ||
          previousVersion !== null ||
          version !== null ||
          effectiveFrom !== null ||
          !dateKey))
    ) {
      throw new Error('Los campos de auditoría no corresponden al recurso')
    }
    if (
      (target === 'schedule-version' && targetId !== scheduleVersionDocId(scheduleId!, version!)) ||
      (target === 'schedule-exception' &&
        targetId !== scheduleExceptionDocId(scheduleId!, dateKey!))
    ) {
      throw new Error('El objetivo de auditoría tiene un ID inconsistente')
    }

    return {
      id,
      target,
      targetId,
      action,
      actorUid,
      actorRole: requiredEnum(data, 'actorRole', isScheduleAuditRole, 'rol de auditoría'),
      scheduleId,
      courseId,
      previousVersion,
      version,
      effectiveFrom,
      dateKey,
      reason: requiredReason(data, 'reason'),
      createdAt: validDate(data, 'createdAt'),
    }
  })
}

export function mapClassSession(id: string, data: unknown): ClassSession | null {
  if (!isRaw(data)) return null
  return attempt(() => ({
    id,
    courseId: requiredText(data, 'courseId'),
    scheduleId: requiredText(data, 'scheduleId'),
    teacherUid: requiredText(data, 'teacherUid'),
    dateKey: requiredText(data, 'dateKey'),
    startsAt: date(data, 'startsAt'),
    closesAt: date(data, 'closesAt'),
    status: requiredEnum(data, 'status', isSessionStatus, 'estado'),
    openedBy: text(data, 'openedBy'),
    closedAt: isRaw(data) && data.closedAt ? date(data, 'closedAt') : null,
    automaticallyPrepared: boolean(data, 'automaticallyPrepared'),
    createdAt: date(data, 'createdAt'),
    updatedAt: date(data, 'updatedAt'),
  }))
}

export function mapAttendance(id: string, data: unknown): AttendanceRecord | null {
  if (!isRaw(data)) return null
  return attempt(() => ({
    id,
    sessionId: requiredText(data, 'sessionId'),
    courseId: requiredText(data, 'courseId'),
    studentId: requiredText(data, 'studentId'),
    teacherUid: requiredText(data, 'teacherUid'),
    status: requiredEnum(data, 'status', isAttendanceStatus, 'estado'),
    origin: requiredEnum(data, 'origin', isAttendanceOrigin, 'origen'),
    markedAt: date(data, 'markedAt'),
    validatedBy: text(data, 'validatedBy'),
    createdAt: date(data, 'createdAt'),
  }))
}

export function mapAttendanceCorrectionAudit(
  id: string,
  data: unknown,
): AttendanceCorrectionAudit | null {
  if (!isRaw(data)) return null
  return attempt(() => {
    const attendanceId = requiredText(data, 'attendanceId')
    const sessionId = requiredText(data, 'sessionId')
    const courseId = requiredText(data, 'courseId')
    const studentId = requiredText(data, 'studentId')
    const requestId = requiredText(data, 'requestId')
    const actorUid = requiredText(data, 'actorUid')
    assertIdPart(sessionId, 'sessionId')
    assertIdPart(courseId, 'courseId')
    assertIdPart(studentId, 'studentId')
    assertIdPart(actorUid, 'actorUid')
    if (
      attendanceId !== attendanceDocId(sessionId, studentId) ||
      id !== attendanceAuditDocId(attendanceId, requestId)
    ) {
      throw new Error('El ID de auditoría no coincide con la corrección')
    }

    const previousStatus = data.previousStatus
    if (previousStatus !== 'pendiente' && !isAttendanceStatus(previousStatus)) {
      throw new Error('Estado anterior de asistencia inválido')
    }

    return {
      id,
      attendanceId,
      sessionId,
      courseId,
      studentId,
      requestId,
      previousStatus,
      newStatus: requiredEnum(data, 'newStatus', isAttendanceStatus, 'nuevo estado'),
      reason: requiredReason(data, 'reason'),
      actorUid,
      actorRole: requiredEnum(
        data,
        'actorRole',
        (value): value is 'administrador' | 'docente' =>
          value === 'administrador' || value === 'docente',
        'rol de auditoría',
      ),
      createdAt: validDate(data, 'createdAt'),
    }
  })
}

export function mapNotification(id: string, data: unknown): AppNotification | null {
  if (!isRaw(data)) return null
  return attempt(() => ({
    id,
    userUid: requiredText(data, 'userUid'),
    title: requiredText(data, 'title'),
    body: text(data, 'body') ?? '',
    type: requiredEnum(data, 'type', isNotificationType, 'tipo'),
    read: boolean(data, 'read'),
    createdAt: date(data, 'createdAt'),
  }))
}

export function mapAttendanceSettings(data: unknown): AttendanceSettings | null {
  if (!isRaw(data)) return null
  return attempt(() => ({
    presentMinutes: integer(data, 'presentMinutes'),
    lateMinutes: integer(data, 'lateMinutes'),
    qrWindowSeconds: integer(data, 'qrWindowSeconds'),
    timezone: text(data, 'timezone') ?? 'America/Lima',
    updatedAt: date(data, 'updatedAt'),
  }))
}
