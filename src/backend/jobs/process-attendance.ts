import { randomBytes } from 'node:crypto'
import type { Payload, PayloadRequest, TaskConfig } from 'payload'
import {
  attendanceWindow,
  canGenerateAbsences,
  limaDateParts,
  limaDateTime,
  missingStudentIds,
} from '@/shared/attendance/rules'

type AutomationResult = {
  prepared: number
  activated: number
  rotated: number
  closed: number
  skipped: number
  failed: number
}

type RunArgs = {
  payload: Payload
  req: PayloadRequest
  now?: Date
}

const relationId = (value: unknown) => {
  if (value && typeof value === 'object' && 'id' in value) return String(value.id)
  return String(value)
}

const relationLabel = (value: unknown, field: string, fallback: string) => {
  if (value && typeof value === 'object' && field in value) {
    return String((value as Record<string, unknown>)[field] || fallback)
  }
  return fallback
}

const sessionWindow = (session: Record<string, unknown>) => {
  const startsAt = new Date(String(session.startsAt))
  const presentMinutes = Number(session.toleranceMinutes || 10)
  const lateMinutes = Number(session.lateMinutes || 10)
  const calculated = attendanceWindow(startsAt, presentMinutes, lateMinutes)
  return {
    presentUntil: session.presentUntil
      ? new Date(String(session.presentUntil))
      : calculated.presentUntil,
    registrationClosesAt: session.registrationClosesAt
      ? new Date(String(session.registrationClosesAt))
      : calculated.registrationClosesAt,
  }
}

async function audit(
  payload: Payload,
  req: PayloadRequest,
  action: string,
  resourceId: string,
  details?: Record<string, unknown>,
) {
  await payload.create({
    collection: 'auditoria',
    overrideAccess: true,
    req,
    data: {
      action,
      resource: 'sesiones',
      resourceId,
      details,
    },
  })
}

async function invalidateTokens(payload: Payload, req: PayloadRequest, sessionId: string) {
  const tokens = await payload.find({
    collection: 'codigos-qr',
    overrideAccess: true,
    limit: 100,
    where: {
      and: [{ session: { equals: sessionId } }, { active: { equals: true } }],
    },
  })
  for (const token of tokens.docs) {
    await payload.update({
      collection: 'codigos-qr',
      id: token.id,
      overrideAccess: true,
      req,
      data: { active: false },
    })
  }
}

async function generateToken(
  payload: Payload,
  req: PayloadRequest,
  sessionId: string,
  now: Date,
  lifetimeSeconds: number,
) {
  await invalidateTokens(payload, req, sessionId)
  return payload.create({
    collection: 'codigos-qr',
    overrideAccess: true,
    req,
    data: {
      session: sessionId,
      token: randomBytes(32).toString('base64url'),
      expiresAt: new Date(now.getTime() + lifetimeSeconds * 1000).toISOString(),
      active: true,
    },
  })
}

async function markAutomationError(
  payload: Payload,
  req: PayloadRequest,
  sessionId: string,
  message: string,
) {
  await payload.update({
    collection: 'sesiones',
    id: sessionId,
    overrideAccess: true,
    req,
    data: {
      status: 'error',
      automationStatus: 'error',
      automationError: message.slice(0, 1000),
    },
  })
  await audit(payload, req, 'AUTOMATIZACION_FALLIDA', sessionId, { message })
}

