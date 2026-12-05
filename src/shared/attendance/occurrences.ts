import { attendanceWindow, limaDateParts, limaDateTime } from './rules'

/**
 * Resolvedor puro de ocurrencias académicas.
 *
 * Una ocurrencia no se "abre": se deriva de la versión del horario vigente para
 * una fecha, del calendario y de las excepciones. El estado se calcula con la
 * hora del servidor (`now`), nunca con la hora del navegador.
 *
 * Este módulo no lee ni escribe Firestore y no modifica sus entradas. Es la base
 * para las etapas 5B–5F.
 */

export const OCCURRENCE_STATUSES = ['programada', 'activa', 'cerrada', 'cancelada'] as const
export type OccurrenceStatus = (typeof OCCURRENCE_STATUSES)[number]

export type ScheduledOccurrenceStatus = Exclude<OccurrenceStatus, 'cancelada'>

export const OCCURRENCE_SOURCES = ['regular', 'rescheduled'] as const
export type OccurrenceSource = (typeof OCCURRENCE_SOURCES)[number]

export type ScheduleVersion = {
  scheduleId: string
  version: number
  courseId: string
  teacherUid: string
  dayOfWeek: number
  startTime: string
  endTime: string
  classroom: string
  validFrom: string
  validTo: string | null
  status: 'activo' | 'inactivo'
}

export type AcademicCalendarEntry = {
  dateKey: string
  kind: 'feriado' | 'no-laborable'
  /** Vacío u omitido = aplica a todos los cursos. */
  courseIds?: readonly string[]
  reason?: string
}

export type ScheduleException = {
  scheduleId: string
  /** Fecha original de la ocurrencia. */
  dateKey: string
  type: 'cancelada' | 'reprogramada'
  /** Solo para reprogramaciones: fecha destino. */
  newDateKey?: string
  newStartTime?: string
  newEndTime?: string
  classroom?: string
  reason?: string
}

export type OccurrenceSettings = {
  presentMinutes: number
  lateMinutes: number
}

export type Occurrence = {
  sessionKey: string
  scheduleId: string
  scheduleVersion: number
  courseId: string
  teacherUid: string
  dateKey: string
  startsAt: Date
  endsAt: Date
  presentUntil: Date
  registrationClosesAt: Date
  classroom: string
  status: OccurrenceStatus
  source: OccurrenceSource
  cancellationReason?: string
  movedFromDateKey?: string
}

export type OccurrenceConflictReason = 'regular-and-rescheduled' | 'multiple-rescheduled'

export type OccurrenceConflict = {
  sessionKey: string
  scheduleId: string
  dateKey: string
  reason: OccurrenceConflictReason
}

export type DayOccurrences = {
  dateKey: string
  occurrences: Occurrence[]
  conflicts: OccurrenceConflict[]
}

export type OccurrenceRange = {
  fromDateKey: string
  toDateKey: string
  days: DayOccurrences[]
  occurrences: Occurrence[]
  conflicts: OccurrenceConflict[]
  truncated: boolean
}

export type OccurrenceChangeReason =
  | 'attendance-exists'
  | 'historical'
  | 'session-closed'
  | 'not-scheduled'
  | 'cancelled'

export type OccurrenceChangeDecision = {
  allowed: boolean
  reason?: OccurrenceChangeReason
  auditRequired: boolean
}

export const OCCURRENCE_MAX_RANGE_DAYS = 366

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/

