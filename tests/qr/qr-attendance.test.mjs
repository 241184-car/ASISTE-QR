import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import test, { after, before } from 'node:test'
import { fileURLToPath } from 'node:url'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { EMULATOR_QR_SECRET } from '../../src/backend/qr/emulator-secret.ts'
import { createQrToken } from '../../src/backend/qr/token.ts'
import { scheduleExceptionDocId } from '../../src/shared/models/ids.ts'

const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST
const localHost = /^(localhost|127\.0\.0\.1):\d+$/
assert.ok(
  projectId?.startsWith('demo-') &&
    localHost.test(authHost ?? '') &&
    localHost.test(firestoreHost ?? ''),
  'Usa exclusivamente emuladores locales y un proyecto demo-*.',
)

const app = initializeApp({ projectId })
const db = getFirestore(app)
const auth = getAuth(app)
const suffix = Date.now().toString(36)
const password = 'ClaveEmulador2026!'
const stamp = Timestamp.now()

function limaToday() {
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'America/Lima',
  }).format(new Date())
  return { dateKey, weekday: new Date(`${dateKey}T12:00:00Z`).getUTCDay() }
}

const today = limaToday()

let next
let base
let output = ''
let teacher
let otherTeacher
let admin
let inactiveAdmin
let monitor
let inactiveMonitor
let reconciledMonitor
let forgedMonitor
let unverifiedMonitor
let unverifiedTeacher
let emptyTeacher
let studentMain
let studentLate
let studentEdge
let studentGeo
let studentEnforce
let studentNoEnroll
let studentRetired
let studentRate
let studentConcurrent
let studentScheduled
let scheduledSessionEnd
let studentCancelled
let studentMoved
let studentHoliday
let studentNoLonger
let studentBlockEnd
let studentFuture

const courseId = 'curso-qr-' + suffix
const otherCourseId = 'curso-qr-ajeno-' + suffix
const holidayCourseId = 'curso-qr-feriado-' + suffix
const ids = {
  active: 'sesion-qr-activa-' + suffix,
  late: 'sesion-qr-tarde-' + suffix,
  closed: 'sesion-qr-cerrada-' + suffix,
  future: 'sesion-qr-futura-' + suffix,
  windowClosed: 'sesion-qr-ventana-' + suffix,
  blockEnd: 'sesion-qr-bloque-' + suffix,
  other: 'sesion-qr-ajena-' + suffix,
  otherDate: 'sesion-qr-otra-fecha-' + suffix,
  geo: 'sesion-qr-geo-' + suffix,
  enforce: 'sesion-qr-enforce-' + suffix,
  concurrent: 'sesion-qr-concurrente-' + suffix,
}
const scheduleIds = {
  scheduled: 'horario-qr-vigente-' + suffix,
  cancelled: 'horario-qr-cancelada-' + suffix,
  moved: 'horario-qr-reprogramada-' + suffix,
  holiday: 'horario-qr-feriado-' + suffix,
  noLonger: 'horario-qr-vencida-' + suffix,
  other: 'horario-qr-ajeno-' + suffix,
}
const scheduledSessionId = scheduleIds.scheduled + '_' + today.dateKey
const otherScheduledSessionId = scheduleIds.other + '_' + today.dateKey
const cancelledSessionId = scheduleIds.cancelled + '_' + today.dateKey
const movedSessionId = scheduleIds.moved + '_' + today.dateKey
const holidaySessionId = scheduleIds.holiday + '_' + today.dateKey
const noLongerSessionId = scheduleIds.noLonger + '_' + today.dateKey

