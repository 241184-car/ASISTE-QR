import type { GlobalConfig } from 'payload'
import { adminOnly, staffOnly } from '@/backend/access/app-access'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'

export const AttendanceSettings: GlobalConfig = {
  slug: 'attendance-settings',
  label: 'Configuración de asistencia',
  admin: {
    group: 'Asistencia',
  },
  access: {
    read: staffOnly,
    update: adminOnly,
  },
  fields: [
    {
      name: 'timezone',
      label: 'Zona horaria oficial',
      type: 'select',
      required: true,
      defaultValue: ATTENDANCE_DEFAULTS.timezone,
      options: [{ label: 'America/Lima (UTC-5)', value: 'America/Lima' }],
    },
    {
      name: 'presentMinutes',
      label: 'Ventana de presente (minutos)',
      type: 'number',
      required: true,
      min: 1,
      max: 60,
      defaultValue: ATTENDANCE_DEFAULTS.presentMinutes,
    },
    {
      name: 'lateMinutes',
      label: 'Ventana de tardanza (minutos)',
      type: 'number',
      required: true,
      min: 1,
      max: 60,
      defaultValue: ATTENDANCE_DEFAULTS.lateMinutes,
    },
    {
      name: 'qrLifetimeSeconds',
      label: 'Vigencia del QR (segundos)',
      type: 'number',
      required: true,
      min: 15,
      max: 300,
      defaultValue: ATTENDANCE_DEFAULTS.qrLifetimeSeconds,
    },
    {
      name: 'preparationLeadMinutes',
      label: 'Preparar antes del inicio (minutos)',
      type: 'number',
      required: true,
      min: 1,
      max: 120,
      defaultValue: ATTENDANCE_DEFAULTS.preparationLeadMinutes,
    },
    {
      name: 'automationEnabled',
      label: 'Automatización habilitada',
      type: 'checkbox',
      required: true,
      defaultValue: true,
    },
  ],
}