export async function closeAttendanceSession(
  payload: Payload,
  req: PayloadRequest,
  sessionId: string,
  now = new Date(),
) {
  const session = (await payload.findByID({
    collection: 'sesiones',
    id: sessionId,
    overrideAccess: true,
    depth: 0,
  })) as unknown as Record<string, unknown>

  if (session.status === 'cerrada') return { closed: false, reason: 'already_closed' }
  if (['cancelada', 'suspendida', 'error'].includes(String(session.status))) {
    return { closed: false, reason: 'non_attendance_session' }
  }
  if (!canGenerateAbsences(String(session.status), String(session.automationStatus || ''))) {
    return { closed: false, reason: 'not_active' }
  }

  await invalidateTokens(payload, req, sessionId)
  const enrollments = await payload.find({
    collection: 'matriculas',
    overrideAccess: true,
    limit: 500,
    depth: 0,
    where: {
      and: [{ course: { equals: relationId(session.course) } }, { status: { equals: 'activo' } }],
    },
  })
  const recordsBefore = await payload.find({
    collection: 'asistencias',
    overrideAccess: true,
    limit: 500,
    depth: 0,
    where: { session: { equals: sessionId } },
  })
  const absentIds = missingStudentIds(
    enrollments.docs.map((item) => relationId(item.student)),
    recordsBefore.docs.map((item) => relationId(item.student)),
  )

  for (const studentId of absentIds) {
    try {
      await payload.create({
        collection: 'asistencias',
        overrideAccess: true,
        req,
        data: {
          key: `${studentId}:${sessionId}`,
          student: studentId,
          session: sessionId,
          registeredAt: now.toISOString(),
          attendanceStatus: 'ausente',
          validationId: `AUTO-${sessionId}-${studentId}`,
          technical: { source: 'automation', timezone: 'America/Lima' },
        },
      })
    } catch (error) {
      const duplicate = error instanceof Error && /unique|duplicate/i.test(error.message)
      if (!duplicate) throw error
    }
  }

  const records = await payload.find({
    collection: 'asistencias',
    overrideAccess: true,
    limit: 500,
    depth: 0,
    where: { session: { equals: sessionId } },
  })
  const counts = records.docs.reduce(
    (result, item) => {
      const status = String(item.attendanceStatus)
      if (status === 'presente') result.present += 1
      if (status === 'tardanza') result.late += 1
      if (status === 'ausente') result.absent += 1
      if (status === 'justificado') result.justified += 1
      return result
    },
    { present: 0, late: 0, absent: 0, justified: 0 },
  )

  await payload.update({
    collection: 'sesiones',
    id: sessionId,
    overrideAccess: true,
    req,
    data: {
      status: 'cerrada',
      automationStatus: 'completada',
      closedAt: now.toISOString(),
      automationError: null,
      summary: {
        enrolled: enrollments.totalDocs,
        registered: records.totalDocs,
        ...counts,
        closedAt: now.toISOString(),
        timezone: 'America/Lima',
      },
    },
  })
  await payload.create({
    collection: 'notificaciones',
    overrideAccess: true,
    req,
    data: {
      recipient: relationId(session.teacher),
      title: 'Sesión cerrada automáticamente',
      message: `Resumen: ${counts.present} presentes, ${counts.late} tardanzas y ${counts.absent} ausentes.`,
      type: 'informacion',
      read: false,
    },
  })
  await audit(payload, req, 'SESION_CERRADA_AUTOMATICAMENTE', sessionId, counts)
  return { closed: true, counts }
}

