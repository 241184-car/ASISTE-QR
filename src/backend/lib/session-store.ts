import 'server-only'
import { FieldPath } from 'firebase-admin/firestore'
import type {
  Attendance as SqlAttendance,
  AttendanceAudit as SqlAttendanceAudit,
  AttendanceSettings as SqlAttendanceSettings,
  ClassSession as SqlClassSession,
  Notification as SqlNotification,
} from '@/generated/prisma/client'
import { getPrisma } from '@/backend/lib/db'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { getAdminFirestore, isFirebaseAdminConfigured } from '@/backend/lib/firebase/admin'
import { logServerError } from '@/backend/lib/observability'
import {
  mapAttendance,
  mapAttendanceCorrectionAudit,
  mapAttendanceSettings,
  mapClassSession,
  mapNotification,
} from '@/backend/modules/academic/services/mappers'
import type {
  AppNotification,
  AttendanceCorrectionAudit,
  AttendanceRecord,
  AttendanceSettings,
  ClassSession,
  SessionStatus,
} from '@/shared/models/academic'
import {
  ATTENDANCE_SETTINGS_DOC,
  COLLECTIONS,
  SETTINGS_COLLECTION,
} from '@/shared/models/collections'

export type StoredSessionRecord = {
  session: ClassSession
  raw: Record<string, unknown>
}

export type SessionRangeFilters = {
  fromDate: string
  toDate: string
  courseId?: string | null
  teacherUid?: string | null
}

function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size))
  }
  return groups
}

export function sessionRawFromSql(row: SqlClassSession): Record<string, unknown> {
  return {
    courseId: row.courseId,
    scheduleId: row.scheduleId,
    teacherUid: row.teacherUid,
    dateKey: row.dateKey,
    startsAt: row.startsAt,
    closesAt: row.closesAt,
    status: row.status,
    openedBy: row.openedBy,
    closedAt: row.closedAt,
    automaticallyPrepared: row.automaticallyPrepared,
    absencesGeneratedAt: row.absencesGeneratedAt,
    absencesGeneratedBy: row.absencesGeneratedBy,
    location: row.location ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function fromSqlClassSession(row: SqlClassSession): ClassSession | null {
  return mapClassSession(row.id, sessionRawFromSql(row))
}

export function attendanceRawFromSql(row: SqlAttendance): Record<string, unknown> {
  return {
    sessionId: row.sessionId,
    courseId: row.courseId,
    studentId: row.studentId,
    teacherUid: row.teacherUid,
    status: row.status,
    origin: row.origin,
    markedAt: row.markedAt,
    validatedBy: row.validatedBy,
    qrVersion: row.qrVersion,
    tokenSlot: row.tokenSlot,
    locationStatus: row.locationStatus,
    locationAccuracyMeters: row.locationAccuracyMeters,
    createdAt: row.createdAt,
  }
}

export function fromSqlAttendance(row: SqlAttendance): AttendanceRecord | null {
  return mapAttendance(row.id, attendanceRawFromSql(row))
}

export function fromSqlAttendanceAudit(
  row: SqlAttendanceAudit,
): AttendanceCorrectionAudit | null {
  return mapAttendanceCorrectionAudit(row.id, {
    attendanceId: row.attendanceId,
    sessionId: row.sessionId,
    courseId: row.courseId,
    studentId: row.studentId,
    requestId: row.requestId,
    actorUid: row.actorUid,
    actorRole: row.actorRole,
    previousStatus: row.previousStatus,
    newStatus: row.newStatus,
    reason: row.reason,
    createdAt: row.createdAt,
  })
}

export function fromSqlNotification(row: SqlNotification): AppNotification | null {
  return mapNotification(row.id, {
    userUid: row.userUid,
    title: row.title,
    body: row.body,
    type: row.type,
    read: row.read,
    createdAt: row.createdAt,
  })
}

export function fromSqlAttendanceSettings(
  row: SqlAttendanceSettings,
): AttendanceSettings | null {
  return mapAttendanceSettings({
    presentMinutes: row.presentMinutes,
    lateMinutes: row.lateMinutes,
    qrWindowSeconds: row.qrWindowSeconds,
    timezone: row.timezone,
    updatedAt: row.updatedAt,
  })
}

export async function readSession(sessionId: string): Promise<ClassSession | null> {
  if (isPostgresBackendEnabled()) {
    try {
      const row = await getPrisma().classSession.findUnique({ where: { id: sessionId } })
      if (row) {
        const session = fromSqlClassSession(row)
        if (session) return session
      }
    } catch (error) {
      logServerError('session-store:session', error, { sessionId })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.sessions)
      .doc(sessionId)
      .get()
    if (!snapshot.exists) return null
    return mapClassSession(snapshot.id, snapshot.data())
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:session-fallback', error, { sessionId })
      return null
    }
    throw error
  }
}

export async function readSessionWithDetails(
  sessionId: string,
): Promise<StoredSessionRecord | null> {
  if (isPostgresBackendEnabled()) {
    try {
      const row = await getPrisma().classSession.findUnique({ where: { id: sessionId } })
      if (row) {
        const session = fromSqlClassSession(row)
        if (session) return { session, raw: sessionRawFromSql(row) }
      }
    } catch (error) {
      logServerError('session-store:session-details', error, { sessionId })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.sessions)
      .doc(sessionId)
      .get()
    if (!snapshot.exists) return null
    const session = mapClassSession(snapshot.id, snapshot.data())
    if (!session) return null
    return { session, raw: snapshot.data() ?? {} }
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:session-details-fallback', error, { sessionId })
      return null
    }
    throw error
  }
}