async function seedAccount(role, label, status = 'activo', claimRole = role, verified = true) {
  const uid = label + '-' + suffix
  const email = uid + '@asiste.test'
  await auth.createUser({ uid, email, password, emailVerified: verified })
  await auth.setCustomUserClaims(uid, { role: claimRole })
  await db.collection('users').doc(uid).set({
    uid,
    email,
    fullName: label,
    role,
    status,
    legacyId: null,
    emailVerified: verified,
    createdAt: stamp,
    updatedAt: stamp,
  })
  if (role === 'estudiante') {
    await db.collection('students').doc(uid).set({
      uid,
      code: uid,
      fullName: label,
      email,
      status,
      legacyId: null,
      createdAt: stamp,
      updatedAt: stamp,
    })
  }
  const response = await fetch(
    'http://' +
      authHost +
      '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  )
  assert.equal(response.status, 200)
  return { uid, email, token: (await response.json()).idToken }
}

function seedCourse(id, owner) {
  return db
    .collection('courses')
    .doc(id)
    .set({
      code: id === courseId ? 'AIS63' : 'AIS99',
      name: id === courseId ? 'Gerencia de Proyectos TI' : 'Curso ajeno',
      period: '2026-2',
      cycle: 'IX',
      section: 'A',
      teacherUid: owner,
      status: 'activo',
      createdAt: stamp,
      updatedAt: stamp,
    })
}

function seedSession(id, options) {
  const startsAt = options.startsAt
  const closesAt = options.closesAt ?? new Date(startsAt.getTime() + 2 * 60 * 60_000)
  return db
    .collection('sessions')
    .doc(id)
    .set({
      courseId: options.courseId,
      scheduleId: options.scheduleId ?? 'horario-' + id,
      teacherUid: options.teacherUid,
      dateKey: options.dateKey ?? today.dateKey,
      startsAt,
      closesAt,
      status: options.status ?? 'activa',
      openedBy: options.teacherUid,
      closedAt: null,
      ...(options.automaticallyPrepared !== undefined
        ? { automaticallyPrepared: options.automaticallyPrepared }
        : {}),
      ...(options.location ? { location: options.location } : {}),
      createdAt: stamp,
      updatedAt: stamp,
    })
}

function seedEnrollment(student, owner, status = 'activo', options = {}) {
  const id = (options.courseId ?? courseId) + '_' + student.uid
  return db
    .collection('enrollments')
    .doc(id)
    .set({
      courseId: options.courseId ?? courseId,
      studentId: student.uid,
      teacherUid: owner,
      status,
      enrolledAt: stamp,
      ...(options.activePeriods ? { activePeriods: options.activePeriods } : {}),
      createdAt: stamp,
      updatedAt: stamp,
    })
}

function seedValidatedSchedule(scheduleId, overrides = {}) {
  return db
    .collection('schedules')
    .doc(scheduleId)
    .set({
      courseId: overrides.courseId ?? courseId,
      dayOfWeek: overrides.dayOfWeek ?? today.weekday,
      startTime: '09:00',
      endTime: '11:00',
      classroom: 'A-101',
      validFrom: '2000-01-01',
      validTo: null,
      status: 'activo',
      createdAt: stamp,
      updatedAt: stamp,
      ...overrides,
    })
}

function limaClock(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const value = (type) => parts.find((part) => part.type === type)?.value
  return `${value('hour')}:${value('minute')}`
}

function makeToken(sessionId, now = new Date()) {
  return createQrToken({ secret: EMULATOR_QR_SECRET, sessionId, now }).token
}

function tokenCall(account, sessionId) {
  return fetch(base + '/api/attendance/qr/token', {
    method: 'POST',
    headers: {
      ...(account && { Authorization: 'Bearer ' + account.token }),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sessionId }),
  }).then(async (response) => ({
    status: response.status,
    cacheControl: response.headers.get('cache-control'),
    body: await response.json(),
  }))
}

function scanCall(account, payload) {
  return fetch(base + '/api/attendance/qr/scan', {
    method: 'POST',
    headers: {
      ...(account && { Authorization: 'Bearer ' + account.token }),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  }).then(async (response) => ({
    status: response.status,
    cacheControl: response.headers.get('cache-control'),
    body: await response.json(),
  }))
}

function monitorCall(account) {
  return fetch(base + '/api/attendance/qr/monitor', {
    headers: {
      ...(account && { Authorization: 'Bearer ' + account.token }),
    },
  }).then(async (response) => ({
    status: response.status,
    cacheControl: response.headers.get('cache-control'),
    body: await response.json(),
  }))
}

function apiCall(account, path, options = {}) {
  const { method = 'GET', body } = options
  return fetch(base + path, {
    method,
    headers: {
      ...(account && { Authorization: 'Bearer ' + account.token }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  }).then(async (response) => ({
    status: response.status,
    body: await response.json().catch(() => null),
  }))
}

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(base + '/api/attendance/qr/token', { method: 'POST' })
      if (response.status === 401) return
    } catch {
      // El servidor aún no acepta conexiones.
    }
    await delay(250)
  }
  throw new Error('El servidor de pruebas no respondió. ' + output)
}

