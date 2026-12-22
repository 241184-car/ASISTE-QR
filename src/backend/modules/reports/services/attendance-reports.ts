import 'server-only'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import {
  readCourse as readStoredCourse,
  readCoursesByIds,
  readEnrollmentsByCourses,
} from '@/backend/lib/academic-store'
import {
  readAttendanceSettingsDocument,
  readAttendanceWithRawBySessionIds,
  readSessionRecordsInRange,
} from '@/backend/lib/session-store'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import { readStudentProfiles, readTeacherProfiles } from '@/backend/lib/identity-store'
import {
  mapAttendance,
  mapAttendanceSettings,
  mapClassSession,
  mapCourse,
  mapEnrollment,
} from '@/backend/modules/academic/services/mappers'
import type {
  AttendanceRecord,
  AttendanceSettings,
  ClassSession,
  Course,
  Enrollment,
  StudentProfile,
  TeacherProfile,
} from '@/shared/models/academic'
import { isEnrollmentActiveAt } from '@/shared/attendance/enrollment'
import { attendanceWindow, limaDateParts } from '@/shared/attendance/rules'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import { isDateKey } from '@/shared/attendance/occurrences'
import {
  ATTENDANCE_SETTINGS_DOC,
  COLLECTIONS,
  SETTINGS_COLLECTION,
} from '@/shared/models/collections'
import { assertIdPart, attendanceDocId, enrollmentDocId } from '@/shared/models/ids'
import type {
  AttendanceReportCounts,
  AttendanceReportData,
  AttendanceReportFilters,
  AttendanceReportPeriodSummary,
  AttendanceReportRosterRow,
  AttendanceReportSession,
  AttendanceReportStatus,
} from '@/shared/contracts/reports'

const STAFF = ['administrador', 'docente'] as const
const MAX_REPORT_SESSIONS = 500
const MAX_REPORT_ENROLLMENTS = 10_000
const MAX_REPORT_RECORDS = 10_000

function invalid(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function conflict(message: string): never {
  throw new HttpError(409, 'attendance-report-conflict', message)
}

function emptyCounts(): AttendanceReportCounts {
  return {
    presente: 0,
    tardanza: 0,
    ausente: 0,
    justificado: 0,
    pendiente: 0,
  }
}

function increment(counts: AttendanceReportCounts, status: AttendanceReportStatus): void {
  counts[status] += 1
}

function attendanceRate(counts: AttendanceReportCounts): number {
  const denominator = counts.presente + counts.tardanza + counts.ausente
  return denominator === 0
    ? 0
    : Math.round(((counts.presente + counts.tardanza) / denominator) * 100)
}

function parseDate(value: unknown, label: string): string {
  if (typeof value !== 'string' || !isDateKey(value)) {
    invalid(`${label} debe tener el formato YYYY-MM-DD.`)
  }
  const parsed = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    invalid(`${label} no existe en el calendario.`)
  }
  return value
}

