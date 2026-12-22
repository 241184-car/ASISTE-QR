import 'server-only'
import { getPrisma } from '@/backend/lib/db'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { logServerError } from '@/backend/lib/observability'
import { readCoursesWithLocation } from '@/backend/lib/academic-store'
import { sessionRawFromSql } from '@/backend/lib/session-store'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import { mapClassSession, mapCourse } from '@/backend/modules/academic/services/mappers'
import { readOccurrencesForDate } from '@/backend/modules/academic/services/occurrence-queries'
import {
  prepareAllSessions,
  prepareTeacherSessions,
} from '@/backend/modules/academic/services/session-preparation'
import { limaDateParts } from '@/shared/attendance/rules'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import type { Occurrence } from '@/shared/attendance/occurrences'
import { COLLECTIONS } from '@/shared/models/collections'
import type { Course } from '@/shared/models/academic'
import type { AppRole } from '@/shared/types/roles'
import type {
  MonitorSessionView,
  MonitorSnapshot,
  MonitorTramo,
} from '@/shared/contracts/attendance'
import { readAttendanceWindowSettings } from './attendance-settings'
import { readQrLocationConfig } from './qr-location'

const QR_STAFF: readonly AppRole[] = ['administrador', 'docente', 'monitor']
const BATCH_SIZE = 100

type RawCourse = {
  course: Course
  raw: Record<string, unknown>
}

function chunks<T>(values: readonly T[], size: number): T[][] {
  const result: T[][] = []
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size))
  }
  return result
}

function tramoFor(occurrence: Occurrence, now: Date): MonitorTramo {
  if (now.getTime() < occurrence.startsAt.getTime()) return 'programada'
  if (now.getTime() < occurrence.presentUntil.getTime()) return 'presente'
  if (now.getTime() < occurrence.registrationClosesAt.getTime()) return 'tardanza'
  return 'cerrado'
}

async function readCoursesByIds(ids: readonly string[]): Promise<Map<string, RawCourse>> {
  const result = new Map<string, RawCourse>()
  if (ids.length === 0) return result
  if (isPostgresBackendEnabled()) {
    const entries = await readCoursesWithLocation([...ids])
    for (const [id, entry] of entries) {
      result.set(id, { course: entry.course, raw: entry.raw })
    }
    return result
  }
  const db = getAdminFirestore()
  for (const group of chunks(ids, BATCH_SIZE)) {
    const snapshots = await db.getAll(
      ...group.map((id) => db.collection(COLLECTIONS.courses).doc(id)),
    )
    for (const snapshot of snapshots) {
      if (!snapshot.exists) continue
      const raw = snapshot.data() ?? {}
      const course = mapCourse(snapshot.id, raw)
      if (course) result.set(course.id, { course, raw })
    }
  }
  return result
}

async function readSessionRawByIds(
  ids: readonly string[],
): Promise<Map<string, Record<string, unknown>>> {
  const result = new Map<string, Record<string, unknown>>()
  if (ids.length === 0) return result
  const unique = [...new Set(ids)]
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().classSession.findMany({
        where: { id: { in: unique } },
      })
      for (const row of rows) {
        const raw = sessionRawFromSql(row)
        const session = mapClassSession(row.id, raw)
        if (!session) continue
        result.set(row.id, raw)
      }
      return result
    } catch (error) {
      logServerError('qr-monitor:sessions', error, { count: unique.length })
    }
  }
  const db = getAdminFirestore()
  for (const group of chunks(unique, BATCH_SIZE)) {
    const snapshots = await db.getAll(
      ...group.map((id) => db.collection(COLLECTIONS.sessions).doc(id)),
    )
    for (const snapshot of snapshots) {
      if (!snapshot.exists) continue
      const session = mapClassSession(snapshot.id, snapshot.data())
      if (!session) continue
      result.set(snapshot.id, snapshot.data() ?? {})
    }
  }
  return result
}

/**
 * Construye el estado del monitor QR a partir de las ocurrencias vigentes del
 * día. Antes de leer, materializa y avanza las sesiones necesarias para que el
 * monitor funcione sin depender de que el docente abra su panel o de que el tick
 * programado ya haya corrido.
 */
export async function readQrMonitor(
  actor: ServerActor,
  now: Date = new Date(),
): Promise<MonitorSnapshot> {
  const role = requireRoles(actor, QR_STAFF)
  if (Number.isNaN(now.getTime())) {
    throw new HttpError(400, 'invalid-argument', 'La hora del monitor no es válida.')
  }

  const dateKey = limaDateParts(now).dateKey
  // El monitor de sala no pertenece a un docente: igual que el administrador,
  // proyecta todas las sesiones vigentes del día en America/Lima.
  if (role === 'administrador' || role === 'monitor') await prepareAllSessions(now)
  else await prepareTeacherSessions(actor, now)

  const [day, settings] = await Promise.all([
    readOccurrencesForDate(actor, dateKey, undefined, now),
    readAttendanceWindowSettings(),
  ])

  const occurrences = day.occurrences.filter(
    (occurrence) =>
      occurrence.status !== 'cancelada' && (role !== 'monitor' || occurrence.status === 'activa'),
  )
  const courseIds = [...new Set(occurrences.map((occurrence) => occurrence.courseId))]
  const courses = await readCoursesByIds(courseIds)

  const activeOccurrences = occurrences.filter((occurrence) => occurrence.status === 'activa')
  const sessionRaw = await readSessionRawByIds(
    activeOccurrences.map((occurrence) => occurrence.sessionKey),
  )

  const views: MonitorSessionView[] = []
  for (const occurrence of occurrences) {
    const courseEntry = courses.get(occurrence.courseId)
    if (!courseEntry) continue
    const rawSession = sessionRaw.get(occurrence.sessionKey) ?? {}
    const location =
      readQrLocationConfig(rawSession.location) ?? readQrLocationConfig(courseEntry.raw.location)
    views.push({
      sessionId: occurrence.sessionKey,
      scheduleId: occurrence.scheduleId,
      courseId: occurrence.courseId,
      courseCode: courseEntry.course.code,
      courseName: courseEntry.course.name,
      section: courseEntry.course.section,
      period: courseEntry.course.period,
      teacherUid: occurrence.teacherUid,
      dateKey: occurrence.dateKey,
      startsAt: occurrence.startsAt.toISOString(),
      endsAt: occurrence.endsAt.toISOString(),
      presentUntil: occurrence.presentUntil.toISOString(),
      registrationClosesAt: occurrence.registrationClosesAt.toISOString(),
      classroom: occurrence.classroom,
      status: occurrence.status,
      tramo: tramoFor(occurrence, now),
      locationMode: location?.mode ?? 'advisory',
    })
  }

  const active = views.filter((view) => view.status === 'activa')
  const closed = views
    .filter((view) => view.status === 'cerrada')
    .sort((left, right) => right.startsAt.localeCompare(left.startsAt))
  const upcoming = views
    .filter((view) => view.status === 'programada')
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt))

  return {
    now: now.toISOString(),
    dateKey,
    timezone: ATTENDANCE_DEFAULTS.timezone,
    settings: { ...settings, timezone: ATTENDANCE_DEFAULTS.timezone },
    active,
    closed,
    upcoming,
    nextOccurrence: upcoming[0] ?? null,
  }
}
