import 'server-only'
import { readAttendanceSettingsDocument } from '@/backend/lib/session-store'
import { mapAttendanceSettings } from '@/backend/modules/academic/services/mappers'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'

export type AttendanceWindowSettings = {
  presentMinutes: number
  lateMinutes: number
  qrWindowSeconds: number
}

/** Lee la configuración de asistencia con respaldo en los valores canónicos. */
export async function readAttendanceWindowSettings(): Promise<AttendanceWindowSettings> {
  const snapshot = await readAttendanceSettingsDocument()
  const settings = snapshot.exists ? mapAttendanceSettings(snapshot.data) : null
  return {
    presentMinutes: settings?.presentMinutes ?? ATTENDANCE_DEFAULTS.presentMinutes,
    lateMinutes: settings?.lateMinutes ?? ATTENDANCE_DEFAULTS.lateMinutes,
    qrWindowSeconds: settings?.qrWindowSeconds ?? ATTENDANCE_DEFAULTS.qrLifetimeSeconds,
  }
}
