import type { AppRole } from '@/shared/types/roles'

export const ACCOUNT_STATUSES = ['activo', 'inactivo', 'suspendido', 'pendiente'] as const
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number]

export const COURSE_STATUSES = ['activo', 'cerrado'] as const
export type CourseStatus = (typeof COURSE_STATUSES)[number]

export const ENROLLMENT_STATUSES = ['activo', 'retirado'] as const
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number]

export const SCHEDULE_STATUSES = ['activo', 'inactivo'] as const
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number]

export const SESSION_STATUSES = ['programada', 'activa', 'cerrada'] as const
export type SessionStatus = (typeof SESSION_STATUSES)[number]

export const ATTENDANCE_STATUSES = ['presente', 'tardanza', 'ausente', 'justificado'] as const
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number]

export const ATTENDANCE_ORIGINS = ['qr', 'manual', 'automatico'] as const
export type AttendanceOrigin = (typeof ATTENDANCE_ORIGINS)[number]

export const NOTIFICATION_TYPES = ['sistema', 'curso', 'asistencia'] as const
export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

export type AuditTimestamps = {
  createdAt: Date
  updatedAt: Date
}

/** Perfil de aplicación enlazado al UID de Firebase Auth. Nunca guarda contraseñas. */
export type AppUser = AuditTimestamps & {
  uid: string
  fullName: string
  email: string
  role: AppRole
  status: AccountStatus
  emailVerified: boolean
  legacyId: string | null
}

/** Perfil académico del estudiante. El ID del documento es el UID de Auth. */
export type StudentProfile = AuditTimestamps & {
  uid: string
  code: string
  fullName: string
  email: string
  program: string
  status: AccountStatus
  legacyId: string | null
}

/** Perfil académico del docente. El ID del documento es el UID de Auth. */
export type TeacherProfile = AuditTimestamps & {
  uid: string
  code: string
  fullName: string
  email: string
  department: string
  status: AccountStatus
  legacyId: string | null
}

export type Course = AuditTimestamps & {
  id: string
  code: string
  name: string
  period: string
  cycle: string
  section: string
  teacherUid: string
  enrollmentCode: string
  status: CourseStatus
}

export type EnrollmentPeriod = {
  startedAt: Date
  endedAt: Date | null
}

/**
 * Matrícula. El ID es determinista (`courseId_studentId`) para que Firestore
 * rechace duplicados sin necesidad de consultas previas.
 */
export type Enrollment = AuditTimestamps & {
  id: string
  courseId: string
  studentId: string
  teacherUid: string
  status: EnrollmentStatus
  enrolledAt: Date
  activePeriods: EnrollmentPeriod[]
}

/** `dayOfWeek` usa la convención de JavaScript: 0 = domingo … 6 = sábado. */
export type Schedule = AuditTimestamps & {
  id: string
  courseId: string
  dayOfWeek: number
  startTime: string
  endTime: string
  classroom: string
  validFrom: string
  validTo: string | null
  status: ScheduleStatus
}

/**
 * Ocurrencia de clase. El ID es determinista (`scheduleId_dateKey`) para que un
 * horario no genere dos sesiones el mismo día.
 */
export type ClassSession = AuditTimestamps & {
  id: string
  courseId: string
  scheduleId: string
  teacherUid: string
  dateKey: string
  startsAt: Date
  closesAt: Date
  status: SessionStatus
  openedBy: string | null
  closedAt: Date | null
  automaticallyPrepared: boolean
}

/**
 * Asistencia. El ID es determinista (`sessionId_studentId`) para impedir dos
 * registros del mismo estudiante en la misma sesión.
 */
export type AttendanceRecord = {
  id: string
  sessionId: string
  courseId: string
  studentId: string
  teacherUid: string
  status: AttendanceStatus
  origin: AttendanceOrigin
  markedAt: Date
  validatedBy: string | null
  createdAt: Date
}

export type AttendanceCorrectionAudit = {
  id: string
  attendanceId: string
  sessionId: string
  courseId: string
  studentId: string
  requestId: string
  previousStatus: AttendanceStatus | 'pendiente'
  newStatus: AttendanceStatus
  reason: string
  actorUid: string
  actorRole: 'administrador' | 'docente'
  createdAt: Date
}

export type AppNotification = {
  id: string
  userUid: string
  title: string
  body: string
  type: NotificationType
  read: boolean
  createdAt: Date
}

export type AttendanceSettings = {
  presentMinutes: number
  lateMinutes: number
  qrWindowSeconds: number
  timezone: string
  updatedAt: Date
}

const oneOf =
  <T extends string>(allowed: readonly T[]) =>
  (value: unknown): value is T =>
    typeof value === 'string' && (allowed as readonly string[]).includes(value)

export const isAccountStatus = oneOf(ACCOUNT_STATUSES)
export const isCourseStatus = oneOf(COURSE_STATUSES)
export const isEnrollmentStatus = oneOf(ENROLLMENT_STATUSES)
export const isScheduleStatus = oneOf(SCHEDULE_STATUSES)
export const isSessionStatus = oneOf(SESSION_STATUSES)
export const isAttendanceStatus = oneOf(ATTENDANCE_STATUSES)
export const isAttendanceOrigin = oneOf(ATTENDANCE_ORIGINS)
export const isNotificationType = oneOf(NOTIFICATION_TYPES)