export function isDateKey(value: string): boolean {
  if (!DATE_KEY_PATTERN.test(value)) return false
  const date = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function isTime(value: string): boolean {
  return TIME_PATTERN.test(value)
}

/** Día de la semana en Lima: 0 = domingo … 6 = sábado. */
export function limaWeekday(dateKey: string): number {
  return new Date(`${dateKey}T12:00:00Z`).getUTCDay()
}

export function addDateKeyDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function deriveOccurrenceStatus(
  startsAt: Date,
  registrationClosesAt: Date,
  now: Date,
): ScheduledOccurrenceStatus {
  if (now.getTime() < startsAt.getTime()) return 'programada'
  if (now.getTime() < registrationClosesAt.getTime()) return 'activa'
  return 'cerrada'
}

function normalizeMinutes(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0
}

function versionApplies(version: ScheduleVersion, dateKey: string): boolean {
  if (version.status !== 'activo') return false
  if (!isDateKey(version.validFrom)) return false
  if (version.validTo !== null && !isDateKey(version.validTo)) return false
  if (!Number.isInteger(version.dayOfWeek) || version.dayOfWeek < 0 || version.dayOfWeek > 6) {
    return false
  }
  if (dateKey < version.validFrom) return false
  if (version.validTo !== null && dateKey > version.validTo) return false
  return true
}

/**
 * Elige la versión vigente de un horario para una fecha. Si hay versiones
 * solapadas por un error de datos, gana la de mayor número de versión.
 */
export function selectScheduleVersion(
  versions: readonly ScheduleVersion[],
  scheduleId: string,
  dateKey: string,
): ScheduleVersion | null {
  if (!isDateKey(dateKey)) return null
  const candidates = versions
    .filter((version) => version.scheduleId === scheduleId && versionApplies(version, dateKey))
    .sort(
      (left, right) =>
        right.version - left.version || right.validFrom.localeCompare(left.validFrom),
    )
  return candidates[0] ?? null
}

export function findScheduleException(
  exceptions: readonly ScheduleException[],
  scheduleId: string,
  dateKey: string,
): ScheduleException | null {
  return (
    exceptions.find(
      (exception) => exception.scheduleId === scheduleId && exception.dateKey === dateKey,
    ) ?? null
  )
}

function calendarLabel(entry: AcademicCalendarEntry): string {
  if (entry.reason?.trim()) return entry.reason.trim()
  return entry.kind === 'feriado' ? 'Feriado' : 'Día no laborable'
}

function findCalendarEntry(
  entries: readonly AcademicCalendarEntry[],
  dateKey: string,
  courseId: string,
): AcademicCalendarEntry | null {
  const scoped = entries.find(
    (entry) =>
      entry.dateKey === dateKey &&
      entry.courseIds !== undefined &&
      entry.courseIds.length > 0 &&
      entry.courseIds.includes(courseId),
  )
  if (scoped) return scoped

  return (
    entries.find(
      (entry) =>
        entry.dateKey === dateKey &&
        (entry.courseIds === undefined || entry.courseIds.length === 0),
    ) ?? null
  )
}

function buildOccurrence(input: {
  version: ScheduleVersion
  dateKey: string
  settings: OccurrenceSettings
  now: Date
  source: OccurrenceSource
  startTime?: string
  endTime?: string
  classroom?: string
}): Occurrence | null {
  const startTime = input.startTime ?? input.version.startTime
  const endTime = input.endTime ?? input.version.endTime
  if (!isTime(startTime) || !isTime(endTime)) return null

  const startsAt = limaDateTime(input.dateKey, startTime)
  const endsAt = limaDateTime(input.dateKey, endTime)
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) return null
  if (endsAt.getTime() <= startsAt.getTime()) return null

  const { presentUntil, registrationClosesAt } = attendanceWindow(
    startsAt,
    normalizeMinutes(input.settings.presentMinutes),
    normalizeMinutes(input.settings.lateMinutes),
  )

  return {
    sessionKey: `${input.version.scheduleId}_${input.dateKey}`,
    scheduleId: input.version.scheduleId,
    scheduleVersion: input.version.version,
    courseId: input.version.courseId,
    teacherUid: input.version.teacherUid,
    dateKey: input.dateKey,
    startsAt,
    endsAt,
    presentUntil,
    registrationClosesAt,
    classroom: input.classroom ?? input.version.classroom,
    status: deriveOccurrenceStatus(startsAt, registrationClosesAt, input.now),
    source: input.source,
  }
}

function resolveForVersion(input: {
  version: ScheduleVersion
  dateKey: string
  calendar: readonly AcademicCalendarEntry[]
  exceptions: readonly ScheduleException[]
  settings: OccurrenceSettings
  now: Date
}): Occurrence | null {
  const exception = findScheduleException(input.exceptions, input.version.scheduleId, input.dateKey)

  let statusOverride: 'cancelada' | null = null
  let cancellationReason: string | undefined
  let startTime = input.version.startTime
  let endTime = input.version.endTime
  let classroom = input.version.classroom

  if (exception?.type === 'cancelada') {
    statusOverride = 'cancelada'
    cancellationReason = exception.reason?.trim() || 'Clase cancelada'
  } else if (exception?.type === 'reprogramada') {
    if (exception.newDateKey && exception.newDateKey !== input.dateKey) {
      statusOverride = 'cancelada'
      cancellationReason =
        exception.reason?.trim() || `Clase reprogramada al ${exception.newDateKey}`
    } else {
      startTime = exception.newStartTime ?? startTime
      endTime = exception.newEndTime ?? endTime
      classroom = exception.classroom ?? classroom
    }
  }

  if (!statusOverride) {
    const holiday = findCalendarEntry(input.calendar, input.dateKey, input.version.courseId)
    if (holiday) {
      statusOverride = 'cancelada'
      cancellationReason = calendarLabel(holiday)
    }
  }

  const occurrence = buildOccurrence({
    version: input.version,
    dateKey: input.dateKey,
    settings: input.settings,
    now: input.now,
    source: 'regular',
    startTime,
    endTime,
    classroom,
  })
  if (!occurrence) return null

  if (statusOverride) {
    occurrence.status = statusOverride
    occurrence.cancellationReason = cancellationReason
  }
  return occurrence
}