before(async () => {
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const { port } = socket.address()
  await new Promise((resolve) => socket.close(resolve))
  base = 'http://127.0.0.1:' + port
  next = spawn(
    process.execPath,
    [
      fileURLToPath(new URL('../../node_modules/next/dist/bin/next', import.meta.url)),
      'start',
      '--hostname',
      '127.0.0.1',
      '--port',
      String(port),
    ],
    {
      env: {
        ...process.env,
        FIREBASE_PROJECT_ID: projectId,
        FIREBASE_SERVICE_ACCOUNT_JSON: '',
        GOOGLE_APPLICATION_CREDENTIALS: '',
        NEXT_TELEMETRY_DISABLED: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )
  next.stdout.on('data', (chunk) => {
    output += chunk
  })
  next.stderr.on('data', (chunk) => {
    output += chunk
  })

  ;[
    teacher,
    otherTeacher,
    admin,
    inactiveAdmin,
    monitor,
    inactiveMonitor,
    reconciledMonitor,
    forgedMonitor,
    unverifiedMonitor,
    unverifiedTeacher,
    emptyTeacher,
    studentMain,
    studentLate,
    studentEdge,
    studentGeo,
    studentEnforce,
    studentNoEnroll,
    studentRetired,
    studentRate,
    studentConcurrent,
    studentScheduled,
    studentCancelled,
    studentMoved,
    studentHoliday,
    studentNoLonger,
    studentBlockEnd,
    studentFuture,
  ] = await Promise.all([
    seedAccount('docente', 'docente-qr'),
    seedAccount('docente', 'docente-qr-ajeno'),
    seedAccount('administrador', 'admin-qr'),
    seedAccount('administrador', 'admin-qr-inactivo', 'inactivo'),
    seedAccount('monitor', 'monitor-qr'),
    seedAccount('monitor', 'monitor-qr-inactivo', 'inactivo'),
    seedAccount('monitor', 'monitor-qr-reconciliado', 'activo', 'estudiante'),
    seedAccount('estudiante', 'estudiante-qr-falso-monitor', 'activo', 'monitor'),
    seedAccount('monitor', 'monitor-qr-sin-verificar', 'activo', 'monitor', false),
    seedAccount('docente', 'docente-qr-sin-verificar', 'activo', 'docente', false),
    seedAccount('docente', 'docente-qr-sin-cursos'),
    seedAccount('estudiante', 'estudiante-qr-principal'),
    seedAccount('estudiante', 'estudiante-qr-tarde'),
    seedAccount('estudiante', 'estudiante-qr-borde'),
    seedAccount('estudiante', 'estudiante-qr-geo'),
    seedAccount('estudiante', 'estudiante-qr-enforce'),
    seedAccount('estudiante', 'estudiante-qr-sin-matricula'),
    seedAccount('estudiante', 'estudiante-qr-retirado'),
    seedAccount('estudiante', 'estudiante-qr-limite'),
    seedAccount('estudiante', 'estudiante-qr-concurrente'),
    seedAccount('estudiante', 'estudiante-qr-programada'),
    seedAccount('estudiante', 'estudiante-qr-cancelada'),
    seedAccount('estudiante', 'estudiante-qr-reprogramada'),
    seedAccount('estudiante', 'estudiante-qr-feriado'),
    seedAccount('estudiante', 'estudiante-qr-vencida'),
    seedAccount('estudiante', 'estudiante-qr-bloque'),
    seedAccount('estudiante', 'estudiante-qr-matricula-futura'),
  ])

  await seedCourse(courseId, teacher.uid)
  await seedCourse(otherCourseId, otherTeacher.uid)
  await seedCourse(holidayCourseId, teacher.uid)

  for (const student of [
    studentMain,
    studentLate,
    studentEdge,
    studentGeo,
    studentEnforce,
    studentRate,
    studentConcurrent,
    studentScheduled,
    studentCancelled,
    studentMoved,
    studentNoLonger,
    studentBlockEnd,
  ]) {
    await seedEnrollment(student, teacher.uid)
  }
  await seedEnrollment(studentRetired, teacher.uid, 'retirado')
  await seedEnrollment(studentHoliday, teacher.uid, 'activo', {
    courseId: holidayCourseId,
  })
  await seedEnrollment(studentFuture, teacher.uid, 'activo', {
    activePeriods: [
      { startedAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60_000), endedAt: null },
    ],
  })

  const now = Date.now()
  const at = (minutes) => new Date(now + minutes * 60_000)
  const location = {
    latitude: -13.525,
    longitude: -71.972,
    radiusMeters: 100,
  }

  await Promise.all([
    seedSession(ids.active, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-2),
    }),
    seedSession(ids.late, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-12),
    }),
    seedSession(ids.closed, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-2),
      status: 'cerrada',
    }),
    seedSession(ids.future, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(10),
    }),
    seedSession(ids.windowClosed, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-30),
    }),
    seedSession(ids.other, {
      courseId: otherCourseId,
      teacherUid: otherTeacher.uid,
      startsAt: at(-2),
    }),
    seedSession(ids.geo, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-2),
      location: { ...location, mode: 'advisory' },
    }),
    seedSession(ids.enforce, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-2),
      location: { ...location, mode: 'enforce' },
    }),
    seedSession(ids.concurrent, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-2),
    }),
    seedSession(ids.blockEnd, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-15),
      closesAt: at(-5),
    }),
  ])

  const scheduledStart = new Date(
    Math.max(
      new Date(`${today.dateKey}T00:00:00-05:00`).getTime(),
      Math.floor((now - 2 * 60_000) / 60_000) * 60_000,
    ),
  )
  const todayEndLimit = new Date(`${today.dateKey}T23:59:00-05:00`)
  const scheduledEnd = new Date(
    Math.min(scheduledStart.getTime() + 60 * 60_000, todayEndLimit.getTime()),
  )
  scheduledSessionEnd = scheduledEnd
  const tomorrowKey = new Date(new Date(`${today.dateKey}T12:00:00Z`).getTime() + 24 * 60 * 60_000)
    .toISOString()
    .slice(0, 10)
  const yesterdayKey = new Date(new Date(`${today.dateKey}T12:00:00Z`).getTime() - 24 * 60 * 60_000)
    .toISOString()
    .slice(0, 10)

  await seedValidatedSchedule(scheduleIds.scheduled, {
    startTime: limaClock(scheduledStart),
    endTime: limaClock(scheduledEnd),
  })
  await seedValidatedSchedule(scheduleIds.other, {
    courseId: otherCourseId,
    startTime: limaClock(scheduledStart),
    endTime: limaClock(scheduledEnd),
  })
  await seedSession(scheduledSessionId, {
    courseId,
    teacherUid: teacher.uid,
    startsAt: scheduledStart,
    closesAt: scheduledEnd,
    scheduleId: scheduleIds.scheduled,
    automaticallyPrepared: true,
  })

  await Promise.all([
    seedValidatedSchedule(scheduleIds.cancelled),
    seedValidatedSchedule(scheduleIds.moved),
    seedValidatedSchedule(scheduleIds.holiday, { courseId: holidayCourseId }),
    seedValidatedSchedule(scheduleIds.noLonger, { validTo: yesterdayKey }),
  ])

  await Promise.all([
    db
      .collection('scheduleExceptions')
      .doc(scheduleExceptionDocId(scheduleIds.cancelled, today.dateKey))
      .set({
        scheduleId: scheduleIds.cancelled,
        dateKey: today.dateKey,
        type: 'cancelada',
        newDateKey: null,
        newStartTime: null,
        newEndTime: null,
        classroom: null,
        reason: 'Clase suspendida por lluvia',
        createdAt: stamp,
        createdBy: teacher.uid,
      }),
    db
      .collection('scheduleExceptions')
      .doc(scheduleExceptionDocId(scheduleIds.moved, today.dateKey))
      .set({
        scheduleId: scheduleIds.moved,
        dateKey: today.dateKey,
        type: 'reprogramada',
        newDateKey: tomorrowKey,
        newStartTime: null,
        newEndTime: null,
        classroom: null,
        reason: 'Clase trasladada',
        createdAt: stamp,
        createdBy: teacher.uid,
      }),
    db
      .collection('academicCalendar')
      .doc(`feriado-qr-${suffix}`)
      .set({
        dateKey: today.dateKey,
        kind: 'feriado',
        courseIds: [holidayCourseId],
        reason: 'Feriado local',
        active: true,
        createdAt: stamp,
        createdBy: teacher.uid,
        updatedAt: stamp,
        updatedBy: teacher.uid,
      }),
  ])

  await Promise.all([
    seedSession(cancelledSessionId, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-2),
      scheduleId: scheduleIds.cancelled,
    }),
    seedSession(movedSessionId, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-2),
      scheduleId: scheduleIds.moved,
    }),
    seedSession(holidaySessionId, {
      courseId: holidayCourseId,
      teacherUid: teacher.uid,
      startsAt: at(-2),
      scheduleId: scheduleIds.holiday,
    }),
    seedSession(noLongerSessionId, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-2),
      scheduleId: scheduleIds.noLonger,
    }),
    seedSession(ids.otherDate, {
      courseId,
      teacherUid: teacher.uid,
      startsAt: at(-2),
      dateKey: yesterdayKey,
    }),
  ])

  await db.collection('settings').doc('attendance').set({
    presentMinutes: 10,
    lateMinutes: 10,
    qrWindowSeconds: 30,
    timezone: 'America/Lima',
    updatedAt: stamp,
  })

  await waitForServer()
})

