import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import {
  closeSession,
  createCourse,
  enrollStudent,
  markAttendance,
  openSession,
  regenerateEnrollmentCode,
  assignUserRole,
} from '../../src/backend/modules/academic/services/admin-commands.ts'
import { HttpError } from '../../src/backend/lib/firebase/server-auth.ts'

/**
 * Pruebas de las operaciones privilegiadas contra el emulador.
 * Se ejecutan con `--conditions=react-server` porque los módulos de servidor
 * importan `server-only`, que falla fuera del entorno de React Server.
 */

const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID
if (!process.env.FIRESTORE_EMULATOR_HOST || !projectId?.startsWith('demo-')) {
  throw new Error('Estas pruebas solo se ejecutan dentro del emulador con un proyecto demo-*.')
}

const IDS = {
  admin: 'admin-1',
  teacher: 'docente-1',
  teacherOther: 'docente-2',
  student: 'estudiante-1',
  studentOther: 'estudiante-2',
  course: 'curso-01',
  courseOther: 'curso-02',
  schedule: 'horario-01',
  scheduleOther: 'horario-02',
}

const actor = (role, uid) => ({
  uid,
  role,
  email: `${uid}@asiste.test`,
  emailVerified: true,
  token: {},
})

const admin = actor('administrador', IDS.admin)
const teacher = actor('docente', IDS.teacher)
const teacherOther = actor('docente', IDS.teacherOther)
const student = actor('estudiante', IDS.student)

const stamp = new Date('2026-04-06T12:00:00Z')
const seedApp = initializeApp({ projectId }, `it-${Date.now()}`)
const db = getFirestore(seedApp)

await db.collection('users').doc(IDS.admin).set({
  uid: IDS.admin,
  fullName: 'Admin',
  email: 'admin@asiste.test',
  role: 'administrador',
  status: 'activo',
  emailVerified: true,
  legacyId: null,
  createdAt: stamp,
  updatedAt: stamp,
})
await db.collection('users').doc(IDS.student).set({
  uid: IDS.student,
  fullName: 'Estudiante',
  email: 'estudiante@asiste.test',
  role: 'estudiante',
  status: 'activo',
  emailVerified: true,
  legacyId: null,
  createdAt: stamp,
  updatedAt: stamp,
})
await db.collection('students').doc(IDS.student).set({
  uid: IDS.student,
  code: '20260001',
  fullName: 'Estudiante',
  email: 'estudiante@asiste.test',
  program: 'Sistemas',
  status: 'activo',
  legacyId: null,
  createdAt: stamp,
  updatedAt: stamp,
})
await db.collection('teachers').doc(IDS.teacher).set({
  uid: IDS.teacher,
  code: 'DOC001',
  fullName: 'Docente',
  email: 'docente@asiste.test',
  department: 'Sistemas',
  status: 'activo',
  legacyId: null,
  createdAt: stamp,
  updatedAt: stamp,
})
await db.collection('courses').doc(IDS.course).set({
  code: 'AIS63',
  name: 'Gerencia de Proyectos TI',
  period: '2026-1',
  cycle: 'IX',
  section: 'A',
  teacherUid: IDS.teacher,
  status: 'activo',
  createdAt: stamp,
  updatedAt: stamp,
})
await db.collection('courses').doc(IDS.courseOther).set({
  code: 'AIS99',
  name: 'Curso ajeno',
  period: '2026-1',
  cycle: 'IX',
  section: 'B',
  teacherUid: IDS.teacherOther,
  status: 'activo',
  createdAt: stamp,
  updatedAt: stamp,
})
await db.collection('schedules').doc(IDS.schedule).set({
  courseId: IDS.course,
  dayOfWeek: 1,
  startTime: '08:00',
  endTime: '10:00',
  classroom: 'A-201',
  validFrom: '2026-03-30',
  validTo: null,
  status: 'activo',
  createdAt: stamp,
  updatedAt: stamp,
})
await db.collection('schedules').doc(IDS.scheduleOther).set({
  courseId: IDS.courseOther,
  dayOfWeek: 2,
  startTime: '08:00',
  endTime: '10:00',
  classroom: 'B-101',
  validFrom: '2026-03-30',
  validTo: null,
  status: 'activo',
  createdAt: stamp,
  updatedAt: stamp,
})

const startsAt = new Date('2026-04-06T08:00:00-05:00')
const closesAt = new Date('2026-04-06T10:00:00-05:00')

test('un estudiante no puede abrir sesiones', async () => {
  await assert.rejects(
    () =>
      openSession(student, { scheduleId: IDS.schedule, dateKey: '2026-04-06', startsAt, closesAt }),
    (error) => error instanceof HttpError && error.status === 403,
  )
})

test('un docente no puede abrir la sesión de un curso ajeno', async () => {
  await assert.rejects(
    () =>
      openSession(teacher, {
        scheduleId: IDS.scheduleOther,
        dateKey: '2026-04-06',
        startsAt,
        closesAt,
      }),
    (error) => error instanceof HttpError && error.status === 403,
  )
})

let sessionId = null

test('el docente titular abre la sesión una sola vez', async () => {
  const first = await openSession(teacher, {
    scheduleId: IDS.schedule,
    dateKey: '2026-04-06',
    startsAt,
    closesAt,
  })
  assert.equal(first.created, true)
  assert.equal(first.status, 'activa')
  sessionId = first.id

  const second = await openSession(teacher, {
    scheduleId: IDS.schedule,
    dateKey: '2026-04-06',
    startsAt,
    closesAt,
  })
  assert.equal(second.created, false)
  assert.equal(second.id, first.id)
})