export function parseAttendanceReportFilters(
  input: Record<string, unknown>,
  now: Date = new Date(),
): AttendanceReportFilters {
  if (Number.isNaN(now.getTime())) invalid('La hora de consulta no es válida.')
  const todayKey = limaDateParts(now).dateKey
  const monthStart = `${todayKey.slice(0, 7)}-01`
  const fromValue = input.fromDate
  const toValue = input.toDate
  if ((fromValue === undefined) !== (toValue === undefined)) {
    invalid('Debes indicar las fechas inicial y final.')
  }
  const fromDate = fromValue === undefined ? monthStart : parseDate(fromValue, 'La fecha inicial')
  const toDate = toValue === undefined ? todayKey : parseDate(toValue, 'La fecha final')
  const span =
    (Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86_400_000
  if (span < 0 || span > 366) {
    invalid('El rango de consulta debe estar dentro de un mismo año académico.')
  }

  const rawCourseId = input.courseId
  let courseId: string | null = null
  if (rawCourseId !== undefined && rawCourseId !== null && rawCourseId !== '') {
    if (typeof rawCourseId !== 'string') invalid('El curso solicitado no es válido.')
    try {
      courseId = assertIdPart(rawCourseId, 'courseId')
    } catch {
      invalid('El curso solicitado no es válido.')
    }
  }

  const rawPeriod = input.academicPeriod
  let academicPeriod: string | null = null
  if (rawPeriod !== undefined && rawPeriod !== null && rawPeriod !== '') {
    if (typeof rawPeriod !== 'string' || rawPeriod.trim().length > 32) {
      invalid('El periodo académico no es válido.')
    }
    academicPeriod = rawPeriod.trim()
  }

  return { fromDate, toDate, courseId, academicPeriod }
}

function readAttendanceSettings(data: unknown, exists: boolean): AttendanceSettings {
  const settings = exists ? mapAttendanceSettings(data) : null
  if (exists && !settings) conflict('La configuración de asistencia tiene datos inválidos.')
  if (settings && settings.timezone !== ATTENDANCE_DEFAULTS.timezone) {
    conflict('La configuración de asistencia debe usar America/Lima.')
  }
  return (
    settings ?? {
      presentMinutes: ATTENDANCE_DEFAULTS.presentMinutes,
      lateMinutes: ATTENDANCE_DEFAULTS.lateMinutes,
      qrWindowSeconds: ATTENDANCE_DEFAULTS.qrLifetimeSeconds,
      timezone: ATTENDANCE_DEFAULTS.timezone,
      updatedAt: new Date(0),
    }
  )
}

function readSession(id: string, data: unknown): ClassSession {
  const session = mapClassSession(id, data)
  if (
    !session ||
    !isDateKey(session.dateKey) ||
    !Number.isFinite(session.startsAt.getTime()) ||
    !Number.isFinite(session.closesAt.getTime()) ||
    (session.closedAt !== null && !Number.isFinite(session.closedAt.getTime()))
  ) {
    conflict('Una sesión del periodo tiene datos inválidos.')
  }
  return session
}

function readCourse(id: string, data: unknown): Course {
  const course = mapCourse(id, data)
  if (!course) conflict('Un curso del periodo tiene datos inválidos.')
  return course
}

function readEnrollment(id: string, data: unknown, courseId: string): Enrollment {
  const enrollment = mapEnrollment(id, data)
  if (
    !enrollment ||
    enrollment.courseId !== courseId ||
    enrollment.id !== enrollmentDocId(courseId, enrollment.studentId)
  ) {
    conflict('Una matrícula del periodo tiene datos inválidos.')
  }
  return enrollment
}

function readAttendance(id: string, data: unknown, session: ClassSession): AttendanceRecord {
  const record = mapAttendance(id, data)
  if (
    !record ||
    record.sessionId !== session.id ||
    record.courseId !== session.courseId ||
    record.teacherUid !== session.teacherUid ||
    record.id !== attendanceDocId(session.id, record.studentId)
  ) {
    conflict('Una asistencia tiene datos incompatibles con su sesión.')
  }
  return record
}

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size))
  }
  return result
}

function getTimestamp(value: unknown): Date | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof value.toDate === 'function'
  ) {
    const date = value.toDate()
    return date instanceof Date && Number.isFinite(date.getTime()) ? date : null
  }
  return null
}

function countSessionRoster(rows: AttendanceReportRosterRow[]): AttendanceReportCounts {
  const counts = emptyCounts()
  for (const row of rows) increment(counts, row.status)
  return counts
}

function emptySummary() {
  return {
    sessions: 0,
    students: 0,
    eligibleOccurrences: 0,
    counts: emptyCounts(),
    attendanceRate: 0,
  }
}

type SummaryAccumulator = {
  counts: AttendanceReportCounts
  sessions: number
  students: Set<string>
  courses: Set<string>
}

function newAccumulator(): SummaryAccumulator {
  return { counts: emptyCounts(), sessions: 0, students: new Set(), courses: new Set() }
}

function addSession(accumulator: SummaryAccumulator, session: AttendanceReportSession): void {
  accumulator.sessions += 1
  accumulator.courses.add(session.courseId)
  for (const [status, count] of Object.entries(session.counts) as [
    AttendanceReportStatus,
    number,
  ][]) {
    accumulator.counts[status] += count
  }
  for (const row of session.roster) accumulator.students.add(row.studentId)
}

