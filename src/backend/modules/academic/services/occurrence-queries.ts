import 'server-only'
import { FieldPath } from 'firebase-admin/firestore'
import { getPrisma } from '@/backend/lib/db'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { logServerError } from '@/backend/lib/observability'
import {
  fromSqlAcademicCalendar,
  fromSqlSchedule,
  fromSqlScheduleException,
  fromSqlScheduleVersion,
} from '@/backend/lib/schedule-store'
import {
  readAllCourses,
  readCourse as readStoredCourse,
  readCoursesByTeacher,
} from '@/backend/lib/academic-store'
import {
  readAttendanceSettingsDocument,
  readSessionRecordsByIds,
} from '@/backend/lib/session-store'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import {
  mapAcademicCalendarRecord,
  mapAttendanceSettings,
  mapCourse,
  mapLegacyScheduleVersion,
  mapSchedule,
  mapScheduleExceptionRecord,
  mapScheduleVersion,
} from '@/backend/modules/academic/services/mappers'
import { prepareOccurrenceInputs } from '@/backend/modules/academic/services/occurrence-input'
import {
  isDateKey,
  resolveOccurrencesForDate,
  type DayOccurrences,
  type Occurrence,
} from '@/shared/attendance/occurrences'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import { COLLECTIONS } from '@/shared/models/collections'
import type {
  AcademicCalendarRecord,
  ScheduleExceptionRecord,
  ScheduleVersionRecord,
} from '@/shared/models/scheduling'
import type { Course, Schedule } from '@/shared/models/academic'
import { assertIdPart, sessionDocId } from '@/shared/models/ids'

const READ_ROLES = ['administrador', 'docente', 'monitor'] as const
const MAX_COURSES = 100
const MAX_SCHEDULES = 500
const MAX_VERSIONS_PER_GROUP = 2000
const MAX_VERSIONS = 10_000
const MAX_DAY_RECORDS = 500
const QUERY_GROUP_SIZE = 10
const SESSION_BATCH_SIZE = 100

function badRequest(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function notFound(message: string): never {
  throw new HttpError(404, 'not-found', message)
}

function forbidden(message: string): never {
  throw new HttpError(403, 'forbidden', message)
}

function conflict(message: string): never {
  throw new HttpError(409, 'scheduling-data-conflict', message)
}

function chunks<T>(values: readonly T[], size: number): T[][] {
  const result: T[][] = []
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size))
  }
  return result
}

function requiredCourseId(value: string): string {
  try {
    return assertIdPart(value, 'courseId')
  } catch {
    return badRequest('El identificador del curso no es válido.')
  }
}

function readCourse(document: {
  id: string
  data: () => FirebaseFirestore.DocumentData | undefined
}): Course {
  const course = mapCourse(document.id, document.data())
  if (!course) conflict('Hay un curso persistido con datos inválidos.')
  return course
}

async function readCourses(actor: ServerActor, requestedCourseId?: string): Promise<Course[]> {
  if (isPostgresBackendEnabled()) {
    if (requestedCourseId !== undefined) {
      const courseId = requiredCourseId(requestedCourseId)
      const course = await readStoredCourse(courseId)
      if (!course) notFound('El curso solicitado no existe.')
      if (actor.role === 'docente' && course.teacherUid !== actor.uid) {
        forbidden('El curso solicitado no está asignado a tu cuenta.')
      }
      return [course]
    }
    const courses =
      actor.role === 'docente'
        ? await readCoursesByTeacher(actor.uid, MAX_COURSES + 1)
        : await readAllCourses(MAX_COURSES + 1)
    if (courses.length > MAX_COURSES) {
      conflict('La consulta abarca demasiados cursos; especifica un curso para continuar.')
    }
    return courses
  }

  const db = getAdminFirestore()
  if (requestedCourseId !== undefined) {
    const courseId = requiredCourseId(requestedCourseId)
    const snapshot = await db.collection(COLLECTIONS.courses).doc(courseId).get()
    if (!snapshot.exists) notFound('El curso solicitado no existe.')
    const course = readCourse(snapshot)
    if (actor.role === 'docente' && course.teacherUid !== actor.uid) {
      forbidden('El curso solicitado no está asignado a tu cuenta.')
    }
    return [course]
  }

  const query =
    actor.role === 'docente'
      ? db
          .collection(COLLECTIONS.courses)
          .where('teacherUid', '==', actor.uid)
          .orderBy('code')
          .limit(MAX_COURSES + 1)
      : db
          .collection(COLLECTIONS.courses)
          .orderBy(FieldPath.documentId())
          .limit(MAX_COURSES + 1)
  const snapshot = await query.get()
  if (snapshot.size > MAX_COURSES) {
    conflict('La consulta abarca demasiados cursos; especifica un curso para continuar.')
  }
  return snapshot.docs.map(readCourse)
}

