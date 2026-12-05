import {
  isDateKey,
  isTime,
  limaWeekday,
  selectScheduleVersion,
  type AcademicCalendarEntry,
  type ScheduleException,
  type ScheduleVersion,
} from './occurrences'

export type OccurrenceInputIssueCode =
  | 'invalid-schedule-version'
  | 'duplicate-schedule-version'
  | 'overlapping-schedule-versions'
  | 'invalid-calendar-entry'
  | 'duplicate-calendar-entry'
  | 'invalid-schedule-exception'
  | 'exception-schedule-missing'
  | 'exception-source-not-scheduled'
  | 'reschedule-target-no-version'
  | 'duplicate-schedule-exception'
  | 'duplicate-rescheduled-target'

export type OccurrenceInputIssue = {
  code: OccurrenceInputIssueCode
  key: string
}

export type ValidatedOccurrenceInputs =
  | {
      ok: true
      versions: readonly ScheduleVersion[]
      calendar: readonly AcademicCalendarEntry[]
      exceptions: readonly ScheduleException[]
    }
  | { ok: false; issues: OccurrenceInputIssue[] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value)
}

function timeSeconds(value: string): number {
  const [hours, minutes, seconds = '0'] = value.split(':')
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
}

function validScheduleVersion(value: unknown): value is ScheduleVersion {
  if (!isRecord(value)) return false
  if (
    !isId(value.scheduleId) ||
    typeof value.version !== 'number' ||
    !Number.isSafeInteger(value.version) ||
    value.version < 1 ||
    !isId(value.courseId) ||
    !isId(value.teacherUid) ||
    typeof value.dayOfWeek !== 'number' ||
    !Number.isInteger(value.dayOfWeek) ||
    value.dayOfWeek < 0 ||
    value.dayOfWeek > 6 ||
    !isTime(String(value.startTime ?? '')) ||
    !isTime(String(value.endTime ?? '')) ||
    timeSeconds(String(value.endTime)) <= timeSeconds(String(value.startTime)) ||
    typeof value.classroom !== 'string' ||
    !isDateKey(String(value.validFrom ?? '')) ||
    (value.validTo !== null && !isDateKey(String(value.validTo ?? ''))) ||
    (value.validTo !== null && String(value.validTo) < String(value.validFrom)) ||
    (value.status !== 'activo' && value.status !== 'inactivo')
  ) {
    return false
  }
  return true
}

function validCalendarEntry(value: unknown): value is AcademicCalendarEntry {
  if (!isRecord(value) || !isDateKey(String(value.dateKey ?? ''))) return false
  if (value.kind !== 'feriado' && value.kind !== 'no-laborable') return false
  if (
    value.courseIds !== undefined &&
    (!Array.isArray(value.courseIds) || !value.courseIds.every(isId))
  ) {
    return false
  }
  if (value.reason !== undefined && typeof value.reason !== 'string') return false
  return !Array.isArray(value.courseIds) || new Set(value.courseIds).size === value.courseIds.length
}

function validScheduleException(value: unknown): value is ScheduleException {
  if (!isRecord(value)) return false
  if (
    !isId(value.scheduleId) ||
    !isDateKey(String(value.dateKey ?? '')) ||
    (value.type !== 'cancelada' && value.type !== 'reprogramada') ||
    (value.newDateKey !== undefined && !isDateKey(String(value.newDateKey))) ||
    (value.newStartTime !== undefined && !isTime(String(value.newStartTime))) ||
    (value.newEndTime !== undefined && !isTime(String(value.newEndTime))) ||
    (value.newStartTime !== undefined &&
      value.newEndTime !== undefined &&
      timeSeconds(String(value.newEndTime)) <= timeSeconds(String(value.newStartTime))) ||
    (value.classroom !== undefined && typeof value.classroom !== 'string') ||
    (value.reason !== undefined && typeof value.reason !== 'string')
  ) {
    return false
  }
  return true
}

