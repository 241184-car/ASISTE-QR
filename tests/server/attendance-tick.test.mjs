import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { executeAttendanceTick } from '../../src/backend/modules/attendance/services/attendance-tick-endpoint.ts'
import { runAttendanceTick } from '../../src/backend/modules/attendance/services/attendance-tick.ts'
import { COLLECTIONS } from '../../src/shared/models/collections.ts'
import { attendanceDocId, enrollmentDocId, sessionDocId } from '../../src/shared/models/ids.ts'

const baseProjectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID
if (!process.env.FIRESTORE_EMULATOR_HOST || !baseProjectId?.startsWith('demo-')) {
  throw new Error('Estas pruebas solo se ejecutan dentro del emulador con un proyecto demo-*.')
}

const suffix = Date.now().toString(36)
// Proyecto aislado dentro del emulador para que el tick global no comparta datos
// con los demás archivos de prueba.
const projectId = `demo-asiste-qr-tick-${suffix}`
process.env.FIREBASE_PROJECT_ID = projectId
const app = initializeApp({ projectId }, `attendance-tick-${suffix}`)
const db = getFirestore(app)
const stamp = Timestamp.now()

// Fecha histórica exclusiva de esta prueba para no interferir con otros archivos.
const dateKey = '2025-03-03'
const weekday = new Date(`${dateKey}T12:00:00Z`).getUTCDay()
const at = (time) => new Date(`${dateKey}T${time}:00-05:00`)

const ids = {
  teacher: `tick-teacher-${suffix}`,
  course: `tick-course-${suffix}`,
  schedule: `tick-schedule-${suffix}`,
  closedSchedule: `tick-schedule-closed-${suffix}`,
  extraSchedule: `tick-extra-schedule-${suffix}`,
  studentA: `tick-student-a-${suffix}`,
  studentB: `tick-student-b-${suffix}`,
  studentFuture: `tick-student-future-${suffix}`,
}

const sessionRef = (scheduleId) =>
  db.collection(COLLECTIONS.sessions).doc(sessionDocId(scheduleId, dateKey))
const attendanceRef = (sessionId, studentId) =>
  db.collection(COLLECTIONS.attendance).doc(attendanceDocId(sessionId, studentId))

await db.collection(COLLECTIONS.courses).doc(ids.course).set({
  code: 'TICK101',
  name: 'Curso para tick automático',
  period: '2025-1',
  cycle: 'IX',
  section: 'A',
  teacherUid: ids.teacher,
  status: 'activo',
  createdAt: stamp,
  updatedAt: stamp,
})

async function seedSchedule(scheduleId, startTime, endTime) {
  await db.collection(COLLECTIONS.schedules).doc(scheduleId).set({
    courseId: ids.course,
    dayOfWeek: weekday,
    startTime,
    endTime,
    classroom: 'A-101',
    validFrom: '2000-01-01',
    validTo: null,
    status: 'activo',
    createdAt: stamp,
    updatedAt: stamp,
  })
}

async function seedEnrollment(studentId, startedAt) {
  await db
    .collection(COLLECTIONS.enrollments)
    .doc(enrollmentDocId(ids.course, studentId))
    .set({
      courseId: ids.course,
      studentId,
      teacherUid: ids.teacher,
      status: 'activo',
      enrolledAt: startedAt,
      activePeriods: [{ startedAt, endedAt: null }],
      createdAt: stamp,
      updatedAt: stamp,
    })
}

await seedSchedule(ids.schedule, '09:00', '10:00')
await seedSchedule(ids.closedSchedule, '08:00', '09:00')

const activeSince = Timestamp.fromDate(new Date('2025-01-01T05:00:00Z'))
const startsInFuture = Timestamp.fromDate(new Date('2025-04-01T05:00:00Z'))
await seedEnrollment(ids.studentA, activeSince)
await seedEnrollment(ids.studentB, activeSince)
// Matrícula activa en el sistema, pero aún no vigente durante la clase de marzo.
await seedEnrollment(ids.studentFuture, startsInFuture)