export type ResolveOccurrenceInput = {
  scheduleId: string
  dateKey: string
  versions: readonly ScheduleVersion[]
  calendar?: readonly AcademicCalendarEntry[]
  exceptions?: readonly ScheduleException[]
  settings: OccurrenceSettings
  now: Date
}

/**
 * Resuelve una ocurrencia concreta de un horario. Devuelve `null` si la fecha no
 * corresponde al día del horario, si no hay versión vigente o si los horarios
 * son inválidos.
 */
export function resolveOccurrence(input: ResolveOccurrenceInput): Occurrence | null {
  if (!isDateKey(input.dateKey)) return null
  const version = selectScheduleVersion(input.versions, input.scheduleId, input.dateKey)
  if (!version) return null
  if (limaWeekday(input.dateKey) !== version.dayOfWeek) return null

  return resolveForVersion({
    version,
    dateKey: input.dateKey,
    calendar: input.calendar ?? [],
    exceptions: input.exceptions ?? [],
    settings: input.settings,
    now: input.now,
  })
}

export type ResolveDayInput = {
  dateKey: string
  versions: readonly ScheduleVersion[]
  calendar?: readonly AcademicCalendarEntry[]
  exceptions?: readonly ScheduleException[]
  settings: OccurrenceSettings
  now: Date
  courseIds?: readonly string[]
  teacherUid?: string
  scheduleIds?: readonly string[]
}

function matchesFilters(version: ScheduleVersion, input: ResolveDayInput): boolean {
  if (
    input.courseIds !== undefined &&
    input.courseIds.length > 0 &&
    !input.courseIds.includes(version.courseId)
  ) {
    return false
  }
  if (input.teacherUid !== undefined && version.teacherUid !== input.teacherUid) return false
  if (
    input.scheduleIds !== undefined &&
    input.scheduleIds.length > 0 &&
    !input.scheduleIds.includes(version.scheduleId)
  ) {
    return false
  }
  return true
}

function addOccurrence(
  occurrence: Occurrence,
  byKey: Map<string, Occurrence>,
  conflicts: OccurrenceConflict[],
): void {
  const existing = byKey.get(occurrence.sessionKey)
  if (!existing) {
    byKey.set(occurrence.sessionKey, occurrence)
    return
  }

  conflicts.push({
    sessionKey: occurrence.sessionKey,
    scheduleId: occurrence.scheduleId,
    dateKey: occurrence.dateKey,
    reason:
      existing.source !== occurrence.source ? 'regular-and-rescheduled' : 'multiple-rescheduled',
  })
}

/**
 * Resuelve todas las ocurrencias de una fecha. Incluye las clases canceladas y
 * las reprogramadas que llegan desde otra fecha. Nunca devuelve dos ocurrencias
 * con la misma `sessionKey`; si hay colisión, la informa en `conflicts`.
 */
