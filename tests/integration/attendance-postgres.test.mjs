import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { getPrisma } from '../../src/backend/lib/db.ts'
import { readAdminPage } from '../../src/backend/modules/admin/services/admin-panel.ts'
import { applyEnrollmentSql } from '../../src/backend/modules/academic/services/catalog-sql.ts'
import { runAttendanceTick } from '../../src/backend/modules/attendance/services/attendance-tick.ts'
import { attendanceDocId, enrollmentDocId, sessionDocId } from '../../src/shared/models/ids.ts'

const databaseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL
const skip = databaseUrl
  ? false
  : 'Define TEST_DATABASE_URL (o DATABASE_URL) apuntando a una base PostgreSQL desechable.'

if (databaseUrl) {
  // La integración debe correr siempre contra PostgreSQL real, nunca contra
  // Firestore ni contra los emuladores de Firebase.
  process.env.DATABASE_URL = databaseUrl
  process.env.DATA_BACKEND = 'postgres'
  process.env.NEXT_PUBLIC_DATA_BACKEND = 'postgres'
  delete process.env.FIRESTORE_EMULATOR_HOST
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST
}

const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const ids = {
  teacher: `pg-teacher-${suffix}`,
  course: `pg-course-${suffix}`,
  scheduleClosed: `pg-schedule-closed-${suffix}`,
  scheduleOpen: `pg-schedule-open-${suffix}`,
  studentA: `pg-student-a-${suffix}`,
  studentB: `pg-student-b-${suffix}`,
  studentFuture: `pg-student-future-${suffix}`,
  studentNew: `pg-student-new-${suffix}`,
  duplicateAttendance: `pg-attendance-dup-${suffix}`,
  duplicateEnrollment: `pg-enrollment-dup-${suffix}`,
}

// Fecha aleatoria en una década futura para no compartir sesiones con datos
// reales si la base de prueba se reutiliza entre ejecuciones.
const baseDate = new Date('2040-01-02T12:00:00Z')
baseDate.setUTCDate(baseDate.getUTCDate() + Math.floor(Math.random() * 3000))
const dateKey = baseDate.toISOString().slice(0, 10)
const dayOfWeek = baseDate.getUTCDay()
const at = (time) => new Date(`${dateKey}T${time}:00-05:00`)
const activeSince = new Date('2020-01-01T05:00:00Z')
const startsInFuture = new Date('2099-01-01T05:00:00Z')

if (databaseUrl) {
  const db = getPrisma()

  await db.attendanceSettings.upsert({
    where: { id: 'attendance' },
    create: {
      id: 'attendance',
      presentMinutes: 10,
      lateMinutes: 10,
      qrWindowSeconds: 30,
      timezone: 'America/Lima',
    },
    update: {},
  })

  const teacherEmail = `${ids.teacher}@asiste.test`
  await db.user.create({
    data: {
      uid: ids.teacher,
      fullName: 'Docente Integración',
      email: teacherEmail,
      role: 'docente',
      status: 'activo',
      emailVerified: true,
    },
  })
  await db.teacher.create({
    data: {
      uid: ids.teacher,
      code: `DOC${suffix.slice(0, 5).toUpperCase()}`,
      fullName: 'Docente Integración',
      email: teacherEmail,
      department: 'Ingeniería de Sistemas',
      status: 'activo',
    },
  })

  await db.course.create({
    data: {
      id: ids.course,
      code: `PG${suffix.slice(0, 6).toUpperCase()}`,
      name: 'Curso de integración PostgreSQL',
      period: '2040-1',
      cycle: 'IX',
      section: 'A',
      teacherUid: ids.teacher,
      enrollmentCode: `PG${suffix.slice(0, 6).toUpperCase()}`,
      status: 'activo',
    },
  })

  await db.schedule.createMany({
    data: [
      {
        id: ids.scheduleClosed,
        courseId: ids.course,
        dayOfWeek,
        startTime: '08:00',
        endTime: '09:00',
        classroom: 'PG-101',
        validFrom: '2000-01-01',
        validTo: null,
        status: 'activo',
      },
      {
        id: ids.scheduleOpen,
        courseId: ids.course,
        dayOfWeek,
        startTime: '09:00',
        endTime: '10:00',
        classroom: 'PG-102',
        validFrom: '2000-01-01',
        validTo: null,
        status: 'activo',
      },
    ],
  })

  for (const [studentId, startedAt] of [
    [ids.studentA, activeSince],
    [ids.studentB, activeSince],
    [ids.studentFuture, startsInFuture],
  ]) {
    await db.enrollment.create({
      data: {
        id: enrollmentDocId(ids.course, studentId),
        courseId: ids.course,
        studentId,
        teacherUid: ids.teacher,
        status: 'activo',
        enrolledAt: startedAt,
        activePeriods: {
          create: [{ startedAt, endedAt: null }],
        },
      },
    })
  }

  const replyEmail = `${ids.studentNew}@asiste.test`
  await db.user.create({
    data: {
      uid: ids.studentNew,
      fullName: 'Estudiante Integración',
      email: replyEmail,
      role: 'estudiante',
      status: 'activo',
      emailVerified: true,
    },
  })
  await db.student.create({
    data: {
      uid: ids.studentNew,
      code: `2026${suffix}`,
      fullName: 'Estudiante Integración',
      email: replyEmail,
      program: 'Ingeniería de Sistemas',
      status: 'activo',
    },
  })
}

