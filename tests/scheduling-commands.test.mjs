import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { HttpError } from '../src/lib/firebase/server-auth.ts'
import {
  createAcademicCalendarEntry,
  createScheduleException,
  createScheduleVersion,
} from '../src/modules/academic/services/schedule-commands.ts'
import { COLLECTIONS } from '../src/shared/models/collections.ts'
import { scheduleExceptionDocId, scheduleVersionDocId } from '../src/shared/models/ids.ts'

const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID
if (!process.env.FIRESTORE_EMULATOR_HOST || !projectId?.startsWith('demo-')) {
  throw new Error('Estas pruebas solo se ejecutan dentro del emulador con un proyecto demo-*.')
}

const IDS = {
  admin: 'schedule-admin',
  teacher: 'schedule-teacher',
  teacherOther: 'schedule-teacher-other',
  student: 'schedule-student',
  course: 'schedule-course',
  courseOther: 'schedule-course-other',
  schedule: 'schedule-legacy',
  scheduleOther: 'schedule-foreign',
}
const stamp = new Date('2026-12-01T12:00:00Z')
const app = initializeApp({ projectId }, `scheduling-${Date.now()}`)
const db = getFirestore(app)

function actor(role, uid) {
  return {
    uid,
    role,
    email: `${uid}@asiste.test`,
    emailVerified: true,
    token: {},
  }
}

const admin = actor('administrador', IDS.admin)
const teacher = actor('docente', IDS.teacher)
const teacherOther = actor('docente', IDS.teacherOther)
const student = actor('estudiante', IDS.student)

async function seedCourse(courseId, teacherUid) {
  await db.collection(COLLECTIONS.courses).doc(courseId).set({
    code: courseId,
    name: 'Curso de prueba',
    period: '2026-2',
    cycle: 'IX',
    section: 'A',
    teacherUid,
    status: 'activo',
    createdAt: stamp,
    updatedAt: stamp,
  })
}

async function seedSchedule(scheduleId, courseId, overrides = {}) {
  await db
    .collection(COLLECTIONS.schedules)
    .doc(scheduleId)
    .set({
      courseId,
      dayOfWeek: 1,
      startTime: '08:00',
      endTime: '10:00',
      classroom: 'A-201',
      validFrom: '2026-03-01',
      validTo: null,
      status: 'activo',
      createdAt: stamp,
      updatedAt: stamp,
      ...overrides,
    })
}

await seedCourse(IDS.course, IDS.teacher)
await seedCourse(IDS.courseOther, IDS.teacherOther)
await seedSchedule(IDS.schedule, IDS.course)
await seedSchedule(IDS.scheduleOther, IDS.courseOther)

const newVersion = {
  scheduleId: IDS.schedule,
  version: 2,
  dayOfWeek: 1,
  startTime: '09:00',
  endTime: '11:00',
  classroom: 'B-101',
  validFrom: '2027-01-04',
  status: 'activo',
  reason: 'Actualización del horario del curso',
}

test('estudiantes y docentes ajenos no pueden versionar el horario', async () => {
  await assert.rejects(
    () => createScheduleVersion(student, newVersion),
    (error) => {
      return error instanceof HttpError && error.status === 403
    },
  )
  await assert.rejects(
    () =>
      createScheduleVersion(teacher, {
        ...newVersion,
        scheduleId: IDS.scheduleOther,
      }),
    (error) => error instanceof HttpError && error.status === 403,
  )
})

test('el docente titular versiona un horario legado y conserva auditoría y compatibilidad', async () => {
  const result = await createScheduleVersion(teacher, newVersion)
  assert.deepEqual(result, {
    id: scheduleVersionDocId(IDS.schedule, 2),
    version: 2,
    created: true,
  })

  const legacyVersion = await db
    .collection(COLLECTIONS.scheduleVersions)
    .doc(scheduleVersionDocId(IDS.schedule, 1))
    .get()
  assert.equal(legacyVersion.get('validTo'), '2027-01-03')
  assert.equal(legacyVersion.get('createdBy'), null)
  assert.equal(legacyVersion.get('updatedBy'), IDS.teacher)
  assert.equal(legacyVersion.get('createdAt').toDate().toISOString(), stamp.toISOString())

  const audit = await db
    .collection(COLLECTIONS.scheduleAudit)
    .doc(scheduleVersionDocId(IDS.schedule, 2))
    .get()
  assert.equal(audit.get('action'), 'version-created')
  assert.equal(audit.get('previousVersion'), 1)
  assert.equal(audit.get('version'), 2)
  assert.equal(audit.get('effectiveFrom'), '2027-01-04')
  assert.equal(audit.get('actorUid'), IDS.teacher)
})

test('repetir una versión idéntica no crea otra versión ni duplica auditoría', async () => {
  const result = await createScheduleVersion(teacher, newVersion)
  assert.deepEqual(result, {
    id: scheduleVersionDocId(IDS.schedule, 2),
    version: 2,
    created: false,
  })
  const versions = await db
    .collection(COLLECTIONS.scheduleVersions)
    .where('scheduleId', '==', IDS.schedule)
    .get()
  assert.equal(versions.size, 2)
})

test('una versión no consecutiva ni un rango de fechas solapado se rechazan', async () => {
  await assert.rejects(
    () =>
      createScheduleVersion(teacher, {
        ...newVersion,
        version: 4,
        validFrom: '2027-02-01',
      }),
    (error) => error instanceof HttpError && error.status === 409,
  )
  await assert.rejects(
    () =>
      createScheduleVersion(teacher, {
        ...newVersion,
        version: 3,
        validFrom: '2027-01-03',
      }),
    (error) => error instanceof HttpError && error.status === 409,
  )
})

