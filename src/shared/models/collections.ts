export const COLLECTIONS = {
  users: 'users',
  students: 'students',
  teachers: 'teachers',
  courses: 'courses',
  enrollmentCodes: 'enrollmentCodes',
  enrollmentRateLimits: 'enrollmentRateLimits',
  enrollments: 'enrollments',
  schedules: 'schedules',
  scheduleVersions: 'scheduleVersions',
  academicCalendar: 'academicCalendar',
  scheduleExceptions: 'scheduleExceptions',
  scheduleAudit: 'scheduleAudit',
  sessions: 'sessions',
  attendance: 'attendance',
  attendanceAudit: 'attendanceAudit',
  notifications: 'notifications',
  qrRateLimits: 'qrRateLimits',
} as const

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS]

export const SETTINGS_COLLECTION = 'settings'
export const ATTENDANCE_SETTINGS_DOC = 'attendance'
export const ATTENDANCE_TICK_DOC = 'attendance-tick'
