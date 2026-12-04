'use server'

import config from '@payload-config'
import { getPayload } from 'payload'
import { appAuth } from '@/backend/auth/app-auth'

const relationId = (value: unknown) => {
  if (value && typeof value === 'object' && 'id' in value) return String(value.id)
  return String(value)
}

export async function correctAttendance(id: string, attendanceStatus: string) {
  const user = await appAuth.currentUser()
  if (!user || !['administrador', 'docente'].includes(String(user.role))) {
    return { ok: false, message: 'No autorizado.' }
  }
  if (!['presente', 'tardanza', 'ausente', 'justificado'].includes(attendanceStatus)) {
    return { ok: false, message: 'Estado no válido.' }
  }

  const payload = await getPayload({ config })
  const attendance = await payload.findByID({
    collection: 'asistencias',
    id,
    overrideAccess: true,
    depth: 1,
  })
  const session =
    attendance.session && typeof attendance.session === 'object'
      ? attendance.session
      : await payload.findByID({
          collection: 'sesiones',
          id: relationId(attendance.session),
          overrideAccess: true,
          depth: 0,
        })
  if (user.role === 'docente' && relationId(session.teacher) !== String(user.id)) {
    return { ok: false, message: 'Solo puedes corregir asistencias de tus sesiones.' }
  }

  await payload.update({
    collection: 'asistencias',
    id,
    overrideAccess: false,
    user,
    data: { attendanceStatus: attendanceStatus as never },
  })
  return { ok: true, message: 'Asistencia corregida y auditada.' }
}

export type CalendarState = { ok: boolean; message?: string }

export async function createCalendarException(
  _previous: CalendarState,
  formData: FormData,
): Promise<CalendarState> {
  const user = await appAuth.currentUser()
  if (!user || user.role !== 'administrador') {
    return { ok: false, message: 'No autorizado.' }
  }
  const date = String(formData.get('date') || '')
  const kind = String(formData.get('kind') || '')
  const reason = String(formData.get('reason') || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !reason) {
    return { ok: false, message: 'Completa la fecha y el motivo.' }
  }
  if (!['feriado', 'cancelacion', 'suspension'].includes(kind)) {
    return { ok: false, message: 'Tipo de excepción no válido.' }
  }

  const payload = await getPayload({ config })
  await payload.create({
    collection: 'calendario-academico',
    overrideAccess: false,
    user,
    data: {
      date: `${date}T05:00:00.000Z`,
      kind: kind as never,
      reason,
      active: true,
    },
  })
  await payload.create({
    collection: 'auditoria',
    overrideAccess: true,
    data: {
      actor: user.id,
      action: 'EXCEPCION_CALENDARIO_CREADA',
      resource: 'calendario-academico',
      details: { date, kind, reason },
    },
  })
  return { ok: true, message: 'Día no laborable registrado.' }
}
