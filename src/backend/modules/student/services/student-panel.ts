import 'server-only'
import { getAdminAuth, getAdminFirestore } from '@/backend/lib/firebase/admin'
import {
  HttpError,
  requireRoles,
  requireVerifiedEmail,
  verifyRequestActor,
  type ServerActor,
} from '@/backend/lib/firebase/server-auth'
import {
  mapAppUser,
  mapAttendance,
  mapAttendanceSettings,
  mapClassSession,
  mapCourse,
  mapEnrollment,
  mapNotification,
  mapSchedule,
  mapStudent,
  mapTeacher,
} from '@/backend/modules/academic/services/mappers'
import {
  ATTENDANCE_SETTINGS_DOC,
  COLLECTIONS,
  SETTINGS_COLLECTION,
} from '@/shared/models/collections'
import { assertIdPart } from '@/shared/models/ids'
import { attendanceWindow, limaDateParts } from '@/shared/attendance/rules'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import type {
  AppNotification,
  AppUser,
  AttendanceRecord,
  AttendanceSettings,
  ClassSession,
  Course,
  Enrollment,
  Schedule,
  StudentProfile,
  TeacherProfile,
} from '@/shared/models/academic'
import type {
  StudentActionResponse,
  StudentAttendanceView,
  StudentCourseView,
  StudentNotificationView,
  StudentPanelSnapshot,
  StudentProfileView,
  StudentQrAvailability,
  StudentQrSessionView,
  StudentScheduleView,
  StudentStats,
} from '@/shared/contracts/student'

const STUDENT: readonly ['estudiante'] = ['estudiante']
const MAX_ENROLLMENTS = 100
const MAX_ATTENDANCE = 500
const MAX_NOTIFICATIONS = 100
const MAX_SESSIONS = 200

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
 * El panel del estudiante exige token verificado, correo confirmado, rol
 * `estudiante` y una cuenta activa. Todo el ámbito se deriva de `actor.uid`:
 * ninguna consulta acepta el UID de otro estudiante.
 */
export async function verifyPanelStudent(request: Request): Promise<ServerActor> {
  const actor = await verifyRequestActor(request, { checkRevoked: true })
  requireVerifiedEmail(actor)
  requireRoles(actor, STUDENT)

  const account = await getAdminFirestore().collection(COLLECTIONS.users).doc(actor.uid).get()
  if (account.get('status') !== 'activo' || account.get('role') !== 'estudiante') {
    throw new HttpError(403, 'inactive-account', 'La cuenta estudiantil debe estar activa.')
  }
  return actor
}

async function readStudentProfile(uid: string): Promise<StudentProfile | null> {
  const snapshot = await getAdminFirestore().collection(COLLECTIONS.students).doc(uid).get()
  return snapshot.exists ? mapStudent(snapshot.id, snapshot.data()) : null
}

async function readAccount(uid: string): Promise<AppUser | null> {
  const snapshot = await getAdminFirestore().collection(COLLECTIONS.users).doc(uid).get()
  return snapshot.exists ? mapAppUser(snapshot.id, snapshot.data()) : null
}

async function readPhotoUrl(uid: string): Promise<string | null> {
  try {
    const user = await getAdminAuth().getUser(uid)
    return typeof user.photoURL === 'string' && user.photoURL ? user.photoURL : null
  } catch {
    return null
  }
}

async function readEnrollments(actor: ServerActor): Promise<Enrollment[]> {
  const snapshot = await getAdminFirestore()
    .collection(COLLECTIONS.enrollments)
    .where('studentId', '==', actor.uid)
    .orderBy('courseId')
    .limit(MAX_ENROLLMENTS)
    .get()

  return snapshot.docs.flatMap((document) => {
    const enrollment = mapEnrollment(document.id, document.data())
    return enrollment ? [enrollment] : []
  })
}

async function readCourses(courseIds: string[]): Promise<Map<string, Course>> {
  const courses = new Map<string, Course>()
  const unique = [...new Set(courseIds)]
  if (unique.length === 0) return courses

  const db = getAdminFirestore()
  for (const group of chunk(unique, 100)) {
    const documents = await db.getAll(
      ...group.map((courseId) => db.collection(COLLECTIONS.courses).doc(courseId)),
    )
    for (const document of documents) {
      const course = mapCourse(document.id, document.data())
      if (course) courses.set(document.id, course)
    }
  }
  return courses
}