export type SessionRecordEntry = {
  id: string
  session: ClassSession | null
  raw: Record<string, unknown>
}

/**
 * Lee sesiones por ID conservando el documento crudo y permitiendo que los
 * consumidores distingan un documento ausente de uno corrupto.
 */
export async function readSessionRecordsByIds(
  sessionIds: string[],
): Promise<SessionRecordEntry[]> {
  const unique = [...new Set(sessionIds)]
  if (unique.length === 0) return []
  const entries: SessionRecordEntry[] = []
  let missing = unique

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().classSession.findMany({
        where: { id: { in: unique } },
        orderBy: { id: 'asc' },
      })
      const found = new Set<string>()
      for (const row of rows) {
        const raw = sessionRawFromSql(row)
        entries.push({ id: row.id, session: mapClassSession(row.id, raw), raw })
        found.add(row.id)
      }
      missing = unique.filter((id) => !found.has(id))
    } catch (error) {
      logServerError('session-store:session-records-by-ids', error, { count: unique.length })
    }
  }

  if (missing.length === 0) return entries
  // Sin credenciales de Firebase Admin (p. ej. pruebas de integración SQL) no
  // se intenta el respaldo Firestore: PostgreSQL es la única fuente.
  if (isPostgresBackendEnabled() && !isFirebaseAdminConfigured()) return entries
  const db = getAdminFirestore()
  for (const group of chunk(missing, 100)) {
    try {
      const documents = await db.getAll(
        ...group.map((sessionId) => db.collection(COLLECTIONS.sessions).doc(sessionId)),
      )
      for (const document of documents) {
        if (!document.exists) continue
        const raw = document.data() ?? {}
        entries.push({
          id: document.id,
          session: mapClassSession(document.id, raw),
          raw,
        })
      }
    } catch (error) {
      if (isPostgresBackendEnabled()) {
        logServerError('session-store:session-records-by-ids-fallback', error, {
          count: group.length,
        })
        continue
      }
      throw error
    }
  }
  return entries
}