async function readSchedules(courses: readonly Course[]): Promise<Schedule[]> {
  if (courses.length === 0) return []
  const allowedCourseIds = new Set(courses.map((course) => course.id))

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().schedule.findMany({
        where: { courseId: { in: [...allowedCourseIds] } },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }, { id: 'asc' }],
        take: MAX_SCHEDULES + 1,
      })
      if (rows.length > MAX_SCHEDULES) {
        conflict('La consulta abarca demasiados horarios para resolver un solo día.')
      }
      return rows.map((row) => {
        const schedule = fromSqlSchedule(row)
        if (!schedule) conflict('Hay un horario persistido con datos inválidos.')
        if (!allowedCourseIds.has(schedule.courseId)) {
          conflict('Un horario persistido no coincide con su curso.')
        }
        return schedule
      })
    } catch (error) {
      if (error instanceof HttpError) throw error
      logServerError('occurrence-queries:schedules', error)
    }
  }

  const db = getAdminFirestore()
  const courseIds = [...allowedCourseIds]
  const snapshots = await Promise.all(
    chunks(courseIds, QUERY_GROUP_SIZE).map((group) =>
      db
        .collection(COLLECTIONS.schedules)
        .where('courseId', 'in', group)
        .limit(MAX_SCHEDULES + 1)
        .get(),
    ),
  )
  const documents = snapshots.flatMap((snapshot) => snapshot.docs)
  if (documents.length > MAX_SCHEDULES) {
    conflict('La consulta abarca demasiados horarios para resolver un solo día.')
  }

  return documents.map((document) => {
    const schedule = mapSchedule(document.id, document.data())
    if (!schedule) conflict('Hay un horario persistido con datos inválidos.')
    if (!allowedCourseIds.has(schedule.courseId)) {
      conflict('Un horario persistido no coincide con su curso.')
    }
    return schedule
  })
}

async function readScheduleVersions(
  schedules: readonly Schedule[],
  courses: readonly Course[],
): Promise<ScheduleVersionRecord[]> {
  if (schedules.length === 0) return []

  const scheduleIds = [...new Set(schedules.map((schedule) => schedule.id))]
  const buildResult = (
    documents: Array<{ id: string; data: () => unknown }>,
  ): ScheduleVersionRecord[] => {
    const schedulesById = new Map(schedules.map((schedule) => [schedule.id, schedule]))
    const coursesById = new Map(courses.map((course) => [course.id, course]))
    const versionsBySchedule = new Map<string, ScheduleVersionRecord[]>()
    for (const document of documents) {
      const version = mapScheduleVersion(document.id, document.data())
      if (!version) conflict('Hay una versión de horario persistida con datos inválidos.')
      const schedule = schedulesById.get(version.scheduleId)
      if (
        !schedule ||
        version.courseId !== schedule.courseId ||
        !coursesById.has(version.courseId)
      ) {
        conflict('Una versión de horario no coincide con el curso asignado.')
      }
      const group = versionsBySchedule.get(version.scheduleId) ?? []
      group.push(version)
      versionsBySchedule.set(version.scheduleId, group)
    }

    const result: ScheduleVersionRecord[] = []
    for (const schedule of schedules) {
      const versions = versionsBySchedule.get(schedule.id) ?? []
      result.push(...versions)
      if (versions.some((version) => version.version === 1)) continue

      const course = coursesById.get(schedule.courseId)
      const legacy = course
        ? mapLegacyScheduleVersion(schedule.id, schedule, course.teacherUid)
        : null
      if (!legacy) conflict('Un horario legado no puede convertirse en una versión válida.')
      result.push(legacy)
    }
    return result
  }

  if (isPostgresBackendEnabled()) {
    try {
      const snapshots = await Promise.all(
        chunks(scheduleIds, QUERY_GROUP_SIZE).map((group) =>
          getPrisma().scheduleVersion.findMany({
            where: { scheduleId: { in: group } },
            orderBy: [{ version: 'asc' }, { id: 'asc' }],
            take: MAX_VERSIONS_PER_GROUP + 1,
          }),
        ),
      )
      if (snapshots.some((rows) => rows.length > MAX_VERSIONS_PER_GROUP)) {
        conflict('Hay demasiadas versiones de horarios para validar la consulta con seguridad.')
      }
      const rows = snapshots.flat()
      if (rows.length > MAX_VERSIONS) {
        conflict('Hay demasiadas versiones de horarios para validar la consulta con seguridad.')
      }
      const documents = rows.map((row) => ({ id: row.id, data: () => row }))
      return buildResult(documents)
    } catch (error) {
      if (error instanceof HttpError) throw error
      logServerError('occurrence-queries:versions', error, { count: scheduleIds.length })
    }
  }

  const db = getAdminFirestore()
  const snapshots = await Promise.all(
    chunks(scheduleIds, QUERY_GROUP_SIZE).map((group) =>
      db
        .collection(COLLECTIONS.scheduleVersions)
        .where('scheduleId', 'in', group)
        .limit(MAX_VERSIONS_PER_GROUP + 1)
        .get(),
    ),
  )
  const documents = snapshots.flatMap((snapshot) => snapshot.docs)
  if (
    snapshots.some((snapshot) => snapshot.size > MAX_VERSIONS_PER_GROUP) ||
    documents.length > MAX_VERSIONS
  ) {
    conflict('Hay demasiadas versiones de horarios para validar la consulta con seguridad.')
  }
  return buildResult(documents)
}

