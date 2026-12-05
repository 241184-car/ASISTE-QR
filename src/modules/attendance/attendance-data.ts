import type { AttendanceStatus } from '@/shared/models/academic'

export type QrLocationInput = {
  latitude: number
  longitude: number
  accuracy?: number
}

export type QrLocationStatus =
  | 'dentro'
  | 'cerca'
  | 'fuera'
  | 'no_disponible'
  | 'no_configurado'

export type QrSessionSummary = {
  id: string
  courseId: string
  courseName: string
  dateKey: string
  startsAt: string
  closesAt: string
  presentUntil: string
  registrationClosesAt: string
  status: string
  locationMode: 'advisory' | 'enforce'
}

export type QrTokenResponse = {
  token: string
  slot: number
  expiresAt: string
  serverTime: string
  windowSeconds: number
  session: QrSessionSummary
}

export type QrScanResponse = {
  ok: true
  alreadyRegistered: boolean
  attendanceId: string
  status: AttendanceStatus
  markedAt: string
  message: string
  locationStatus: QrLocationStatus
}