export async function readSessionsByIds(sessionIds: string[]): Promise<ClassSession[]> {
  const unique = [...new Set(sessionIds)]
  if (unique.length === 0) return []
  const sessions: ClassSession[] = []
  let missing = unique

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().classSession.findMany({
        where: { id: { in: unique } },
        orderBy: { id: 'asc' },
      })
      const found = new Set<string>()
      for (const row of rows) {
        const session = fromSqlClassSession(row)
        if (!session) continue
        sessions.push(session)
        found.add(row.id)
      }
      missing = unique.filter((id) => !found.has(id))
    } catch (error) {
      logServerError('session-store:sessions-by-ids', error, { count: unique.length })
    }
  }

  const db = getAdminFirestore()
  for (const group of chunk(missing, 100)) {
    try {
      const documents = await db.getAll(
        ...group.map((sessionId) => db.collection(COLLECTIONS.sessions).doc(sessionId)),
      )
      for (const document of documents) {
        if (!document.exists) continue
        const session = mapClassSession(document.id, document.data())
        if (session) sessions.push(session)
      }
    } catch (error) {
      if (isPostgresBackendEnabled()) {
        logServerError('session-store:sessions-by-ids-fallback', error, { count: group.length })
        continue
      }
      throw error
    }
  }
  return sessions
}

export async function readSessionsByTeacher(
  teacherUid: string,
  limit: number,
): Promise<ClassSession[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().classSession.findMany({
        where: { teacherUid },
        orderBy: [{ dateKey: 'desc' }, { id: 'asc' }],
        take: limit,
      })
      return rows.flatMap((row) => {
        const session = fromSqlClassSession(row)
        return session ? [session] : []
      })
    } catch (error) {
      logServerError('session-store:sessions-by-teacher', error, { teacherUid })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.sessions)
      .where('teacherUid', '==', teacherUid)
      .orderBy('dateKey', 'desc')
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const session = mapClassSession(document.id, document.data())
      return session ? [session] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:sessions-by-teacher-fallback', error, { teacherUid })
      return []
    }
    throw error
  }
}

export async function readAutomaticallyPreparedSessionsByDate(
  dateKey: string,
  limit: number,
): Promise<ClassSession[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().classSession.findMany({
        where: { dateKey, automaticallyPrepared: true },
        orderBy: { id: 'asc' },
        take: limit,
      })
      return rows.flatMap((row) => {
        const session = fromSqlClassSession(row)
        return session ? [session] : []
      })
    } catch (error) {
      logServerError('session-store:prepared-by-date', error, { dateKey })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.sessions)
      .where('dateKey', '==', dateKey)
      .where('automaticallyPrepared', '==', true)
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const session = mapClassSession(document.id, document.data())
      return session ? [session] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:prepared-by-date-fallback', error, { dateKey })
      return []
    }
    throw error
  }
}

export async function readSessionsByDateAndStatus(
  dateKey: string,
  status: SessionStatus,
  limit: number,
): Promise<StoredSessionRecord[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().classSession.findMany({
        where: { dateKey, status },
        orderBy: { id: 'asc' },
        take: limit,
      })
      return rows.flatMap((row) => {
        const session = fromSqlClassSession(row)
        return session ? [{ session, raw: sessionRawFromSql(row) }] : []
      })
    } catch (error) {
      logServerError('session-store:sessions-by-date-status', error, { dateKey, status })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.sessions)
      .where('dateKey', '==', dateKey)
      .where('status', '==', status)
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const session = mapClassSession(document.id, document.data())
      return session ? [{ session, raw: document.data() ?? {} }] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:sessions-by-date-status-fallback', error, { dateKey, status })
      return []
    }
    throw error
  }
}

