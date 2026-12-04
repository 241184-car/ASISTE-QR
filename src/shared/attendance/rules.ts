export const ATTENDANCE_TIMEZONE = 'America/Lima'

export const LIMA_DAY_NAMES = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
] as const

export type AttendanceClassification = 'not_started' | 'presente' | 'tardanza' | 'cerrado'

export function limaDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ATTENDANCE_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
  }).formatToParts(date)
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value || ''
  const weekdayIndex = new Date(
    `${value('year')}-${value('month')}-${value('day')}T12:00:00Z`,
  ).getUTCDay()

  return {
    dateKey: `${value('year')}-${value('month')}-${value('day')}`,
    dayName: LIMA_DAY_NAMES[weekdayIndex],
  }
}

export function limaDateTime(dateKey: string, time: string) {
  const normalized = /^\d{2}:\d{2}$/.test(time) ? `${time}:00` : time
  return new Date(`${dateKey}T${normalized}-05:00`)
}

export function attendanceWindow(startsAt: Date, presentMinutes: number, lateMinutes: number) {
  const presentUntil = new Date(startsAt.getTime() + presentMinutes * 60_000)
  const registrationClosesAt = new Date(presentUntil.getTime() + lateMinutes * 60_000)
  return { presentUntil, registrationClosesAt }
}

export function classifyAttendance(
  startsAt: Date,
  serverNow: Date,
  presentMinutes: number,
  lateMinutes: number,
): AttendanceClassification {
  if (serverNow.getTime() < startsAt.getTime()) return 'not_started'
  const { presentUntil, registrationClosesAt } = attendanceWindow(
    startsAt,
    presentMinutes,
    lateMinutes,
  )
  if (serverNow.getTime() < presentUntil.getTime()) return 'presente'
  if (serverNow.getTime() < registrationClosesAt.getTime()) return 'tardanza'
  return 'cerrado'
}

export function isTokenUsable(active: boolean, expiresAt: Date, serverNow: Date) {
  return active && expiresAt.getTime() > serverNow.getTime()
}

export function missingStudentIds(enrolledIds: string[], recordedIds: string[]) {
  const recorded = new Set(recordedIds)
  return [...new Set(enrolledIds)].filter((id) => !recorded.has(id))
}

export function canGenerateAbsences(status: string, automationStatus?: string | null) {
  return status === 'activa' && automationStatus !== 'error'
}

export type DemoStartMode = 'ahora' | 'tardanza' | 'cerrado'

/**
 * Controlled start time for a DEMO session.
 *
 * The session is a real record created through Payload; only its `startsAt`
 * is shifted so the punctuality windows can be demonstrated without waiting
 * 20 real minutes. The resulting attendance is still classified and stored by
 * the normal server rules.
 */
export function demoSessionStart(
  now: Date,
  mode: DemoStartMode,
  presentMinutes: number,
  lateMinutes: number,
) {
  if (mode === 'tardanza') {
    return new Date(now.getTime() - (presentMinutes + 1) * 60_000)
  }
  if (mode === 'cerrado') {
    return new Date(now.getTime() - (presentMinutes + lateMinutes + 1) * 60_000)
  }
  return new Date(now.getTime())
}

export function clampInteger(value: unknown, min: number, max: number, fallback: number) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}