async function readCalendar(dateKey: string): Promise<AcademicCalendarRecord[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().academicCalendarEntry.findMany({
        where: { dateKey },
        orderBy: { id: 'asc' },
        take: MAX_DAY_RECORDS + 1,
      })
      if (rows.length > MAX_DAY_RECORDS) {
        conflict('Hay demasiadas entradas de calendario para validar la fecha.')
      }
      return rows.map((row) => {
        const entry = fromSqlAcademicCalendar(row)
        if (!entry) conflict('Hay una entrada de calendario persistida con datos inválidos.')
        return entry
      })
    } catch (error) {
      if (error instanceof HttpError) throw error
      logServerError('occurrence-queries:calendar', error, { dateKey })
    }
  }

  const snapshot = await getAdminFirestore()
    .collection(COLLECTIONS.academicCalendar)
    .where('dateKey', '==', dateKey)
    .limit(MAX_DAY_RECORDS + 1)
    .get()
  if (snapshot.size > MAX_DAY_RECORDS) {
    conflict('Hay demasiadas entradas de calendario para validar la fecha.')
  }
  return snapshot.docs.map((document) => {
    const entry = mapAcademicCalendarRecord(document.id, document.data())
    if (!entry) conflict('Hay una entrada de calendario persistida con datos inválidos.')
    return entry
  })
}

async function readExceptions(
  dateKey: string,
  scheduleIds: ReadonlySet<string>,
): Promise<ScheduleExceptionRecord[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const prisma = getPrisma()
      const [bySourceDate, byTargetDate] = await Promise.all([
        prisma.scheduleException.findMany({
          where: { dateKey },
          orderBy: { id: 'asc' },
          take: MAX_DAY_RECORDS + 1,
        }),
        prisma.scheduleException.findMany({
          where: { newDateKey: dateKey },
          orderBy: { id: 'asc' },
          take: MAX_DAY_RECORDS + 1,
        }),
      ])
      if (bySourceDate.length > MAX_DAY_RECORDS || byTargetDate.length > MAX_DAY_RECORDS) {
        conflict('Hay demasiadas excepciones para validar la fecha.')
      }
      const records = new Map<string, ScheduleExceptionRecord>()
      for (const row of [...bySourceDate, ...byTargetDate]) {
        if (!scheduleIds.has(row.scheduleId)) continue
        const exception = fromSqlScheduleException(row)
        if (!exception) conflict('Hay una excepción persistida con datos inválidos.')
        records.set(exception.id, exception)
      }
      return [...records.values()]
    } catch (error) {
      if (error instanceof HttpError) throw error
      logServerError('occurrence-queries:exceptions', error, { dateKey })
    }
  }

  const collection = getAdminFirestore().collection(COLLECTIONS.scheduleExceptions)
  const [bySourceDate, byTargetDate] = await Promise.all([
    collection
      .where('dateKey', '==', dateKey)
      .limit(MAX_DAY_RECORDS + 1)
      .get(),
    collection
      .where('newDateKey', '==', dateKey)
      .limit(MAX_DAY_RECORDS + 1)
      .get(),
  ])
  if (bySourceDate.size > MAX_DAY_RECORDS || byTargetDate.size > MAX_DAY_RECORDS) {
    conflict('Hay demasiadas excepciones para validar la fecha.')
  }

  const records = new Map<string, ScheduleExceptionRecord>()
  for (const document of [...bySourceDate.docs, ...byTargetDate.docs]) {
    const data = document.data()
    if (typeof data.scheduleId !== 'string') {
      conflict('Hay una excepción persistida con datos inválidos.')
    }
    if (!scheduleIds.has(data.scheduleId)) continue
    const exception = mapScheduleExceptionRecord(document.id, data)
    if (!exception) conflict('Hay una excepción persistida con datos inválidos.')
    records.set(exception.id, exception)
  }
  return [...records.values()]
}