export async function readSessionsByCourseDate(
  courseIds: string[],
  dateKey: string,
): Promise<ClassSession[]> {
  const unique = [...new Set(courseIds)]
  if (unique.length === 0) return []

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().classSession.findMany({
        where: { courseId: { in: unique }, dateKey },
        orderBy: { id: 'asc' },
      })
      return rows.flatMap((row) => {
        const session = fromSqlClassSession(row)
        return session ? [session] : []
      })
    } catch (error) {
      logServerError('session-store:sessions-by-course-date', error, { dateKey })
    }
  }

  const db = getAdminFirestore()
  const sessions: ClassSession[] = []
  for (const group of chunk(unique, 10)) {
    try {
      const snapshot = await db
        .collection(COLLECTIONS.sessions)
        .where('courseId', 'in', group)
        .where('dateKey', '==', dateKey)
        .get()
      for (const document of snapshot.docs) {
        const session = mapClassSession(document.id, document.data())
        if (session) sessions.push(session)
      }
    } catch (error) {
      if (isPostgresBackendEnabled()) {
        logServerError('session-store:sessions-by-course-date-fallback', error, { dateKey })
        continue
      }
      throw error
    }
  }
  return sessions
}

export async function readSessionRecordsInRange(
  filters: SessionRangeFilters,
  limit: number,
): Promise<StoredSessionRecord[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().classSession.findMany({
        where: {
          dateKey: { gte: filters.fromDate, lte: filters.toDate },
          ...(filters.courseId ? { courseId: filters.courseId } : {}),
          ...(filters.teacherUid ? { teacherUid: filters.teacherUid } : {}),
        },
        orderBy: [{ dateKey: 'desc' }, { id: 'asc' }],
        take: limit,
      })
      return rows.flatMap((row) => {
        const session = fromSqlClassSession(row)
        return session ? [{ session, raw: sessionRawFromSql(row) }] : []
      })
    } catch (error) {
      logServerError('session-store:sessions-in-range', error, {
        fromDate: filters.fromDate,
        toDate: filters.toDate,
      })
    }
  }

  try {
    const db = getAdminFirestore()
    let query = db
      .collection(COLLECTIONS.sessions)
      .where('dateKey', '>=', filters.fromDate)
      .where('dateKey', '<=', filters.toDate)
      .orderBy('dateKey', 'desc')
    if (filters.courseId) {
      query = query.where('courseId', '==', filters.courseId)
    } else if (filters.teacherUid) {
      query = query.where('teacherUid', '==', filters.teacherUid)
    }
    const snapshot = await query.limit(limit).get()
    return snapshot.docs.flatMap((document) => {
      const session = mapClassSession(document.id, document.data())
      return session ? [{ session, raw: document.data() ?? {} }] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:sessions-in-range-fallback', error, {
        fromDate: filters.fromDate,
        toDate: filters.toDate,
      })
      return []
    }
    throw error
  }
}

export async function readAttendanceByTeacher(
  teacherUid: string,
  limit: number,
): Promise<AttendanceRecord[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().attendance.findMany({
        where: { teacherUid },
        orderBy: [{ markedAt: 'desc' }, { id: 'asc' }],
        take: limit,
      })
      return rows.flatMap((row) => {
        const record = fromSqlAttendance(row)
        return record ? [record] : []
      })
    } catch (error) {
      logServerError('session-store:attendance-by-teacher', error, { teacherUid })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.attendance)
      .where('teacherUid', '==', teacherUid)
      .orderBy('markedAt', 'desc')
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const record = mapAttendance(document.id, document.data())
      return record ? [record] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:attendance-by-teacher-fallback', error, { teacherUid })
      return []
    }
    throw error
  }
}

export async function readAttendanceByStudent(
  studentId: string,
  limit: number,
): Promise<AttendanceRecord[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().attendance.findMany({
        where: { studentId },
        orderBy: [{ markedAt: 'desc' }, { id: 'asc' }],
        take: limit,
      })
      return rows.flatMap((row) => {
        const record = fromSqlAttendance(row)
        return record ? [record] : []
      })
    } catch (error) {
      logServerError('session-store:attendance-by-student', error, { studentId })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.attendance)
      .where('studentId', '==', studentId)
      .orderBy('markedAt', 'desc')
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const record = mapAttendance(document.id, document.data())
      return record ? [record] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:attendance-by-student-fallback', error, { studentId })
      return []
    }
    throw error
  }
}

