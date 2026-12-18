import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpError } from '../../src/backend/lib/firebase/server-auth.ts'
import {
  advanceAutomaticallyPreparedSession,
  prepareTeacherSessions,
} from '../../src/backend/modules/academic/services/session-preparation.ts'
import { COLLECTIONS } from '../../src/shared/models/collections.ts'
import {
  scheduleExceptionDocId,
  scheduleVersionDocId,
  sessionDocId,
} from '../../src/shared/models/ids.ts'
import {
  ATTENDANCE_SETTINGS_DOC,
  SETTINGS_COLLECTION,
} from '../../src/shared/models/collections.ts'

const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID
if (!process.env.FIRESTORE_EMULATOR_HOST || !projectId?.startsWith('demo-')) {
  throw new Error('Estas pruebas solo se ejecutan dentro del emulador con un proyecto demo-*.')
}

const suffix = Date.now().toString(36)
const ids = {
  teacher: `prepare-teacher-${suffix}`,
  otherTeacher: `prepare-other-${suffix}`,
  student: `prepare-student-${suffix}`,
  course: `prepare-course-${suffix}`,
  holidayCourse: `prepare-holiday-course-${suffix}`,
  foreignCourse: `prepare-foreign-course-${suffix}`,
  legacy: `prepare-legacy-${suffix}`,
  versioned: `prepare-versioned-${suffix}`,
  cancelled: `prepare-cancelled-${suffix}`,
  moved: `prepare-moved-${suffix}`,
  conflict: `prepare-conflict-${suffix}`,
  holiday: `prepare-holiday-${suffix}`,
  future: `prepare-future-${suffix}`,
  concurrent: `prepare-concurrent-${suffix}`,
  manual: `prepare-manual-${suffix}`,
  foreign: `prepare-foreign-schedule-${suffix}`,
  historical: `prepare-historical-${suffix}`,
}
const app = initializeApp({ projectId }, `session-preparation-${suffix}`)
const db = getFirestore(app)
const stamp = Timestamp.now()

function actor(role, uid) {
  return {
    uid,
    role,
    email: `${uid}@asiste.test`,
    emailVerified: true,
    token: {},
  }
}

const teacher = actor('docente', ids.teacher)
const otherTeacher = actor('docente', ids.otherTeacher)
const student = actor('estudiante', ids.student)

function limaDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const value = (type) => parts.find((part) => part.type === type)?.value
  return `${value('year')}-${value('month')}-${value('day')}`
}

