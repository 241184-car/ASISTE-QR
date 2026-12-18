import 'server-only'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { mapAttendanceSettings } from '@/backend/modules/academic/services/mappers'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import { ATTENDANCE_SETTINGS_DOC, SETTINGS_COLLECTION } from '@/shared/models/collections'

export type AttendanceWindowSettings = {
  presentMinutes: number
  lateMinutes: number
  qrWindowSeconds: number
}

/** Lee la configuración de asistencia con respaldo en los valores canónicos. */
export async function readAttendanceWindowSettings(): Promise<AttendanceWindowSettings> {
  const snapshot = await getAdminFirestore()
    .collection(SETTINGS_COLLECTION)
    .doc(ATTENDANCE_SETTINGS_DOC)
    .get()
  const settings = snapshot.exists ? mapAttendanceSettings(snapshot.data()) : null
  return {
    presentMinutes: settings?.presentMinutes ?? ATTENDANCE_DEFAULTS.presentMinutes,
    lateMinutes: settings?.lateMinutes ?? ATTENDANCE_DEFAULTS.lateMinutes,
    qrWindowSeconds: settings?.qrWindowSeconds ?? ATTENDANCE_DEFAULTS.qrLifetimeSeconds,
  }
}