async function applyPersistedSessionStatuses(occurrences: Occurrence[]): Promise<void> {
  if (occurrences.length === 0) return

  const entries = await readSessionRecordsByIds(
    occurrences.map((occurrence) => occurrence.sessionKey),
  )
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  for (const occurrence of occurrences) {
    const entry = byId.get(occurrence.sessionKey)
    if (!entry) continue
    const session = entry.session
    if (
      !session ||
      session.id !== sessionDocId(occurrence.scheduleId, occurrence.dateKey) ||
      session.scheduleId !== occurrence.scheduleId ||
      session.courseId !== occurrence.courseId ||
      session.dateKey !== occurrence.dateKey ||
      Number.isNaN(session.startsAt.getTime()) ||
      Number.isNaN(session.closesAt.getTime()) ||
      Number.isNaN(session.createdAt.getTime()) ||
      Number.isNaN(session.updatedAt.getTime()) ||
      (session.closedAt !== null && Number.isNaN(session.closedAt.getTime()))
    ) {
      conflict('Una sesión materializada no coincide con la ocurrencia resuelta.')
    }
    if (session.status === 'cerrada' && occurrence.status !== 'cancelada') {
      occurrence.status = 'cerrada'
    }
  }
}

export async function readOccurrencesForDate(
  actor: ServerActor,
  dateKey: string,
  requestedCourseId?: string,
  now: Date = new Date(),
): Promise<DayOccurrences> {
  requireRoles(actor, READ_ROLES)
  if (!isDateKey(dateKey)) badRequest('La fecha debe ser válida y usar el formato YYYY-MM-DD.')
  if (Number.isNaN(now.getTime())) badRequest('La hora de resolución no es válida.')

  const courses = await readCourses(actor, requestedCourseId)
  if (courses.length === 0) {
    return { dateKey, occurrences: [], conflicts: [] }
  }

  const schedules = await readSchedules(courses)
  if (schedules.length === 0) {
    return { dateKey, occurrences: [], conflicts: [] }
  }

  const [versions, calendar, exceptions, settingsSnapshot] = await Promise.all([
    readScheduleVersions(schedules, courses),
    readCalendar(dateKey),
    readExceptions(dateKey, new Set(schedules.map((schedule) => schedule.id))),
    readAttendanceSettingsDocument(),
  ])

  const persistedSettings = settingsSnapshot.exists
    ? mapAttendanceSettings(settingsSnapshot.data)
    : null
  if (settingsSnapshot.exists && !persistedSettings) {
    conflict('La configuración de asistencia persistida tiene datos inválidos.')
  }
  if (persistedSettings && persistedSettings.timezone !== ATTENDANCE_DEFAULTS.timezone) {
    conflict('La configuración de asistencia debe usar America/Lima.')
  }
  const settings = persistedSettings ?? ATTENDANCE_DEFAULTS
  const prepared = prepareOccurrenceInputs({ versions, calendar, exceptions })
  if (!prepared.ok) {
    conflict('Los datos de horarios, calendario o excepciones contienen conflictos.')
  }

  const courseIds = courses.map((course) => course.id)
  const day = resolveOccurrencesForDate({
    dateKey,
    versions: prepared.versions,
    calendar: prepared.calendar,
    exceptions: prepared.exceptions,
    settings: {
      presentMinutes: settings.presentMinutes,
      lateMinutes: settings.lateMinutes,
    },
    now,
    courseIds,
  })
  await applyPersistedSessionStatuses(day.occurrences)
  return day
}
