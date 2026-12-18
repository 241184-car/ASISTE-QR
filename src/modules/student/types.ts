export type StudentSection =
  | 'resumen'
  | 'cursos'
  | 'asistencia'
  | 'perfil'
  | 'notificaciones'
  | 'qr'

export type StudentProfileView = {
  uid: string
  fullName: string
  email: string
  code: string
  program: string
  status: string
  photoUrl: string | null
  memberSince: string
  emailVerified: boolean
  hasAcademicProfile: boolean
}

export type StudentStats = {
  courses: number
  totalRecords: number
  attended: number
  present: number
  late: number
  absent: number
  justified: number
  attendanceRate: number
  unreadNotifications: number
}

export type StudentScheduleView = {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  classroom: string
  status: string
}

export type StudentCourseView = {
  id: string
  code: string
  name: string
  period: string
  cycle: string
  section: string
  status: string
  teacherName: string
  teacherEmail: string
  teacherDepartment: string
  enrollmentStatus: string
  enrolledAt: string
  schedules: StudentScheduleView[]
  totalRecords: number
  present: number
  late: number
  absent: number
  justified: number
  attendanceRate: number
}

export type StudentAttendanceView = {
  id: string
  sessionId: string
  courseId: string
  courseCode: string
  courseName: string
  dateKey: string
  status: 'presente' | 'tardanza' | 'ausente' | 'justificado'
  origin: 'qr' | 'manual' | 'automatico'
  markedAt: string
  sessionStatus: string | null
  startsAt: string | null
  closesAt: string | null
}

export type StudentNotificationView = {
  id: string
  title: string
  body: string
  type: 'sistema' | 'curso' | 'asistencia'
  read: boolean
  createdAt: string
}

export type StudentQrAvailability = 'proximo' | 'presente' | 'tardanza' | 'cerrado'

export type StudentQrSessionView = {
  id: string
  courseId: string
  courseCode: string
  courseName: string
  classroom: string
  dateKey: string
  startsAt: string
  closesAt: string
  presentUntil: string
  registrationClosesAt: string
  availability: StudentQrAvailability
  secondsRemaining: number
  canScan: boolean
}

export type StudentSettingsView = {
  presentMinutes: number
  lateMinutes: number
  qrWindowSeconds: number
  timezone: string
}

export type StudentPanelSnapshot = {
  todayKey: string
  now: string
  profile: StudentProfileView | null
  stats: StudentStats
  courses: StudentCourseView[]
  attendance: StudentAttendanceView[]
  notifications: StudentNotificationView[]
  activeSessions: StudentQrSessionView[]
  settings: StudentSettingsView | null
}

export type StudentActionResponse = {
  message: string
  updated?: number
}

export type StudentEnrollResponse = {
  ok: true
  id: string
  courseId: string
  courseCode: string
  courseName: string
  created: boolean
  reactivated: boolean
  message: string
}
