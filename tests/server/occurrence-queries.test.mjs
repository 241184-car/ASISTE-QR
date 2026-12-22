import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpError } from '../../src/backend/lib/firebase/server-auth.ts'
import { readOccurrencesForDate } from '../../src/backend/modules/academic/services/occurrence-queries.ts'
import { COLLECTIONS } from '../../src/shared/models/collections.ts'
import {
  scheduleExceptionDocId,
  scheduleVersionDocId,
  sessionDocId,
} from '../../src/shared/models/ids.ts'

const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID
if (!process.env.FIRESTORE_EMULATOR_HOST || !projectId?.startsWith('demo-')) {
  throw new Error('Estas pruebas solo se ejecutan dentro del emulador con un proyecto demo-*.')
}

const suffix = Date.now().toString(36)
const ids = {
  teacher: `occ-teacher-${suffix}`,
  otherTeacher: `occ-other-teacher-${suffix}`,
  admin: `occ-admin-${suffix}`,
  student: `occ-student-${suffix}`,
  course: `occ-course-${suffix}`,
  otherCourse: `occ-other-course-${suffix}`,
  versioned: `occ-versioned-${suffix}`,
  cancelled: `occ-cancelled-${suffix}`,
  closed: `occ-closed-${suffix}`,
  moved: `occ-moved-${suffix}`,
  today: `occ-today-${suffix}`,
}
const app = initializeApp({ projectId }, `occurrence-queries-${suffix}`)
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
const admin = actor('administrador', ids.admin)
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

function nextMonday(dateKey) {
  const weekday = new Date(`${dateKey}T12:00:00Z`).getUTCDay()
  return addDays(dateKey, (8 - weekday) % 7 || 7)
}

function weekday(dateKey) {
  return new Date(`${dateKey}T12:00:00Z`).getUTCDay()
}

