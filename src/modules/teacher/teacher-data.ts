export type TeacherSection =
  | 'resumen'
  | 'cursos'
  | 'estudiantes'
  | 'horarios'
  | 'asistencia'
  | 'reportes'
  | 'qr'

export type TeacherStats = {
  courses: number
  students: number
  sessions: number
  closedSessions: number
  todaySessions: number
  today: {
    present: number
    late: number
    absent: number
    justified: number
    pending: number
    expected: number
    recorded: number
    rate: number
  }
}

export type TeacherCourseView = {
  id: string
  code: string
  name: string
  period: string
  cycle: string
  section: string
  status: string
  studentCount: number
  sessionCount: number
  lastSessionDate: string | null
}

export type TeacherStudentView = {
  id: string
  code: string
  fullName: string
  email: string
  program: string
  status: string
  courseIds: string[]
  courseLabels: string[]
}

export type TeacherScheduleView = {
  id: string
  courseId: string
  courseCode: string
  courseName: string
  dayOfWeek: number
  startTime: string
  endTime: string
  classroom: string
  validFrom: string
  validTo: string | null
  status: string
}

export type TeacherSessionView = {
  id: string
  courseId: string
  courseCode: string
  courseName: string
  scheduleId: string
  dateKey: string
  startsAt: string
  closesAt: string
  status: string
  enrolled: number
  present: number
  late: number
  absent: number
  justified: number
  pending: number
}

export type TeacherSettingsView = {
  presentMinutes: number
  lateMinutes: number
  qrWindowSeconds: number
  timezone: string
}

export type TeacherPanelSnapshot = {
  todayKey: string
  stats: TeacherStats
  courses: TeacherCourseView[]
  students: TeacherStudentView[]
  schedules: TeacherScheduleView[]
  sessions: TeacherSessionView[]
  settings: TeacherSettingsView | null
}

export type TeacherSessionDetail = {
  session: TeacherSessionView
  rows: TeacherAttendanceRow[]
}

export type TeacherAttendanceRow = {
  studentId: string
  code: string
  fullName: string
  program: string
  status: 'presente' | 'tardanza' | 'ausente' | 'justificado' | 'sin-registro'
  origin: 'qr' | 'manual' | 'automatico' | null
  markedAt: string | null
}

export type TeacherActionResponse = {
  message: string
  sessionId?: string
  preparation?: {
    dateKey: string
    created: number
    existing: number
    skipped: number
  }
}