test('protege el endpoint del tick con CRON_SECRET y responde con códigos claros', async (t) => {
  const previousSecret = process.env.CRON_SECRET
  const errorLog = t.mock.method(console, 'error', () => {})
  const infoLog = t.mock.method(console, 'info', () => {})
  let executed = 0
  const fixture = {
    ok: true,
    dateKey,
    lastTickAt: at('09:05').toISOString(),
    stale: false,
    runs: 1,
    counters: {
      prepared: { dateKey, created: 0, existing: 0, skipped: 0 },
      advanced: { dateKey, checked: 0, updated: 0, truncated: false },
      absences: {
        scanned: 0,
        pending: 0,
        processed: 0,
        created: 0,
        existing: 0,
        skipped: 0,
        failed: 0,
        remaining: 0,
        truncated: false,
      },
    },
  }
  const call = async (request, runTick) =>
    executeAttendanceTick(request, async () => {
      if (runTick) return runTick()
      executed += 1
      return fixture
    })

  try {
    delete process.env.CRON_SECRET
    const unconfigured = await call(
      new Request('http://localhost/api/internal/attendance/tick', { method: 'POST' }),
    )
    assert.equal(unconfigured.status, 503)
    assert.equal(unconfigured.body.code, 'cron-not-configured')
    assert.ok(
      errorLog.mock.calls.some((call) =>
        /CRON_SECRET no está configurado/.test(String(call.arguments[0])),
      ),
      'la falta de CRON_SECRET debe quedar registrada',
    )

    process.env.CRON_SECRET = `tick-secret-${suffix}-abcdefghijklmnopqrstuvwxyz`
    const missing = await call(
      new Request('http://localhost/api/internal/attendance/tick', { method: 'POST' }),
    )
    assert.equal(missing.status, 401)
    assert.equal(missing.body.code, 'unauthenticated')

    const wrong = await call(
      new Request('http://localhost/api/internal/attendance/tick', {
        method: 'POST',
        headers: { Authorization: 'Bearer secreto-incorrecto' },
      }),
    )
    assert.equal(wrong.status, 403)
    assert.equal(wrong.body.code, 'forbidden')
    assert.equal(executed, 0)

    const ok = await call(
      new Request('http://localhost/api/internal/attendance/tick', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
      }),
    )
    assert.equal(ok.status, 200)
    assert.deepEqual(ok.body, fixture)
    assert.equal(executed, 1)
    assert.equal(infoLog.mock.callCount(), 1)
    assert.equal(infoLog.mock.calls[0].arguments[0], '[attendance-tick] ejecución completada')
    assert.equal(infoLog.mock.calls[0].arguments[1].runs, fixture.runs)

    const failing = await call(
      new Request('http://localhost/api/internal/attendance/tick', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
      }),
      async () => {
        throw new Error('fallo inesperado')
      },
    )
    assert.equal(failing.status, 500)
    assert.equal(failing.body.code, 'internal')
    const failingLog = errorLog.mock.calls
      .map((call) => call.arguments)
      .find((args) => args[1]?.message === 'fallo inesperado')
    assert.ok(failingLog, 'el error inesperado debe registrarse con su mensaje')
    assert.match(String(failingLog[0]), /^\[attendance-tick\]/)
    assert.match(String(failingLog[1].stack), /fallo inesperado/)
  } finally {
    if (previousSecret === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = previousSecret
  }
})