export async function readAttendanceBySession(
  sessionId: string,
  limit?: number,
): Promise<AttendanceRecord[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().attendance.findMany({
        where: { sessionId },
        orderBy: [{ markedAt: 'asc' }, { id: 'asc' }],
        ...(limit !== undefined ? { take: limit } : {}),
      })
      return rows.flatMap((row) => {
        const record = fromSqlAttendance(row)
        return record ? [record] : []
      })
    } catch (error) {
      logServerError('session-store:attendance-by-session', error, { sessionId })
    }
  }

  try {
    const query = getAdminFirestore()
      .collection(COLLECTIONS.attendance)
      .where('sessionId', '==', sessionId)
      .orderBy('markedAt')
    const snapshot = await (limit !== undefined ? query.limit(limit) : query).get()
    return snapshot.docs.flatMap((document) => {
      const record = mapAttendance(document.id, document.data())
      return record ? [record] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:attendance-by-session-fallback', error, { sessionId })
      return []
    }
    throw error
  }
}

export async function readAttendanceBySessionIds(
  sessionIds: string[],
  limit: number,
): Promise<AttendanceRecord[]> {
  const unique = [...new Set(sessionIds)]
  if (unique.length === 0 || limit <= 0) return []

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().attendance.findMany({
        where: { sessionId: { in: unique } },
        orderBy: [{ sessionId: 'asc' }, { markedAt: 'asc' }, { id: 'asc' }],
        take: limit,
      })
      return rows.flatMap((row) => {
        const record = fromSqlAttendance(row)
        return record ? [record] : []
      })
    } catch (error) {
      logServerError('session-store:attendance-by-sessions', error, { count: unique.length })
    }
  }

  const db = getAdminFirestore()
  const result: AttendanceRecord[] = []
  for (const group of chunk(unique, 30)) {
    const remaining = limit - result.length
    if (remaining <= 0) break
    try {
      const snapshot = await db
        .collection(COLLECTIONS.attendance)
        .where('sessionId', 'in', group)
        .limit(remaining)
        .get()
      for (const document of snapshot.docs) {
        const record = mapAttendance(document.id, document.data())
        if (record) result.push(record)
      }
    } catch (error) {
      if (isPostgresBackendEnabled()) {
        logServerError('session-store:attendance-by-sessions-fallback', error, {
          count: group.length,
        })
        return result
      }
      throw error
    }
  }
  return result
}

export type StoredAttendanceRecord = {
  record: AttendanceRecord | null
  raw: Record<string, unknown>
  id: string
}

/**
 * Lectura de asistencias por sesiones conservando el documento crudo para que
 * los consumidores apliquen sus validaciones de integridad (reportes).
 */
export async function readAttendanceWithRawBySessionIds(
  sessionIds: string[],
  limit: number,
): Promise<StoredAttendanceRecord[]> {
  const unique = [...new Set(sessionIds)]
  if (unique.length === 0 || limit <= 0) return []

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().attendance.findMany({
        where: { sessionId: { in: unique } },
        orderBy: [{ sessionId: 'asc' }, { markedAt: 'asc' }, { id: 'asc' }],
        take: limit,
      })
      return rows.map((row) => ({
        id: row.id,
        record: fromSqlAttendance(row),
        raw: attendanceRawFromSql(row),
      }))
    } catch (error) {
      logServerError('session-store:attendance-raw-by-sessions', error, { count: unique.length })
    }
  }

  const db = getAdminFirestore()
  const result: StoredAttendanceRecord[] = []
  for (const group of chunk(unique, 30)) {
    const remaining = limit - result.length
    if (remaining <= 0) break
    try {
      const snapshot = await db
        .collection(COLLECTIONS.attendance)
        .where('sessionId', 'in', group)
        .limit(remaining)
        .get()
      for (const document of snapshot.docs) {
        const raw = document.data() ?? {}
        result.push({ id: document.id, record: mapAttendance(document.id, raw), raw })
      }
    } catch (error) {
      if (isPostgresBackendEnabled()) {
        logServerError('session-store:attendance-raw-by-sessions-fallback', error, {
          count: group.length,
        })
        return result
      }
      throw error
    }
  }
  return result
}