function addDays(dateKey, days) {
  const date = new Date(`${dateKey}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function weekday(dateKey) {
  return new Date(`${dateKey}T12:00:00Z`).getUTCDay()
}

function limaTime(dateKey, time) {
  return new Date(`${dateKey}T${time}:00-05:00`)
}

async function seedCourse(courseId, teacherUid) {
  await db.collection(COLLECTIONS.courses).doc(courseId).set({
    code: courseId,
    name: 'Curso para preparación automática',
    period: '2026-2',
    cycle: 'IX',
    section: 'A',
    teacherUid,
    status: 'activo',
    createdAt: stamp,
    updatedAt: stamp,
  })
}

async function seedSchedule(
  scheduleId,
  courseId,
  dayOfWeek,
  { startTime = '09:00', endTime = '10:00', ...overrides } = {},
) {
  await db
    .collection(COLLECTIONS.schedules)
    .doc(scheduleId)
    .set({
      courseId,
      dayOfWeek,
      startTime,
      endTime,
      classroom: 'A-201',
      validFrom: '2000-01-01',
      validTo: null,
      status: 'activo',
      createdAt: stamp,
      updatedAt: stamp,
      ...overrides,
    })
}

async function seedVersion(scheduleId, version, overrides = {}) {
  const validFrom = version === 1 ? '2000-01-01' : today
  await db
    .collection(COLLECTIONS.scheduleVersions)
    .doc(scheduleVersionDocId(scheduleId, version))
    .set({
      scheduleId,
      version,
      courseId: ids.course,
      teacherUid: ids.teacher,
      dayOfWeek: todayWeekday,
      startTime: version === 1 ? '08:00' : '09:00',
      endTime: version === 1 ? '09:00' : '11:00',
      classroom: version === 1 ? 'A-100' : 'B-200',
      validFrom,
      validTo: version === 1 ? addDays(today, -1) : null,
      status: 'activo',
      createdAt: stamp,
      createdBy: ids.teacher,
      updatedAt: stamp,
      updatedBy: ids.teacher,
      ...overrides,
    })
}

const today = limaDateKey()
const todayWeekday = weekday(today)
const yesterday = addDays(today, -1)
const previousWeek = addDays(today, -7)
const previousWeekday = weekday(yesterday)
const beforeLead = limaTime(today, '08:49')
const leadBoundary = limaTime(today, '08:50')
const afterStart = limaTime(today, '09:05')
const afterRegistration = limaTime(today, '09:20')
const concurrentBoundary = limaTime(today, '09:20')

await seedCourse(ids.course, ids.teacher)
await seedCourse(ids.holidayCourse, ids.teacher)
await seedCourse(ids.foreignCourse, ids.otherTeacher)
await seedSchedule(ids.legacy, ids.course, todayWeekday)
await seedSchedule(ids.versioned, ids.course, todayWeekday, {
  startTime: '08:00',
  endTime: '10:00',
})
await seedVersion(ids.versioned, 1)
await seedVersion(ids.versioned, 2)
await seedSchedule(ids.cancelled, ids.course, todayWeekday)
await seedSchedule(ids.moved, ids.course, previousWeekday)
await seedSchedule(ids.conflict, ids.course, todayWeekday)
await seedSchedule(ids.holiday, ids.holidayCourse, todayWeekday)
await seedSchedule(ids.future, ids.course, todayWeekday, {
  startTime: '11:00',
  endTime: '12:00',
})
await seedSchedule(ids.concurrent, ids.course, todayWeekday, {
  startTime: '09:30',
  endTime: '10:30',
})
await seedSchedule(ids.manual, ids.course, todayWeekday)
await seedSchedule(ids.foreign, ids.foreignCourse, todayWeekday)

async function seedException(scheduleId, dateKey, type, newDateKey = null) {
  await db
    .collection(COLLECTIONS.scheduleExceptions)
    .doc(scheduleExceptionDocId(scheduleId, dateKey))
    .set({
      scheduleId,
      dateKey,
      type,
      newDateKey,
      newStartTime: null,
      newEndTime: null,
      classroom: null,
      reason: `Excepción de prueba: ${type}`,
      createdAt: stamp,
      createdBy: ids.teacher,
    })
}

await seedException(ids.cancelled, today, 'cancelada')
await seedException(ids.moved, yesterday, 'reprogramada', today)
await seedException(ids.conflict, previousWeek, 'reprogramada', today)
await db
  .collection(COLLECTIONS.academicCalendar)
  .doc(`holiday-${suffix}`)
  .set({
    dateKey: today,
    kind: 'feriado',
    courseIds: [ids.holidayCourse],
    reason: 'Feriado del curso',
    active: true,
    createdAt: stamp,
    createdBy: ids.teacher,
    updatedAt: stamp,
    updatedBy: ids.teacher,
  })

const manualSessionId = sessionDocId(ids.manual, today)
await db
  .collection(COLLECTIONS.sessions)
  .doc(manualSessionId)
  .set({
    courseId: ids.course,
    scheduleId: ids.manual,
    teacherUid: ids.teacher,
    dateKey: today,
    startsAt: limaTime(today, '09:00'),
    closesAt: limaTime(today, '10:00'),
    status: 'activa',
    openedBy: ids.teacher,
    closedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
  })

const historicalSessionId = sessionDocId(ids.historical, previousWeek)
const historicalData = {
  courseId: ids.course,
  scheduleId: ids.historical,
  teacherUid: ids.teacher,
  dateKey: previousWeek,
  startsAt: limaTime(previousWeek, '09:00'),
  closesAt: limaTime(previousWeek, '10:00'),
  status: 'cerrada',
  openedBy: ids.teacher,
  closedAt: stamp,
  createdAt: stamp,
  updatedAt: stamp,
}
await db.collection(COLLECTIONS.sessions).doc(historicalSessionId).set(historicalData)
const historicalStoredData = (
  await db.collection(COLLECTIONS.sessions).doc(historicalSessionId).get()
).data()
await db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_SETTINGS_DOC).set({
  presentMinutes: 10,
  lateMinutes: 10,
  qrWindowSeconds: 30,
  timezone: 'America/Lima',
  updatedAt: stamp,
})

test('prepara al inicio de la ventana Lima y avanza solo sesiones automáticas', async () => {
  const early = await prepareTeacherSessions(teacher, beforeLead)
  assert.equal(early.created, 0)
  assert.equal(
    (await db.collection(COLLECTIONS.sessions).doc(sessionDocId(ids.legacy, today)).get()).exists,
    false,
  )

  const prepared = await prepareTeacherSessions(teacher, leadBoundary)
  assert.ok(prepared.created >= 3)
  const legacyRef = db.collection(COLLECTIONS.sessions).doc(sessionDocId(ids.legacy, today))
  const legacy = await legacyRef.get()
  assert.equal(legacy.get('status'), 'programada')
  assert.equal(legacy.get('automaticallyPrepared'), true)
  assert.equal(legacy.get('openedBy'), null)

  const versioned = await db
    .collection(COLLECTIONS.sessions)
    .doc(sessionDocId(ids.versioned, today))
    .get()
  assert.equal(versioned.get('status'), 'programada')
  assert.equal(versioned.get('startsAt').toDate().toISOString(), `${today}T14:00:00.000Z`)

  const moved = await db.collection(COLLECTIONS.sessions).doc(sessionDocId(ids.moved, today)).get()
  assert.equal(moved.get('status'), 'programada')

  for (const scheduleId of [ids.cancelled, ids.conflict, ids.holiday, ids.future, ids.foreign]) {
    assert.equal(
      (await db.collection(COLLECTIONS.sessions).doc(sessionDocId(scheduleId, today)).get()).exists,
      false,
      `${scheduleId} no debe preparar una sesión`,
    )
  }

  const manualBefore = (await db.collection(COLLECTIONS.sessions).doc(manualSessionId).get()).data()
  assert.equal(manualBefore.automaticallyPrepared, undefined)
  assert.equal(manualBefore.status, 'activa')

  const active = await prepareTeacherSessions(teacher, afterStart)
  assert.ok(active.existing >= 3)
  for (const scheduleId of [ids.legacy, ids.versioned, ids.moved]) {
    assert.equal(
      (await db.collection(COLLECTIONS.sessions).doc(sessionDocId(scheduleId, today)).get()).get(
        'status',
      ),
      'activa',
    )
  }

  await advanceAutomaticallyPreparedSession(
    teacher,
    sessionDocId(ids.legacy, today),
    afterRegistration,
  )
  const closed = await legacyRef.get()
  assert.equal(closed.get('status'), 'cerrada')
  assert.equal(closed.get('closedAt').toDate().toISOString(), afterRegistration.toISOString())

  await Promise.all(
    [ids.versioned, ids.moved].map((scheduleId) =>
      advanceAutomaticallyPreparedSession(
        teacher,
        sessionDocId(scheduleId, today),
        afterRegistration,
      ),
    ),
  )
  const manualAfter = (await db.collection(COLLECTIONS.sessions).doc(manualSessionId).get()).data()
  assert.deepEqual(manualAfter, manualBefore)
})

test('reintentos y solicitudes concurrentes producen una única sesión determinista', async () => {
  const results = await Promise.all(
    Array.from({ length: 5 }, () => prepareTeacherSessions(teacher, concurrentBoundary)),
  )
  assert.equal(
    results.reduce((sum, item) => sum + item.created, 0),
    1,
  )

  const sessionRef = db.collection(COLLECTIONS.sessions).doc(sessionDocId(ids.concurrent, today))
  const first = await sessionRef.get()
  assert.equal(first.get('status'), 'programada')
  assert.equal(first.get('automaticallyPrepared'), true)

  const repeated = await prepareTeacherSessions(teacher, concurrentBoundary)
  assert.equal(repeated.created, 0)
  const second = await sessionRef.get()
  assert.equal(second.get('createdAt').toMillis(), first.get('createdAt').toMillis())
  assert.equal(second.get('updatedAt').toMillis(), first.get('updatedAt').toMillis())
})

test('deniega otros roles, deriva cursos del UID y conserva sesiones históricas', async () => {
  await assert.rejects(
    () => prepareTeacherSessions(student, leadBoundary),
    (error) => error instanceof HttpError && error.status === 403,
  )

  const foreignTeacher = await prepareTeacherSessions(otherTeacher, leadBoundary)
  assert.equal(foreignTeacher.created, 1)
  const foreignSession = await db
    .collection(COLLECTIONS.sessions)
    .doc(sessionDocId(ids.foreign, today))
    .get()
  assert.equal(foreignSession.get('teacherUid'), ids.otherTeacher)

  assert.deepEqual(
    (await db.collection(COLLECTIONS.sessions).doc(historicalSessionId).get()).data(),
    historicalStoredData,
  )
})

after(async () => {
  await deleteApp(app)
})