after(async () => {
  if (!databaseUrl) return
  const db = getPrisma()
  await db.attendance.deleteMany({ where: { courseId: ids.course } })
  await db.classSession.deleteMany({ where: { courseId: ids.course } })
  await db.enrollment.deleteMany({ where: { courseId: ids.course } })
  await db.schedule.deleteMany({ where: { courseId: ids.course } })
  await db.course.deleteMany({ where: { id: ids.course } })
  await db.teacher.deleteMany({ where: { uid: ids.teacher } })
  await db.user.deleteMany({ where: { uid: ids.teacher } })
  await db.user.deleteMany({ where: { uid: ids.studentNew } })
  await db.$disconnect()
})

test(
  'ejecuta el tick contra PostgreSQL y persiste lastTickAt/contadores de forma idempotente',
  { skip },
  async () => {
    const db = getPrisma()
    const before = await db.attendanceTick.findUnique({ where: { id: 'attendance-tick' } })
    const baseRuns = before?.runs ?? 0

    const first = await runAttendanceTick(at('08:55'))
    assert.equal(first.ok, true)
    assert.equal(first.dateKey, dateKey)
    assert.equal(first.stale, false)
    assert.equal(first.runs, baseRuns + 1)
    assert.equal(first.counters.absences.failed, 0)
    assert.ok(first.counters.prepared.created >= 2)

    const closedSessionId = sessionDocId(ids.scheduleClosed, dateKey)
    const openSessionId = sessionDocId(ids.scheduleOpen, dateKey)

    const closedSession = await db.classSession.findUnique({ where: { id: closedSessionId } })
    assert.ok(closedSession, 'el tick debe materializar la sesión de 08:00')
    assert.equal(closedSession.status, 'cerrada')
    assert.equal(closedSession.closedAt?.toISOString(), at('08:20').toISOString())
    assert.ok(closedSession.absencesGeneratedAt instanceof Date)

    const openSession = await db.classSession.findUnique({ where: { id: openSessionId } })
    assert.ok(openSession, 'el tick debe materializar la sesión de 09:00')
    assert.equal(openSession.status, 'programada')

    const closedAbsences = await db.attendance.findMany({
      where: { sessionId: closedSessionId },
      orderBy: { studentId: 'asc' },
    })
    assert.deepEqual(
      closedAbsences.map((row) => row.studentId),
      [ids.studentA, ids.studentB],
    )
    for (const absence of closedAbsences) {
      assert.equal(absence.status, 'ausente')
      assert.equal(absence.origin, 'automatico')
      assert.equal(absence.markedAt.toISOString(), at('08:20').toISOString())
    }

    const tickRow = await db.attendanceTick.findUnique({ where: { id: 'attendance-tick' } })
    assert.ok(tickRow)
    assert.equal(tickRow.runs, baseRuns + 1)
    assert.equal(tickRow.lastTickAt.toISOString(), at('08:55').toISOString())
    assert.equal(tickRow.lastDateKey, dateKey)
    assert.equal(tickRow.lastCounters?.absences?.created, first.counters.absences.created)

    // Repetir el tick con la misma hora no incrementa runs ni duplica ausencias.
    const repeated = await runAttendanceTick(at('08:55'))
    assert.equal(repeated.stale, true)
    assert.equal(repeated.runs, first.runs)
    assert.equal(repeated.lastTickAt, at('08:55').toISOString())
    const afterRepeat = await db.attendanceTick.findUnique({ where: { id: 'attendance-tick' } })
    assert.equal(afterRepeat?.runs, baseRuns + 1)
    assert.equal(
      await db.attendance.count({ where: { sessionId: closedSessionId } }),
      closedAbsences.length,
    )

    // La sesión de 09:00 avanza a activa y, al cerrar la ventana, recibe ausencias.
    const activeTick = await runAttendanceTick(at('09:05'))
    assert.equal(activeTick.stale, false)
    assert.equal(activeTick.runs, baseRuns + 2)
    assert.equal(activeTick.counters.absences.failed, 0)
    const activeSession = await db.classSession.findUnique({ where: { id: openSessionId } })
    assert.equal(activeSession?.status, 'activa')
    assert.equal(await db.attendance.count({ where: { sessionId: openSessionId } }), 0)

    const closingTick = await runAttendanceTick(at('09:30'))
    assert.equal(closingTick.stale, false)
    assert.equal(closingTick.runs, baseRuns + 3)
    assert.equal(closingTick.counters.absences.failed, 0)
    const finishedSession = await db.classSession.findUnique({ where: { id: openSessionId } })
    assert.equal(finishedSession?.status, 'cerrada')
    assert.equal(finishedSession?.closedAt?.toISOString(), at('09:20').toISOString())
    assert.ok(finishedSession?.absencesGeneratedAt instanceof Date)
    assert.equal(await db.attendance.count({ where: { sessionId: openSessionId } }), 2)

    // Repetir el tick tras generar ausencias no vuelve a crearlas.
    const closingRepeated = await runAttendanceTick(at('09:30'))
    assert.equal(closingRepeated.stale, true)
    assert.equal(closingRepeated.runs, closingTick.runs)
    assert.equal(await db.attendance.count({ where: { courseId: ids.course } }), 4)
  },
)