after(async () => {
  next?.kill()
  await deleteApp(app)
})

test('protege la generación de QR con roles autorizados y sesión propia', async () => {
  assert.equal((await tokenCall(null, ids.active)).status, 401)
  assert.equal((await tokenCall(studentMain, ids.active)).status, 403)
  assert.equal((await tokenCall(inactiveAdmin, ids.active)).status, 403)
  assert.equal((await tokenCall(otherTeacher, ids.active)).status, 404)

  const result = await tokenCall(teacher, ids.active)
  assert.equal(result.status, 200)
  assert.match(result.cacheControl, /no-store/)
  assert.match(
    result.body.token,
    /^AQ1\.[0-9a-z]+\.[A-Za-z0-9][A-Za-z0-9_-]{0,127}\.[A-Za-z0-9_-]{43}$/,
  )
  assert.equal(result.body.windowSeconds, 30)
  const expiresAt = new Date(result.body.expiresAt).getTime()
  const serverTime = new Date(result.body.serverTime).getTime()
  assert.ok(expiresAt > serverTime)
  assert.ok(expiresAt - serverTime <= 30_000)
  assert.equal(result.body.session.id, ids.active)
  assert.equal(result.body.session.locationMode, 'advisory')

  const adminResult = await tokenCall(admin, ids.active)
  assert.equal(adminResult.status, 200)
  assert.match(
    adminResult.body.token,
    /^AQ1\.[0-9a-z]+\.[A-Za-z0-9][A-Za-z0-9_-]{0,127}\.[A-Za-z0-9_-]{43}$/,
  )
  assert.equal(adminResult.body.session.id, ids.active)
})

