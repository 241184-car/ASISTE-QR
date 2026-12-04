'use server'

import config from '@payload-config'
import { getPayload } from 'payload'
import { appAuth } from '@/backend/auth/app-auth'

export type AttendanceSettingsState = {
  ok: boolean
  message?: string
  errors?: Record<string, string>
}

const readInteger = (
  formData: FormData,
  name: string,
  min: number,
  max: number,
  errors: Record<string, string>,
) => {
  const value = Number(formData.get(name))
  if (!Number.isInteger(value) || value < min || value > max) {
    errors[name] = `Debe ser un número entero entre ${min} y ${max}.`
  }
  return value
}

export async function updateAttendanceSettings(
  _previous: AttendanceSettingsState,
  formData: FormData,
): Promise<AttendanceSettingsState> {
  const user = await appAuth.currentUser()
  if (!user || user.role !== 'administrador') {
    return { ok: false, message: 'No tienes permisos para modificar esta configuración.' }
  }

  const errors: Record<string, string> = {}
  const presentMinutes = readInteger(formData, 'presentMinutes', 1, 60, errors)
  const lateMinutes = readInteger(formData, 'lateMinutes', 1, 60, errors)
  const qrLifetimeSeconds = readInteger(formData, 'qrLifetimeSeconds', 15, 300, errors)
  const preparationLeadMinutes = readInteger(formData, 'preparationLeadMinutes', 1, 120, errors)
  if (Object.keys(errors).length) return { ok: false, errors }

  const payload = await getPayload({ config })
  await payload.updateGlobal({
    slug: 'attendance-settings',
    overrideAccess: false,
    user,
    data: {
      timezone: 'America/Lima',
      presentMinutes,
      lateMinutes,
      qrLifetimeSeconds,
      preparationLeadMinutes,
      automationEnabled: formData.get('automationEnabled') === 'on',
    },
  })
  await payload.create({
    collection: 'auditoria',
    overrideAccess: true,
    data: {
      actor: user.id,
      action: 'CONFIGURACION_ASISTENCIA_ACTUALIZADA',
      resource: 'attendance-settings',
      details: {
        presentMinutes,
        lateMinutes,
        qrLifetimeSeconds,
        preparationLeadMinutes,
        automationEnabled: formData.get('automationEnabled') === 'on',
      },
    },
  })

  return { ok: true, message: 'Configuración guardada correctamente.' }
}
