import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'

type AppUser = {
  id: string | number
  fullName?: string | null
  email: string
  role?: 'administrador' | 'docente' | 'estudiante' | null
}

const relation = (value: unknown) => {
  if (value && typeof value === 'object' && 'id' in value) return value as Record<string, unknown>
  return null
}

const relationId = (value: unknown) => {
  if (value && typeof value === 'object' && 'id' in value) return String(value.id)
  if (value === undefined || value === null || value === '') return ''
  return String(value)
}

const safeFind = async (
  payload: Awaited<ReturnType<typeof getPayload>>,
  user: AppUser,
  collection: string,
  options: Record<string, unknown> = {},
) => {
  try {
    return await payload.find({
      collection: collection as never,
      overrideAccess: false,
      user: user as never,
      limit: 100,
      depth: 2,
      ...options,
    })
  } catch {
    return { docs: [], totalDocs: 0 }
  }
}

const safeSettings = async (payload: Awaited<ReturnType<typeof getPayload>>, user: AppUser) => {
  try {
    return await payload.findGlobal({
      slug: 'attendance-settings',
      overrideAccess: false,
      user: user as never,
    })
  } catch {
    return null
  }
}

export async function getDashboardData(user: AppUser) {
  const payload = await getPayload({ config })
  const [
    users,
    students,
    teachers,
    courses,
    enrollments,
    schedules,
    sessions,
    attendances,
    events,
    notifications,
    automations,
    calendar,
    settingsDocument,
  ] = await Promise.all([
    safeFind(payload, user, 'users', { sort: 'fullName' }),
    safeFind(payload, user, 'estudiantes', { sort: 'lastNames' }),
    safeFind(payload, user, 'docentes', { sort: 'lastNames' }),
    safeFind(payload, user, 'cursos', { sort: 'name' }),
    safeFind(payload, user, 'matriculas', { sort: '-enrolledAt' }),
    safeFind(payload, user, 'horarios', { sort: 'day' }),
    safeFind(payload, user, 'sesiones', { sort: '-startsAt' }),
    safeFind(payload, user, 'asistencias', { sort: '-registeredAt' }),
    safeFind(payload, user, 'eventos', { sort: '-startsAt' }),
    safeFind(payload, user, 'notificaciones', { sort: '-createdAt' }),
    safeFind(payload, user, 'automatizaciones', { sort: 'name' }),
    safeFind(payload, user, 'calendario-academico', { sort: 'date' }),
    safeSettings(payload, user),
  ])

  const rawCourses = courses.docs as Record<string, unknown>[]
  const rawSchedules = schedules.docs as Record<string, unknown>[]
  const rawSessions = sessions.docs as Record<string, unknown>[]
  const rawAttendances = attendances.docs as Record<string, unknown>[]
  const enrollmentRows = enrollments.docs as Record<string, unknown>[]

  const isDocente = user.role === 'docente'
  const isEstudiante = user.role === 'estudiante'
  const userId = String(user.id)

  const enrolledCourseIds = new Set(
    enrollmentRows.map((row) => relationId(row.course)).filter(Boolean),
  )
  const ownCourseIds = new Set(
    rawCourses.filter((row) => relationId(row.teacher) === userId).map((row) => String(row.id)),
  )
  const ownSessionIds = new Set(
    rawSessions.filter((row) => relationId(row.teacher) === userId).map((row) => String(row.id)),
  )

  const visibleCourses = isDocente
    ? rawCourses.filter((row) => ownCourseIds.has(String(row.id)))
    : isEstudiante
      ? rawCourses.filter((row) => enrolledCourseIds.has(String(row.id)))
      : rawCourses

  const visibleSchedules = isDocente
    ? rawSchedules.filter((row) => relationId(row.teacher) === userId)
    : isEstudiante
      ? rawSchedules.filter((row) => enrolledCourseIds.has(relationId(row.course)))
      : rawSchedules

  const visibleSessions = isDocente
    ? rawSessions.filter((row) => relationId(row.teacher) === userId)
    : isEstudiante
      ? rawSessions.filter((row) => enrolledCourseIds.has(relationId(row.course)))
      : rawSessions

  // Payload already limits students to their own attendance. Teachers are
  // additionally limited here to sessions they own.
  const visibleAttendances = isDocente
    ? rawAttendances.filter((row) => ownSessionIds.has(relationId(row.session)))
    : rawAttendances

  const visibleEnrollments = isDocente
    ? enrollmentRows.filter((row) => ownCourseIds.has(relationId(row.course)))
    : enrollmentRows

  let qr: Record<string, unknown> | null = null
  if (!isEstudiante) {
    const conditions: Record<string, unknown>[] = [
      { active: { equals: true } },
      { expiresAt: { greater_than: new Date().toISOString() } },
    ]
    const activeSessionIds = visibleSessions
      .filter((session) => session.status === 'activa')
      .map((session) => String(session.id))
    conditions.push({ session: { in: activeSessionIds } })
    if (activeSessionIds.length) {
      const qrResult = await safeFind(payload, user, 'codigos-qr', {
        limit: 1,
        sort: '-createdAt',
        where: { and: conditions },
      })
      const currentQr = qrResult.docs[0]
      // The console can renew an expired code during the gap between cron runs.
      const candidate =
        currentQr ??
        (
          await safeFind(payload, user, 'codigos-qr', {
            limit: 1,
            sort: '-createdAt',
            where: { and: [conditions[0], conditions[2]] },
          })
        ).docs[0]
      qr = (candidate as Record<string, unknown> | undefined) ?? null
    }
  }

  const attendanceRows = visibleAttendances.map((row) => {
    const student = relation(row.student)
    const session = relation(row.session)
    const course = relation(session?.course)
    return {
      id: String(row.id),
      student: String(student?.fullName || 'Estudiante'),
      course: String(course?.name || 'Curso'),
      session: String(session?.title || 'Sesión'),
      status: String(row.attendanceStatus || 'ausente'),
      date: String(row.registeredAt || row.createdAt || ''),
      validationId: String(row.validationId || ''),
    }
  })

  const statusCounts = attendanceRows.reduce(
    (acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1
      return acc
    },
    {} as Record<string, number>,
  )

  const attendanceBySession = visibleAttendances.reduce<
    Record<string, { present: number; late: number; absent: number }>
  >((acc, row) => {
    const key = relationId(row.session)
    const current = acc[key] || { present: 0, late: 0, absent: 0 }
    if (row.attendanceStatus === 'presente') current.present += 1
    if (row.attendanceStatus === 'tardanza') current.late += 1
    if (row.attendanceStatus === 'ausente') current.absent += 1
    acc[key] = current
    return acc
  }, {})

  const settings = settingsDocument as Record<string, unknown> | null

  const chartByDay = attendanceRows.reduce(
    (acc, item) => {
      const key = item.date
        ? new Date(item.date).toLocaleDateString('es-PE', { weekday: 'short' })
        : '—'
      acc[key] = (acc[key] || 0) + 1
      return acc
    },
    {} as Record<string, number>,
  )

  const activeSessions = visibleSessions.filter((item) => item.status === 'activa').length
  const present = (statusCounts.presente || 0) + (statusCounts.tardanza || 0)
  const percentage = attendanceRows.length ? Math.round((present / attendanceRows.length) * 100) : 0
  const studentCount = isDocente
    ? new Set(visibleEnrollments.map((row) => relationId(row.student))).size
    : isEstudiante
      ? 1
      : students.totalDocs
  const enrollmentCount =
    isDocente || isEstudiante ? visibleEnrollments.length : enrollments.totalDocs

  return {
    user: {
      id: String(user.id),
      name: user.fullName || user.email.split('@')[0],
      email: user.email,
      role: user.role || 'estudiante',
    },
    settings: {
      timezone: String(settings?.timezone || 'America/Lima'),
      presentMinutes: Number(settings?.presentMinutes || 10),
      lateMinutes: Number(settings?.lateMinutes || 10),
      qrLifetimeSeconds: Number(settings?.qrLifetimeSeconds || 30),
      preparationLeadMinutes: Number(settings?.preparationLeadMinutes || 10),
      automationEnabled: settings?.automationEnabled !== false,
    },
    totals: {
      users: users.totalDocs,
      students: studentCount,
      teachers: teachers.totalDocs,
      courses: visibleCourses.length,
      enrollments: enrollmentCount,
      schedules: visibleSchedules.length,
      sessions: visibleSessions.length,
      activeSessions,
      attendances: attendanceRows.length,
      events: events.totalDocs,
      percentage,
      present: statusCounts.presente || 0,
      late: statusCounts.tardanza || 0,
      absent: statusCounts.ausente || 0,
    },
    chart: Object.entries(chartByDay)
      .slice(-7)
      .map(([label, value]) => ({ label, value })),
    courses: visibleCourses.map((row) => {
      const teacher = relation(row.teacher)
      return {
        id: String(row.id),
        code: String(row.code || ''),
        name: String(row.name || ''),
        teacher: String(teacher?.fullName || 'Sin asignar'),
        cycle: Number(row.cycle || 0),
        section: String(row.section || ''),
        period: String(row.academicPeriod || ''),
        status: String(row.status || ''),
      }
    }),
    people: users.docs.map((item) => {
      const row = item as Record<string, unknown>
      return {
        id: String(row.id),
        name: String(row.fullName || ''),
        email: String(row.email || ''),
        role: String(row.role || ''),
        status: String(row.status || ''),
      }
    }),
    sessions: visibleSessions.map((row) => {
      const course = relation(row.course)
      const counts = attendanceBySession[String(row.id)] || { present: 0, late: 0, absent: 0 }
      return {
        id: String(row.id),
        title: String(row.title || ''),
        course: String(course?.name || 'Curso'),
        startsAt: String(row.startsAt || ''),
        endsAt: String(row.endsAt || ''),
        status: String(row.status || ''),
        presentUntil: String(row.presentUntil || ''),
        registrationClosesAt: String(row.registrationClosesAt || ''),
        automationStatus: String(row.automationStatus || 'pendiente'),
        automationError: String(row.automationError || ''),
        source: String(row.source || 'manual'),
        counts,
      }
    }),
    schedules: visibleSchedules.map((row) => {
      const course = relation(row.course)
      return {
        id: String(row.id),
        course: String(course?.name || 'Curso'),
        day: String(row.day || ''),
        time: `${String(row.startTime || '')} – ${String(row.endTime || '')}`,
        classroom: String(row.classroom || ''),
        automatic: Boolean(row.automatic),
      }
    }),
    attendance: attendanceRows,
    events: events.docs.map((item) => {
      const row = item as Record<string, unknown>
      return {
        id: String(row.id),
        name: String(row.name || ''),
        venue: String(row.venue || ''),
        startsAt: String(row.startsAt || ''),
        capacity: Number(row.capacity || 0),
        status: String(row.status || ''),
      }
    }),
    notifications: notifications.docs.map((item) => {
      const row = item as Record<string, unknown>
      return {
        id: String(row.id),
        title: String(row.title || ''),
        message: String(row.message || ''),
        type: String(row.type || ''),
        read: Boolean(row.read),
        createdAt: String(row.createdAt || ''),
      }
    }),
    automations: automations.docs.map((item) => {
      const row = item as Record<string, unknown>
      return {
        id: String(row.id),
        name: String(row.name || ''),
        kind: String(row.kind || ''),
        enabled: row.enabled !== false,
        cron: String(row.cron || ''),
        lastRunAt: String(row.lastRunAt || ''),
        lastResult:
          row.lastResult && typeof row.lastResult === 'object'
            ? (row.lastResult as Record<string, number>)
            : null,
      }
    }),
    calendar: calendar.docs.map((item) => {
      const row = item as Record<string, unknown>
      return {
        id: String(row.id),
        date: String(row.date || ''),
        kind: String(row.kind || ''),
        reason: String(row.reason || ''),
        active: row.active !== false,
      }
    }),
    qr: qr
      ? {
          token: String(qr.token || ''),
          expiresAt: String(qr.expiresAt || ''),
          session: relation(qr.session)
            ? {
                id: String(relation(qr.session)?.id || ''),
                title: String(relation(qr.session)?.title || 'Sesión activa'),
                course: String(relation(relation(qr.session)?.course)?.name || 'Curso'),
                registrationClosesAt: String(relation(qr.session)?.registrationClosesAt || ''),
                presentUntil: String(relation(qr.session)?.presentUntil || ''),
                automationStatus: String(relation(qr.session)?.automationStatus || 'activa'),
                counts: attendanceBySession[String(relation(qr.session)?.id)] || {
                  present: 0,
                  late: 0,
                  absent: 0,
                },
              }
            : null,
        }
      : null,
  }
}
