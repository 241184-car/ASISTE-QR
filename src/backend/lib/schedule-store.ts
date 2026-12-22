import 'server-only'
import type {
  AcademicCalendarEntry as SqlAcademicCalendarEntry,
  Schedule as SqlSchedule,
  ScheduleAuditEntry as SqlScheduleAuditEntry,
  ScheduleException as SqlScheduleException,
  ScheduleVersion as SqlScheduleVersion,
} from '@/generated/prisma/client'
import type { DocumentSnapshot } from 'firebase-admin/firestore'
import { getPrisma } from '@/backend/lib/db'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { logServerError } from '@/backend/lib/observability'
import {
  mapAcademicCalendarRecord,
  mapSchedule,
  mapScheduleAuditEntry,
  mapScheduleExceptionRecord,
  mapScheduleVersion,
} from '@/backend/modules/academic/services/mappers'
import type { Schedule } from '@/shared/models/academic'
import { COLLECTIONS } from '@/shared/models/collections'
import type {
  AcademicCalendarRecord,
  ScheduleAuditEntry,
  ScheduleExceptionRecord,
  ScheduleVersionRecord,
} from '@/shared/models/scheduling'

function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size))
  }
  return groups
}

export function fromSqlSchedule(row: SqlSchedule): Schedule | null {
  return mapSchedule(row.id, {
    courseId: row.courseId,
    dayOfWeek: row.dayOfWeek,
    startTime: row.startTime,
    endTime: row.endTime,
    classroom: row.classroom,
    validFrom: row.validFrom,
    validTo: row.validTo,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  })
}

export function fromSqlScheduleVersion(row: SqlScheduleVersion): ScheduleVersionRecord | null {
  return mapScheduleVersion(row.id, {
    scheduleId: row.scheduleId,
    version: row.version,
    courseId: row.courseId,
    teacherUid: row.teacherUid,
    dayOfWeek: row.dayOfWeek,
    startTime: row.startTime,
    endTime: row.endTime,
    classroom: row.classroom,
    validFrom: row.validFrom,
    validTo: row.validTo,
    status: row.status,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  })
}

export function fromSqlAcademicCalendar(
  row: SqlAcademicCalendarEntry,
): AcademicCalendarRecord | null {
  return mapAcademicCalendarRecord(row.id, {
    dateKey: row.dateKey,
    // El enum de Prisma usa guion bajo y `@map` guarda el valor con guion.
    kind: row.kind === 'no_laborable' ? 'no-laborable' : row.kind,
    courseIds: row.courseIds,
    reason: row.reason,
    active: row.active,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  })
}

export function fromSqlScheduleException(
  row: SqlScheduleException,
): ScheduleExceptionRecord | null {
  return mapScheduleExceptionRecord(row.id, {
    scheduleId: row.scheduleId,
    dateKey: row.dateKey,
    type: row.type,
    newDateKey: row.newDateKey,
    newStartTime: row.newStartTime,
    newEndTime: row.newEndTime,
    classroom: row.classroom,
    reason: row.reason,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
  })
}

export function fromSqlScheduleAudit(row: SqlScheduleAuditEntry): ScheduleAuditEntry | null {
  return mapScheduleAuditEntry(row.id, {
    target: row.target.replaceAll('_', '-'),
    targetId: row.targetId,
    action: row.action.replaceAll('_', '-'),
    actorUid: row.actorUid,
    actorRole: row.actorRole,
    scheduleId: row.scheduleId,
    courseId: row.courseId,
    previousVersion: row.previousVersion,
    version: row.version,
    effectiveFrom: row.effectiveFrom,
    dateKey: row.dateKey,
    reason: row.reason,
    createdAt: row.createdAt,
  })
}

/**
 * Lee un horario priorizando PostgreSQL cuando el backend relacional está
 * activo y usando Firestore como respaldo por registro.
 */
export async function readSchedule(scheduleId: string): Promise<Schedule | null> {
  if (isPostgresBackendEnabled()) {
    try {
      const row = await getPrisma().schedule.findUnique({ where: { id: scheduleId } })
      if (row) {
        const schedule = fromSqlSchedule(row)
        if (schedule) return schedule
      }
    } catch (error) {
      logServerError('schedule-store:schedule', error, { scheduleId })
    }
  }

  try {
    const snapshot: DocumentSnapshot = await getAdminFirestore()
      .collection(COLLECTIONS.schedules)
      .doc(scheduleId)
      .get()
    if (!snapshot.exists) return null
    return mapSchedule(snapshot.id, snapshot.data())
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('schedule-store:schedule-fallback', error, { scheduleId })
      return null
    }
    throw error
  }
}

