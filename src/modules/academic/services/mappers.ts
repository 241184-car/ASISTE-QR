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
  type AttendanceRecord,
  type AttendanceSettings,
  type ClassSession,
  type Course,
  type Enrollment,
  type Schedule,
  type StudentProfile,
  type TeacherProfile,
} from '@/shared/models/academic'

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

function requiredText(raw: Raw, key: string): string {
  const value = text(raw, key)
  if (value === null) throw new Error(`Campo de texto faltante: ${key}`)
  return value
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
    status: requiredEnum(data, 'status', isCourseStatus, 'estado'),
    createdAt: date(data, 'createdAt'),
    updatedAt: date(data, 'updatedAt'),
  }))
}

export function mapEnrollment(id: string, data: unknown): Enrollment | null {
  if (!isRaw(data)) return null
  return attempt(() => ({
    id,
    courseId: requiredText(data, 'courseId'),
    studentId: requiredText(data, 'studentId'),
    teacherUid: requiredText(data, 'teacherUid'),
    status: requiredEnum(data, 'status', isEnrollmentStatus, 'estado'),
    enrolledAt: date(data, 'enrolledAt'),
    createdAt: date(data, 'createdAt'),
    updatedAt: date(data, 'updatedAt'),
  }))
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
