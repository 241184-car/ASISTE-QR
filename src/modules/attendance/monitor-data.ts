import type { OccurrenceStatus } from '@/shared/attendance/occurrences'

/**
 * Tramo de asistencia calculado por el servidor para una ocurrencia. Las
 * ocurrencias futuras se marcan como `programada`; las que ya cerraron su
 * registro se muestran como `cerrado` mientras el bloque sigue vigente.
 */
export type MonitorTramo = 'programada' | 'presente' | 'tardanza' | 'cerrado'

export type MonitorSessionView = {
  sessionId: string
  scheduleId: string
  courseId: string
  courseCode: string
  courseName: string
  section: string
  period: string
  teacherUid: string
  dateKey: string
  startsAt: string
  endsAt: string
  presentUntil: string
  registrationClosesAt: string
  classroom: string
  status: OccurrenceStatus
  tramo: MonitorTramo
  locationMode: 'advisory' | 'enforce'
}

export type MonitorSnapshot = {
  now: string
  dateKey: string
  timezone: string
  settings: {
    presentMinutes: number
    lateMinutes: number
    qrWindowSeconds: number
    timezone: string
  }
  active: MonitorSessionView[]
  closed: MonitorSessionView[]
  upcoming: MonitorSessionView[]
  nextOccurrence: MonitorSessionView | null
}
