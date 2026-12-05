import type { QrData } from '@/modules/qr/components/qr-console'
import type { AppRole } from '@/shared/types/roles'

type TextFields<Keys extends string> = Record<Keys, string>
type AttendanceCounts = { present: number; late: number; absent: number }

export type DashboardData = {
  user: TextFields<'id' | 'name' | 'email'> & { role: AppRole }
  settings: {
    timezone: string
    presentMinutes: number
    lateMinutes: number
    qrLifetimeSeconds: number
    preparationLeadMinutes: number
    automationEnabled: boolean
  }
  totals: AttendanceCounts &
    Record<'enrollments' | 'students' | 'courses' | 'activeSessions' | 'percentage', number>
  chart: { label: string; value: number }[]
  courses: (TextFields<'id' | 'code' | 'name' | 'teacher' | 'section' | 'period' | 'status'> & {
    cycle: number
  })[]
  people: TextFields<'id' | 'name' | 'email' | 'role' | 'status'>[]
  sessions: (TextFields<
    | 'id'
    | 'title'
    | 'course'
    | 'startsAt'
    | 'endsAt'
    | 'status'
    | 'presentUntil'
    | 'registrationClosesAt'
    | 'automationStatus'
    | 'automationError'
    | 'source'
  > & { counts: AttendanceCounts })[]
  schedules: (TextFields<'id' | 'course' | 'day' | 'time' | 'classroom'> & { automatic: boolean })[]
  attendance: TextFields<
    'id' | 'student' | 'course' | 'session' | 'status' | 'date' | 'validationId'
  >[]
  events: (TextFields<'id' | 'name' | 'venue' | 'startsAt' | 'status'> & { capacity: number })[]
  notifications: (TextFields<'id' | 'title' | 'message' | 'type' | 'createdAt'> & {
    read: boolean
  })[]
  automations: (TextFields<'id' | 'name' | 'kind' | 'cron' | 'lastRunAt'> & {
    enabled: boolean
    lastResult: Record<string, number> | null
  })[]
  calendar: (TextFields<'id' | 'date' | 'kind' | 'reason'> & { active: boolean })[]
  qr: QrData
}
