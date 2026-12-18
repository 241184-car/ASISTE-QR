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

function limaToday() {
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'America/Lima',
  }).format(new Date())
  return { dateKey, weekday: new Date(`${dateKey}T12:00:00Z`).getUTCDay() }
}

function currentLimaScheduleTimes() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const value = (type) => Number(parts.find((part) => part.type === type)?.value)
  const currentMinute = value('hour') * 60 + value('minute')
  const startMinute = Math.max(0, currentMinute - 2)
  const endMinute = Math.min(23 * 60 + 59, startMinute + 45)
  const format = (minute) =>
    `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
  return { startTime: format(startMinute), endTime: format(endMinute) }
}

function shiftDate(dateKey, days) {
  const date = new Date(`${dateKey}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const today = limaToday()
const yesterday = shiftDate(today.dateKey, -1)
const tomorrow = shiftDate(today.dateKey, 1)
const automaticScheduleId = 'horario-automatico-' + suffix

let next
let base
let output = ''
let teacher
let otherTeacher
let suspendedTeacher
let admin
let student1
let student2
let sessionId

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
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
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

async function call(account, query = '', data) {
  const response = await fetch(base + '/api/teacher/panel' + (query ? '?' + query : ''), {
    method: data ? 'POST' : 'GET',
    headers: {
      ...(account && { Authorization: 'Bearer ' + account.token }),
      ...(data && { 'Content-Type': 'application/json' }),
    },
    body: data ? JSON.stringify(data) : undefined,
  })
  assert.match(response.headers.get('cache-control'), /no-store/)
  return { status: response.status, body: await response.json() }
}

async function reportCall(account, endpoint, query = '', data) {
  const response = await fetch(base + endpoint + (query ? '?' + query : ''), {
    method: data ? 'POST' : 'GET',
    headers: {
      ...(account && { Authorization: 'Bearer ' + account.token }),
      ...(data && { 'Content-Type': 'application/json' }),
    },
    body: data ? JSON.stringify(data) : undefined,
  })
  return { response, status: response.status }
}

const stamp = Timestamp.now()
const courseId = 'curso-docente-' + suffix
const otherCourseId = 'curso-ajeno-' + suffix
const scheduleId = 'horario-docente-' + suffix
const otherScheduleId = 'horario-ajeno-' + suffix
const otherSessionId = otherScheduleId + '_' + yesterday

