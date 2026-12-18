import 'server-only'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import {
  HttpError,
  requireRoles,
  requireVerifiedEmail,
  verifyRequestActor,
  type ServerActor,
} from '@/backend/lib/firebase/server-auth'
import { closeSession, openSession } from '@/backend/modules/academic/services/admin-commands'
import {
  advanceAutomaticallyPreparedSession,
  prepareTeacherSessions,
} from '@/backend/modules/academic/services/session-preparation'
import { readOccurrencesForDate } from '@/backend/modules/academic/services/occurrence-queries'
import {
  mapAttendance,
  mapAttendanceSettings,
  mapClassSession,
  mapCourse,
  mapEnrollment,
  mapSchedule,
  mapStudent,
} from '@/backend/modules/academic/services/mappers'
import {
  ATTENDANCE_SETTINGS_DOC,
  COLLECTIONS,
  SETTINGS_COLLECTION,
} from '@/shared/models/collections'
import { assertIdPart, sessionDocId } from '@/shared/models/ids'
import { attendanceWindow, limaDateParts, limaDateTime } from '@/shared/attendance/rules'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import type {
  AttendanceRecord,
  ClassSession,
  Course,
  Enrollment,
  Schedule,
  StudentProfile,
} from '@/shared/models/academic'
import type {
  TeacherActionResponse,
  TeacherAttendanceRow,
  TeacherCourseView,
  TeacherOccurrenceView,
  TeacherPanelSnapshot,
  TeacherScheduleView,
  TeacherSessionDetail,
  TeacherSessionView,
  TeacherStats,
  TeacherStudentView,
} from '@/shared/contracts/teacher'

const TEACHER: readonly ['docente'] = ['docente']
const MAX_COURSES = 100
const MAX_ENROLLMENTS = 2000
const MAX_SESSIONS = 300
const MAX_ATTENDANCE = 3000

function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size))
  }
  return groups
}