export async function readAttendanceReport(
  actor: ServerActor,
  filters: AttendanceReportFilters,
  now: Date = new Date(),
): Promise<AttendanceReportData> {
  requireRoles(actor, STAFF)
  if (Number.isNaN(now.getTime())) invalid('La hora de consulta no es válida.')

  const db = getAdminFirestore()
  const useSql = isPostgresBackendEnabled()
  if (filters.courseId) {
    if (useSql) {
      const course = await readStoredCourse(filters.courseId)
      if (!course) throw new HttpError(404, 'not-found', 'El curso no existe.')
      if (actor.role === 'docente' && course.teacherUid !== actor.uid) {
        throw new HttpError(403, 'forbidden', 'El curso no pertenece a tus asignaciones.')
      }
    } else {
      const courseSnapshot = await db.collection(COLLECTIONS.courses).doc(filters.courseId).get()
      if (!courseSnapshot.exists) throw new HttpError(404, 'not-found', 'El curso no existe.')
      const course = readCourse(courseSnapshot.id, courseSnapshot.data())
      if (actor.role === 'docente' && course.teacherUid !== actor.uid) {
        throw new HttpError(403, 'forbidden', 'El curso no pertenece a tus asignaciones.')
      }
    }
  }

  let sessions: ClassSession[]
  let sessionDataById: Map<string, Record<string, unknown>>
  if (useSql) {
    const records = await readSessionRecordsInRange(
      {
        fromDate: filters.fromDate,
        toDate: filters.toDate,
        courseId: filters.courseId,
        teacherUid: !filters.courseId && actor.role === 'docente' ? actor.uid : null,
      },
      MAX_REPORT_SESSIONS + 1,
    )
    if (records.length > MAX_REPORT_SESSIONS) {
      throw new HttpError(
        413,
        'report-too-large',
        'El reporte supera 500 sesiones. Reduce el rango o filtra por curso.',
      )
    }
    sessions = records.map((record) => readSession(record.session.id, record.raw))
    sessionDataById = new Map(records.map((record) => [record.session.id, record.raw]))
  } else {
    let query = db
      .collection(COLLECTIONS.sessions)
      .where('dateKey', '>=', filters.fromDate)
      .where('dateKey', '<=', filters.toDate)
      .orderBy('dateKey', 'desc')
    if (filters.courseId) {
      query = query.where('courseId', '==', filters.courseId)
    } else if (actor.role === 'docente') {
      query = query.where('teacherUid', '==', actor.uid)
    }
    const sessionSnapshot = await query.limit(MAX_REPORT_SESSIONS + 1).get()
    if (sessionSnapshot.size > MAX_REPORT_SESSIONS) {
      throw new HttpError(
        413,
        'report-too-large',
        'El reporte supera 500 sesiones. Reduce el rango o filtra por curso.',
      )
    }
    sessions = sessionSnapshot.docs.map((document) => readSession(document.id, document.data()))
    sessionDataById = new Map(
      sessionSnapshot.docs.map((document) => [document.id, document.data()]),
    )
  }
  const courseIds = [...new Set(sessions.map((session) => session.courseId))]
  const courses = new Map<string, Course>()
  if (useSql) {
    const stored = await readCoursesByIds(courseIds)
    for (const courseId of courseIds) {
      const course = stored.get(courseId)
      if (!course) conflict('Una sesión hace referencia a un curso inexistente.')
      courses.set(courseId, course)
    }
  } else {
    for (const group of chunks(courseIds, 100)) {
      const docs = await db.getAll(
        ...group.map((courseId) => db.collection(COLLECTIONS.courses).doc(courseId)),
      )
      for (const document of docs) {
        if (!document.exists) conflict('Una sesión hace referencia a un curso inexistente.')
        courses.set(document.id, readCourse(document.id, document.data()))
      }
    }
  }

  sessions = sessions.filter((session) => {
    const course = courses.get(session.courseId)
    if (!course) conflict('Una sesión no tiene un curso válido.')
    if (actor.role === 'docente' && course.teacherUid !== actor.uid) return false
    return filters.academicPeriod === null || course.period === filters.academicPeriod
  })

  const filteredCourseIds = [...new Set(sessions.map((session) => session.courseId))]
  const enrollmentDocuments: Array<[string, Enrollment]> = []
  if (useSql) {
    if (filteredCourseIds.length > 0) {
      const stored = await readEnrollmentsByCourses(filteredCourseIds, MAX_REPORT_ENROLLMENTS + 1)
      if (stored.length > MAX_REPORT_ENROLLMENTS) {
        throw new HttpError(
          413,
          'report-too-large',
          'El reporte supera el límite seguro de matrículas. Filtra por curso o reduce el rango.',
        )
      }
      for (const enrollment of stored) {
        if (enrollment.id !== enrollmentDocId(enrollment.courseId, enrollment.studentId)) {
          conflict('Una matrícula del periodo tiene datos inválidos.')
        }
        enrollmentDocuments.push([enrollment.id, enrollment])
      }
    }
  } else {
    let enrollmentCount = 0
    for (const group of chunks(filteredCourseIds, 30)) {
      const remaining = MAX_REPORT_ENROLLMENTS + 1 - enrollmentCount
      if (remaining <= 0) break
      const snapshot = await db
        .collection(COLLECTIONS.enrollments)
        .where('courseId', 'in', group)
        .limit(remaining)
        .get()
      enrollmentCount += snapshot.size
      if (enrollmentCount > MAX_REPORT_ENROLLMENTS) {
        throw new HttpError(
          413,
          'report-too-large',
          'El reporte supera el límite seguro de matrículas. Filtra por curso o reduce el rango.',
        )
      }
      for (const document of snapshot.docs) {
        const courseId = String(document.get('courseId') ?? '')
        enrollmentDocuments.push([
          document.id,
          readEnrollment(document.id, document.data(), courseId),
        ])
      }
    }
  }

  const attendanceDocuments: Array<[string, AttendanceRecord]> = []
  if (useSql) {
    const stored = await readAttendanceWithRawBySessionIds(
      sessions.map((session) => session.id),
      MAX_REPORT_RECORDS + 1,
    )
    if (stored.length > MAX_REPORT_RECORDS) {
      throw new HttpError(
        413,
        'report-too-large',
        'El reporte supera el límite seguro de asistencias. Filtra por curso o reduce el rango.',
      )
    }
    const sessionById = new Map(sessions.map((session) => [session.id, session]))
    for (const entry of stored) {
      const sessionId =
        typeof entry.raw.sessionId === 'string' ? entry.raw.sessionId : entry.record?.sessionId
      const session = sessionId ? sessionById.get(sessionId) : undefined
      if (!session) conflict('Una asistencia hace referencia a una sesión ajena al reporte.')
      attendanceDocuments.push([entry.id, readAttendance(entry.id, entry.raw, session)])
    }
  } else {
    let attendanceCount = 0
    for (const group of chunks(
      sessions.map((session) => session.id),
      30,
    )) {
      const remaining = MAX_REPORT_RECORDS + 1 - attendanceCount
      if (remaining <= 0) break
      const snapshot = await db
        .collection(COLLECTIONS.attendance)
        .where('sessionId', 'in', group)
        .limit(remaining)
        .get()
      attendanceCount += snapshot.size
      if (attendanceCount > MAX_REPORT_RECORDS) {
        throw new HttpError(
          413,
          'report-too-large',
          'El reporte supera el límite seguro de asistencias. Filtra por curso o reduce el rango.',
        )
      }
      const sessionById = new Map(sessions.map((session) => [session.id, session]))
      for (const document of snapshot.docs) {
        const sessionId = String(document.get('sessionId') ?? '')
        const session = sessionById.get(sessionId)
        if (!session) conflict('Una asistencia hace referencia a una sesión ajena al reporte.')
        attendanceDocuments.push([
          document.id,
          readAttendance(document.id, document.data(), session),
        ])
      }
    }
  }

  const enrollmentByCourse = new Map<string, Enrollment[]>()
  for (const [, enrollment] of enrollmentDocuments) {
    const list = enrollmentByCourse.get(enrollment.courseId)
    if (list) list.push(enrollment)
    else enrollmentByCourse.set(enrollment.courseId, [enrollment])
  }
  const attendanceBySession = new Map<string, AttendanceRecord[]>()
  for (const [, record] of attendanceDocuments) {
    const list = attendanceBySession.get(record.sessionId)
    if (list) list.push(record)
    else attendanceBySession.set(record.sessionId, [record])
  }

  const eligibleStudentsBySession = new Map<string, Enrollment[]>()
  const profileIds = new Set<string>()
  for (const session of sessions) {
    const eligible = (enrollmentByCourse.get(session.courseId) ?? []).filter((enrollment) =>
      isEnrollmentActiveAt(enrollment, session.startsAt),
    )
    eligibleStudentsBySession.set(session.id, eligible)
    for (const enrollment of eligible) profileIds.add(enrollment.studentId)
  }
  for (const record of attendanceDocuments.map(([, value]) => value)) {
    profileIds.add(record.studentId)
  }
  if (profileIds.size > MAX_REPORT_RECORDS) {
    throw new HttpError(413, 'report-too-large', 'El reporte contiene demasiados estudiantes.')
  }

  const studentProfiles = new Map<string, StudentProfile | null>()
  for (const studentId of profileIds) studentProfiles.set(studentId, null)
  for (const [studentId, profile] of await readStudentProfiles([...profileIds])) {
    studentProfiles.set(studentId, profile)
  }
  const teacherIds = [...new Set(sessions.map((session) => session.teacherUid))]
  const teacherProfiles = new Map<string, TeacherProfile | null>()
  for (const teacherUid of teacherIds) teacherProfiles.set(teacherUid, null)
  for (const [teacherUid, profile] of await readTeacherProfiles(teacherIds)) {
    teacherProfiles.set(teacherUid, profile)
  }

  const settingsSnapshot = await readAttendanceSettingsDocument()
  const settings = readAttendanceSettings(settingsSnapshot.data, settingsSnapshot.exists)

  let rosterRows = 0
  const reportSessions: AttendanceReportSession[] = sessions.map((session) => {
    const course = courses.get(session.courseId)!
    const teacher = teacherProfiles.get(session.teacherUid)
    const records = attendanceBySession.get(session.id) ?? []
    const recordByStudent = new Map(records.map((record) => [record.studentId, record]))
    const eligible = eligibleStudentsBySession.get(session.id) ?? []
    const eligibleIds = new Set(eligible.map((enrollment) => enrollment.studentId))
    for (const record of records) {
      if (!eligibleIds.has(record.studentId)) {
        conflict('Una asistencia no corresponde a una matrícula vigente en la fecha de clase.')
      }
    }

    const roster: AttendanceReportRosterRow[] = eligible.map((enrollment) => {
      const profile = studentProfiles.get(enrollment.studentId)
      const record = recordByStudent.get(enrollment.studentId)
      return {
        studentId: enrollment.studentId,
        studentCode: profile?.code ?? '—',
        studentName: profile?.fullName ?? 'Perfil de estudiante pendiente',
        program: profile?.program ?? '',
        status: record?.status ?? 'pendiente',
        attendanceId: record?.id ?? null,
        origin: record?.origin ?? null,
        markedAt: record?.markedAt.toISOString() ?? null,
      }
    })
    rosterRows += roster.length
    if (rosterRows > MAX_REPORT_RECORDS) {
      throw new HttpError(
        413,
        'report-too-large',
        'El reporte supera 10 000 filas de estudiantes. Filtra por curso o reduce el rango.',
      )
    }
    roster.sort((a, b) => a.studentName.localeCompare(b.studentName, 'es'))

    const counts = countSessionRoster(roster)
    const { registrationClosesAt } = attendanceWindow(
      session.startsAt,
      settings.presentMinutes,
      settings.lateMinutes,
    )
    const rawSession = sessionDataById.get(session.id) ?? {}
    const absencesGeneratedAt = getTimestamp(rawSession.absencesGeneratedAt)?.toISOString() ?? null
    return {
      id: session.id,
      courseId: course.id,
      courseCode: course.code,
      courseName: course.name,
      academicPeriod: course.period,
      teacherUid: session.teacherUid,
      teacherName: teacher?.fullName ?? 'Docente no disponible',
      dateKey: session.dateKey,
      startsAt: session.startsAt.toISOString(),
      closesAt: session.closesAt.toISOString(),
      status: session.status,
      counts,
      attendanceRate: attendanceRate(counts),
      absencesGeneratedAt,
      canGenerateAbsences:
        counts.pendiente > 0 &&
        (session.status === 'cerrada' || now.getTime() >= registrationClosesAt.getTime()),
      roster,
    }
  })

  const overall = newAccumulator()
  const courseGroups = new Map<string, SummaryAccumulator>()
  const teacherGroups = new Map<string, SummaryAccumulator>()
  const periodGroups = new Map<string, SummaryAccumulator>()
  const studentGroups = new Map<string, { counts: AttendanceReportCounts; courses: Set<string> }>()
  for (const session of reportSessions) {
    addSession(overall, session)
    const courseGroup = courseGroups.get(session.courseId) ?? newAccumulator()
    addSession(courseGroup, session)
    courseGroups.set(session.courseId, courseGroup)

    const teacherGroup = teacherGroups.get(session.teacherUid) ?? newAccumulator()
    addSession(teacherGroup, session)
    teacherGroups.set(session.teacherUid, teacherGroup)

    const periodGroup = periodGroups.get(session.academicPeriod) ?? newAccumulator()
    addSession(periodGroup, session)
    periodGroups.set(session.academicPeriod, periodGroup)

    for (const row of session.roster) {
      const studentGroup = studentGroups.get(row.studentId) ?? {
        counts: emptyCounts(),
        courses: new Set<string>(),
      }
      increment(studentGroup.counts, row.status)
      studentGroup.courses.add(session.courseId)
      studentGroups.set(row.studentId, studentGroup)
    }
  }

  const courseSummaries = [...courseGroups.entries()]
    .map(([courseId, group]) => {
      const course = courses.get(courseId)!
      const teacher = teacherProfiles.get(course.teacherUid)
      return {
        courseId,
        courseCode: course.code,
        courseName: course.name,
        academicPeriod: course.period,
        teacherUid: course.teacherUid,
        teacherName: teacher?.fullName ?? 'Docente no disponible',
        sessions: group.sessions,
        counts: group.counts,
        attendanceRate: attendanceRate(group.counts),
      }
    })
    .sort((a, b) => a.courseCode.localeCompare(b.courseCode, 'es'))

  const teacherSummaries = [...teacherGroups.entries()]
    .map(([teacherUid, group]) => ({
      teacherUid,
      teacherName: teacherProfiles.get(teacherUid)?.fullName ?? 'Docente no disponible',
      courses: group.courses.size,
      sessions: group.sessions,
      counts: group.counts,
      attendanceRate: attendanceRate(group.counts),
    }))
    .sort((a, b) => a.teacherName.localeCompare(b.teacherName, 'es'))

  const studentSummaries = [...studentGroups.entries()]
    .map(([studentId, group]) => {
      const profile = studentProfiles.get(studentId)
      return {
        studentId,
        studentCode: profile?.code ?? '—',
        studentName: profile?.fullName ?? 'Perfil de estudiante pendiente',
        program: profile?.program ?? '',
        courses: group.courses.size,
        counts: group.counts,
        attendanceRate: attendanceRate(group.counts),
      }
    })
    .sort((a, b) => a.studentName.localeCompare(b.studentName, 'es'))

  const periodSummaries: AttendanceReportPeriodSummary[] = [...periodGroups.entries()]
    .map(([academicPeriod, group]) => ({
      academicPeriod,
      courses: group.courses.size,
      sessions: group.sessions,
      counts: group.counts,
      attendanceRate: attendanceRate(group.counts),
    }))
    .sort((a, b) => a.academicPeriod.localeCompare(b.academicPeriod, 'es'))

  const summary = emptySummary()
  summary.sessions = overall.sessions
  summary.students = overall.students.size
  summary.eligibleOccurrences = reportSessions.reduce(
    (total, session) => total + session.roster.length,
    0,
  )
  summary.counts = overall.counts
  summary.attendanceRate = attendanceRate(overall.counts)

  return {
    todayKey: limaDateParts(now).dateKey,
    generatedAt: now.toISOString(),
    filters,
    summary,
    courses: courseSummaries,
    teachers: teacherSummaries,
    students: studentSummaries,
    periods: periodSummaries,
    sessions: reportSessions,
  }
}