test('el docente titular puede registrar una excepción futura idempotente y auditada', async () => {
  const input = {
    scheduleId: IDS.scheduleOther,
    dateKey: '2027-01-04',
    type: 'reprogramada',
    newDateKey: '2027-01-05',
    newStartTime: '09:00',
    newEndTime: '11:00',
    classroom: 'C-101',
    reason: 'Reprogramación por actividad académica',
  }
  const first = await createScheduleException(teacherOther, input)
  assert.deepEqual(first, {
    id: scheduleExceptionDocId(IDS.scheduleOther, input.dateKey),
    created: true,
  })

  const saved = await db.collection(COLLECTIONS.scheduleExceptions).doc(first.id).get()
  assert.equal(saved.get('newDateKey'), input.newDateKey)
  assert.equal(saved.get('createdBy'), IDS.teacherOther)

  const audit = await db.collection(COLLECTIONS.scheduleAudit).doc(first.id).get()
  assert.equal(audit.get('action'), 'exception-created')
  assert.equal(audit.get('dateKey'), input.dateKey)

  const repeated = await createScheduleException(teacherOther, input)
  assert.equal(repeated.created, false)
})

test('una cancelación no admite datos residuales de reprogramación', async () => {
  await assert.rejects(
    () =>
      createScheduleException(teacherOther, {
        scheduleId: IDS.scheduleOther,
        dateKey: '2027-01-18',
        type: 'cancelada',
        classroom: '',
        reason: 'Cancelación sin datos adicionales',
      }),
    (error) => error instanceof HttpError && error.status === 400,
  )
})

test('no se puede reprogramar dos sesiones al mismo destino', async () => {
  await assert.rejects(
    () =>
      createScheduleException(teacherOther, {
        scheduleId: IDS.scheduleOther,
        dateKey: '2027-01-11',
        type: 'reprogramada',
        newDateKey: '2027-01-05',
        reason: 'Conflicto intencional de prueba',
      }),
    (error) => error instanceof HttpError && error.status === 409,
  )
})

test('solo administración puede añadir días al calendario y la operación es idempotente', async () => {
  const input = {
    requestId: 'calendar-entry-01',
    dateKey: '2027-02-01',
    kind: 'no-laborable',
    courseIds: [IDS.course],
    reason: 'Jornada institucional',
  }

  await assert.rejects(
    () => createAcademicCalendarEntry(teacher, input),
    (error) => error instanceof HttpError && error.status === 403,
  )
  await assert.rejects(
    () => createAcademicCalendarEntry(student, input),
    (error) => error instanceof HttpError && error.status === 403,
  )

  const first = await createAcademicCalendarEntry(admin, input)
  assert.deepEqual(first, { id: input.requestId, created: true })
  const saved = await db.collection(COLLECTIONS.academicCalendar).doc(first.id).get()
  assert.equal(saved.get('active'), true)
  assert.deepEqual(saved.get('courseIds'), [IDS.course])

  const audit = await db.collection(COLLECTIONS.scheduleAudit).doc(first.id).get()
  assert.equal(audit.get('action'), 'calendar-entry-created')

  const repeated = await createAcademicCalendarEntry(admin, input)
  assert.deepEqual(repeated, { id: input.requestId, created: false })

  await assert.rejects(
    () =>
      createAcademicCalendarEntry(admin, {
        ...input,
        requestId: 'calendar-entry-duplicate',
      }),
    (error) => error instanceof HttpError && error.status === 409,
  )
})

test('una entrada de calendario persistida inválida bloquea nuevas mutaciones', async () => {
  const dateKey = '2027-03-01'
  await db
    .collection(COLLECTIONS.academicCalendar)
    .doc('calendar-corrupt-entry')
    .set({
      dateKey,
      kind: 'feriado',
      courseIds: [IDS.course],
      active: true,
    })

  await assert.rejects(
    () =>
      createAcademicCalendarEntry(admin, {
        requestId: 'calendar-entry-after-corrupt',
        dateKey,
        kind: 'feriado',
        courseIds: [IDS.course],
        reason: 'Prueba de cierre seguro',
      }),
    (error) => error instanceof HttpError && error.status === 409,
  )
})

test('no se puede modificar un horario con una sesión futura ya materializada', async () => {
  await db
    .collection(COLLECTIONS.sessions)
    .doc(`${IDS.scheduleOther}_2027-03-01`)
    .set({
      scheduleId: IDS.scheduleOther,
      courseId: IDS.courseOther,
      teacherUid: IDS.teacherOther,
      dateKey: '2027-03-01',
      startsAt: new Date('2027-03-01T13:00:00Z'),
      closesAt: new Date('2027-03-01T15:00:00Z'),
      status: 'programada',
      openedBy: null,
      closedAt: null,
      createdAt: stamp,
      updatedAt: stamp,
    })

  await assert.rejects(
    () =>
      createScheduleVersion(teacherOther, {
        scheduleId: IDS.scheduleOther,
        version: 2,
        dayOfWeek: 1,
        startTime: '10:00',
        endTime: '12:00',
        validFrom: '2027-03-01',
        status: 'activo',
        reason: 'Cambio con sesión materializada',
      }),
    (error) => error instanceof HttpError && error.status === 409,
  )
})

after(async () => {
  await deleteApp(app)
})