test('rechaza sesiones cerradas, futuras o con ventana vencida', async () => {
  const closed = await tokenCall(teacher, ids.closed)
  assert.equal(closed.status, 409)
  assert.equal(closed.body.code, 'session-closed')

  const future = await tokenCall(teacher, ids.future)
  assert.equal(future.status, 409)
  assert.equal(future.body.code, 'not-started')

  const windowClosed = await tokenCall(teacher, ids.windowClosed)
  assert.equal(windowClosed.status, 409)
  assert.equal(windowClosed.body.code, 'window-closed')
})

test('permite al administrador emitir QR de sesiones vigentes de cualquier docente', async () => {
  const foreign = await tokenCall(admin, ids.other)
  assert.equal(foreign.status, 200)
  assert.equal(foreign.body.session.id, ids.other)
  assert.equal(foreign.body.session.courseId, otherCourseId)

  const closed = await tokenCall(admin, ids.closed)
  assert.equal(closed.status, 409)
  assert.equal(closed.body.code, 'session-closed')

  const future = await tokenCall(admin, ids.future)
  assert.equal(future.status, 409)
  assert.equal(future.body.code, 'not-started')

  const windowClosed = await tokenCall(admin, ids.windowClosed)
  assert.equal(windowClosed.status, 409)
  assert.equal(windowClosed.body.code, 'window-closed')
})

test('el monitor QR exige personal activo y respeta el ámbito por rol', async () => {
  assert.equal((await monitorCall(null)).status, 401)
  assert.equal((await monitorCall(studentMain)).status, 403)
  assert.equal((await monitorCall(inactiveAdmin)).status, 403)

  const adminMonitor = await monitorCall(admin)
  assert.equal(adminMonitor.status, 200)
  assert.match(adminMonitor.cacheControl, /no-store/)
  assert.equal(adminMonitor.body.timezone, 'America/Lima')
  assert.equal(adminMonitor.body.settings.qrWindowSeconds, 30)
  assert.equal(adminMonitor.body.settings.timezone, 'America/Lima')
  assert.equal(typeof adminMonitor.body.now, 'string')

  if (Date.now() < scheduledSessionEnd.getTime() - 2_000) {
    const scheduled = adminMonitor.body.active.find((item) => item.sessionId === scheduledSessionId)
    assert.ok(scheduled, 'La sesión programada vigente debe estar activa')
    assert.equal(scheduled.courseId, courseId)
    assert.equal(scheduled.courseCode, 'AIS63')
    assert.equal(scheduled.section, 'A')
    assert.equal(scheduled.classroom, 'A-101')
    assert.ok(['presente', 'tardanza'].includes(scheduled.tramo))
    assert.equal(typeof scheduled.presentUntil, 'string')
    assert.equal('token' in scheduled, false)

    const otherScheduled = adminMonitor.body.active.find(
      (item) => item.sessionId === otherScheduledSessionId,
    )
    assert.ok(otherScheduled, 'El administrador ve todas las sesiones activas')
    assert.equal(otherScheduled.courseId, otherCourseId)

    const teacherMonitor = await monitorCall(teacher)
    assert.equal(teacherMonitor.status, 200)
    assert.ok(teacherMonitor.body.active.length >= 1)
    assert.ok(teacherMonitor.body.active.every((item) => item.teacherUid === teacher.uid))
    assert.ok(
      !teacherMonitor.body.active.some((item) => item.sessionId === otherScheduledSessionId),
    )

    const adminTokenForScheduled = await tokenCall(admin, otherScheduledSessionId)
    assert.equal(adminTokenForScheduled.status, 200)
  }
})

test('valida el rol monitor desde el claim reconciliado y rechaza cuentas inactivas o estudiantes', async () => {
  assert.equal((await monitorCall(inactiveMonitor)).status, 403)
  assert.equal((await tokenCall(inactiveMonitor, ids.active)).status, 403)
  assert.equal((await monitorCall(forgedMonitor)).status, 403)
  assert.equal((await tokenCall(forgedMonitor, ids.active)).status, 403)
  assert.equal((await monitorCall(studentMain)).status, 403)
  assert.equal((await tokenCall(studentMain, ids.active)).status, 403)

  const reconciled = await monitorCall(reconciledMonitor)
  assert.equal(reconciled.status, 200)
  assert.equal((await tokenCall(reconciledMonitor, ids.active)).status, 200)
  const stored = await auth.getUser(reconciledMonitor.uid)
  assert.equal(stored.customClaims?.role, 'monitor')

  const forged = await auth.getUser(forgedMonitor.uid)
  assert.equal(forged.customClaims?.role, 'estudiante')
})

