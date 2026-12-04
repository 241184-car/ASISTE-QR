'use server'

import { randomBytes } from 'node:crypto'
import config from '@payload-config'
import { createPayloadRequest, getPayload } from 'payload'
import { appAuth } from '@/backend/auth/app-auth'
import {
  attendanceWindow,
  clampInteger,
  demoSessionStart,
  type DemoStartMode,
} from '@/shared/attendance/rules'
import { closeAttendanceSession } from '@/backend/jobs/process-attendance'

type StaffUser = NonNullable<Awaited<ReturnType<typeof appAuth.currentUser>>>

type ActionResult =
  | {
      ok: true
      message: string
      sessionId: string
      token: string
      expiresAt: string
      title: string
      courseName: string
      presentUntil: string
      registrationClosesAt: string
    }
  | { ok: false; message: string }

type RotateResult =
  | { ok: true; token: string; expiresAt: string; message: string }
  | { ok: false; message: string }

type CloseResult =
  | { ok: true; message: string; counts?: Record<string, number> }
  | { ok: false; message: string }

const relationId = (value: unknown) => {
  if (value && typeof value === 'object' && 'id' in value) return String(value.id)
  return String(value)
}

const isDemoMode = (value: unknown): value is DemoStartMode =>
  value === 'ahora' || value === 'tardanza' || value === 'cerrado'

async function requireStaff(): Promise<StaffUser | null> {
  const user = await appAuth.currentUser()
  if (!user || !['administrador', 'docente'].includes(String(user.role))) return null
  return user
}

async function loadOwnedSession(
  payload: Awaited<ReturnType<typeof getPayload>>,
  sessionId: string,
  user: StaffUser,
) {
  const session = await payload.findByID({
    collection: 'sesiones',
    id: sessionId,
    overrideAccess: false,
    user,
    depth: 0,
  })
  if (user.role === 'docente' && relationId(session.teacher) !== String(user.id)) {
    throw new Error('Solo puedes operar sesiones asignadas a tu cuenta.')
  }
  return session
}

async function createSessionToken(
  payload: Awaited<ReturnType<typeof getPayload>>,
  user: StaffUser,
  sessionId: string,
  lifetimeSeconds: number,
  now: Date,
) {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + lifetimeSeconds * 1000)
  await payload.create({
    collection: 'codigos-qr',
    overrideAccess: false,
    user,
    data: {
      session: sessionId,
      token,
      expiresAt: expiresAt.toISOString(),
      active: true,
    },
  })
  return { token, expiresAt: expiresAt.toISOString() }
}

/**
 * Creates a real session for the demo. The only artificial part is the start
 * time: choosing "tardanza" or "cerrado" shifts `startsAt` into the past so the
 * punctuality windows can be shown without waiting. Attendance records are
 * still produced by the normal server rules.
 */
export async function startDemoSession(input: {
  courseId?: unknown
  mode?: unknown
  presentMinutes?: unknown
  lateMinutes?: unknown
  qrLifetimeSeconds?: unknown
}): Promise<ActionResult> {
  const user = await requireStaff()
  if (!user) return { ok: false, message: 'No autorizado para iniciar sesiones.' }

  const courseId = typeof input?.courseId === 'string' ? input.courseId : ''
  const mode = isDemoMode(input?.mode) ? input.mode : 'ahora'
  if (!courseId) return { ok: false, message: 'Selecciona un curso.' }

  const payload = await getPayload({ config })
  let course
  try {
    course = await payload.findByID({
      collection: 'cursos',
      id: courseId,
      overrideAccess: false,
      user,
      depth: 1,
    })
  } catch {
    return { ok: false, message: 'El curso seleccionado no existe o no está disponible.' }
  }

  const teacherId = relationId(course.teacher)
  if (!teacherId || teacherId === 'undefined' || teacherId === 'null') {
    return { ok: false, message: 'El curso no tiene un docente responsable asignado.' }
  }
  if (user.role === 'docente' && teacherId !== String(user.id)) {
    return { ok: false, message: 'Solo puedes iniciar sesiones de tus propios cursos.' }
  }

  const presentMinutes = clampInteger(input?.presentMinutes, 1, 60, 10)
  const lateMinutes = clampInteger(input?.lateMinutes, 1, 60, 10)
  const qrLifetimeSeconds = clampInteger(input?.qrLifetimeSeconds, 15, 300, 30)
  const now = new Date()
  const startsAt = demoSessionStart(now, mode, presentMinutes, lateMinutes)
  const endsAt = new Date(now.getTime() + 2 * 60 * 60 * 1000)
  const window = attendanceWindow(startsAt, presentMinutes, lateMinutes)
  const title = `DEMO · ${String(course.name)} · ${now.toISOString().slice(0, 16).replace('T', ' ')}`

  try {
    const session = await payload.create({
      collection: 'sesiones',
      overrideAccess: false,
      user,
      data: {
        title,
        course: courseId,
        teacher: teacherId,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        status: 'activa',
        toleranceMinutes: presentMinutes,
        lateMinutes,
        qrLifetimeSeconds,
        source: 'manual',
        automationStatus: 'activa',
        presentUntil: window.presentUntil.toISOString(),
        registrationClosesAt: window.registrationClosesAt.toISOString(),
        preparedAt: now.toISOString(),
        activatedAt: now.toISOString(),
        summary: { demo: true, mode, timezone: 'America/Lima' },
      },
    })

    const token = await createSessionToken(
      payload,
      user,
      String(session.id),
      qrLifetimeSeconds,
      now,
    )

    await payload.create({
      collection: 'auditoria',
      overrideAccess: true,
      data: {
        actor: user.id,
        action: 'SESION_DEMO_INICIADA',
        resource: 'sesiones',
        resourceId: String(session.id),
        details: { mode, courseId, startsAt: startsAt.toISOString(), presentMinutes, lateMinutes },
      },
    })

    return {
      ok: true,
      message:
        mode === 'ahora'
          ? 'Sesión DEMO iniciada. El QR está listo para escanear.'
          : mode === 'tardanza'
            ? 'Sesión DEMO iniciada en la ventana de tardanza.'
            : 'Sesión DEMO iniciada con el registro ya cerrado.',
      sessionId: String(session.id),
      token: token.token,
      expiresAt: token.expiresAt,
      title,
      courseName: String(course.name),
      presentUntil: window.presentUntil.toISOString(),
      registrationClosesAt: window.registrationClosesAt.toISOString(),
    }
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? `No se pudo iniciar la sesión DEMO: ${error.message}`
          : 'No se pudo iniciar la sesión DEMO.',
    }
  }
}