test(
  'lista horarios desde PostgreSQL con metadatos legibles de curso y docente',
  { skip },
  async () => {
    const actor = {
      uid: `pg-admin-${suffix}`,
      email: null,
      emailVerified: true,
      role: 'administrador',
      token: {},
    }
    const page = await readAdminPage(actor, 'schedules')
    assert.equal(page.rows.length, 2)

    const row = page.rows.find((item) => item.id === ids.scheduleClosed)
    assert.ok(row)
    assert.deepEqual(row.schedule, {
      courseId: ids.course,
      dayOfWeek,
      startTime: '08:00',
      endTime: '09:00',
      classroom: 'PG-101',
      validFrom: '2000-01-01',
      validTo: null,
    })
    assert.deepEqual(row.course, {
      id: ids.course,
      code: `PG${suffix.slice(0, 6).toUpperCase()}`,
      name: 'Curso de integración PostgreSQL',
      teacherUid: ids.teacher,
      teacherName: 'Docente Integración',
    })
    assert.equal(row.status, 'activo')

    // La paginación por ID no repite el último elemento de la página anterior.
    const firstId = page.rows[0].id
    const nextPage = await readAdminPage(actor, 'schedules', firstId)
    assert.equal(
      nextPage.rows.some((item) => item.id === firstId),
      false,
    )
    assert.ok(nextPage.rows.every((item) => item.id > firstId))
  },
)

test('respeta las restricciones UNIQUE de attendance y enrollments', { skip }, async () => {
  const db = getPrisma()
  const closedSessionId = sessionDocId(ids.scheduleClosed, dateKey)

  await assert.rejects(
    db.attendance.create({
      data: {
        id: ids.duplicateAttendance,
        sessionId: closedSessionId,
        courseId: ids.course,
        studentId: ids.studentA,
        teacherUid: ids.teacher,
        status: 'ausente',
        origin: 'manual',
        markedAt: at('08:55'),
      },
    }),
    (error) => error?.code === 'P2002',
  )

  const first = await applyEnrollmentSql(ids.course, ids.studentNew)
  assert.deepEqual(first, {
    id: enrollmentDocId(ids.course, ids.studentNew),
    created: true,
    reactivated: false,
  })
  const second = await applyEnrollmentSql(ids.course, ids.studentNew)
  assert.deepEqual(second, {
    id: enrollmentDocId(ids.course, ids.studentNew),
    created: false,
    reactivated: false,
  })
  assert.equal(
    await db.enrollment.count({ where: { courseId: ids.course, studentId: ids.studentNew } }),
    1,
  )

  await assert.rejects(
    db.enrollment.create({
      data: {
        id: ids.duplicateEnrollment,
        courseId: ids.course,
        studentId: ids.studentNew,
        teacherUid: ids.teacher,
        status: 'activo',
        enrolledAt: new Date(),
      },
    }),
    (error) => error?.code === 'P2002',
  )

  // La asistencia determinista existente no se duplica al reintentar.
  assert.ok(
    await db.attendance.findUnique({
      where: { id: attendanceDocId(closedSessionId, ids.studentA) },
    }),
  )
})