test('el rol monitor consulta el monitor global y emite QR solo para sesiones activas vigentes', async () => {
  const globalMonitor = await monitorCall(monitor)
  assert.equal(globalMonitor.status, 200)
  assert.match(globalMonitor.cacheControl, /no-store/)
  assert.equal(globalMonitor.body.timezone, 'America/Lima')
  assert.equal(globalMonitor.body.settings.timezone, 'America/Lima')
  assert.ok(
    globalMonitor.body.active.every((item) => item.status === 'activa'),
    'El monitor solo lista ocurrencias activas',
  )
  assert.equal(globalMonitor.body.dateKey, today.dateKey)
  assert.deepEqual(globalMonitor.body.closed, [])
  assert.deepEqual(globalMonitor.body.upcoming, [])
  assert.equal(globalMonitor.body.nextOccurrence, null)

  if (Date.now() < scheduledSessionEnd.getTime() - 2_000) {
    const activeIds = globalMonitor.body.active.map((item) => item.sessionId)
    assert.ok(activeIds.includes(scheduledSessionId))
    assert.ok(activeIds.includes(otherScheduledSessionId))

    const scheduled = await tokenCall(monitor, scheduledSessionId)
    assert.equal(scheduled.status, 200)
    assert.equal(scheduled.body.session.id, scheduledSessionId)
  }

  const own = await tokenCall(monitor, ids.active)
  assert.equal(own.status, 200)
  assert.match(own.cacheControl, /no-store/)
  assert.match(own.body.token, /^AQ1\./)
  assert.equal(own.body.session.id, ids.active)

  const foreign = await tokenCall(monitor, ids.other)
  assert.equal(foreign.status, 200)
  assert.equal(foreign.body.session.id, ids.other)

  const closed = await tokenCall(monitor, ids.closed)
  assert.equal(closed.status, 409)
  assert.equal(closed.body.code, 'session-closed')

  const future = await tokenCall(monitor, ids.future)
  assert.equal(future.status, 409)
  assert.equal(future.body.code, 'not-started')

  const windowClosed = await tokenCall(monitor, ids.windowClosed)
  assert.equal(windowClosed.status, 409)
  assert.equal(windowClosed.body.code, 'window-closed')

  const otherDate = await tokenCall(monitor, ids.otherDate)
  assert.equal(otherDate.status, 409)
  assert.equal(otherDate.body.code, 'session-closed')
})

test('permite al monitor activo sin correo verificado y mantiene la verificación para otros roles', async () => {
  const monitorView = await monitorCall(unverifiedMonitor)
  assert.equal(monitorView.status, 200)

  const monitorToken = await tokenCall(unverifiedMonitor, ids.active)
  assert.equal(monitorToken.status, 200)
  assert.equal(monitorToken.body.session.id, ids.active)

  const teacherView = await monitorCall(unverifiedTeacher)
  assert.equal(teacherView.status, 403)
  assert.equal(teacherView.body.code, 'email-not-verified')

  const teacherToken = await tokenCall(unverifiedTeacher, ids.active)
  assert.equal(teacherToken.status, 403)
  assert.equal(teacherToken.body.code, 'email-not-verified')
})

test('mantiene bloqueado al rol monitor en cuentas, cursos, matrículas, avisos, ajustes y reportes', async () => {
  for (const resource of [
    'users',
    'students',
    'teachers',
    'courses',
    'enrollments',
    'notifications',
    'schedules',
    'settings',
  ]) {
    const result = await apiCall(monitor, `/api/admin/panel?resource=${resource}`)
    assert.equal(result.status, 403, `El monitor no debe leer ${resource}`)
  }

  const adminMutation = await apiCall(monitor, '/api/admin/panel', {
    method: 'POST',
    body: { operation: 'settings', presentMinutes: 12, lateMinutes: 10, qrWindowSeconds: 30 },
  })
  assert.equal(adminMutation.status, 403)

  const occurrences = await apiCall(monitor, `/api/academic/occurrences?dateKey=${today.dateKey}`)
  assert.equal(occurrences.status, 403)

  const scheduling = await apiCall(monitor, '/api/academic/scheduling', {
    method: 'POST',
    body: { operation: 'create-schedule-version' },
  })
  assert.equal(scheduling.status, 403)

  const report = await apiCall(
    monitor,
    `/api/academic/reports?fromDate=${today.dateKey}&toDate=${today.dateKey}`,
  )
  assert.equal(report.status, 403)

  const reportExport = await apiCall(
    monitor,
    `/api/academic/reports/export?format=pdf&fromDate=${today.dateKey}&toDate=${today.dateKey}`,
  )
  assert.equal(reportExport.status, 403)

  assert.equal((await apiCall(monitor, '/api/teacher/panel')).status, 403)
  assert.equal((await apiCall(monitor, '/api/student/panel')).status, 403)
  assert.equal(
    (
      await apiCall(monitor, '/api/attendance/qr/scan', {
        method: 'POST',
        body: { token: 'invalido' },
      })
    ).status,
    403,
  )

  const session = await apiCall(monitor, '/api/session')
  assert.equal(session.status, 200)
  assert.equal(session.body.role, 'monitor')
})

test('el monitor muestra un estado vacío limpio sin sesiones activas', async () => {
  const empty = await monitorCall(emptyTeacher)
  assert.equal(empty.status, 200)
  assert.deepEqual(empty.body.active, [])
  assert.equal(empty.body.nextOccurrence, null)
  assert.equal(empty.body.dateKey, today.dateKey)
  assert.equal(typeof empty.body.now, 'string')
})

