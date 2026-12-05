export type ScheduleVersionRecord = {
  id: string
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
  createdAt: Date
  createdBy: string | null
  updatedAt: Date
  updatedBy: string | null
}

export const ACADEMIC_CALENDAR_KINDS = ['feriado', 'no-laborable'] as const
export type AcademicCalendarKind = (typeof ACADEMIC_CALENDAR_KINDS)[number]

export type AcademicCalendarRecord = {
  id: string
  dateKey: string
  kind: AcademicCalendarKind
  courseIds: string[]
  reason: string
  active: boolean
  createdAt: Date
  createdBy: string
  updatedAt: Date
  updatedBy: string
}

export const SCHEDULE_EXCEPTION_TYPES = ['cancelada', 'reprogramada'] as const
export type ScheduleExceptionType = (typeof SCHEDULE_EXCEPTION_TYPES)[number]

export type ScheduleExceptionRecord = {
  id: string
  scheduleId: string
  dateKey: string
  type: ScheduleExceptionType
  newDateKey: string | null
  newStartTime: string | null
  newEndTime: string | null
  classroom: string | null
  reason: string
  createdAt: Date
  createdBy: string
}

export const SCHEDULE_AUDIT_TARGETS = [
  'schedule-version',
  'schedule-exception',
  'academic-calendar',
] as const
export type ScheduleAuditTarget = (typeof SCHEDULE_AUDIT_TARGETS)[number]

export const SCHEDULE_AUDIT_ACTIONS = [
  'version-created',
  'exception-created',
  'calendar-entry-created',
] as const
export type ScheduleAuditAction = (typeof SCHEDULE_AUDIT_ACTIONS)[number]

export const SCHEDULE_AUDIT_ROLES = ['administrador', 'docente'] as const
export type ScheduleAuditRole = (typeof SCHEDULE_AUDIT_ROLES)[number]

export type ScheduleAuditEntry = {
  id: string
  target: ScheduleAuditTarget
  targetId: string
  action: ScheduleAuditAction
  actorUid: string
  actorRole: ScheduleAuditRole
  scheduleId: string | null
  courseId: string | null
  previousVersion: number | null
  version: number | null
  effectiveFrom: string | null
  dateKey: string | null
  reason: string
  createdAt: Date
}

const oneOf =
  <T extends string>(allowed: readonly T[]) =>
  (value: unknown): value is T =>
    typeof value === 'string' && (allowed as readonly string[]).includes(value)

export const isAcademicCalendarKind = oneOf(ACADEMIC_CALENDAR_KINDS)
export const isScheduleExceptionType = oneOf(SCHEDULE_EXCEPTION_TYPES)
export const isScheduleAuditTarget = oneOf(SCHEDULE_AUDIT_TARGETS)
export const isScheduleAuditAction = oneOf(SCHEDULE_AUDIT_ACTIONS)
export const isScheduleAuditRole = oneOf(SCHEDULE_AUDIT_ROLES)