before(
  async () => {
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
    ;[teacher, otherTeacher, suspendedTeacher, admin, student1, student2] = await Promise.all([
      seedAccount('docente', 'docente'),
      seedAccount('docente', 'docente-ajeno'),
      seedAccount('docente', 'docente-suspendido', 'suspendido'),
      seedAccount('administrador', 'admin'),
      seedAccount('estudiante', 'estudiante-uno'),
      seedAccount('estudiante', 'estudiante-dos'),
    ])

    await db
      .collection('teachers')
      .doc(teacher.uid)
      .set({
        uid: teacher.uid,
        code: 'DOC-' + suffix,
        fullName: 'Docente Titular',
        email: teacher.email,
        department: 'Sistemas',
        status: 'activo',
        legacyId: null,
        createdAt: stamp,
        updatedAt: stamp,
      })
    for (const [account, name, code] of [
      [student1, 'Estudiante Uno', '2026-01'],
      [student2, 'Estudiante Dos', '2026-02'],
    ]) {
      await db.collection('students').doc(account.uid).set({
        uid: account.uid,
        code,
        fullName: name,
        email: account.email,
        program: 'Ingeniería de Sistemas',
        status: 'activo',
        legacyId: null,
        createdAt: stamp,
        updatedAt: stamp,
      })
    }

    await db.collection('courses').doc(courseId).set({
      code: 'AIS63',
      name: 'Gerencia de Proyectos TI',
      period: '2026-2',
      cycle: 'IX',
      section: 'A',
      teacherUid: teacher.uid,
      status: 'activo',
      createdAt: stamp,
      updatedAt: stamp,
    })
    await db.collection('courses').doc(otherCourseId).set({
      code: 'AIS99',
      name: 'Curso ajeno',
      period: '2026-2',
      cycle: 'IX',
      section: 'B',
      teacherUid: otherTeacher.uid,
      status: 'activo',
      createdAt: stamp,
      updatedAt: stamp,
    })
    await db.collection('schedules').doc(scheduleId).set({
      courseId,
      dayOfWeek: today.weekday,
      startTime: '08:00',
      endTime: '10:00',
      classroom: 'A-201',
      validFrom: '2026-01-01',
      validTo: null,
      status: 'activo',
      createdAt: stamp,
      updatedAt: stamp,
    })
    await db.collection('schedules').doc(otherScheduleId).set({
      courseId: otherCourseId,
      dayOfWeek: today.weekday,
      startTime: '08:00',
      endTime: '10:00',
      classroom: 'B-101',
      validFrom: '2026-01-01',
      validTo: null,
      status: 'activo',
      createdAt: stamp,
      updatedAt: stamp,
    })

    for (const account of [student1, student2]) {
      await db
        .collection('enrollments')
        .doc(courseId + '_' + account.uid)
        .set({
          courseId,
          studentId: account.uid,
          teacherUid: teacher.uid,
          status: 'activo',
          enrolledAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        })
      await db
        .collection('enrollments')
        .doc(otherCourseId + '_' + account.uid)
        .set({
          courseId: otherCourseId,
          studentId: account.uid,
          teacherUid: otherTeacher.uid,
          status: 'activo',
          enrolledAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        })
    }

    await db
      .collection('sessions')
      .doc(otherSessionId)
      .set({
        courseId: otherCourseId,
        scheduleId: otherScheduleId,
        teacherUid: otherTeacher.uid,
        dateKey: yesterday,
        startsAt: new Date(`${yesterday}T08:00:00-05:00`),
        closesAt: new Date(`${yesterday}T10:00:00-05:00`),
        status: 'cerrada',
        openedBy: otherTeacher.uid,
        closedAt: Timestamp.now(),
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

    for (let attempt = 0; attempt < 60 && next.exitCode === null; attempt++) {
      const response = await fetch(base + '/panel').catch(() => null)
      if (response?.ok) return
      await delay(250)
    }
    assert.fail('Next.js no arrancó. Ejecuta pnpm build antes de la prueba.\n' + output)
  },
  { timeout: 45_000 },
)

after(async () => {
  next?.kill()
  await deleteApp(app)
})

test('protege el panel con token, rol docente y cuenta activa', async () => {
  assert.equal((await call(null)).status, 401)
  assert.equal((await call({ token: 'invalid' })).status, 401)
  for (const account of [admin, student1, suspendedTeacher]) {
    assert.equal((await call(account)).status, 403)
  }
  const result = await call(teacher)
  assert.equal(result.status, 200)
})

test('entrega solo cursos, estudiantes y horarios del docente', async () => {
  const result = await call(teacher)
  assert.equal(result.status, 200)
  const { body } = result
  assert.equal(body.stats.courses, 1)
  assert.equal(body.stats.students, 2)
  assert.deepEqual(
    body.courses.map((course) => course.id),
    [courseId],
  )
  assert.equal(body.students.length, 2)
  assert.equal(body.schedules.length, 1)
  assert.equal(body.schedules[0].id, scheduleId)
  assert.ok(!body.courses.some((course) => course.id === otherCourseId))
  assert.equal(body.sessions.length, 0)
  assert.equal(body.settings.presentMinutes, 10)
  assert.equal(body.settings.qrWindowSeconds, 30)
  assert.equal(typeof body.now, 'string')
  assert.ok(Array.isArray(body.occurrences))
  assert.equal(body.occurrences.length, 1)
  assert.equal(body.occurrences[0].scheduleId, scheduleId)
  assert.equal(body.occurrences[0].courseId, courseId)
  assert.equal(typeof body.occurrences[0].registrationClosesAt, 'string')
})

test('abre una sesión propia de forma idempotente y valida la fecha', async () => {
  const wrongDay = await call(teacher, '', {
    action: 'open-session',
    scheduleId,
    dateKey: yesterday,
  })
  assert.equal(wrongDay.status, 400)
  const future = await call(teacher, '', {
    action: 'open-session',
    scheduleId,
    dateKey: tomorrow,
  })
  assert.equal(future.status, 400)
  const foreign = await call(teacher, '', {
    action: 'open-session',
    scheduleId: otherScheduleId,
    dateKey: today.dateKey,
  })
  assert.equal(foreign.status, 403)

  const first = await call(teacher, '', {
    action: 'open-session',
    scheduleId,
    dateKey: today.dateKey,
  })
  assert.equal(first.status, 200)
  sessionId = first.body.sessionId
  assert.ok(sessionId)

  const repeated = await call(teacher, '', {
    action: 'open-session',
    scheduleId,
    dateKey: today.dateKey,
  })
  assert.equal(repeated.status, 200)
  assert.match(repeated.body.message, /ya existía/)
})

test('agrega la sesión y calcula presencia, tardanza y pendientes', async () => {
  const opened = await call(teacher)
  assert.equal(opened.body.sessions.length, 1)
  assert.equal(opened.body.sessions[0].id, sessionId)
  assert.equal(opened.body.sessions[0].enrolled, 2)
  assert.equal(opened.body.sessions[0].pending, 2)
  assert.equal(opened.body.stats.todaySessions, 1)
  assert.equal(opened.body.stats.today.expected, 2)
  assert.equal(opened.body.stats.today.recorded, 0)
  assert.equal(opened.body.stats.today.pending, 2)

  for (const [account, status] of [
    [student1, 'presente'],
    [student2, 'tardanza'],
  ]) {
    await db
      .collection('attendance')
      .doc(sessionId + '_' + account.uid)
      .set({
        sessionId,
        courseId,
        studentId: account.uid,
        teacherUid: teacher.uid,
        status,
        origin: 'manual',
        markedAt: Timestamp.now(),
        validatedBy: teacher.uid,
        createdAt: stamp,
      })
  }

  const updated = await call(teacher)
  const session = updated.body.sessions[0]
  assert.equal(session.present, 1)
  assert.equal(session.late, 1)
  assert.equal(session.pending, 0)
  assert.equal(updated.body.stats.today.present, 1)
  assert.equal(updated.body.stats.today.late, 1)
  assert.equal(updated.body.stats.today.rate, 100)
})

test('muestra el detalle de la sesión con nombres y estados', async () => {
  const detail = await call(teacher, 'sessionId=' + encodeURIComponent(sessionId))
  assert.equal(detail.status, 200)
  assert.equal(detail.body.session.id, sessionId)
  assert.equal(detail.body.rows.length, 2)
  assert.deepEqual(detail.body.rows.map((row) => row.status).sort(), ['presente', 'tardanza'])
  assert.ok(detail.body.rows.every((row) => row.fullName && row.code))

  const foreign = await call(teacher, 'sessionId=' + encodeURIComponent(otherSessionId))
  assert.equal(foreign.status, 404)
  const invalid = await call(teacher, 'sessionId=' + 'x'.repeat(200))
  assert.equal(invalid.status, 400)
})

test('cierra la sesión y rechaza sesiones ajenas o acciones inválidas', async () => {
  const foreign = await call(teacher, '', {
    action: 'close-session',
    sessionId: otherSessionId,
  })
  assert.equal(foreign.status, 403)

  const closed = await call(teacher, '', { action: 'close-session', sessionId })
  assert.equal(closed.status, 200)
  assert.match(closed.body.message, /cerrada/i)

  const again = await call(teacher, '', { action: 'close-session', sessionId })
  assert.equal(again.status, 200)
  assert.match(again.body.message, /ya estaba cerrada/)

  const snapshot = await call(teacher)
  assert.equal(snapshot.body.sessions[0].status, 'cerrada')
  assert.equal(snapshot.body.stats.closedSessions, 1)

  const invalid = await call(teacher, '', { action: 'delete-everything' })
  assert.equal(invalid.status, 400)
  assert.equal((await call(teacher, '', {})).status, 400)
})

test('el administrador no accede al panel docente', async () => {
  const result = await call(admin)
  assert.equal(result.status, 403)
})

test('prepara sesiones propias por POST sin aceptar el ámbito enviado por el cliente', async () => {
  const times = currentLimaScheduleTimes()
  await db.collection('schedules').doc(automaticScheduleId).set({
    courseId,
    dayOfWeek: today.weekday,
    startTime: times.startTime,
    endTime: times.endTime,
    classroom: 'A-202',
    validFrom: '2026-01-01',
    validTo: null,
    status: 'activo',
    createdAt: stamp,
    updatedAt: stamp,
  })

  const result = await call(teacher, '', {
    action: 'prepare-sessions',
    teacherUid: otherTeacher.uid,
    courseId: otherCourseId,
    dateKey: yesterday,
  })
  assert.equal(result.status, 200)
  assert.equal(result.body.preparation.dateKey, today.dateKey)
  assert.ok(result.body.preparation.created >= 1)

  const session = await db
    .collection('sessions')
    .doc(automaticScheduleId + '_' + today.dateKey)
    .get()
  assert.equal(session.get('teacherUid'), teacher.uid)
  assert.equal(session.get('automaticallyPrepared'), true)
  assert.equal(session.get('status'), 'activa')

  const snapshot = await call(teacher)
  assert.equal(snapshot.status, 200)
  assert.ok(
    snapshot.body.occurrences.some(
      (item) =>
        item.scheduleId === automaticScheduleId &&
        item.sessionKey === automaticScheduleId + '_' + today.dateKey,
    ),
  )
  assert.ok(snapshot.body.sessions.some((item) => item.scheduleId === automaticScheduleId))
})

test('protege reportes y exportaciones, genera ausencias y audita correcciones', async () => {
  const reportScheduleId = 'horario-reporte-' + suffix
  const reportSessionId = reportScheduleId + '_' + yesterday
  const activeSince = new Date(`${yesterday}T00:00:00Z`)
  for (const account of [student1, student2]) {
    await db
      .collection('enrollments')
      .doc(courseId + '_' + account.uid)
      .update({
        enrolledAt: Timestamp.fromDate(activeSince),
        activePeriods: [{ startedAt: Timestamp.fromDate(activeSince), endedAt: null }],
      })
  }
  await db
    .collection('sessions')
    .doc(reportSessionId)
    .set({
      courseId,
      scheduleId: reportScheduleId,
      teacherUid: teacher.uid,
      dateKey: yesterday,
      startsAt: new Date(`${yesterday}T09:00:00-05:00`),
      closesAt: new Date(`${yesterday}T10:00:00-05:00`),
      status: 'cerrada',
      openedBy: teacher.uid,
      closedAt: new Date(`${yesterday}T10:00:00-05:00`),
      createdAt: stamp,
      updatedAt: stamp,
    })

  const filters = new URLSearchParams({
    fromDate: yesterday,
    toDate: yesterday,
    courseId,
    academicPeriod: '2026-2',
  }).toString()
  assert.equal((await reportCall(null, '/api/academic/reports', filters)).status, 401)
  assert.equal(
    (await reportCall({ token: 'invalid' }, '/api/academic/reports', filters)).status,
    401,
  )
  for (const account of [student1, suspendedTeacher]) {
    assert.equal((await reportCall(account, '/api/academic/reports', filters)).status, 403)
  }
  assert.equal((await reportCall(otherTeacher, '/api/academic/reports', filters)).status, 403)

  const before = await reportCall(teacher, '/api/academic/reports', filters)
  assert.equal(before.status, 200)
  const beforeBody = await before.response.json()
  assert.equal(beforeBody.summary.eligibleOccurrences, 2)
  assert.equal(beforeBody.sessions[0].canGenerateAbsences, true)
  assert.deepEqual(
    beforeBody.sessions[0].roster.map((row) => row.status),
    ['pendiente', 'pendiente'],
  )

  const generated = await reportCall(teacher, '/api/academic/reports', '', {
    action: 'generate-absences',
    sessionId: reportSessionId,
  })
  assert.equal(generated.status, 200)
  assert.equal((await generated.response.json()).created, 2)

  const requestId = 'report-correction-' + suffix
  const corrected = await reportCall(teacher, '/api/academic/reports', '', {
    action: 'correct-attendance',
    sessionId: reportSessionId,
    studentId: student1.uid,
    status: 'tardanza',
    reason: 'Se validó la hora del registro',
    requestId,
  })
  assert.equal(corrected.status, 200)

  const updated = await reportCall(teacher, '/api/academic/reports', filters)
  const updatedBody = await updated.response.json()
  const correctedRow = updatedBody.sessions[0].roster.find((row) => row.studentId === student1.uid)
  assert.equal(correctedRow.status, 'tardanza')
  assert.equal(correctedRow.origin, 'automatico')
  assert.equal(updatedBody.sessions[0].counts.ausente, 1)

  const deniedCorrection = await reportCall(otherTeacher, '/api/academic/reports', '', {
    action: 'correct-attendance',
    sessionId: reportSessionId,
    studentId: student1.uid,
    status: 'presente',
    reason: 'Corrección de otro docente',
    requestId: 'foreign-' + suffix,
  })
  assert.equal(deniedCorrection.status, 403)

  for (const [format, contentType, signature] of [
    ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'PK'],
    ['pdf', 'application/pdf', '%PDF'],
  ]) {
    const exported = await reportCall(
      teacher,
      '/api/academic/reports/export',
      `format=${format}&${filters}`,
    )
    assert.equal(exported.status, 200)
    assert.ok(exported.response.headers.get('content-type')?.includes(contentType))
    assert.match(exported.response.headers.get('cache-control'), /no-store/)
    const bytes = Buffer.from(await exported.response.arrayBuffer())
    assert.equal(bytes.subarray(0, signature.length).toString(), signature)
  }

  const adminReport = await reportCall(admin, '/api/academic/reports', filters)
  assert.equal(adminReport.status, 200)
})