test('registra asistencia presente con la hora del servidor', async () => {
  const before = Date.now()
  const result = await scanCall(studentMain, { token: makeToken(ids.active) })
  assert.equal(result.status, 200)
  assert.equal(result.body.ok, true)
  assert.equal(result.body.alreadyRegistered, false)
  assert.equal(result.body.status, 'presente')
  assert.equal(result.body.locationStatus, 'no_configurado')

  const attendance = await db
    .collection('attendance')
    .doc(ids.active + '_' + studentMain.uid)
    .get()
  assert.equal(attendance.exists, true)
  const data = attendance.data()
  assert.equal(data.studentId, studentMain.uid)
  assert.equal(data.teacherUid, teacher.uid)
  assert.equal(data.origin, 'qr')
  assert.equal(data.status, 'presente')
  assert.equal(typeof data.tokenSlot, 'number')
  assert.equal(data.qrVersion, 'AQ1')
  assert.equal(data.location, undefined)
  const markedAt = data.markedAt.toDate().getTime()
  assert.ok(markedAt >= before - 1000 && markedAt <= Date.now() + 1000)
})

test('es idempotente ante un segundo escaneo', async () => {
  const first = await scanCall(studentMain, { token: makeToken(ids.active) })
  assert.equal(first.status, 200)
  assert.equal(first.body.alreadyRegistered, true)
  assert.equal(first.body.attendanceId, ids.active + '_' + studentMain.uid)

  const attendance = await db
    .collection('attendance')
    .doc(ids.active + '_' + studentMain.uid)
    .get()
  assert.equal(attendance.data().status, 'presente')
})

test('rechaza tokens vencidos, manipulados o mal formados', async () => {
  const expired = await scanCall(studentLate, {
    token: makeToken(ids.active, new Date(Date.now() - 60_000)),
  })
  assert.equal(expired.status, 410)
  assert.equal(expired.body.code, 'token-expired')

  const valid = makeToken(ids.active)
  // Se altera un carácter central del MAC: el último carácter base64url puede
  // contener bits de relleno y decodificarse al mismo valor.
  const macStart = valid.lastIndexOf('.') + 1
  const tamperIndex = macStart + 10
  const tampered =
    valid.slice(0, tamperIndex) +
    (valid[tamperIndex] === 'A' ? 'B' : 'A') +
    valid.slice(tamperIndex + 1)
  const altered = await scanCall(studentEdge, { token: tampered })
  assert.equal(altered.status, 400)
  assert.equal(altered.body.code, 'invalid-token')

  const malformed = await scanCall(studentEdge, { token: 'no-es-un-qr' })
  assert.equal(malformed.status, 400)
  assert.equal(malformed.body.code, 'invalid-token')
})

test('clasifica tardanza y rechaza fuera de ventana', async () => {
  const late = await scanCall(studentLate, { token: makeToken(ids.late) })
  assert.equal(late.status, 200)
  assert.equal(late.body.status, 'tardanza')

  const windowClosed = await scanCall(studentEdge, { token: makeToken(ids.windowClosed) })
  assert.equal(windowClosed.status, 409)
  assert.equal(windowClosed.body.code, 'window-closed')

  const future = await scanCall(studentEdge, { token: makeToken(ids.future) })
  assert.equal(future.status, 409)
  assert.equal(future.body.code, 'not-started')

  const closed = await scanCall(studentEdge, { token: makeToken(ids.closed) })
  assert.equal(closed.status, 409)
  assert.equal(closed.body.code, 'session-closed')
})

test('exige matrícula activa', async () => {
  const withoutEnrollment = await scanCall(studentNoEnroll, { token: makeToken(ids.active) })
  assert.equal(withoutEnrollment.status, 403)
  assert.equal(withoutEnrollment.body.code, 'not-enrolled')

  const retired = await scanCall(studentRetired, { token: makeToken(ids.active) })
  assert.equal(retired.status, 403)
  assert.equal(retired.body.code, 'not-enrolled')

  const otherCourse = await scanCall(studentEdge, { token: makeToken(ids.other) })
  assert.equal(otherCourse.status, 403)
  assert.equal(otherCourse.body.code, 'not-enrolled')
})

test('el GPS advisory no bloquea el registro', async () => {
  const far = await scanCall(studentGeo, {
    token: makeToken(ids.geo),
    location: { latitude: 0, longitude: 0, accuracy: 20 },
  })
  assert.equal(far.status, 200)
  assert.equal(far.body.status, 'presente')
  assert.equal(far.body.locationStatus, 'fuera')

  const invalid = await scanCall(studentGeo, {
    token: makeToken(ids.geo),
    location: { latitude: 200, longitude: 0 },
  })
  assert.equal(invalid.status, 400)
  assert.equal(invalid.body.code, 'invalid-argument')

  const attendance = await db
    .collection('attendance')
    .doc(ids.geo + '_' + studentGeo.uid)
    .get()
  assert.equal(attendance.data().locationStatus, 'fuera')
  assert.equal(attendance.data().location, undefined)
})

