import {
  validateOccurrenceInputs,
  type ValidatedOccurrenceInputs,
} from '@/shared/attendance/occurrence-input'
import type {
  AcademicCalendarRecord,
  ScheduleExceptionRecord,
  ScheduleVersionRecord,
} from '@/shared/models/scheduling'

/**
 * Converts defensive Firestore mapper output into the pure resolver contract.
 * Inactive calendar entries are intentionally excluded.
 */
export function prepareOccurrenceInputs(input: {
  versions: readonly ScheduleVersionRecord[]
  calendar?: readonly AcademicCalendarRecord[]
  exceptions?: readonly ScheduleExceptionRecord[]
}): ValidatedOccurrenceInputs {
  return validateOccurrenceInputs({
    versions: input.versions.map(
      ({
        scheduleId,
        version,
        courseId,
        teacherUid,
        dayOfWeek,
        startTime,
        endTime,
        classroom,
        validFrom,
        validTo,
        status,
      }) => ({
        scheduleId,
        version,
        courseId,
        teacherUid,
        dayOfWeek,
        startTime,
        endTime,
        classroom,
        validFrom,
        validTo,
        status,
      }),
    ),
    calendar: (input.calendar ?? [])
      .filter((entry) => entry.active)
      .map(({ dateKey, kind, courseIds, reason }) => ({
        dateKey,
        kind,
        courseIds,
        reason,
      })),
    exceptions: (input.exceptions ?? []).map(
      ({ scheduleId, dateKey, type, newDateKey, newStartTime, newEndTime, classroom, reason }) => ({
        scheduleId,
        dateKey,
        type,
        ...(newDateKey !== null ? { newDateKey } : {}),
        ...(newStartTime !== null ? { newStartTime } : {}),
        ...(newEndTime !== null ? { newEndTime } : {}),
        ...(classroom !== null ? { classroom } : {}),
        reason,
      }),
    ),
  })
}