async function readTeachers(teacherUids: string[]): Promise<Map<string, TeacherProfile>> {
  const teachers = new Map<string, TeacherProfile>()
  const unique = [...new Set(teacherUids)]
  if (unique.length === 0) return teachers

  const db = getAdminFirestore()
  for (const group of chunk(unique, 100)) {
    const documents = await db.getAll(
      ...group.map((teacherUid) => db.collection(COLLECTIONS.teachers).doc(teacherUid)),
    )
    for (const document of documents) {
      const teacher = mapTeacher(document.id, document.data())
      if (teacher) teachers.set(document.id, teacher)
    }
  }
  return teachers
}

async function readSchedules(courseIds: string[]): Promise<Schedule[]> {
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

async function readAttendance(actor: ServerActor): Promise<AttendanceRecord[]> {
  const snapshot = await getAdminFirestore()
    .collection(COLLECTIONS.attendance)
    .where('studentId', '==', actor.uid)
    .orderBy('markedAt', 'desc')
    .limit(MAX_ATTENDANCE)
    .get()

  return snapshot.docs.flatMap((document) => {
    const record = mapAttendance(document.id, document.data())
    return record ? [record] : []
  })
}

async function readSessionsByIds(sessionIds: string[]): Promise<Map<string, ClassSession>> {
  const sessions = new Map<string, ClassSession>()
  const unique = [...new Set(sessionIds)]
  if (unique.length === 0) return sessions

  const db = getAdminFirestore()
  for (const group of chunk(unique, MAX_SESSIONS)) {
    const documents = await db.getAll(
      ...group.map((sessionId) => db.collection(COLLECTIONS.sessions).doc(sessionId)),
    )
    for (const document of documents) {
      const session = mapClassSession(document.id, document.data())
      if (session) sessions.set(document.id, session)
    }
  }
  return sessions
}

async function readNotifications(actor: ServerActor): Promise<AppNotification[]> {
  const snapshot = await getAdminFirestore()
    .collection(COLLECTIONS.notifications)
    .where('userUid', '==', actor.uid)
    .orderBy('createdAt', 'desc')
    .limit(MAX_NOTIFICATIONS)
    .get()

  return snapshot.docs.flatMap((document) => {
    const notification = mapNotification(document.id, document.data())
    return notification ? [notification] : []
  })
}

async function readTodaySessions(courseIds: string[], todayKey: string): Promise<ClassSession[]> {
  if (courseIds.length === 0) return []
  const db = getAdminFirestore()
  const sessions: ClassSession[] = []

  for (const group of chunk(courseIds, 10)) {
    const snapshot = await db
      .collection(COLLECTIONS.sessions)
      .where('courseId', 'in', group)
      .where('dateKey', '==', todayKey)
      .get()
    sessions.push(
      ...snapshot.docs.flatMap((document) => {
        const session = mapClassSession(document.id, document.data())
        return session ? [session] : []
      }),
    )
  }
  return sessions
}

async function readSettings(): Promise<AttendanceSettings | null> {
  const snapshot = await getAdminFirestore()
    .collection(SETTINGS_COLLECTION)
    .doc(ATTENDANCE_SETTINGS_DOC)
    .get()
  return snapshot.exists ? mapAttendanceSettings(snapshot.data()) : null
}

function countAttendance(records: AttendanceRecord[]) {
  const counts = { present: 0, late: 0, absent: 0, justified: 0 }
  for (const record of records) {
    if (record.status === 'presente') counts.present += 1
    else if (record.status === 'tardanza') counts.late += 1
    else if (record.status === 'ausente') counts.absent += 1
    else counts.justified += 1
  }
  return counts
}

function rateOf(records: AttendanceRecord[]): number {
  if (records.length === 0) return 0
  const counts = countAttendance(records)
  return Math.round(((counts.present + counts.late) / records.length) * 100)
}

function buildProfile(
  actor: ServerActor,
  account: AppUser | null,
  student: StudentProfile | null,
  photoUrl: string | null,
): StudentProfileView {
  return {
    uid: actor.uid,
    fullName: student?.fullName ?? account?.fullName ?? 'Estudiante',
    email: student?.email ?? account?.email ?? actor.email ?? '',
    code: student?.code ?? '—',
    program: student?.program ?? '',
    status: student?.status ?? account?.status ?? 'inactivo',
    photoUrl,
    memberSince: (student?.createdAt ?? account?.createdAt ?? new Date()).toISOString(),
    emailVerified: account?.emailVerified ?? actor.emailVerified,
    hasAcademicProfile: Boolean(student),
  }
}

function buildScheduleView(schedule: Schedule): StudentScheduleView {
  return {
    id: schedule.id,
    dayOfWeek: schedule.dayOfWeek,
    startTime: schedule.startTime,
    endTime: schedule.endTime,
    classroom: schedule.classroom,
    status: schedule.status,
  }
}

function availabilityOf(
  session: ClassSession,
  now: Date,
  settings: AttendanceSettings | null,
): {
  availability: StudentQrAvailability
  presentUntil: Date
  registrationClosesAt: Date
  secondsRemaining: number
} {
  const presentMinutes = settings?.presentMinutes ?? ATTENDANCE_DEFAULTS.presentMinutes
  const lateMinutes = settings?.lateMinutes ?? ATTENDANCE_DEFAULTS.lateMinutes
  const window = attendanceWindow(session.startsAt, presentMinutes, lateMinutes)
  const registrationMs = window.registrationClosesAt.getTime()
  const blockCloseMs = session.closesAt.getTime()
  const effectiveCloseMs = Number.isFinite(blockCloseMs)
    ? Math.min(registrationMs, blockCloseMs)
    : registrationMs

  let availability: StudentQrAvailability
  if (now.getTime() < session.startsAt.getTime()) availability = 'proximo'
  else if (now.getTime() >= effectiveCloseMs) availability = 'cerrado'
  else if (now.getTime() < window.presentUntil.getTime()) availability = 'presente'
  else availability = 'tardanza'

  return {
    availability,
    presentUntil: window.presentUntil,
    registrationClosesAt: window.registrationClosesAt,
    secondsRemaining: Math.max(0, Math.floor((effectiveCloseMs - now.getTime()) / 1000)),
  }
}

export async function readStudentPanel(actor: ServerActor): Promise<StudentPanelSnapshot> {
  requireRoles(actor, STUDENT)

  const [student, account, photoUrl, enrollments, attendance, notifications, settings] =
    await Promise.all([
      readStudentProfile(actor.uid),
      readAccount(actor.uid),
      readPhotoUrl(actor.uid),
      readEnrollments(actor),
      readAttendance(actor),
      readNotifications(actor),
      readSettings(),
    ])

  const courseIds = [...new Set(enrollments.map((enrollment) => enrollment.courseId))]
  const [courses, schedules] = await Promise.all([readCourses(courseIds), readSchedules(courseIds)])
  const teachers = await readTeachers(
    [...courses.values()].map((course) => course.teacherUid).filter(Boolean),
  )
  const sessions = await readSessionsByIds(attendance.map((record) => record.sessionId))

  const activeCourseIds = new Set(
    enrollments
      .filter((enrollment) => enrollment.status === 'activo')
      .map((enrollment) => enrollment.courseId),
  )
  const todayKey = limaDateParts(new Date()).dateKey
  const now = new Date()
  const todaySessions = await readTodaySessions([...activeCourseIds], todayKey)

  const recordsByCourse = new Map<string, AttendanceRecord[]>()
  for (const record of attendance) {
    const list = recordsByCourse.get(record.courseId)
    if (list) list.push(record)
    else recordsByCourse.set(record.courseId, [record])
  }

  const schedulesByCourse = new Map<string, StudentScheduleView[]>()
  for (const schedule of schedules) {
    const list = schedulesByCourse.get(schedule.courseId)
    if (list) list.push(buildScheduleView(schedule))
    else schedulesByCourse.set(schedule.courseId, [buildScheduleView(schedule)])
  }
  for (const list of schedulesByCourse.values()) {
    list.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
  }

  const courseViews: StudentCourseView[] = enrollments
    .map((enrollment) => {
      const course = courses.get(enrollment.courseId)
      const teacher = course ? teachers.get(course.teacherUid) : undefined
      const records = recordsByCourse.get(enrollment.courseId) ?? []
      const counts = countAttendance(records)
      return {
        id: enrollment.courseId,
        code: course?.code ?? enrollment.courseId,
        name: course?.name ?? 'Curso',
        period: course?.period ?? '',
        cycle: course?.cycle ?? '',
        section: course?.section ?? '',
        status: course?.status ?? 'cerrado',
        teacherName: teacher?.fullName ?? 'Docente por asignar',
        teacherEmail: teacher?.email ?? '',
        teacherDepartment: teacher?.department ?? '',
        enrollmentStatus: enrollment.status,
        enrolledAt: enrollment.enrolledAt.toISOString(),
        schedules: schedulesByCourse.get(enrollment.courseId) ?? [],
        totalRecords: records.length,
        present: counts.present,
        late: counts.late,
        absent: counts.absent,
        justified: counts.justified,
        attendanceRate: rateOf(records),
      }
    })
    .sort((a, b) => a.code.localeCompare(b.code, 'es'))

  const scheduleById = new Map(schedules.map((schedule) => [schedule.id, schedule]))
  const attendanceViews: StudentAttendanceView[] = attendance.map((record) => {
    const session = sessions.get(record.sessionId)
    const course = courses.get(record.courseId)
    return {
      id: record.id,
      sessionId: record.sessionId,
      courseId: record.courseId,
      courseCode: course?.code ?? record.courseId,
      courseName: course?.name ?? 'Curso',
      dateKey: session?.dateKey ?? limaDateParts(record.markedAt).dateKey,
      status: record.status,
      origin: record.origin,
      markedAt: record.markedAt.toISOString(),
      sessionStatus: session?.status ?? null,
      startsAt: session?.startsAt.toISOString() ?? null,
      closesAt: session?.closesAt.toISOString() ?? null,
    }
  })

  const notificationViews: StudentNotificationView[] = notifications.map((notification) => ({
    id: notification.id,
    title: notification.title,
    body: notification.body,
    type: notification.type,
    read: notification.read,
    createdAt: notification.createdAt.toISOString(),
  }))

  const activeSessions: StudentQrSessionView[] = todaySessions
    .filter((session) => session.status === 'activa' && activeCourseIds.has(session.courseId))
    .map((session) => {
      const course = courses.get(session.courseId)
      const schedule = scheduleById.get(session.scheduleId)
      const window = availabilityOf(session, now, settings)
      return {
        id: session.id,
        courseId: session.courseId,
        courseCode: course?.code ?? session.courseId,
        courseName: course?.name ?? 'Curso',
        classroom: schedule?.classroom ?? '',
        dateKey: session.dateKey,
        startsAt: session.startsAt.toISOString(),
        closesAt: session.closesAt.toISOString(),
        presentUntil: window.presentUntil.toISOString(),
        registrationClosesAt: window.registrationClosesAt.toISOString(),
        availability: window.availability,
        secondsRemaining: window.secondsRemaining,
        canScan: window.availability === 'presente' || window.availability === 'tardanza',
      }
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))

  const counts = countAttendance(attendance)
  const stats: StudentStats = {
    courses: activeCourseIds.size,
    totalRecords: attendance.length,
    attended: counts.present + counts.late,
    present: counts.present,
    late: counts.late,
    absent: counts.absent,
    justified: counts.justified,
    attendanceRate: rateOf(attendance),
    unreadNotifications: notificationViews.filter((notification) => !notification.read).length,
  }

  return {
    todayKey,
    now: now.toISOString(),
    profile: buildProfile(actor, account, student, photoUrl),
    stats,
    courses: courseViews,
    attendance: attendanceViews,
    notifications: notificationViews,
    activeSessions,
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

function safeNotificationId(value: unknown): string {
  if (typeof value !== 'string') badRequest('El identificador de la notificación es obligatorio.')
  try {
    return assertIdPart(value, 'notificación')
  } catch {
    return badRequest('El identificador de la notificación no es válido.')
  }
}

async function markNotificationRead(
  actor: ServerActor,
  notificationId: string,
): Promise<StudentActionResponse> {
  const id = safeNotificationId(notificationId)
  const db = getAdminFirestore()
  const reference = db.collection(COLLECTIONS.notifications).doc(id)
  const snapshot = await reference.get()

  if (!snapshot.exists || snapshot.get('userUid') !== actor.uid) {
    notFound('La notificación no existe o no pertenece a tu cuenta.')
  }
  if (snapshot.get('read') === true) {
    return { message: 'La notificación ya estaba marcada como leída.', updated: 0 }
  }

  await reference.update({ read: true })
  return { message: 'Notificación marcada como leída.', updated: 1 }
}

async function markAllNotificationsRead(actor: ServerActor): Promise<StudentActionResponse> {
  const db = getAdminFirestore()
  const snapshot = await db
    .collection(COLLECTIONS.notifications)
    .where('userUid', '==', actor.uid)
    .limit(MAX_NOTIFICATIONS)
    .get()

  const unread = snapshot.docs.filter((document) => document.get('read') !== true)
  if (unread.length === 0) {
    return { message: 'No tienes notificaciones pendientes.', updated: 0 }
  }

  const batch = db.batch()
  for (const document of unread) batch.update(document.ref, { read: true })
  await batch.commit()

  return {
    message:
      unread.length === 1
        ? 'Se marcó 1 notificación como leída.'
        : `Se marcaron ${unread.length} notificaciones como leídas.`,
    updated: unread.length,
  }
}

export async function runStudentCommand(
  actor: ServerActor,
  data: Record<string, unknown>,
): Promise<StudentActionResponse> {
  requireRoles(actor, STUDENT)

  switch (data.action) {
    case 'mark-notification-read':
      return markNotificationRead(actor, String(data.notificationId ?? ''))
    case 'mark-all-notifications-read':
      return markAllNotificationsRead(actor)
    default:
      return badRequest('La acción solicitada no existe.')
  }
}