export async function runAttendanceAutomation({
  payload,
  req,
  now = new Date(),
}: RunArgs): Promise<AutomationResult> {
  const result: AutomationResult = {
    prepared: 0,
    activated: 0,
    rotated: 0,
    closed: 0,
    skipped: 0,
    failed: 0,
  }
  const settings = (await payload.findGlobal({
    slug: 'attendance-settings',
    overrideAccess: true,
  })) as unknown as Record<string, unknown>
  if (settings.automationEnabled === false) return result

  const automationDocs = await payload.find({
    collection: 'automatizaciones',
    overrideAccess: true,
    limit: 50,
  })
  const enabledKinds = new Set(
    automationDocs.docs.filter((item) => item.enabled !== false).map((item) => String(item.kind)),
  )
  const featureEnabled = (kind: string) => automationDocs.totalDocs === 0 || enabledKinds.has(kind)

  if (featureEnabled('detectar_horarios')) {
    const { dateKey, dayName } = limaDateParts(now)
    const dayStart = limaDateTime(dateKey, '00:00')
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60_000)
    const [schedules, exceptions] = await Promise.all([
      payload.find({
        collection: 'horarios',
        overrideAccess: true,
        depth: 1,
        limit: 200,
        where: {
          and: [{ day: { equals: dayName } }, { automatic: { equals: true } }],
        },
      }),
      payload.find({
        collection: 'calendario-academico',
        overrideAccess: true,
        depth: 0,
        limit: 200,
        where: {
          and: [
            { active: { equals: true } },
            { date: { greater_than_equal: dayStart.toISOString() } },
            { date: { less_than: dayEnd.toISOString() } },
          ],
        },
      }),
    ])

    for (const schedule of schedules.docs) {
      try {
        const scheduleId = String(schedule.id)
        const courseId = relationId(schedule.course)
        const matchingException = exceptions.docs.find((item) => {
          const itemSchedule = item.schedule ? relationId(item.schedule) : null
          const itemCourse = item.course ? relationId(item.course) : null
          return (
            (!itemSchedule || itemSchedule === scheduleId) &&
            (!itemCourse || itemCourse === courseId)
          )
        })
        const startTime =
          matchingException?.kind === 'cambio_horario' && matchingException.overrideStartTime
            ? matchingException.overrideStartTime
            : schedule.startTime
        const endTime =
          matchingException?.kind === 'cambio_horario' && matchingException.overrideEndTime
            ? matchingException.overrideEndTime
            : schedule.endTime
        const startsAt = limaDateTime(dateKey, String(startTime))
        const endsAt = limaDateTime(dateKey, String(endTime))
        const presentMinutes = Number(settings.presentMinutes || 10)
        const lateMinutes = Number(settings.lateMinutes || 10)
        const { presentUntil, registrationClosesAt } = attendanceWindow(
          startsAt,
          presentMinutes,
          lateMinutes,
        )
        const prepareAt = new Date(
          startsAt.getTime() - Number(settings.preparationLeadMinutes || 10) * 60_000,
        )
        if (now < prepareAt || now >= registrationClosesAt) continue

        const automationKey = `${scheduleId}:${dateKey}`
        const existing = await payload.find({
          collection: 'sesiones',
          overrideAccess: true,
          depth: 0,
          limit: 1,
          where: { automationKey: { equals: automationKey } },
        })
        if (existing.totalDocs) continue

        const exceptionKind = String(matchingException?.kind || '')
        const cancelled = ['feriado', 'cancelacion'].includes(exceptionKind)
        const suspended = exceptionKind === 'suspension'
        const status = cancelled ? 'cancelada' : suspended ? 'suspendida' : 'programada'
        const session = await payload.create({
          collection: 'sesiones',
          overrideAccess: true,
          req,
          data: {
            title: `Clase automática · ${relationLabel(schedule.course, 'name', dateKey)}`,
            course: courseId,
            schedule: scheduleId,
            teacher: relationId(schedule.teacher),
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            status,
            toleranceMinutes: presentMinutes,
            lateMinutes,
            qrLifetimeSeconds: Number(settings.qrLifetimeSeconds || 30),
            automationKey,
            source: 'automatico',
            automationStatus: cancelled || suspended ? 'omitida' : 'preparada',
            presentUntil: presentUntil.toISOString(),
            registrationClosesAt: registrationClosesAt.toISOString(),
            preparedAt: now.toISOString(),
            summary:
              cancelled || suspended
                ? {
                    reason: matchingException?.reason || exceptionKind,
                    noAbsences: true,
                  }
                : undefined,
          },
        })
        result.prepared += 1
        if (cancelled || suspended) {
          result.skipped += 1
          await audit(payload, req, 'SESION_OMITIDA_POR_CALENDARIO', String(session.id), {
            kind: exceptionKind,
            reason: matchingException?.reason,
          })
        }
      } catch (error) {
        result.failed += 1
        await audit(payload, req, 'PREPARACION_SESION_FALLIDA', String(schedule.id), {
          message: error instanceof Error ? error.message : 'Error desconocido',
        })
      }
    }
  }

  const sessions = await payload.find({
    collection: 'sesiones',
    overrideAccess: true,
    depth: 0,
    limit: 300,
    where: {
      and: [{ status: { in: ['programada', 'activa'] } }, { source: { equals: 'automatico' } }],
    },
  })

  for (const rawSession of sessions.docs) {
    const session = rawSession as unknown as Record<string, unknown>
    const sessionId = String(session.id)
    const startsAt = new Date(String(session.startsAt))
    const { registrationClosesAt } = sessionWindow(session)
    try {
      if (session.status === 'programada' && now >= startsAt && now < registrationClosesAt) {
        await payload.update({
          collection: 'sesiones',
          id: sessionId,
          overrideAccess: true,
          req,
          data: {
            status: 'activa',
            automationStatus: 'activa',
            activatedAt: now.toISOString(),
            automationError: null,
          },
        })
        await generateToken(
          payload,
          req,
          sessionId,
          now,
          Number(session.qrLifetimeSeconds || settings.qrLifetimeSeconds || 30),
        )
        await payload.create({
          collection: 'notificaciones',
          overrideAccess: true,
          req,
          data: {
            recipient: relationId(session.teacher),
            title: 'Asistencia iniciada automáticamente',
            message: 'La sesión está activa y el código QR ya está disponible.',
            type: 'exito',
            read: false,
          },
        })
        await audit(payload, req, 'SESION_ACTIVADA_AUTOMATICAMENTE', sessionId)
        session.status = 'activa'
        result.activated += 1
      }

      if (session.status === 'activa' && now < registrationClosesAt) {
        if (featureEnabled('renovar_qr')) {
          const activeTokens = await payload.find({
            collection: 'codigos-qr',
            overrideAccess: true,
            depth: 0,
            limit: 10,
            sort: '-createdAt',
            where: {
              and: [{ session: { equals: sessionId } }, { active: { equals: true } }],
            },
          })
          const current = activeTokens.docs[0]
          if (!current || new Date(current.expiresAt).getTime() <= now.getTime()) {
            await generateToken(
              payload,
              req,
              sessionId,
              now,
              Number(session.qrLifetimeSeconds || settings.qrLifetimeSeconds || 30),
            )
            result.rotated += 1
          }
        }
        continue
      }

      if (
        session.status === 'activa' &&
        now >= registrationClosesAt &&
        featureEnabled('cerrar_sesiones')
      ) {
        const closeResult = await closeAttendanceSession(payload, req, sessionId, now)
        if (closeResult.closed) result.closed += 1
        continue
      }

      if (session.status === 'programada' && now >= registrationClosesAt) {
        await markAutomationError(
          payload,
          req,
          sessionId,
          'La ventana de registro terminó sin que la sesión llegara a activarse.',
        )
        result.failed += 1
      }
    } catch (error) {
      result.failed += 1
      await markAutomationError(
        payload,
        req,
        sessionId,
        error instanceof Error ? error.message : 'Error desconocido',
      )
    }
  }

  for (const automation of automationDocs.docs) {
    if (automation.enabled === false) continue
    await payload.update({
      collection: 'automatizaciones',
      id: automation.id,
      overrideAccess: true,
      req,
      data: {
        lastRunAt: now.toISOString(),
        lastResult: result,
      },
    })
  }

  return result
}

export const processAttendanceTask: TaskConfig<{
  input: Record<string, never>
  output: AutomationResult
}> = {
  slug: 'process-attendance',
  label: 'Procesar automatizaciones de asistencia',
  inputSchema: [],
  outputSchema: [
    { name: 'prepared', type: 'number', required: true },
    { name: 'activated', type: 'number', required: true },
    { name: 'rotated', type: 'number', required: true },
    { name: 'closed', type: 'number', required: true },
    { name: 'skipped', type: 'number', required: true },
    { name: 'failed', type: 'number', required: true },
  ],
  schedule: [{ cron: '*/15 * * * * *', queue: 'attendance' }],
  retries: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5_000 },
  },
  concurrency: {
    key: () => 'attendance-automation',
    exclusive: true,
  },
  handler: async ({ req }) => ({
    output: await runAttendanceAutomation({ payload: req.payload, req }),
  }),
}