export async function readNotification(notificationId: string): Promise<AppNotification | null> {
  if (isPostgresBackendEnabled()) {
    try {
      const row = await getPrisma().notification.findUnique({ where: { id: notificationId } })
      if (row) {
        const notification = fromSqlNotification(row)
        if (notification) return notification
      }
    } catch (error) {
      logServerError('session-store:notification', error, { notificationId })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.notifications)
      .doc(notificationId)
      .get()
    if (!snapshot.exists) return null
    return mapNotification(snapshot.id, snapshot.data())
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:notification-fallback', error, { notificationId })
      return null
    }
    throw error
  }
}

export async function readNotificationsByUser(
  userUid: string,
  limit: number,
): Promise<AppNotification[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().notification.findMany({
        where: { userUid },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: limit,
      })
      return rows.flatMap((row) => {
        const notification = fromSqlNotification(row)
        return notification ? [notification] : []
      })
    } catch (error) {
      logServerError('session-store:notifications-by-user', error, { userUid })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.notifications)
      .where('userUid', '==', userUid)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const notification = mapNotification(document.id, document.data())
      return notification ? [notification] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:notifications-by-user-fallback', error, { userUid })
      return []
    }
    throw error
  }
}

export async function listNotificationsPage(
  cursor: string | null | undefined,
  pageSize: number,
): Promise<{ items: AppNotification[]; nextCursor: string | null }> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().notification.findMany({
        where: cursor ? { id: { gt: cursor } } : undefined,
        orderBy: { id: 'asc' },
        take: pageSize + 1,
      })
      const page = rows.slice(0, pageSize)
      return {
        items: page.flatMap((row) => {
          const notification = fromSqlNotification(row)
          return notification ? [notification] : []
        }),
        nextCursor: rows.length > pageSize ? (page.at(-1)?.id ?? null) : null,
      }
    } catch (error) {
      logServerError('session-store:notifications-page', error, { cursor })
    }
  }

  try {
    const db = getAdminFirestore()
    let query = db
      .collection(COLLECTIONS.notifications)
      .orderBy(FieldPath.documentId())
      .limit(pageSize + 1)
    if (cursor) query = query.startAfter(cursor)
    const snapshot = await query.get()
    const docs = snapshot.docs.slice(0, pageSize)
    return {
      items: docs.flatMap((document) => {
        const notification = mapNotification(document.id, document.data())
        return notification ? [notification] : []
      }),
      nextCursor: snapshot.docs.length > pageSize ? (docs.at(-1)?.id ?? null) : null,
    }
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:notifications-page-fallback', error, { cursor })
      return { items: [], nextCursor: null }
    }
    throw error
  }
}

export async function readAttendanceSettingsDocument(): Promise<{
  exists: boolean
  data: Record<string, unknown> | undefined
}> {
  if (isPostgresBackendEnabled()) {
    try {
      const row = await getPrisma().attendanceSettings.findUnique({
        where: { id: 'attendance' },
      })
      if (row) {
        return {
          exists: true,
          data: {
            presentMinutes: row.presentMinutes,
            lateMinutes: row.lateMinutes,
            qrWindowSeconds: row.qrWindowSeconds,
            timezone: row.timezone,
            updatedAt: row.updatedAt,
          },
        }
      }
    } catch (error) {
      logServerError('session-store:attendance-settings', error)
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(SETTINGS_COLLECTION)
      .doc(ATTENDANCE_SETTINGS_DOC)
      .get()
    return { exists: snapshot.exists, data: snapshot.data() }
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('session-store:attendance-settings-fallback', error)
      return { exists: false, data: undefined }
    }
    throw error
  }
}