test('prepara, avanza y genera ausencias con contadores idempotentes', async () => {
  const first = await runAttendanceTick(at('08:55'))
  assert.equal(first.ok, true)
  assert.equal(first.dateKey, dateKey)
  assert.equal(first.lastTickAt, at('08:55').toISOString())
  assert.ok(first.runs >= 1)
  assert.ok(first.counters.prepared.created >= 2)
  assert.equal(first.counters.absences.failed, 0)
  assert.ok(first.counters.absences.created >= 2)

  const openSessionId = sessionDocId(ids.schedule, dateKey)
  const closedSessionId = sessionDocId(ids.closedSchedule, dateKey)
  const openSession = await sessionRef(ids.schedule).get()
  assert.equal(openSession.exists, true)
  assert.equal(openSession.get('status'), 'programada')
  assert.equal(openSession.get('automaticallyPrepared'), true)
  assert.equal(openSession.get('startsAt').toDate().toISOString(), at('09:00').toISOString())
  assert.equal(openSession.get('closesAt').toDate().toISOString(), at('10:00').toISOString())

  const closedSession = await sessionRef(ids.closedSchedule).get()
  assert.equal(closedSession.exists, true)
  assert.equal(closedSession.get('status'), 'cerrada')
  assert.equal(closedSession.get('closedAt').toDate().toISOString(), at('08:20').toISOString())
  assert.ok(closedSession.get('absencesGeneratedAt') instanceof Timestamp)

  for (const studentId of [ids.studentA, ids.studentB]) {
    const absence = await attendanceRef(closedSessionId, studentId).get()
    assert.equal(absence.exists, true)
    assert.equal(absence.get('status'), 'ausente')
    assert.equal(absence.get('origin'), 'automatico')
    assert.equal(absence.get('markedAt').toDate().toISOString(), at('08:20').toISOString())
  }
  assert.equal((await attendanceRef(closedSessionId, ids.studentFuture).get()).exists, false)
  assert.equal((await attendanceRef(openSessionId, ids.studentA).get()).exists, false)

  const second = await runAttendanceTick(at('09:05'))
  assert.equal(second.ok, true)
  assert.equal(second.stale, false)
  assert.equal(second.runs, first.runs + 1)
  assert.equal(second.lastTickAt, at('09:05').toISOString())
  assert.equal(second.counters.absences.failed, 0)

  const activeSession = await sessionRef(ids.schedule).get()
  assert.equal(activeSession.get('status'), 'activa')
  assert.equal(activeSession.get('closedAt'), null)
  assert.equal((await attendanceRef(openSessionId, ids.studentA).get()).exists, false)

  const repeated = await runAttendanceTick(at('09:05'))
  assert.equal(repeated.stale, true)
  assert.equal(repeated.runs, second.runs)
  assert.equal(repeated.lastTickAt, at('09:05').toISOString())
  assert.equal(
    (await sessionRef(ids.schedule).get()).get('updatedAt').toMillis(),
    activeSession.get('updatedAt').toMillis(),
  )
  const closedAbsenceTime = (await attendanceRef(closedSessionId, ids.studentA).get())
    .get('createdAt')
    .toMillis()
  assert.equal(
    (await attendanceRef(closedSessionId, ids.studentA).get()).get('createdAt').toMillis(),
    closedAbsenceTime,
  )

  const third = await runAttendanceTick(at('09:30'))
  assert.equal(third.stale, false)
  assert.equal(third.counters.absences.failed, 0)
  const finished = await sessionRef(ids.schedule).get()
  assert.equal(finished.get('status'), 'cerrada')
  assert.equal(finished.get('closedAt').toDate().toISOString(), at('09:20').toISOString())
  assert.ok(finished.get('absencesGeneratedAt') instanceof Timestamp)

  for (const studentId of [ids.studentA, ids.studentB]) {
    const absence = await attendanceRef(openSessionId, studentId).get()
    assert.equal(absence.exists, true)
    assert.equal(absence.get('status'), 'ausente')
    assert.equal(absence.get('origin'), 'automatico')
    assert.equal(absence.get('markedAt').toDate().toISOString(), at('09:20').toISOString())
  }
  assert.equal((await attendanceRef(openSessionId, ids.studentFuture).get()).exists, false)

  const generatedAt = finished.get('absencesGeneratedAt').toMillis()
  const fourth = await runAttendanceTick(at('09:31'))
  assert.equal(fourth.counters.absences.failed, 0)
  assert.equal(
    (await sessionRef(ids.schedule).get()).get('absencesGeneratedAt').toMillis(),
    generatedAt,
  )
  const createdAbsences = await db
    .collection(COLLECTIONS.attendance)
    .where('courseId', '==', ids.course)
    .get()
  assert.equal(createdAbsences.size, 4)
})

test('avanza sesiones automáticas de la fecha aunque ya no tengan ocurrencia vigente', async () => {
  const nextDay = '2025-03-04'
  const nextSessionId = sessionDocId(ids.extraSchedule, nextDay)
  await db
    .collection(COLLECTIONS.sessions)
    .doc(nextSessionId)
    .set({
      courseId: ids.course,
      scheduleId: ids.extraSchedule,
      teacherUid: ids.teacher,
      dateKey: nextDay,
      startsAt: new Date(`${nextDay}T09:00:00-05:00`),
      closesAt: new Date(`${nextDay}T10:00:00-05:00`),
      status: 'programada',
      openedBy: null,
      closedAt: null,
      automaticallyPrepared: true,
      createdAt: stamp,
      updatedAt: stamp,
    })

  const activeTick = await runAttendanceTick(new Date(`${nextDay}T09:05:00-05:00`))
  assert.equal(activeTick.counters.prepared.created, 0)
  assert.equal(activeTick.counters.advanced.checked, 1)
  assert.equal(activeTick.counters.advanced.updated, 1)
  assert.equal(
    (await db.collection(COLLECTIONS.sessions).doc(nextSessionId).get()).get('status'),
    'activa',
  )

  const closedTick = await runAttendanceTick(new Date(`${nextDay}T09:30:00-05:00`))
  assert.equal(closedTick.counters.advanced.updated, 1)
  const closed = await db.collection(COLLECTIONS.sessions).doc(nextSessionId).get()
  assert.equal(closed.get('status'), 'cerrada')
  assert.equal(
    closed.get('closedAt').toDate().toISOString(),
    new Date(`${nextDay}T09:20:00-05:00`).toISOString(),
  )
})

after(async () => {
  await deleteApp(app)
})