export function resolveOccurrencesForDate(input: ResolveDayInput): DayOccurrences {
  const empty: DayOccurrences = {
    dateKey: input.dateKey,
    occurrences: [],
    conflicts: [],
  }
  if (!isDateKey(input.dateKey)) return empty

  const versionsBySchedule = new Map<string, ScheduleVersion[]>()
  for (const version of input.versions) {
    const group = versionsBySchedule.get(version.scheduleId)
    if (group) group.push(version)
    else versionsBySchedule.set(version.scheduleId, [version])
  }

  const byKey = new Map<string, Occurrence>()
  const conflicts: OccurrenceConflict[] = []
  const weekday = limaWeekday(input.dateKey)

  for (const [scheduleId, versions] of versionsBySchedule) {
    const version = selectScheduleVersion(versions, scheduleId, input.dateKey)
    if (!version || version.dayOfWeek !== weekday) continue
    if (!matchesFilters(version, input)) continue

    const occurrence = resolveForVersion({
      version,
      dateKey: input.dateKey,
      calendar: input.calendar ?? [],
      exceptions: input.exceptions ?? [],
      settings: input.settings,
      now: input.now,
    })
    if (occurrence) addOccurrence(occurrence, byKey, conflicts)
  }

  for (const exception of input.exceptions ?? []) {
    if (exception.type !== 'reprogramada') continue
    if (!exception.newDateKey || exception.newDateKey !== input.dateKey) continue
    if (exception.newDateKey === exception.dateKey) continue

    const versions = versionsBySchedule.get(exception.scheduleId)
    if (!versions) continue
    const version = selectScheduleVersion(versions, exception.scheduleId, exception.newDateKey)
    if (!version) continue
    if (!matchesFilters(version, input)) continue

    const occurrence = buildOccurrence({
      version,
      dateKey: exception.newDateKey,
      settings: input.settings,
      now: input.now,
      source: 'rescheduled',
      startTime: exception.newStartTime ?? version.startTime,
      endTime: exception.newEndTime ?? version.endTime,
      classroom: exception.classroom ?? version.classroom,
    })
    if (!occurrence) continue
    occurrence.movedFromDateKey = exception.dateKey

    const targetException = findScheduleException(
      input.exceptions ?? [],
      exception.scheduleId,
      exception.newDateKey,
    )
    if (targetException?.type === 'cancelada') {
      occurrence.status = 'cancelada'
      occurrence.cancellationReason = targetException.reason?.trim() || 'Clase cancelada'
    } else {
      const holiday = findCalendarEntry(
        input.calendar ?? [],
        exception.newDateKey,
        version.courseId,
      )
      if (holiday) {
        occurrence.status = 'cancelada'
        occurrence.cancellationReason = calendarLabel(holiday)
      }
    }

    addOccurrence(occurrence, byKey, conflicts)
  }

  return {
    dateKey: input.dateKey,
    occurrences: [...byKey.values()].sort(
      (left, right) =>
        left.startsAt.getTime() - right.startsAt.getTime() ||
        left.sessionKey.localeCompare(right.sessionKey),
    ),
    conflicts,
  }
}

export type ResolveRangeInput = Omit<ResolveDayInput, 'dateKey'> & {
  fromDateKey: string
  toDateKey: string
}

/**
 * Resuelve un rango inclusivo de fechas. El rango se limita a
 * `OCCURRENCE_MAX_RANGE_DAYS` días para proteger las lecturas.
 */
export function listOccurrencesForRange(input: ResolveRangeInput): OccurrenceRange {
  const range: OccurrenceRange = {
    fromDateKey: input.fromDateKey,
    toDateKey: input.toDateKey,
    days: [],
    occurrences: [],
    conflicts: [],
    truncated: false,
  }
  if (!isDateKey(input.fromDateKey) || !isDateKey(input.toDateKey)) return range
  if (input.fromDateKey > input.toDateKey) return range

  let cursor = input.fromDateKey
  for (let count = 0; count < OCCURRENCE_MAX_RANGE_DAYS; count += 1) {
    if (cursor > input.toDateKey) break
    const day = resolveOccurrencesForDate({ ...input, dateKey: cursor })
    range.days.push(day)
    range.occurrences.push(...day.occurrences)
    range.conflicts.push(...day.conflicts)
    cursor = addDateKeyDays(cursor, 1)
  }

  range.truncated = cursor <= input.toDateKey
  return range
}

export type ScheduleChangeInput = {
  dateKey: string
  now: Date
  hasAttendance: boolean
  occurrence: Occurrence | null
}

/**
 * Política de cambios de horario para el mismo día:
 * - nunca sobre fechas pasadas,
 * - nunca si ya hay asistencias,
 * - nunca después del cierre del registro,
 * - en fechas futuras siempre se permite (con auditoría),
 * - el mismo día se permite antes del cierre y sin asistencias.
 */
export function canChangeScheduleSameDay(input: ScheduleChangeInput): OccurrenceChangeDecision {
  if (!isDateKey(input.dateKey)) {
    return { allowed: false, reason: 'not-scheduled', auditRequired: false }
  }

  const today = limaDateParts(input.now).dateKey
  if (input.dateKey < today) {
    return { allowed: false, reason: 'historical', auditRequired: false }
  }
  if (input.hasAttendance) {
    return { allowed: false, reason: 'attendance-exists', auditRequired: false }
  }
  if (input.dateKey > today) {
    return { allowed: true, auditRequired: true }
  }
  if (!input.occurrence) {
    return { allowed: false, reason: 'not-scheduled', auditRequired: false }
  }
  if (input.occurrence.status === 'cancelada') {
    return { allowed: false, reason: 'cancelled', auditRequired: false }
  }
  if (input.now.getTime() >= input.occurrence.registrationClosesAt.getTime()) {
    return { allowed: false, reason: 'session-closed', auditRequired: false }
  }

  return { allowed: true, auditRequired: true }
}