test('la matrícula es idempotente', async () => {
  const first = await enrollStudent(admin, {
    courseId: IDS.course,
    studentId: IDS.student,
  })
  assert.equal(first.created, true)

  const second = await enrollStudent(admin, {
    courseId: IDS.course,
    studentId: IDS.student,
  })
  assert.equal(second.created, false)
  assert.equal(second.reactivated, false)
})

test('un docente no puede matricular estudiantes', async () => {
  await assert.rejects(
    () => enrollStudent(teacher, { courseId: IDS.course, studentId: IDS.studentOther }),
    (error) => error instanceof HttpError && error.status === 403,
  )
})

test('el registro de asistencia no se duplica', async () => {
  const first = await markAttendance(teacher, {
    sessionId,
    studentId: IDS.student,
    status: 'presente',
    origin: 'manual',
  })
  assert.equal(first.created, true)

  const second = await markAttendance(teacher, {
    sessionId,
    studentId: IDS.student,
    status: 'ausente',
    origin: 'manual',
  })
  assert.equal(second.created, false)
})

test('no se registra asistencia de un estudiante no matriculado', async () => {
  await assert.rejects(
    () =>
      markAttendance(admin, {
        sessionId,
        studentId: IDS.studentOther,
        status: 'presente',
        origin: 'manual',
      }),
    (error) => error instanceof HttpError && error.status === 409,
  )
})

test('un estudiante no puede registrar asistencia', async () => {
  await assert.rejects(
    () =>
      markAttendance(student, {
        sessionId,
        studentId: IDS.student,
        status: 'presente',
        origin: 'qr',
      }),
    (error) => error instanceof HttpError && error.status === 403,
  )
})

test('cerrar la sesión es idempotente y bloquea la asistencia', async () => {
  const first = await closeSession(teacher, sessionId)
  assert.equal(first.changed, true)

  const second = await closeSession(teacher, sessionId)
  assert.equal(second.changed, false)

  await assert.rejects(
    () =>
      markAttendance(admin, {
        sessionId,
        studentId: IDS.student,
        status: 'presente',
        origin: 'manual',
      }),
    (error) => error instanceof HttpError && error.status === 409,
  )
})

test('un docente no puede asignar roles', async () => {
  await assert.rejects(
    () => assignUserRole(teacher, { uid: IDS.student, role: 'administrador', status: 'activo' }),
    (error) => error instanceof HttpError && error.status === 403,
  )
})

test('crea cursos con código de matrícula único y normalizado', async () => {
  const auto = await createCourse(admin, {
    courseId: 'curso-codigo-auto',
    code: 'AIS70',
    name: 'Curso con código automático',
    period: '2026-2',
    teacherUid: IDS.teacher,
  })
  assert.match(auto.enrollmentCode, /^[A-Z0-9]{8}$/)
  const stored = await db.collection('courses').doc('curso-codigo-auto').get()
  assert.equal(stored.get('enrollmentCode'), auto.enrollmentCode)
  const reservation = await db.collection('enrollmentCodes').doc(auto.enrollmentCode).get()
  assert.equal(reservation.get('courseId'), 'curso-codigo-auto')

  const retry = await createCourse(admin, {
    courseId: 'curso-codigo-auto',
    code: 'AIS70',
    name: 'Curso con código automático',
    period: '2026-2',
    teacherUid: IDS.teacher,
  })
  assert.equal(retry.enrollmentCode, auto.enrollmentCode)

  const explicit = await createCourse(admin, {
    courseId: 'curso-codigo-manual',
    code: 'AIS71',
    name: 'Curso con código manual',
    period: '2026-2',
    teacherUid: IDS.teacher,
    enrollmentCode: ' abc-234 ',
  })
  assert.equal(explicit.enrollmentCode, 'ABC234')

  await assert.rejects(
    () =>
      createCourse(admin, {
        courseId: 'curso-codigo-duplicado',
        code: 'AIS72',
        name: 'Curso con código repetido',
        period: '2026-2',
        teacherUid: IDS.teacher,
        enrollmentCode: 'ABC234',
      }),
    (error) => error instanceof HttpError && error.status === 409,
  )

  await assert.rejects(
    () =>
      createCourse(admin, {
        courseId: 'curso-codigo-invalido',
        code: 'AIS73',
        name: 'Curso con código inválido',
        period: '2026-2',
        teacherUid: IDS.teacher,
        enrollmentCode: 'abc',
      }),
    (error) => error instanceof HttpError && error.status === 400,
  )
})

test('regenerar el código de matrícula reemplaza la reserva anterior', async () => {
  const result = await regenerateEnrollmentCode(admin, { courseId: 'curso-codigo-manual' })
  assert.match(result.enrollmentCode, /^[A-Z0-9]{8}$/)
  assert.notEqual(result.enrollmentCode, 'ABC234')

  const stored = await db.collection('courses').doc('curso-codigo-manual').get()
  assert.equal(stored.get('enrollmentCode'), result.enrollmentCode)
  assert.equal((await db.collection('enrollmentCodes').doc('ABC234').get()).exists, false)
  const reservation = await db.collection('enrollmentCodes').doc(result.enrollmentCode).get()
  assert.equal(reservation.get('courseId'), 'curso-codigo-manual')

  await assert.rejects(
    () => regenerateEnrollmentCode(admin, { courseId: 'curso-inexistente' }),
    (error) => error instanceof HttpError && error.status === 404,
  )
  await assert.rejects(
    () => regenerateEnrollmentCode(teacher, { courseId: 'curso-codigo-manual' }),
    (error) => error instanceof HttpError && error.status === 403,
  )
})

after(async () => {
  await seedApp.delete()
})
