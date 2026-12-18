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

function shiftDate(dateKey, days) {
  const date = new Date(`${dateKey}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function limaMoment(dateKey, time, dayOffset = 0) {
  const base = new Date(`${dateKey}T${time}:00-05:00`)
  base.setUTCDate(base.getUTCDate() + dayOffset)
  return base
}

const today = limaToday()
const yesterday = shiftDate(today.dateKey, -1)
const twoDaysAgo = shiftDate(today.dateKey, -2)
const threeDaysAgo = shiftDate(today.dateKey, -3)
const fourDaysAgo = shiftDate(today.dateKey, -4)

let next
let base
let output = ''
let studentA
let studentB
let studentJoin
let studentNoProfile
let studentReactiv
let studentRate
let teacher
let otherTeacher
let suspendedStudent
let admin
let activeSessionId
let ownNotificationId
let otherNotificationId

async function seedAccount(role, label, { status = 'activo', photoURL = null } = {}) {
  const uid = label + '-' + suffix
  const email = uid + '@asiste.test'
  await auth.createUser({
    uid,
    email,
    password,
    emailVerified: true,
    ...(photoURL ? { photoURL } : {}),
  })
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
  const response = await fetch(base + '/api/student/panel' + (query ? '?' + query : ''), {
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

const stamp = Timestamp.now()
const courseA = 'curso-a-' + suffix
const courseB = 'curso-b-' + suffix
const courseC = 'curso-c-' + suffix
const courseJoin = 'curso-join-' + suffix
const courseInactive = 'curso-inactivo-' + suffix
const courseRetired = 'curso-retirado-' + suffix
const joinCode = 'JOIN26'
const inactiveJoinCode = 'CLOSED'
const retiredJoinCode = 'REACT6'
const scheduleA = 'horario-a-' + suffix
const scheduleB = 'horario-b-' + suffix
const scheduleC = 'horario-c-' + suffix
const sessionToday = 'sesion-hoy-' + suffix
const sessionYesterday = 'sesion-ayer-' + suffix
const sessionTwoDays = 'sesion-dos-' + suffix
const sessionThreeDays = 'sesion-tres-' + suffix
const sessionFourDays = 'sesion-cuatro-' + suffix

async function seedCourse(
  courseId,
  code,
  name,
  teacherUid,
  status = 'activo',
  enrollmentCode = '',
) {
  await db
    .collection('courses')
    .doc(courseId)
    .set({
      code,
      name,
      period: '2026-2',
      cycle: 'IX',
      section: 'A',
      teacherUid,
      ...(enrollmentCode ? { enrollmentCode } : {}),
      status,
      createdAt: stamp,
      updatedAt: stamp,
    })
}

async function seedSchedule(scheduleId, courseId, dayOfWeek, startTime, endTime, classroom) {
  await db.collection('schedules').doc(scheduleId).set({
    courseId,
    dayOfWeek,
    startTime,
    endTime,
    classroom,
    validFrom: '2026-01-01',
    validTo: null,
    status: 'activo',
    createdAt: stamp,
    updatedAt: stamp,
  })
}

async function seedSession(
  sessionId,
  courseId,
  scheduleId,
  teacherUid,
  dateKey,
  startsAt,
  closesAt,
  status,
) {
  await db
    .collection('sessions')
    .doc(sessionId)
    .set({
      courseId,
      scheduleId,
      teacherUid,
      dateKey,
      startsAt,
      closesAt,
      status,
      openedBy: teacherUid,
      closedAt: status === 'cerrada' ? stamp : null,
      createdAt: stamp,
      updatedAt: stamp,
    })
}

async function seedAttendance(
  sessionId,
  courseId,
  studentId,
  teacherUid,
  status,
  origin,
  markedAt,
) {
  await db
    .collection('attendance')
    .doc(sessionId + '_' + studentId)
    .set({
      sessionId,
      courseId,
      studentId,
      teacherUid,
      status,
      origin,
      markedAt,
      validatedBy: teacherUid,
      createdAt: stamp,
    })
}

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

    ;[
      studentA,
      studentB,
      studentJoin,
      studentNoProfile,
      studentReactiv,
      studentRate,
      teacher,
      otherTeacher,
      suspendedStudent,
      admin,
    ] = await Promise.all([
      seedAccount('estudiante', 'estudiante-a', {
        photoURL: 'https://example.com/estudiante-a.png',
      }),
      seedAccount('estudiante', 'estudiante-b'),
      seedAccount('estudiante', 'estudiante-join'),
      seedAccount('estudiante', 'estudiante-sin-perfil'),
      seedAccount('estudiante', 'estudiante-reactivar'),
      seedAccount('estudiante', 'estudiante-rate'),
      seedAccount('docente', 'docente-titular'),
      seedAccount('docente', 'docente-secundario'),
      seedAccount('estudiante', 'estudiante-suspendido', { status: 'suspendido' }),
      seedAccount('administrador', 'admin'),
    ])

    for (const [account, code, program] of [
      [studentA, '2026-0001', 'Ingeniería de Sistemas'],
      [studentB, '2026-0002', 'Ingeniería de Sistemas'],
      [studentJoin, '2026-0003', 'Ingeniería de Sistemas'],
      [studentReactiv, '2026-0004', 'Ingeniería de Sistemas'],
      [studentRate, '2026-0005', 'Ingeniería de Sistemas'],
    ]) {
      await db
        .collection('students')
        .doc(account.uid)
        .set({
          uid: account.uid,
          code,
          fullName: code === '2026-0001' ? 'Estudiante A' : 'Estudiante B',
          email: account.email,
          program,
          status: 'activo',
          legacyId: null,
          createdAt: stamp,
          updatedAt: stamp,
        })
    }

    await db
      .collection('teachers')
      .doc(teacher.uid)
      .set({
        uid: teacher.uid,
        code: 'DOC-01-' + suffix,
        fullName: 'Docente Titular',
        email: teacher.email,
        department: 'Sistemas',
        status: 'activo',
        legacyId: null,
        createdAt: stamp,
        updatedAt: stamp,
      })
    await db
      .collection('teachers')
      .doc(otherTeacher.uid)
      .set({
        uid: otherTeacher.uid,
        code: 'DOC-02-' + suffix,
        fullName: 'Docente Secundario',
        email: otherTeacher.email,
        department: 'Ingeniería',
        status: 'activo',
        legacyId: null,
        createdAt: stamp,
        updatedAt: stamp,
      })

    await seedCourse(courseA, 'AIS63', 'Gerencia de Proyectos TI', teacher.uid)
    await seedCourse(courseB, 'AIS64', 'Arquitectura de Software', otherTeacher.uid)
    await seedCourse(courseC, 'AIS50', 'Curso retirado', teacher.uid, 'cerrado')
    await seedCourse(courseJoin, 'AIS80', 'Curso para unirse', teacher.uid, 'activo', joinCode)
    await seedCourse(
      courseInactive,
      'AIS81',
      'Curso cerrado con código',
      teacher.uid,
      'cerrado',
      inactiveJoinCode,
    )
    await seedCourse(
      courseRetired,
      'AIS82',
      'Curso reactivable',
      teacher.uid,
      'activo',
      retiredJoinCode,
    )
    await seedSchedule(scheduleA, courseA, today.weekday, '08:00', '10:00', 'A-201')
    await seedSchedule(scheduleB, courseB, 3, '11:00', '13:00', 'B-101')
    await seedSchedule(scheduleC, courseC, 4, '15:00', '17:00', 'C-301')

    for (const [courseId, teacherUid] of [
      [courseA, teacher.uid],
      [courseB, otherTeacher.uid],
    ]) {
      for (const account of [studentA, studentB]) {
        await db
          .collection('enrollments')
          .doc(courseId + '_' + account.uid)
          .set({
            courseId,
            studentId: account.uid,
            teacherUid,
            status: 'activo',
            enrolledAt: stamp,
            createdAt: stamp,
            updatedAt: stamp,
          })
      }
    }
    await db
      .collection('enrollments')
      .doc(courseC + '_' + studentA.uid)
      .set({
        courseId: courseC,
        studentId: studentA.uid,
        teacherUid: teacher.uid,
        status: 'retirado',
        enrolledAt: stamp,
        createdAt: stamp,
        updatedAt: stamp,
      })
    const retiredAt = stamp.toMillis() - 60_000
    const retiredStart = stamp.toMillis() - 120_000
    await db
      .collection('enrollments')
      .doc(courseRetired + '_' + studentReactiv.uid)
      .set({
        courseId: courseRetired,
        studentId: studentReactiv.uid,
        teacherUid: teacher.uid,
        status: 'retirado',
        enrolledAt: Timestamp.fromMillis(retiredStart),
        activePeriods: [
          {
            startedAt: Timestamp.fromMillis(retiredStart),
            endedAt: Timestamp.fromMillis(retiredAt),
          },
        ],
        createdAt: Timestamp.fromMillis(retiredStart),
        updatedAt: Timestamp.fromMillis(retiredAt),
      })

    activeSessionId = sessionToday
    await seedSession(
      sessionToday,
      courseA,
      scheduleA,
      teacher.uid,
      today.dateKey,
      new Date(Date.now() - 5 * 60_000),
      new Date(Date.now() + 55 * 60_000),
      'activa',
    )
    await seedSession(
      sessionYesterday,
      courseA,
      scheduleA,
      teacher.uid,
      yesterday,
      limaMoment(yesterday, '08:00'),
      limaMoment(yesterday, '10:00'),
      'cerrada',
    )
    await seedSession(
      sessionTwoDays,
      courseA,
      scheduleA,
      teacher.uid,
      twoDaysAgo,
      limaMoment(twoDaysAgo, '08:00'),
      limaMoment(twoDaysAgo, '10:00'),
      'cerrada',
    )
    await seedSession(
      sessionThreeDays,
      courseB,
      scheduleB,
      otherTeacher.uid,
      threeDaysAgo,
      limaMoment(threeDaysAgo, '11:00'),
      limaMoment(threeDaysAgo, '13:00'),
      'cerrada',
    )
    await seedSession(
      sessionFourDays,
      courseC,
      scheduleC,
      teacher.uid,
      fourDaysAgo,
      limaMoment(fourDaysAgo, '15:00'),
      limaMoment(fourDaysAgo, '17:00'),
      'cerrada',
    )

    await seedAttendance(
      sessionToday,
      courseA,
      studentA.uid,
      teacher.uid,
      'presente',
      'qr',
      new Date(Date.now() - 4 * 60_000),
    )
    await seedAttendance(
      sessionYesterday,
      courseA,
      studentA.uid,
      teacher.uid,
      'tardanza',
      'qr',
      limaMoment(yesterday, '08:15'),
    )
    await seedAttendance(
      sessionTwoDays,
      courseA,
      studentA.uid,
      teacher.uid,
      'ausente',
      'automatico',
      limaMoment(twoDaysAgo, '10:00'),
    )
    await seedAttendance(
      sessionThreeDays,
      courseB,
      studentA.uid,
      otherTeacher.uid,
      'justificado',
      'manual',
      limaMoment(threeDaysAgo, '11:05'),
    )
    await seedAttendance(
      sessionFourDays,
      courseC,
      studentA.uid,
      teacher.uid,
      'presente',
      'qr',
      limaMoment(fourDaysAgo, '15:03'),
    )
    await seedAttendance(
      sessionToday,
      courseA,
      studentB.uid,
      teacher.uid,
      'presente',
      'qr',
      new Date(Date.now() - 3 * 60_000),
    )

    ownNotificationId = 'aviso-propio-' + suffix
    otherNotificationId = 'aviso-ajeno-' + suffix
    for (const [id, userUid, title, type, read] of [
      [ownNotificationId, studentA.uid, 'Aviso de curso', 'curso', false],
      ['aviso-leido-' + suffix, studentA.uid, 'Comunicado académico', 'sistema', true],
      ['aviso-sesion-' + suffix, studentA.uid, 'Sesión iniciada', 'asistencia', false],
      [otherNotificationId, studentB.uid, 'Aviso privado B', 'curso', false],
    ]) {
      await db
        .collection('notifications')
        .doc(id)
        .set({
          userUid,
          title,
          body: 'Contenido de ' + title,
          type,
          read,
          createdAt: stamp,
        })
    }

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

test('protege el panel con token, rol estudiante y cuenta activa', async () => {
  assert.equal((await call(null)).status, 401)
  assert.equal((await call({ token: 'invalid' })).status, 401)
  for (const account of [admin, teacher, suspendedStudent]) {
    assert.equal((await call(account)).status, 403)
  }
  assert.equal((await call(studentA)).status, 200)
})

test('entrega solo el perfil, cursos y asistencia del estudiante autenticado', async () => {
  const { status, body } = await call(studentA)
  assert.equal(status, 200)
  assert.equal(body.profile.uid, studentA.uid)
  assert.equal(body.profile.code, '2026-0001')
  assert.equal(body.profile.photoUrl, 'https://example.com/estudiante-a.png')
  assert.equal(body.profile.hasAcademicProfile, true)
  assert.equal(body.stats.courses, 2)
  assert.equal(body.courses.length, 3)
  assert.deepEqual(
    body.courses.map((course) => course.id).sort(),
    [courseA, courseB, courseC].sort(),
  )
  assert.equal(body.courses.find((course) => course.id === courseA).teacherName, 'Docente Titular')
  assert.equal(
    body.courses.find((course) => course.id === courseB).teacherName,
    'Docente Secundario',
  )
  assert.equal(body.courses.find((course) => course.id === courseC).enrollmentStatus, 'retirado')
  assert.equal(body.attendance.length, 5)
  assert.ok(body.attendance.every((record) => record.courseId !== undefined))
  assert.equal(body.notifications.length, 3)
  assert.ok(!body.notifications.some((notice) => notice.id === otherNotificationId))

  const withForeignQuery = await call(studentA, 'studentId=' + encodeURIComponent(studentB.uid))
  assert.equal(withForeignQuery.status, 200)
  assert.equal(withForeignQuery.body.profile.uid, studentA.uid)
  assert.equal(withForeignQuery.body.attendance.length, 5)
})

test('calcula porcentaje, asistidas, tardanzas y ausencias', async () => {
  const { body } = await call(studentA)
  assert.equal(body.stats.totalRecords, 5)
  assert.equal(body.stats.present, 2)
  assert.equal(body.stats.late, 1)
  assert.equal(body.stats.absent, 1)
  assert.equal(body.stats.justified, 1)
  assert.equal(body.stats.attended, 3)
  assert.equal(body.stats.attendanceRate, 60)
  assert.equal(body.stats.unreadNotifications, 2)
  assert.equal(body.settings.presentMinutes, 10)
})

test('muestra la sesión activa con el escáner habilitado', async () => {
  const { body } = await call(studentA)
  assert.equal(body.activeSessions.length, 1)
  const session = body.activeSessions[0]
  assert.equal(session.id, activeSessionId)
  assert.equal(session.courseId, courseA)
  assert.equal(session.courseCode, 'AIS63')
  assert.equal(session.classroom, 'A-201')
  assert.equal(session.availability, 'presente')
  assert.equal(session.canScan, true)
  assert.ok(session.secondsRemaining > 0)
  assert.ok(new Date(session.registrationClosesAt) > new Date())
})

test('marca solo notificaciones propias y rechaza las ajenas', async () => {
  const own = await call(studentA, '', {
    action: 'mark-notification-read',
    notificationId: ownNotificationId,
  })
  assert.equal(own.status, 200)
  assert.match(own.body.message, /leída/i)

  const repeated = await call(studentA, '', {
    action: 'mark-notification-read',
    notificationId: ownNotificationId,
  })
  assert.equal(repeated.status, 200)
  assert.match(repeated.body.message, /ya estaba/i)

  const foreign = await call(studentA, '', {
    action: 'mark-notification-read',
    notificationId: otherNotificationId,
  })
  assert.equal(foreign.status, 404)

  const snapshot = await call(studentA)
  assert.equal(snapshot.body.stats.unreadNotifications, 1)
  const updated = snapshot.body.notifications.find((notice) => notice.id === ownNotificationId)
  assert.equal(updated.read, true)
})

test('marca todas las notificaciones propias de forma idempotente', async () => {
  const first = await call(studentA, '', { action: 'mark-all-notifications-read' })
  assert.equal(first.status, 200)
  assert.equal(first.body.updated, 1)

  const repeated = await call(studentA, '', { action: 'mark-all-notifications-read' })
  assert.equal(repeated.status, 200)
  assert.equal(repeated.body.updated, 0)

  const snapshot = await call(studentA)
  assert.equal(snapshot.body.stats.unreadNotifications, 0)
  assert.ok(snapshot.body.notifications.every((notice) => notice.read))
})

test('rechaza acciones e identificadores inválidos', async () => {
  assert.equal((await call(studentA, '', { action: 'delete-attendance' })).status, 400)
  assert.equal((await call(studentA, '', {})).status, 400)
  assert.equal(
    (
      await call(studentA, '', {
        action: 'mark-notification-read',
        notificationId: 'x'.repeat(200),
      })
    ).status,
    400,
  )
  assert.equal(
    (await call(studentA, '', { action: 'mark-notification-read', notificationId: 'no-existe' }))
      .status,
    404,
  )
})

test('el segundo estudiante solo ve su propia información', async () => {
  const { status, body } = await call(studentB)
  assert.equal(status, 200)
  assert.equal(body.profile.uid, studentB.uid)
  assert.equal(body.profile.code, '2026-0002')
  assert.equal(body.stats.courses, 2)
  assert.equal(body.attendance.length, 1)
  assert.equal(body.attendance[0].courseId, courseA)
  assert.equal(body.notifications.length, 1)
  assert.equal(body.notifications[0].id, otherNotificationId)
  assert.equal(body.notifications[0].read, false)
  assert.ok(!body.notifications.some((notice) => notice.id === ownNotificationId))
})

test('el administrador y el docente no acceden al panel del estudiante', async () => {
  assert.equal((await call(admin)).status, 403)
  assert.equal((await call(teacher)).status, 403)
})

async function signInEmulator(email) {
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
  return (await response.json()).idToken
}

test('reconcilia el custom claim de una cuenta registrada sin claim', async () => {
  const uid = 'autoregistro-' + suffix
  const email = uid + '@asiste.test'
  await auth.createUser({ uid, email, password, emailVerified: true })
  await db.collection('users').doc(uid).set({
    uid,
    email,
    fullName: 'Estudiante Autoregistrado',
    role: 'estudiante',
    status: 'activo',
    legacyId: null,
    emailVerified: true,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  })
  assert.equal((await auth.getUser(uid)).customClaims?.role, undefined)

  const account = { uid, token: await signInEmulator(email) }
  const panel = await call(account)
  assert.equal(panel.status, 200)
  assert.equal(panel.body.profile.uid, uid)
  assert.equal(panel.body.profile.hasAcademicProfile, false)
  assert.equal((await auth.getUser(uid)).customClaims?.role, 'estudiante')
})

test('el perfil administrativo prevalece sobre un claim obsoleto', async () => {
  const uid = 'claim-obsoleto-' + suffix
  const email = uid + '@asiste.test'
  await auth.createUser({ uid, email, password, emailVerified: true })
  await auth.setCustomUserClaims(uid, { role: 'docente' })
  await db.collection('users').doc(uid).set({
    uid,
    email,
    fullName: 'Cuenta Reclasificada',
    role: 'estudiante',
    status: 'activo',
    legacyId: null,
    emailVerified: true,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  })

  const panel = await call({ uid, token: await signInEmulator(email) })
  assert.equal(panel.status, 200)
  assert.equal(panel.body.profile.uid, uid)
  assert.equal((await auth.getUser(uid)).customClaims?.role, 'estudiante')
})

test('crea el perfil académico automáticamente al registrarse', async () => {
  const uid = 'registro-perfil-' + suffix
  const email = uid + '@asiste.test'
  await auth.createUser({ uid, email, password, emailVerified: false })
  await db.collection('users').doc(uid).set({
    uid,
    email,
    fullName: 'Estudiante Nuevo',
    role: 'estudiante',
    status: 'activo',
    emailVerified: false,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  })
  const token = await signInEmulator(email)
  const sendProfile = (body) =>
    fetch(base + '/api/student/profile', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

  const first = await sendProfile({ code: ' 241184 ', program: 'Ingeniería   de Sistemas' })
  assert.equal(first.status, 201)
  assert.match(first.headers.get('cache-control'), /no-store/)
  assert.deepEqual(await first.json(), { ok: true, id: uid, created: true })

  const saved = await db.collection('students').doc(uid).get()
  assert.equal(saved.exists, true)
  assert.equal(saved.get('uid'), uid)
  assert.equal(saved.get('code'), '241184')
  assert.equal(saved.get('program'), 'Ingeniería de Sistemas')
  assert.equal(saved.get('fullName'), 'Estudiante Nuevo')
  assert.equal(saved.get('email'), email)
  assert.equal(saved.get('status'), 'activo')

  const repeated = await sendProfile({ code: '241184', program: 'Ingeniería de Sistemas' })
  assert.equal(repeated.status, 200)
  assert.deepEqual(await repeated.json(), { ok: true, id: uid, created: false })

  const changed = await sendProfile({ code: 'OTRO', program: 'Ingeniería de Sistemas' })
  assert.equal(changed.status, 409)
  assert.equal(
    (await changed.json()).message,
    'El perfil académico ya existe; un administrador debe actualizarlo.',
  )

  assert.equal((await sendProfile({ code: '', program: 'Sistemas' })).status, 400)

  const anonymous = await fetch(base + '/api/student/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: '1', program: 'Sistemas' }),
  })
  assert.equal(anonymous.status, 401)

  const foreignRole = await fetch(base + '/api/student/profile', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + admin.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ code: '1', program: 'Sistemas' }),
  })
  assert.equal(foreignRole.status, 403)
})

async function callEnroll(account, data) {
  const response = await fetch(base + '/api/student/enroll', {
    method: 'POST',
    headers: {
      ...(account && { Authorization: 'Bearer ' + account.token }),
      ...(data !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: data !== undefined ? JSON.stringify(data) : undefined,
  })
  assert.match(response.headers.get('cache-control'), /no-store/)
  return { status: response.status, body: await response.json().catch(() => ({})) }
}

test('protege la auto-matrícula con token y rol estudiante', async () => {
  assert.equal((await callEnroll(null, { code: joinCode })).status, 401)
  assert.equal((await callEnroll({ token: 'invalid' }, { code: joinCode })).status, 401)
  for (const account of [admin, teacher, suspendedStudent]) {
    assert.equal((await callEnroll(account, { code: joinCode })).status, 403)
  }
})

test('rechaza códigos con formato inválido o inexistentes', async () => {
  assert.equal((await callEnroll(studentJoin, {})).status, 400)
  assert.equal((await callEnroll(studentJoin, { code: 'abc' })).status, 400)
  assert.equal((await callEnroll(studentJoin, { code: 'ABC_123' })).status, 400)
  const unknown = await callEnroll(studentJoin, { code: 'NOPE99' })
  assert.equal(unknown.status, 404)
  assert.match(unknown.body.message, /no existe/i)
})

test('rechaza cursos inactivos y estudiantes sin perfil académico', async () => {
  const inactive = await callEnroll(studentJoin, { code: inactiveJoinCode })
  assert.equal(inactive.status, 409)
  assert.match(inactive.body.message, /no está activo/i)

  const noProfile = await callEnroll(studentNoProfile, { code: joinCode })
  assert.equal(noProfile.status, 409)
  assert.match(noProfile.body.message, /perfil académico/i)
})

test('matricula al estudiante autenticado con el código y es idempotente', async () => {
  const first = await callEnroll(studentJoin, { code: ' join-26 ' })
  assert.equal(first.status, 201)
  assert.equal(first.body.ok, true)
  assert.equal(first.body.created, true)
  assert.equal(first.body.reactivated, false)
  assert.equal(first.body.courseId, courseJoin)
  assert.equal(first.body.courseCode, 'AIS80')
  assert.equal(first.body.id, courseJoin + '_' + studentJoin.uid)
  assert.match(first.body.message, /Te matriculaste en AIS80/)

  const enrollment = await db
    .collection('enrollments')
    .doc(courseJoin + '_' + studentJoin.uid)
    .get()
  assert.equal(enrollment.exists, true)
  assert.equal(enrollment.get('courseId'), courseJoin)
  assert.equal(enrollment.get('studentId'), studentJoin.uid)
  assert.equal(enrollment.get('teacherUid'), teacher.uid)
  assert.equal(enrollment.get('status'), 'activo')
  assert.equal(enrollment.get('activePeriods').length, 1)

  const panel = await call(studentJoin)
  assert.equal(panel.status, 200)
  assert.equal(panel.body.stats.courses, 1)
  const joined = panel.body.courses.find((course) => course.id === courseJoin)
  assert.equal(joined.code, 'AIS80')
  assert.equal(joined.enrollmentStatus, 'activo')

  const repeated = await callEnroll(studentJoin, { code: joinCode })
  assert.equal(repeated.status, 200)
  assert.equal(repeated.body.created, false)
  assert.equal(repeated.body.reactivated, false)
  assert.match(repeated.body.message, /Ya estabas matriculado/)
  const count = await db.collection('enrollments').where('courseId', '==', courseJoin).get()
  assert.equal(count.size, 1)
})

test('reactiva una matrícula retirada al usar el código del curso', async () => {
  const result = await callEnroll(studentReactiv, { code: ' react-6 ' })
  assert.equal(result.status, 200)
  assert.equal(result.body.created, false)
  assert.equal(result.body.reactivated, true)
  assert.equal(result.body.courseId, courseRetired)
  assert.match(result.body.message, /Reactivamos tu matrícula/)

  const enrollment = await db
    .collection('enrollments')
    .doc(courseRetired + '_' + studentReactiv.uid)
    .get()
  assert.equal(enrollment.get('status'), 'activo')
  assert.equal(enrollment.get('teacherUid'), teacher.uid)
  assert.equal(enrollment.get('activePeriods').length, 2)
  assert.equal(enrollment.get('activePeriods')[1].endedAt, null)
})

test('limita los intentos de matrícula por estudiante contra fuerza bruta', async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await callEnroll(studentRate, { code: 'BAD00' + attempt })
    assert.equal(response.status, 404)
  }
  const limited = await callEnroll(studentRate, { code: 'BAD010' })
  assert.equal(limited.status, 429)
  assert.match(limited.body.message, /Demasiados intentos/)
})
