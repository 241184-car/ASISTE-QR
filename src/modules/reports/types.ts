import type { AttendanceOrigin, AttendanceStatus, SessionStatus } from '@/shared/models/academic'

export type AttendanceReportStatus = AttendanceStatus | 'pendiente'

export type AttendanceReportCounts = Record<AttendanceReportStatus, number>

export type AttendanceReportFilters = {
  fromDate: string
  toDate: string
  courseId: string | null
  academicPeriod: string | null
}

export type AttendanceReportRosterRow = {
  studentId: string
  studentCode: string
  studentName: string
  program: string
  status: AttendanceReportStatus
  attendanceId: string | null
  origin: AttendanceOrigin | null
  markedAt: string | null
}

export type AttendanceReportSession = {
  id: string
  courseId: string
  courseCode: string
  courseName: string
  academicPeriod: string
  teacherUid: string
  teacherName: string
  dateKey: string
  startsAt: string
  closesAt: string
  status: SessionStatus
  counts: AttendanceReportCounts
  attendanceRate: number
  absencesGeneratedAt: string | null
  canGenerateAbsences: boolean
  roster: AttendanceReportRosterRow[]
}

export type AttendanceReportCourseSummary = {
  courseId: string
  courseCode: string
  courseName: string
  academicPeriod: string
  teacherUid: string
  teacherName: string
  sessions: number
  counts: AttendanceReportCounts
  attendanceRate: number
}

export type AttendanceReportTeacherSummary = {
  teacherUid: string
  teacherName: string
  courses: number
  sessions: number
  counts: AttendanceReportCounts
  attendanceRate: number
}

export type AttendanceReportStudentSummary = {
  studentId: string
  studentCode: string
  studentName: string
  program: string
  courses: number
  counts: AttendanceReportCounts
  attendanceRate: number
}

export type AttendanceReportPeriodSummary = {
  academicPeriod: string
  courses: number
  sessions: number
  counts: AttendanceReportCounts
  attendanceRate: number
}

export type AttendanceReportData = {
  todayKey: string
  generatedAt: string
  filters: AttendanceReportFilters
  summary: {
    sessions: number
    students: number
    eligibleOccurrences: number
    counts: AttendanceReportCounts
    attendanceRate: number
  }
  courses: AttendanceReportCourseSummary[]
  teachers: AttendanceReportTeacherSummary[]
  students: AttendanceReportStudentSummary[]
  periods: AttendanceReportPeriodSummary[]
  sessions: AttendanceReportSession[]
}