export async function rotateQrToken(sessionId: string, force = true): Promise<RotateResult> {
  const user = await requireStaff()
  if (!user) return { ok: false, message: 'No autorizado para renovar el QR.' }
  if (typeof sessionId !== 'string' || !sessionId) {
    return { ok: false, message: 'Sesión no válida.' }
  }

  const payload = await getPayload({ config })
  let session
  try {
    session = await loadOwnedSession(payload, sessionId, user)
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Sesión no válida.' }
  }

  const now = new Date()
  if (session.status !== 'activa') {
    return { ok: false, message: 'La sesión ya no está activa.' }
  }
  if (session.registrationClosesAt && new Date(session.registrationClosesAt) <= now) {
    return { ok: false, message: 'La ventana de registro ya cerró.' }
  }

  try {
    const activeTokens = await payload.find({
      collection: 'codigos-qr',
      overrideAccess: false,
      user,
      depth: 0,
      limit: 50,
      where: {
        and: [{ session: { equals: sessionId } }, { active: { equals: true } }],
      },
    })
    const current = activeTokens.docs.find((entry) => new Date(entry.expiresAt) > now)
    if (force !== true && current) {
      return {
        ok: true,
        token: current.token,
        expiresAt: current.expiresAt,
        message: 'Código QR vigente.',
      }
    }

    for (const active of activeTokens.docs) {
      await payload.update({
        collection: 'codigos-qr',
        id: active.id,
        overrideAccess: false,
        user,
        data: { active: false },
      })
    }

    const lifetimeSeconds = clampInteger(session.qrLifetimeSeconds, 15, 300, 30)
    const token = await createSessionToken(payload, user, sessionId, lifetimeSeconds, now)

    await payload.create({
      collection: 'auditoria',
      overrideAccess: true,
      data: {
        actor: user.id,
        action: force === true ? 'QR_RENOVADO_MANUALMENTE' : 'QR_RENOVADO_AUTOMATICAMENTE',
        resource: 'sesiones',
        resourceId: sessionId,
      },
    })

    return { ok: true, ...token, message: 'Código QR renovado.' }
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? `No se pudo renovar el QR: ${error.message}`
          : 'No se pudo renovar el QR.',
    }
  }
}

export async function closeSessionNow(sessionId: string): Promise<CloseResult> {
  const user = await requireStaff()
  if (!user) return { ok: false, message: 'No autorizado para cerrar la sesión.' }
  if (typeof sessionId !== 'string' || !sessionId) {
    return { ok: false, message: 'Sesión no válida.' }
  }

  const payload = await getPayload({ config })
  try {
    await loadOwnedSession(payload, sessionId, user)
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Sesión no válida.' }
  }

  try {
    const req = await createPayloadRequest({
      payload,
      user,
      req: { headers: new Headers() },
    })
    const result = await closeAttendanceSession(payload, req, sessionId, new Date())
    if (!result.closed) {
      return {
        ok: false,
        message:
          result.reason === 'already_closed'
            ? 'La sesión ya estaba cerrada.'
            : 'La sesión no se puede cerrar en su estado actual.',
      }
    }

    return {
      ok: true,
      message: 'Sesión cerrada. Se generaron las ausencias faltantes.',
      counts: result.counts as unknown as Record<string, number>,
    }
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? `No se pudo cerrar la sesión: ${error.message}`
          : 'No se pudo cerrar la sesión.',
    }
  }
}
