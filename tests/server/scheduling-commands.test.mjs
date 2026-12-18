import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { HttpError } from '../../src/backend/lib/firebase/server-auth.ts'
import {
  createAcademicCalendarEntry,
  createSchedule,
  createScheduleException,
  createScheduleVersion,
  deleteSchedule,
  setScheduleStatus,
  updateSchedule,
} from '../../src/backend/modules/academic/services/schedule-commands.ts'
import { COLLECTIONS } from '../../src/shared/models/collections.ts'
import { scheduleExceptionDocId, scheduleVersionDocId } from '../../src/shared/models/ids.ts'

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
  adminCourse: 'schedule-admin-course',
  inactiveCourse: 'schedule-admin-inactive-course',
  adminSchedule: 'schedule-admin-created',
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
await seedCourse(IDS.adminCourse, IDS.teacher)
await seedCourse(IDS.inactiveCourse, IDS.teacher)
await db
  .collection(COLLECTIONS.courses)
  .doc(IDS.inactiveCourse)
  .set({ status: 'cerrado' }, { merge: true })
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

test('administración crea, valida, actualiza, cambia estado y elimina horarios legados', async () => {
  const input = {
    requestId: IDS.adminSchedule,
    courseId: IDS.adminCourse,
    dayOfWeek: 3,
    startTime: '09:00',
    endTime: '11:00',
    classroom: 'A-101',
    validFrom: '2026-03-01',
    validTo: null,
    status: 'activo',
  }

  for (const unauthorized of [teacher, teacherOther, student]) {
    await assert.rejects(
      () => createSchedule(unauthorized, input),
      (error) => error instanceof HttpError && error.status === 403,
    )
  }
  for (const invalid of [
    { ...input, requestId: IDS.adminSchedule + '-day', dayOfWeek: 7 },
    { ...input, requestId: IDS.adminSchedule + '-time', startTime: '25:00' },
    { ...input, requestId: IDS.adminSchedule + '-range', endTime: '08:00' },
    { ...input, requestId: IDS.adminSchedule + '-date', validFrom: '2026-02-30' },
    { ...input, requestId: IDS.adminSchedule + '-valid-to', validTo: '2026-02-01' },
    { ...input, requestId: IDS.adminSchedule + '-status', status: 'suspendido' },
  ]) {
    await assert.rejects(
      () => createSchedule(admin, invalid),
      (error) => error instanceof HttpError && error.status === 400,
    )
  }
  await assert.rejects(
    () =>
      createSchedule(admin, {
        ...input,
        requestId: IDS.adminSchedule + '-missing',
        courseId: 'curso-inexistente',
      }),
    (error) => error instanceof HttpError && error.status === 404,
  )
  await assert.rejects(
    () =>
      createSchedule(admin, {
        ...input,
        requestId: IDS.adminSchedule + '-inactive',
        courseId: IDS.inactiveCourse,
      }),
    (error) => error instanceof HttpError && error.status === 409,
  )

  const first = await createSchedule(admin, input)
  assert.deepEqual(first, { id: IDS.adminSchedule, created: true })
  const repeated = await createSchedule(admin, input)
  assert.deepEqual(repeated, { id: IDS.adminSchedule, created: false })
  await assert.rejects(
    () => createSchedule(admin, { ...input, classroom: 'B-202' }),
    (error) => error instanceof HttpError && error.status === 409,
  )
  const saved = await db.collection(COLLECTIONS.schedules).doc(IDS.adminSchedule).get()
  assert.equal(saved.get('courseId'), IDS.adminCourse)
  assert.equal(saved.get('dayOfWeek'), 3)
  assert.equal(saved.get('validTo'), null)

  const updated = await updateSchedule(admin, {
    scheduleId: IDS.adminSchedule,
    dayOfWeek: 2,
    startTime: '10:00',
    endTime: '12:00',
    classroom: 'B-202',
    status: 'inactivo',
  })
  assert.deepEqual(updated, { id: IDS.adminSchedule, updated: true })
  const afterUpdate = await db.collection(COLLECTIONS.schedules).doc(IDS.adminSchedule).get()
  assert.equal(afterUpdate.get('dayOfWeek'), 2)
  assert.equal(afterUpdate.get('startTime'), '10:00')
  assert.equal(afterUpdate.get('status'), 'inactivo')
  const repeatedUpdate = await updateSchedule(admin, {
    scheduleId: IDS.adminSchedule,
    dayOfWeek: 2,
    startTime: '10:00',
    endTime: '12:00',
    classroom: 'B-202',
    status: 'inactivo',
  })
  assert.deepEqual(repeatedUpdate, { id: IDS.adminSchedule, updated: false })
  await assert.rejects(
    () => updateSchedule(admin, { scheduleId: IDS.adminSchedule, endTime: '09:00' }),
    (error) => error instanceof HttpError && error.status === 400,
  )

  assert.deepEqual(
    await setScheduleStatus(admin, { scheduleId: IDS.adminSchedule, status: 'activo' }),
    {
      id: IDS.adminSchedule,
      updated: true,
    },
  )
  assert.deepEqual(
    await setScheduleStatus(admin, { scheduleId: IDS.adminSchedule, status: 'activo' }),
    {
      id: IDS.adminSchedule,
      updated: false,
    },
  )
  await assert.rejects(
    () => setScheduleStatus(admin, { scheduleId: IDS.adminSchedule, status: 'otro' }),
    (error) => error instanceof HttpError && error.status === 400,
  )
  await assert.rejects(
    () => setScheduleStatus(teacher, { scheduleId: IDS.adminSchedule, status: 'inactivo' }),
    (error) => error instanceof HttpError && error.status === 403,
  )

  await db
    .collection(COLLECTIONS.sessions)
    .doc(`${IDS.adminSchedule}_2027-04-05`)
    .set({
      scheduleId: IDS.adminSchedule,
      courseId: IDS.adminCourse,
      teacherUid: IDS.teacher,
      dateKey: '2027-04-05',
      startsAt: new Date('2027-04-05T15:00:00Z'),
      closesAt: new Date('2027-04-05T17:00:00Z'),
      status: 'programada',
      openedBy: null,
      closedAt: null,
      createdAt: stamp,
      updatedAt: stamp,
    })
  await assert.rejects(
    () => updateSchedule(admin, { scheduleId: IDS.adminSchedule, classroom: 'C-303' }),
    (error) => error instanceof HttpError && error.status === 409,
  )
  await assert.rejects(
    () => deleteSchedule(admin, { scheduleId: IDS.adminSchedule }),
    (error) => error instanceof HttpError && error.status === 409,
  )
  assert.deepEqual(
    await setScheduleStatus(admin, { scheduleId: IDS.adminSchedule, status: 'inactivo' }),
    {
      id: IDS.adminSchedule,
      updated: true,
    },
  )
  await db.collection(COLLECTIONS.sessions).doc(`${IDS.adminSchedule}_2027-04-05`).delete()

  await assert.rejects(
    () => deleteSchedule(teacher, { scheduleId: IDS.adminSchedule }),
    (error) => error instanceof HttpError && error.status === 403,
  )
  assert.deepEqual(await deleteSchedule(admin, { scheduleId: IDS.adminSchedule }), {
    id: IDS.adminSchedule,
    deleted: true,
  })
  assert.equal(
    (await db.collection(COLLECTIONS.schedules).doc(IDS.adminSchedule).get()).exists,
    false,
  )
  await assert.rejects(
    () => deleteSchedule(admin, { scheduleId: IDS.adminSchedule }),
    (error) => error instanceof HttpError && error.status === 404,
  )
})

after(async () => {
  await deleteApp(app)
})
