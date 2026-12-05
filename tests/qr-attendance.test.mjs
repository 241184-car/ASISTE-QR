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
import { EMULATOR_QR_SECRET } from '../src/shared/qr/emulator-secret.ts'
import { createQrToken } from '../src/shared/qr/token.ts'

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
let studentMain
let studentLate
let studentEdge
let studentGeo
let studentEnforce
let studentNoEnroll
let studentRetired
let studentRate
let studentConcurrent

const courseId = 'curso-qr-' + suffix
const otherCourseId = 'curso-qr-ajeno-' + suffix
const ids = {
  active: 'sesion-qr-activa-' + suffix,
  late: 'sesion-qr-tarde-' + suffix,
  closed: 'sesion-qr-cerrada-' + suffix,
  future: 'sesion-qr-futura-' + suffix,
  windowClosed: 'sesion-qr-ventana-' + suffix,
  other: 'sesion-qr-ajena-' + suffix,
  geo: 'sesion-qr-geo-' + suffix,
  enforce: 'sesion-qr-enforce-' + suffix,
  concurrent: 'sesion-qr-concurrente-' + suffix,
}

async function seedAccount(role, label, status = 'activo') {
  const uid = label + '-' + suffix
  const email = uid + '@asiste.test'
  await auth.createUser({ uid, email, password, emailVerified: true })
  await auth.setCustomUserClaims(uid, { role })
  await db.collection('users').doc(uid).set({
    uid,
    email,
    fullName: label,
    role,
    status,
    legacyId: null,
    emailVerified: true,
    createdAt: stamp,
    updatedAt: stamp,
  })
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
  return db.collection('courses').doc(id).set({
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
  return db.collection('sessions').doc(id).set({
    courseId: options.courseId,
    scheduleId: 'horario-' + id,
    teacherUid: options.teacherUid,
    dateKey: today.dateKey,
    startsAt,
    closesAt: new Date(startsAt.getTime() + 2 * 60 * 60_000),
    status: options.status ?? 'activa',
    openedBy: options.teacherUid,
    closedAt: null,
    ...(options.location ? { location: options.location } : {}),
    createdAt: stamp,
    updatedAt: stamp,
  })
}

function seedEnrollment(student, owner, status = 'activo') {
  const id = courseId + '_' + student.uid
  return db.collection('enrollments').doc(id).set({
    courseId,
    studentId: student.uid,
    teacherUid: owner,
    status,
    enrolledAt: stamp,
    createdAt: stamp,
    updatedAt: stamp,
  })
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
      fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url)),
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
    studentMain,
    studentLate,
    studentEdge,
    studentGeo,
    studentEnforce,
    studentNoEnroll,
    studentRetired,
    studentRate,
    studentConcurrent,
  ] = await Promise.all([
    seedAccount('docente', 'docente-qr'),
    seedAccount('docente', 'docente-qr-ajeno'),
    seedAccount('administrador', 'admin-qr'),
    seedAccount('estudiante', 'estudiante-qr-principal'),
    seedAccount('estudiante', 'estudiante-qr-tarde'),
    seedAccount('estudiante', 'estudiante-qr-borde'),
    seedAccount('estudiante', 'estudiante-qr-geo'),
    seedAccount('estudiante', 'estudiante-qr-enforce'),
    seedAccount('estudiante', 'estudiante-qr-sin-matricula'),
    seedAccount('estudiante', 'estudiante-qr-retirado'),
    seedAccount('estudiante', 'estudiante-qr-limite'),
    seedAccount('estudiante', 'estudiante-qr-concurrente'),
  ])

  await seedCourse(courseId, teacher.uid)
  await seedCourse(otherCourseId, otherTeacher.uid)

  for (const student of [
    studentMain,
    studentLate,
    studentEdge,
    studentGeo,
    studentEnforce,
    studentRate,
    studentConcurrent,
  ]) {
    await seedEnrollment(student, teacher.uid)
  }
  await seedEnrollment(studentRetired, teacher.uid, 'retirado')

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

test('protege la generación de QR con rol docente y sesión propia', async () => {
  assert.equal((await tokenCall(null, ids.active)).status, 401)
  assert.equal((await tokenCall(studentMain, ids.active)).status, 403)
  assert.equal((await tokenCall(admin, ids.active)).status, 403)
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
  const tampered = valid.slice(0, -1) + (valid.endsWith('A') ? 'B' : 'A')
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

  const snapshot = await db
    .collection('attendance')
    .where('sessionId', '==', ids.concurrent)
    .get()
  assert.equal(snapshot.size, 1)
})