export async function readSchedulesByCourseIds(courseIds: string[]): Promise<Schedule[]> {
  const unique = [...new Set(courseIds)]
  if (unique.length === 0) return []

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().schedule.findMany({
        where: { courseId: { in: unique } },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }, { id: 'asc' }],
      })
      return rows.flatMap((row) => {
        const schedule = fromSqlSchedule(row)
        return schedule ? [schedule] : []
      })
    } catch (error) {
      logServerError('schedule-store:schedules', error, { count: unique.length })
    }
  }

  const db = getAdminFirestore()
  const schedules: Schedule[] = []
  for (const group of chunk(unique, 10)) {
    try {
      const snapshot = await db
        .collection(COLLECTIONS.schedules)
        .where('courseId', 'in', group)
        .orderBy('dayOfWeek')
        .orderBy('startTime')
        .get()
      schedules.push(
        ...snapshot.docs.flatMap((document) => {
          const schedule = mapSchedule(document.id, document.data())
          return schedule ? [schedule] : []
        }),
      )
    } catch (error) {
      if (isPostgresBackendEnabled()) {
        logServerError('schedule-store:schedules-fallback', error, { count: group.length })
        continue
      }
      throw error
    }
  }
  return schedules
}

export async function readScheduleVersionsByScheduleId(
  scheduleId: string,
  limit: number,
): Promise<ScheduleVersionRecord[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().scheduleVersion.findMany({
        where: { scheduleId },
        orderBy: [{ version: 'asc' }, { id: 'asc' }],
        take: limit,
      })
      return rows.flatMap((row) => {
        const version = fromSqlScheduleVersion(row)
        return version ? [version] : []
      })
    } catch (error) {
      logServerError('schedule-store:versions', error, { scheduleId })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.scheduleVersions)
      .where('scheduleId', '==', scheduleId)
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const version = mapScheduleVersion(document.id, document.data())
      return version ? [version] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('schedule-store:versions-fallback', error, { scheduleId })
      return []
    }
    throw error
  }
}

export async function readAcademicCalendarByDate(
  dateKey: string,
  limit: number,
): Promise<AcademicCalendarRecord[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().academicCalendarEntry.findMany({
        where: { dateKey },
        orderBy: { id: 'asc' },
        take: limit,
      })
      return rows.flatMap((row) => {
        const entry = fromSqlAcademicCalendar(row)
        return entry ? [entry] : []
      })
    } catch (error) {
      logServerError('schedule-store:calendar', error, { dateKey })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.academicCalendar)
      .where('dateKey', '==', dateKey)
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const entry = mapAcademicCalendarRecord(document.id, document.data())
      return entry ? [entry] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('schedule-store:calendar-fallback', error, { dateKey })
      return []
    }
    throw error
  }
}

export async function readScheduleExceptionsByScheduleId(
  scheduleId: string,
  limit: number,
): Promise<ScheduleExceptionRecord[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().scheduleException.findMany({
        where: { scheduleId },
        orderBy: { id: 'asc' },
        take: limit,
      })
      return rows.flatMap((row) => {
        const exception = fromSqlScheduleException(row)
        return exception ? [exception] : []
      })
    } catch (error) {
      logServerError('schedule-store:exceptions', error, { scheduleId })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.scheduleExceptions)
      .where('scheduleId', '==', scheduleId)
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const exception = mapScheduleExceptionRecord(document.id, document.data())
      return exception ? [exception] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('schedule-store:exceptions-fallback', error, { scheduleId })
      return []
    }
    throw error
  }
}

export async function readScheduleAuditEntry(id: string): Promise<ScheduleAuditEntry | null> {
  if (isPostgresBackendEnabled()) {
    try {
      const row = await getPrisma().scheduleAuditEntry.findUnique({ where: { id } })
      if (row) {
        const entry = fromSqlScheduleAudit(row)
        if (entry) return entry
      }
    } catch (error) {
      logServerError('schedule-store:audit', error, { id })
    }
  }

  try {
    const snapshot = await getAdminFirestore().collection(COLLECTIONS.scheduleAudit).doc(id).get()
    if (!snapshot.exists) return null
    return mapScheduleAuditEntry(snapshot.id, snapshot.data())
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('schedule-store:audit-fallback', error, { id })
      return null
    }
    throw error
  }
}
