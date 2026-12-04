import 'server-only'

import { randomUUID } from 'node:crypto'
import config from '@payload-config'
import { getPayload } from 'payload'
import { classifyAttendance, isTokenUsable } from '@/shared/attendance/rules'
import { validateQrToken } from '@/backend/validations/attendance'
import type { AttendanceRegisterResponse } from '@/shared/types/api'

type Student = { id: string }

export type RegisterAttendanceInput = {
  user: Student
  token: unknown
  headers: Headers
}

export type RegisterAttendanceResult = {
  status: number
  body: AttendanceRegisterResponse
}

const relationId = (value: unknown) => {
  if (value && typeof value === 'object' && 'id' in value)
    return String((value as { id: unknown }).id)
  return String(value)
}

const failure = (message: string, status: number): RegisterAttendanceResult => ({
  status,
  body: { ok: false, message },
})

/**
 * Attendance engine (single source of truth).
 *
 * Security contract:
 * - Only the authenticated student may register their own attendance.
 * - The punctuality window is computed on the server with `America/Lima`.
 * - Expired, inactive and already-used tokens are rejected.
 * - Enrollment is verified before writing, so a QR cannot be used by outsiders.
 */
export async function registerAttendance({
  user,
  token: rawToken,
  headers,
}: RegisterAttendanceInput): Promise<RegisterAttendanceResult> {
  const tokenValidation = validateQrToken(rawToken)
  if (!tokenValidation.ok) {
    return failure(tokenValidation.message, tokenValidation.status)
  }

  const token = tokenValidation.token
  const payload = await getPayload({ config })
  const now = new Date()

  const qrResult = await payload.find({
    collection: 'codigos-qr',
    overrideAccess: true,
    limit: 1,
    where: {
      and: [{ token: { equals: token } }, { active: { equals: true } }],
    },
  })
  const qr = qrResult.docs[0]
  if (!qr || !isTokenUsable(Boolean(qr.active), new Date(qr.expiresAt), now)) {
    return failure('El código expiró o ya fue invalidado.', 410)
  }

  const sessionId = relationId(qr.session)
  const session = await payload.findByID({
    collection: 'sesiones',
    id: sessionId,
    overrideAccess: true,
    depth: 0,
  })
  const settings = await payload.findGlobal({
    slug: 'attendance-settings',
    overrideAccess: true,
  })

  const classification = classifyAttendance(
    new Date(session.startsAt),
    now,
    Number(session.toleranceMinutes || settings.presentMinutes || 10),
    Number(session.lateMinutes || settings.lateMinutes || 10),
  )
  if (
    session.status !== 'activa' ||
    classification === 'not_started' ||
    classification === 'cerrado'
  ) {
    return failure('La sesión no está abierta.', 409)
  }

  const courseId = relationId(session.course)
  const enrolled = await payload.count({
    collection: 'matriculas',
    overrideAccess: true,
    where: {
      and: [
        { student: { equals: user.id } },
        { course: { equals: courseId } },
        { status: { equals: 'activo' } },
      ],
    },
  })
  if (!enrolled.totalDocs) {
    return failure('No tienes matrícula activa en este curso.', 403)
  }

  const existing = await payload.count({
    collection: 'asistencias',
    overrideAccess: true,
    where: {
      and: [{ student: { equals: user.id } }, { session: { equals: session.id } }],
    },
  })
  if (existing.totalDocs) {
    await payload.create({
      collection: 'auditoria',
      overrideAccess: true,
      data: {
        actor: user.id,
        action: 'ASISTENCIA_DUPLICADA_RECHAZADA',
        resource: 'asistencias',
        resourceId: String(session.id),
      },
    })
    return failure('Tu asistencia ya fue registrada.', 409)
  }

  const attendanceStatus = classification

  try {
    const record = await payload.create({
      collection: 'asistencias',
      overrideAccess: false,
      user: user as never,
      data: {
        key: `${user.id}:${session.id}`,
        student: user.id,
        session: session.id,
        registeredAt: now.toISOString(),
        attendanceStatus,
        validationId: randomUUID(),
        technical: {
          source: 'qr',
          userAgent: headers.get('user-agent')?.slice(0, 240),
          forwardedFor: headers.get('x-forwarded-for')?.split(',')[0]?.trim(),
        },
      },
    })
    return {
      status: 200,
      body: {
        ok: true,
        message:
          attendanceStatus === 'presente' ? 'Asistencia registrada.' : 'Tardanza registrada.',
        status: attendanceStatus,
        validationId: record.validationId,
        registeredAt: record.registeredAt,
      },
    }
  } catch {
    return failure('No se pudo registrar o el registro ya existe.', 409)
  }
}