function todayClassTime() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const value = (type) => Number(parts.find((part) => part.type === type)?.value)
  const currentMinute = value('hour') * 60 + value('minute')
  const startMinute = Math.max(0, currentMinute - 3)
  const endMinute = Math.min(23 * 60 + 59, startMinute + 60)
  const format = (minute) =>
    `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
  return { startTime: format(startMinute), endTime: format(endMinute) }
}

async function seedCourse(courseId, teacherUid) {
  await db.collection(COLLECTIONS.courses).doc(courseId).set({
    code: courseId,
    name: 'Curso de integración',
    period: '2026-2',
    cycle: 'IX',
    section: 'A',
    teacherUid,
    status: 'activo',
    createdAt: stamp,
    updatedAt: stamp,
  })
}

async function seedSchedule(scheduleId, courseId, dayOfWeek, overrides = {}) {
  await db
    .collection(COLLECTIONS.schedules)
    .doc(scheduleId)
    .set({
      courseId,
      dayOfWeek,
      startTime: '08:00',
      endTime: '10:00',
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
  const validFrom = '2000-01-01'
  await db
    .collection(COLLECTIONS.scheduleVersions)
    .doc(scheduleVersionDocId(scheduleId, version))
    .set({
      scheduleId,
      version,
      courseId: ids.course,
      teacherUid: ids.teacher,
      dayOfWeek: 1,
      startTime: version === 1 ? '08:00' : '09:00',
      endTime: version === 1 ? '10:00' : '11:00',
      classroom: version === 1 ? 'A-201' : 'B-202',
      validFrom,
      validTo: null,
      status: 'activo',
      createdAt: stamp,
      createdBy: ids.admin,
      updatedAt: stamp,
      updatedBy: ids.admin,
      ...overrides,
    })
}

const today = limaDateKey()
const todayWeekday = weekday(today)
const versionStartDate = nextMonday(today)
const targetDate = addDays(versionStartDate, 7)
const activeTime = todayClassTime()

await seedCourse(ids.course, ids.teacher)
await seedCourse(ids.otherCourse, ids.otherTeacher)
await seedSchedule(ids.versioned, ids.course, 1, {
  validFrom: '2000-01-01',
})
await seedVersion(ids.versioned, 1, {
  validTo: addDays(versionStartDate, -1),
})
await seedVersion(ids.versioned, 2, {
  validFrom: versionStartDate,
})
await seedSchedule(ids.cancelled, ids.course, 1)
await seedSchedule(ids.closed, ids.course, 1)
await seedSchedule(ids.moved, ids.course, 1)
await seedSchedule(ids.today, ids.course, todayWeekday, {
  validFrom: today,
  validTo: today,
  startTime: activeTime.startTime,
  endTime: activeTime.endTime,
})
await seedSchedule(`occ-foreign-${suffix}`, ids.otherCourse, 1)

await db
  .collection(COLLECTIONS.scheduleExceptions)
  .doc(scheduleExceptionDocId(ids.cancelled, targetDate))
  .set({
    scheduleId: ids.cancelled,
    dateKey: targetDate,
    type: 'cancelada',
    newDateKey: null,
    newStartTime: null,
    newEndTime: null,
    classroom: null,
    reason: 'Feriado del curso',
    createdAt: stamp,
    createdBy: ids.teacher,
  })
await db
  .collection(COLLECTIONS.scheduleExceptions)
  .doc(scheduleExceptionDocId(ids.moved, versionStartDate))
  .set({
    scheduleId: ids.moved,
    dateKey: versionStartDate,
    type: 'reprogramada',
    newDateKey: targetDate,
    newStartTime: null,
    newEndTime: null,
    classroom: null,
    reason: 'Reprogramación de integración',
    createdAt: stamp,
    createdBy: ids.teacher,
  })
await db
  .collection(COLLECTIONS.academicCalendar)
  .doc(`calendar-${suffix}`)
  .set({
    dateKey: targetDate,
    kind: 'feriado',
    courseIds: [ids.otherCourse],
    reason: 'Feriado de otro curso',
    active: true,
    createdAt: stamp,
    createdBy: ids.admin,
    updatedAt: stamp,
    updatedBy: ids.admin,
  })
await db
  .collection(COLLECTIONS.sessions)
  .doc(sessionDocId(ids.closed, targetDate))
  .set({
    courseId: ids.course,
    scheduleId: ids.closed,
    teacherUid: ids.teacher,
    dateKey: targetDate,
    startsAt: new Date(`${targetDate}T13:00:00Z`),
    closesAt: new Date(`${targetDate}T15:00:00Z`),
    status: 'cerrada',
    openedBy: ids.teacher,
    closedAt: stamp,
    createdAt: stamp,
    updatedAt: stamp,
  })
await db.collection('settings').doc('attendance').set({
  presentMinutes: 10,
  lateMinutes: 10,
  qrWindowSeconds: 30,
  timezone: 'America/Lima',
  updatedAt: stamp,
})

test('resuelve datos de Firestore, respeta Lima y conserva los estados y las claves de sesión', async () => {
  const day = await readOccurrencesForDate(teacher, targetDate)
  const bySchedule = new Map(
    day.occurrences.map((occurrence) => [occurrence.scheduleId, occurrence]),
  )

  assert.equal(day.dateKey, targetDate)
  assert.equal(day.occurrences.length, 4)
  assert.equal(bySchedule.get(ids.versioned)?.scheduleVersion, 2)
  assert.equal(bySchedule.get(ids.versioned)?.status, 'programada')
  assert.equal(bySchedule.get(ids.versioned)?.startsAt.toISOString(), `${targetDate}T14:00:00.000Z`)
  assert.equal(bySchedule.get(ids.cancelled)?.status, 'cancelada')
  assert.equal(bySchedule.get(ids.closed)?.status, 'cerrada')
  assert.equal(bySchedule.get(ids.moved)?.sessionKey, sessionDocId(ids.moved, targetDate))
  assert.equal(
    day.occurrences.filter((occurrence) => occurrence.scheduleId === ids.moved).length,
    1,
  )
  assert.ok(
    day.conflicts.some(
      (conflict) =>
        conflict.scheduleId === ids.moved && conflict.reason === 'regular-and-rescheduled',
    ),
  )

  const activeDay = await readOccurrencesForDate(teacher, today, ids.course)
  assert.equal(
    activeDay.occurrences.find((occurrence) => occurrence.scheduleId === ids.today)?.status,
    'activa',
  )
})

test('deriva el ámbito docente del curso y permite al administrador consultar todos los cursos', async () => {
  await assert.rejects(
    () => readOccurrencesForDate(teacher, targetDate, ids.otherCourse),
    (error) => error instanceof HttpError && error.status === 403,
  )
  await assert.rejects(
    () => readOccurrencesForDate(student, targetDate),
    (error) => error instanceof HttpError && error.status === 403,
  )
  await assert.rejects(
    () => readOccurrencesForDate(teacher, '2026-02-30'),
    (error) => error instanceof HttpError && error.status === 400,
  )

  const adminDay = await readOccurrencesForDate(admin, targetDate)
  const foreignOccurrence = adminDay.occurrences.find(
    (occurrence) => occurrence.courseId === ids.otherCourse,
  )
  assert.equal(foreignOccurrence?.status, 'cancelada')

  const filtered = await readOccurrencesForDate(admin, targetDate, ids.otherCourse)
  assert.equal(filtered.occurrences.length, 1)
  assert.equal(filtered.occurrences[0].courseId, ids.otherCourse)
})

test('rechaza conflictos en versiones persistidas antes de resolver ocurrencias', async () => {
  await seedVersion(ids.versioned, 3, {
    validFrom: targetDate,
    startTime: '10:00',
    endTime: '12:00',
  })

  await assert.rejects(
    () => readOccurrencesForDate(teacher, targetDate),
    (error) => error instanceof HttpError && error.status === 409,
  )
})

after(async () => {
  await deleteApp(app)
})