function rangesOverlap(left: ScheduleVersion, right: ScheduleVersion): boolean {
  const leftEnd = left.validTo ?? '9999-12-31'
  const rightEnd = right.validTo ?? '9999-12-31'
  return left.validFrom <= rightEnd && right.validFrom <= leftEnd
}

/**
 * Rejects ambiguous persisted data before it reaches the occurrence resolver.
 * The resolver remains the single source of occurrence and time calculations.
 */
export function validateOccurrenceInputs(input: {
  versions: readonly unknown[]
  calendar?: readonly unknown[]
  exceptions?: readonly unknown[]
}): ValidatedOccurrenceInputs {
  const issues: OccurrenceInputIssue[] = []
  const versions: ScheduleVersion[] = []
  const calendar: AcademicCalendarEntry[] = []
  const exceptions: ScheduleException[] = []

  input.versions.forEach((value, index) => {
    if (!validScheduleVersion(value)) {
      issues.push({ code: 'invalid-schedule-version', key: String(index) })
      return
    }
    versions.push(value)
  })

  const versionKeys = new Set<string>()
  for (const version of versions) {
    const key = `${version.scheduleId}:${version.version}`
    if (versionKeys.has(key)) issues.push({ code: 'duplicate-schedule-version', key })
    versionKeys.add(key)
  }

  const versionsBySchedule = new Map<string, ScheduleVersion[]>()
  for (const version of versions) {
    if (version.status !== 'activo') continue
    const scheduleVersions = versionsBySchedule.get(version.scheduleId) ?? []
    for (const existing of scheduleVersions) {
      if (rangesOverlap(existing, version)) {
        issues.push({
          code: 'overlapping-schedule-versions',
          key: `${version.scheduleId}:${existing.version}:${version.version}`,
        })
      }
    }
    scheduleVersions.push(version)
    versionsBySchedule.set(version.scheduleId, scheduleVersions)
  }

  ;(input.calendar ?? []).forEach((value, index) => {
    if (!validCalendarEntry(value)) {
      issues.push({ code: 'invalid-calendar-entry', key: String(index) })
      return
    }
    calendar.push(value)
  })

  const calendarKeys = new Set<string>()
  for (const entry of calendar) {
    const key = `${entry.dateKey}:${[...(entry.courseIds ?? [])].sort().join(',')}`
    if (calendarKeys.has(key)) issues.push({ code: 'duplicate-calendar-entry', key })
    calendarKeys.add(key)
  }

  ;(input.exceptions ?? []).forEach((value, index) => {
    if (!validScheduleException(value)) {
      issues.push({ code: 'invalid-schedule-exception', key: String(index) })
      return
    }
    exceptions.push(value)
  })

  const exceptionKeys = new Set<string>()
  const targetKeys = new Set<string>()
  for (const exception of exceptions) {
    const key = `${exception.scheduleId}:${exception.dateKey}`
    if (exceptionKeys.has(key)) issues.push({ code: 'duplicate-schedule-exception', key })
    exceptionKeys.add(key)

    const sourceVersion = selectScheduleVersion(versions, exception.scheduleId, exception.dateKey)
    if (!sourceVersion) {
      issues.push({
        code: 'exception-schedule-missing',
        key,
      })
    } else if (sourceVersion.dayOfWeek !== limaWeekday(exception.dateKey)) {
      issues.push({
        code: 'exception-source-not-scheduled',
        key,
      })
    }

    if (exception.type === 'reprogramada' && exception.newDateKey) {
      const targetKey = `${exception.scheduleId}:${exception.newDateKey}`
      if (targetKeys.has(targetKey)) {
        issues.push({ code: 'duplicate-rescheduled-target', key: targetKey })
      }
      targetKeys.add(targetKey)
      if (!selectScheduleVersion(versions, exception.scheduleId, exception.newDateKey)) {
        issues.push({
          code: 'reschedule-target-no-version',
          key: targetKey,
        })
      }
    }
  }

  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, versions, calendar, exceptions }
}