function badRequest(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function notFound(message: string): never {
  throw new HttpError(404, 'not-found', message)
}

/**
 * El panel docente exige un token verificado, correo confirmado, rol `docente`
 * y una cuenta activa. El rol de administrador no entra por esta ruta.
 */
export async function verifyPanelTeacher(request: Request): Promise<ServerActor> {
  const actor = await verifyRequestActor(request, { checkRevoked: true })
  requireVerifiedEmail(actor)
  requireRoles(actor, TEACHER)

  const account = await getAdminFirestore().collection(COLLECTIONS.users).doc(actor.uid).get()
  if (account.get('status') !== 'activo' || account.get('role') !== 'docente') {
    throw new HttpError(403, 'inactive-account', 'La cuenta docente debe estar activa.')
  }
  return actor
}

async function readTeacherCourses(actor: ServerActor): Promise<Course[]> {
  const snapshot = await getAdminFirestore()
    .collection(COLLECTIONS.courses)
    .where('teacherUid', '==', actor.uid)
    .orderBy('code')
    .limit(MAX_COURSES)
    .get()

  return snapshot.docs.flatMap((document) => {
    const course = mapCourse(document.id, document.data())
    return course ? [course] : []
  })
}

async function readTeacherSchedules(courseIds: string[]): Promise<Schedule[]> {
  if (courseIds.length === 0) return []
  const db = getAdminFirestore()
  const schedules: Schedule[] = []

  for (const group of chunk(courseIds, 10)) {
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
  }

  return schedules
}

async function readTeacherEnrollments(actor: ServerActor): Promise<Enrollment[]> {
  const snapshot = await getAdminFirestore()
    .collection(COLLECTIONS.enrollments)
    .where('teacherUid', '==', actor.uid)
    .limit(MAX_ENROLLMENTS)
    .get()

  return snapshot.docs.flatMap((document) => {
    const enrollment = mapEnrollment(document.id, document.data())
    return enrollment ? [enrollment] : []
  })
}

async function readTeacherSessions(actor: ServerActor): Promise<ClassSession[]> {
  const snapshot = await getAdminFirestore()
    .collection(COLLECTIONS.sessions)
    .where('teacherUid', '==', actor.uid)
    .orderBy('dateKey', 'desc')
    .limit(MAX_SESSIONS)
    .get()

  return snapshot.docs.flatMap((document) => {
    const session = mapClassSession(document.id, document.data())
    return session ? [session] : []
  })
}

async function readTeacherAttendance(actor: ServerActor): Promise<AttendanceRecord[]> {
  const snapshot = await getAdminFirestore()
    .collection(COLLECTIONS.attendance)
    .where('teacherUid', '==', actor.uid)
    .orderBy('markedAt', 'desc')
    .limit(MAX_ATTENDANCE)
    .get()

  return snapshot.docs.flatMap((document) => {
    const record = mapAttendance(document.id, document.data())
    return record ? [record] : []
  })
}

async function readStudents(studentIds: string[]): Promise<Map<string, StudentProfile>> {
  const unique = [...new Set(studentIds)]
  const profiles = new Map<string, StudentProfile>()
  if (unique.length === 0) return profiles

  const db = getAdminFirestore()
  for (const group of chunk(unique, 100)) {
    const documents = await db.getAll(
      ...group.map((studentId) => db.collection(COLLECTIONS.students).doc(studentId)),
    )
    for (const document of documents) {
      const profile = mapStudent(document.id, document.data())
      if (profile) profiles.set(document.id, profile)
    }
  }
  return profiles
}

function countRecords(records: AttendanceRecord[]) {
  const counts = { present: 0, late: 0, absent: 0, justified: 0 }
  for (const record of records) {
    if (record.status === 'presente') counts.present += 1
    else if (record.status === 'tardanza') counts.late += 1
    else if (record.status === 'ausente') counts.absent += 1
    else counts.justified += 1
  }
  return counts
}

function buildSessionView(
  session: ClassSession,
  course: Course | undefined,
  enrolled: number,
  records: AttendanceRecord[],
  settings?: { presentMinutes: number; lateMinutes: number },
): TeacherSessionView {
  const counts = countRecords(records)
  const recorded = records.length
  const { registrationClosesAt } = attendanceWindow(
    session.startsAt,
    settings?.presentMinutes ?? ATTENDANCE_DEFAULTS.presentMinutes,
    settings?.lateMinutes ?? ATTENDANCE_DEFAULTS.lateMinutes,
  )
  return {
    id: session.id,
    courseId: session.courseId,
    courseCode: course?.code ?? session.courseId,
    courseName: course?.name ?? 'Curso',
    scheduleId: session.scheduleId,
    dateKey: session.dateKey,
    startsAt: session.startsAt.toISOString(),
    closesAt: session.closesAt.toISOString(),
    registrationClosesAt: registrationClosesAt.toISOString(),
    status: session.status,
    enrolled,
    present: counts.present,
    late: counts.late,
    absent: counts.absent,
    justified: counts.justified,
    pending: Math.max(0, enrolled - recorded),
  }
}

function computeStats(
  courses: Course[],
  enrollments: Enrollment[],
  sessions: ClassSession[],
  attendance: AttendanceRecord[],
  todayKey: string,
): TeacherStats {
  const activeEnrollments = enrollments.filter((enrollment) => enrollment.status === 'activo')
  const uniqueStudents = new Set(activeEnrollments.map((enrollment) => enrollment.studentId))
  const todaySessions = sessions.filter((session) => session.dateKey === todayKey)
  const todayIds = new Set(todaySessions.map((session) => session.id))
  const todayRecords = attendance.filter((record) => todayIds.has(record.sessionId))
  const todayCounts = countRecords(todayRecords)

  const enrolledByCourse = new Map<string, number>()
  for (const enrollment of activeEnrollments) {
    enrolledByCourse.set(enrollment.courseId, (enrolledByCourse.get(enrollment.courseId) ?? 0) + 1)
  }
  const expected = todaySessions.reduce(
    (total, session) => total + (enrolledByCourse.get(session.courseId) ?? 0),
    0,
  )
  const recorded = todayRecords.length
  const pending = Math.max(0, expected - recorded)

  return {
    courses: courses.length,
    students: uniqueStudents.size,
    sessions: sessions.length,
    closedSessions: sessions.filter((session) => session.status === 'cerrada').length,
    todaySessions: todaySessions.length,
    today: {
      present: todayCounts.present,
      late: todayCounts.late,
      absent: todayCounts.absent + pending,
      justified: todayCounts.justified,
      pending,
      expected,
      recorded,
      rate:
        expected > 0 ? Math.round(((todayCounts.present + todayCounts.late) / expected) * 100) : 0,
    },
  }
}

export async function readTeacherPanel(actor: ServerActor): Promise<TeacherPanelSnapshot> {
  requireRoles(actor, TEACHER)

  const db = getAdminFirestore()
  const now = new Date()
  const todayKey = limaDateParts(now).dateKey
  const [courses, enrollments, sessions, attendance, settingsSnapshot, dayOccurrences] =
    await Promise.all([
      readTeacherCourses(actor),
      readTeacherEnrollments(actor),
      readTeacherSessions(actor),
      readTeacherAttendance(actor),
      db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_SETTINGS_DOC).get(),
      readOccurrencesForDate(actor, todayKey, undefined, now),
    ])
  const schedules = await readTeacherSchedules(courses.map((course) => course.id))
  const settings = mapAttendanceSettings(settingsSnapshot.data())

  const courseMap = new Map(courses.map((course) => [course.id, course]))
  const activeEnrollments = enrollments.filter((enrollment) => enrollment.status === 'activo')
  const enrolledByCourse = new Map<string, number>()
  for (const enrollment of activeEnrollments) {
    enrolledByCourse.set(enrollment.courseId, (enrolledByCourse.get(enrollment.courseId) ?? 0) + 1)
  }

  const recordsBySession = new Map<string, AttendanceRecord[]>()
  for (const record of attendance) {
    const list = recordsBySession.get(record.sessionId)
    if (list) list.push(record)
    else recordsBySession.set(record.sessionId, [record])
  }

  const profiles = await readStudents(activeEnrollments.map((enrollment) => enrollment.studentId))
  const studentCourses = new Map<string, string[]>()
  for (const enrollment of activeEnrollments) {
    const list = studentCourses.get(enrollment.studentId)
    if (list) {
      if (!list.includes(enrollment.courseId)) list.push(enrollment.courseId)
    } else {
      studentCourses.set(enrollment.studentId, [enrollment.courseId])
    }
  }

  const students: TeacherStudentView[] = [...studentCourses.entries()]
    .map(([studentId, courseIds]) => {
      const profile = profiles.get(studentId)
      const sortedCourses = courseIds
        .map((courseId) => courseMap.get(courseId))
        .filter((course): course is Course => Boolean(course))
        .sort((a, b) => a.code.localeCompare(b.code, 'es'))
      return {
        id: studentId,
        code: profile?.code ?? '—',
        fullName: profile?.fullName ?? 'Perfil de estudiante pendiente',
        email: profile?.email ?? '',
        program: profile?.program ?? '',
        status: profile?.status ?? 'inactivo',
        courseIds: sortedCourses.map((course) => course.id),
        courseLabels: sortedCourses.map((course) => course.code),
      }
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'))

  const sessionsByCourse = new Map<string, ClassSession[]>()
  for (const session of sessions) {
    const list = sessionsByCourse.get(session.courseId)
    if (list) list.push(session)
    else sessionsByCourse.set(session.courseId, [session])
  }

  const courseViews: TeacherCourseView[] = courses.map((course) => {
    const courseSessions = sessionsByCourse.get(course.id) ?? []
    return {
      id: course.id,
      code: course.code,
      name: course.name,
      period: course.period,
      cycle: course.cycle,
      section: course.section,
      status: course.status,
      studentCount: enrolledByCourse.get(course.id) ?? 0,
      sessionCount: courseSessions.length,
      lastSessionDate: courseSessions[0]?.dateKey ?? null,
    }
  })

  const scheduleViews: TeacherScheduleView[] = schedules
    .map((schedule) => {
      const course = courseMap.get(schedule.courseId)
      return {
        id: schedule.id,
        courseId: schedule.courseId,
        courseCode: course?.code ?? schedule.courseId,
        courseName: course?.name ?? 'Curso',
        dayOfWeek: schedule.dayOfWeek,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        classroom: schedule.classroom,
        validFrom: schedule.validFrom,
        validTo: schedule.validTo,
        status: schedule.status,
      }
    })
    .sort(
      (a, b) =>
        a.courseCode.localeCompare(b.courseCode, 'es') ||
        a.dayOfWeek - b.dayOfWeek ||
        a.startTime.localeCompare(b.startTime),
    )

  const occurrenceViews: TeacherOccurrenceView[] = dayOccurrences.occurrences.map((occurrence) => {
    const course = courseMap.get(occurrence.courseId)
    return {
      sessionKey: occurrence.sessionKey,
      scheduleId: occurrence.scheduleId,
      courseId: occurrence.courseId,
      courseCode: course?.code ?? occurrence.courseId,
      courseName: course?.name ?? 'Curso',
      dateKey: occurrence.dateKey,
      startsAt: occurrence.startsAt.toISOString(),
      endsAt: occurrence.endsAt.toISOString(),
      presentUntil: occurrence.presentUntil.toISOString(),
      registrationClosesAt: occurrence.registrationClosesAt.toISOString(),
      classroom: occurrence.classroom,
      status: occurrence.status,
      source: occurrence.source,
      cancellationReason: occurrence.cancellationReason ?? null,
    }
  })

  const sessionViews: TeacherSessionView[] = sessions.map((session) =>
    buildSessionView(
      session,
      courseMap.get(session.courseId),
      enrolledByCourse.get(session.courseId) ?? 0,
      recordsBySession.get(session.id) ?? [],
      settings
        ? {
            presentMinutes: settings.presentMinutes,
            lateMinutes: settings.lateMinutes,
          }
        : undefined,
    ),
  )

  return {
    todayKey,
    now: now.toISOString(),
    stats: computeStats(courses, enrollments, sessions, attendance, todayKey),
    courses: courseViews,
    students,
    schedules: scheduleViews,
    occurrences: occurrenceViews,
    sessions: sessionViews,
    settings: settings
      ? {
          presentMinutes: settings.presentMinutes,
          lateMinutes: settings.lateMinutes,
          qrWindowSeconds: settings.qrWindowSeconds,
          timezone: settings.timezone,
        }
      : null,
  }
}

function safeId(value: unknown, label: string): string {
  if (typeof value !== 'string') badRequest(`El identificador de ${label} es obligatorio.`)
  try {
    return assertIdPart(value, label)
  } catch {
    return badRequest(`El identificador de ${label} no es válido.`)
  }
}

async function requireOwnedSession(actor: ServerActor, sessionId: string) {
  const db = getAdminFirestore()
  const snapshot = await db.collection(COLLECTIONS.sessions).doc(sessionId).get()
  const session = snapshot.exists ? mapClassSession(snapshot.id, snapshot.data()) : null
  if (!session || session.teacherUid !== actor.uid) {
    notFound('La sesión no existe o no pertenece a tus cursos.')
  }
  return session
}

export async function readTeacherSessionDetail(
  actor: ServerActor,
  sessionId: string,
): Promise<TeacherSessionDetail> {
  requireRoles(actor, TEACHER)

  const id = safeId(sessionId, 'sesión')
  const session = await requireOwnedSession(actor, id)
  const db = getAdminFirestore()

  const [courseSnapshot, attendanceSnapshot, enrollmentSnapshot, settingsSnapshot] =
    await Promise.all([
      db.collection(COLLECTIONS.courses).doc(session.courseId).get(),
      db.collection(COLLECTIONS.attendance).where('sessionId', '==', id).orderBy('markedAt').get(),
      db.collection(COLLECTIONS.enrollments).where('courseId', '==', session.courseId).get(),
      db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_SETTINGS_DOC).get(),
    ])
  const settings = mapAttendanceSettings(settingsSnapshot.data())

  const course = courseSnapshot.exists ? mapCourse(courseSnapshot.id, courseSnapshot.data()) : null
  const records = attendanceSnapshot.docs.flatMap((document) => {
    const record = mapAttendance(document.id, document.data())
    return record ? [record] : []
  })
  const byStudent = new Map(records.map((record) => [record.studentId, record]))
  const enrollments = enrollmentSnapshot.docs.flatMap((document) => {
    const enrollment = mapEnrollment(document.id, document.data())
    return enrollment && enrollment.status === 'activo' ? [enrollment] : []
  })
  const profiles = await readStudents(enrollments.map((enrollment) => enrollment.studentId))

  const rows: TeacherAttendanceRow[] = enrollments
    .map((enrollment): TeacherAttendanceRow => {
      const profile = profiles.get(enrollment.studentId)
      const record = byStudent.get(enrollment.studentId)
      return {
        studentId: enrollment.studentId,
        code: profile?.code ?? '—',
        fullName: profile?.fullName ?? 'Perfil de estudiante pendiente',
        program: profile?.program ?? '',
        status: record?.status ?? 'sin-registro',
        origin: record?.origin ?? null,
        markedAt: record ? record.markedAt.toISOString() : null,
      }
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'))

  return {
    session: buildSessionView(
      session,
      course ?? undefined,
      enrollments.length,
      records,
      settings
        ? { presentMinutes: settings.presentMinutes, lateMinutes: settings.lateMinutes }
        : undefined,
    ),
    rows,
  }
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/

function parseDateKey(value: unknown): string {
  if (typeof value !== 'string' || !DATE_KEY.test(value)) {
    badRequest('La fecha debe tener el formato YYYY-MM-DD.')
  }
  const parsed = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    badRequest('La fecha no existe en el calendario.')
  }
  return value
}

async function openTeacherSession(
  actor: ServerActor,
  input: { scheduleId: string; dateKey: string },
): Promise<TeacherActionResponse> {
  const scheduleId = safeId(input.scheduleId, 'horario')
  const dateKey = parseDateKey(input.dateKey)

  const db = getAdminFirestore()
  const [scheduleSnapshot, today] = await Promise.all([
    db.collection(COLLECTIONS.schedules).doc(scheduleId).get(),
    Promise.resolve(limaDateParts(new Date())),
  ])
  const schedule = scheduleSnapshot.exists
    ? mapSchedule(scheduleSnapshot.id, scheduleSnapshot.data())
    : null
  if (!schedule) notFound('El horario no existe.')

  const courseSnapshot = await db.collection(COLLECTIONS.courses).doc(schedule.courseId).get()
  const course = courseSnapshot.exists ? mapCourse(courseSnapshot.id, courseSnapshot.data()) : null
  if (!course) notFound('El curso del horario no existe.')
  if (course.teacherUid !== actor.uid) {
    throw new HttpError(403, 'forbidden', 'El curso no está asignado a tu cuenta.')
  }
  if (schedule.status !== 'activo') badRequest('El horario está inactivo.')
  if (course.status !== 'activo') badRequest('El curso está cerrado.')
  if (dateKey > today.dateKey) badRequest('No se pueden crear sesiones en fechas futuras.')
  if (dateKey < schedule.validFrom) badRequest('La fecha es anterior a la vigencia del horario.')
  if (schedule.validTo && dateKey > schedule.validTo) {
    badRequest('La fecha es posterior a la vigencia del horario.')
  }
  const weekday = new Date(`${dateKey}T12:00:00Z`).getUTCDay()
  if (weekday !== schedule.dayOfWeek) {
    badRequest('La fecha no corresponde al día de la semana del horario.')
  }

  const startsAt = limaDateTime(dateKey, schedule.startTime)
  const closesAt = limaDateTime(dateKey, schedule.endTime)
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(closesAt.getTime())) {
    badRequest('El horario tiene un formato de hora inválido.')
  }
  if (closesAt.getTime() <= startsAt.getTime()) {
    badRequest('La hora de fin debe ser posterior a la hora de inicio.')
  }

  await advanceAutomaticallyPreparedSession(actor, sessionDocId(scheduleId, dateKey))
  const result = await openSession(actor, { scheduleId, dateKey, startsAt, closesAt })
  return {
    message: result.created
      ? 'Sesión abierta. Ya puedes proyectar el código QR.'
      : `La sesión ya existía con estado ${result.status}.`,
    sessionId: result.id,
  }
}

export async function runTeacherCommand(
  actor: ServerActor,
  data: Record<string, unknown>,
): Promise<TeacherActionResponse> {
  requireRoles(actor, TEACHER)

  switch (data.action) {
    case 'prepare-sessions': {
      const preparation = await prepareTeacherSessions(actor)
      return {
        message: 'La preparación de sesiones de hoy terminó.',
        preparation,
      }
    }
    case 'open-session':
      return openTeacherSession(actor, {
        scheduleId: String(data.scheduleId ?? ''),
        dateKey: String(data.dateKey ?? ''),
      })
    case 'close-session': {
      const sessionId = safeId(data.sessionId, 'sesión')
      const result = await closeSession(actor, sessionId)
      return {
        message: result.changed ? 'Sesión cerrada correctamente.' : 'La sesión ya estaba cerrada.',
        sessionId: result.id,
      }
    }
    default:
      return badRequest('La acción solicitada no existe.')
  }
}