test('el modo enforce exige estar dentro de la geocerca', async () => {
  const far = await scanCall(studentEnforce, {
    token: makeToken(ids.enforce),
    location: { latitude: 0, longitude: 0 },
  })
  assert.equal(far.status, 403)
  assert.equal(far.body.code, 'location-required')

  const near = await scanCall(studentEnforce, {
    token: makeToken(ids.enforce),
    location: { latitude: -13.5251, longitude: -71.9721, accuracy: 12 },
  })
  assert.equal(near.status, 200)
  assert.equal(near.body.locationStatus, 'dentro')
})

test('limita los intentos repetidos por estudiante', async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const result = await scanCall(studentRate, { token: 'invalido' })
    assert.equal(result.status, 400)
  }
  const blocked = await scanCall(studentRate, { token: 'invalido' })
  assert.equal(blocked.status, 429)
  assert.equal(blocked.body.code, 'rate-limited')
})

test('impide que docentes o administradores registren asistencia de estudiante', async () => {
  const teacherScan = await scanCall(teacher, { token: makeToken(ids.active) })
  assert.equal(teacherScan.status, 403)
  const adminScan = await scanCall(admin, { token: makeToken(ids.active) })
  assert.equal(adminScan.status, 403)
})

test('evita duplicados bajo concurrencia', async () => {
  const token = makeToken(ids.concurrent)
  const [first, second] = await Promise.all([
    scanCall(studentConcurrent, { token }),
    scanCall(studentConcurrent, { token }),
  ])
  assert.equal(first.status, 200)
  assert.equal(second.status, 200)
  assert.equal(
    [first.body.alreadyRegistered, second.body.alreadyRegistered].filter(Boolean).length,
    1,
  )

  const snapshot = await db.collection('attendance').where('sessionId', '==', ids.concurrent).get()
  assert.equal(snapshot.size, 1)
})

test('acepta una sesión automática que sigue vigente en el horario', async (t) => {
  if (Date.now() >= scheduledSessionEnd.getTime() - 2_000) {
    t.skip('La ventana de la clase de prueba termina al cerrar el día en Lima.')
    return
  }
  const result = await scanCall(studentScheduled, { token: makeToken(scheduledSessionId) })
  assert.equal(result.status, 200)
  assert.equal(result.body.alreadyRegistered, false)
  assert.ok(['presente', 'tardanza'].includes(result.body.status))

  const attendance = await db
    .collection('attendance')
    .doc(scheduledSessionId + '_' + studentScheduled.uid)
    .get()
  assert.equal(attendance.exists, true)
  assert.equal(attendance.data().origin, 'qr')
})

test('bloquea escaneos de clases canceladas o que ya no aplican', async () => {
  const cancelled = await scanCall(studentCancelled, { token: makeToken(cancelledSessionId) })
  assert.equal(cancelled.status, 409)
  assert.equal(cancelled.body.code, 'session-cancelled')
  assert.match(cancelled.body.message, /Clase suspendida por lluvia/)

  const moved = await scanCall(studentMoved, { token: makeToken(movedSessionId) })
  assert.equal(moved.status, 409)
  assert.equal(moved.body.code, 'session-cancelled')

  const holiday = await scanCall(studentHoliday, { token: makeToken(holidaySessionId) })
  assert.equal(holiday.status, 409)
  assert.equal(holiday.body.code, 'session-cancelled')
  assert.match(holiday.body.message, /Feriado local/)

  const noLonger = await scanCall(studentNoLonger, { token: makeToken(noLongerSessionId) })
  assert.equal(noLonger.status, 409)
  assert.equal(noLonger.body.code, 'session-cancelled')

  for (const [sessionId, student] of [
    [cancelledSessionId, studentCancelled],
    [movedSessionId, studentMoved],
    [holidaySessionId, studentHoliday],
    [noLongerSessionId, studentNoLonger],
  ]) {
    const attendance = await db
      .collection('attendance')
      .doc(sessionId + '_' + student.uid)
      .get()
    assert.equal(attendance.exists, false)
  }
})

test('bloquea escaneos después del fin del bloque aunque la ventana de tardanza siga abierta', async () => {
  const result = await scanCall(studentBlockEnd, { token: makeToken(ids.blockEnd) })
  assert.equal(result.status, 409)
  assert.equal(result.body.code, 'window-closed')

  const attendance = await db
    .collection('attendance')
    .doc(ids.blockEnd + '_' + studentBlockEnd.uid)
    .get()
  assert.equal(attendance.exists, false)
})

test('rechaza una matrícula activa pero aún no vigente al escanear', async () => {
  const result = await scanCall(studentFuture, { token: makeToken(ids.active) })
  assert.equal(result.status, 403)
  assert.equal(result.body.code, 'not-enrolled')

  const attendance = await db
    .collection('attendance')
    .doc(ids.active + '_' + studentFuture.uid)
    .get()
  assert.equal(attendance.exists, false)
})
