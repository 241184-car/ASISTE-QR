import assert from 'node:assert/strict'
import test from 'node:test'
import {
  convertAcademicCalendar,
  convertAttendance,
  convertAttendanceSettings,
  convertCourse,
  convertEnrollment,
  convertScheduleAudit,
  convertSession,
  convertUser,
  MigrationDataError,
} from '../../scripts/migration-mappers.mjs'

function ts(iso) {
  return { toDate: () => new Date(iso) }
}

const createdAt = '2026-03-01T10:00:00.000Z'
const updatedAt = '2026-03-02T10:00:00.000Z'

test('convertUser usa el ID del documento cuando falta uid', () => {
  const row = convertUser('uid-1', {
    fullName: 'Ana Pérez',
    email: 'ana@asiste.test',
    role: 'estudiante',
    status: 'activo',
    emailVerified: true,
    legacyId: null,
    createdAt: ts(createdAt),
    updatedAt: ts(updatedAt),
  })
  assert.deepEqual(row, {
    uid: 'uid-1',
    fullName: 'Ana Pérez',
    email: 'ana@asiste.test',
    role: 'estudiante',
    status: 'activo',
    emailVerified: true,
    legacyId: null,
    createdAt: new Date(createdAt),
    updatedAt: new Date(updatedAt),
  })
})

test('convertUser rechaza un documento sin rol válido', () => {
  assert.throws(
    () =>
      convertUser('uid-2', {
        fullName: 'Sin rol',
        email: 'sinrol@asiste.test',
        role: 'inventado',
        status: 'activo',
        createdAt: ts(createdAt),
        updatedAt: ts(updatedAt),
      }),
    MigrationDataError,
  )
})

test('convertEnrollment adapta activePeriods y datos legados', () => {
  const row = convertEnrollment('curso-1_est-1', {
    courseId: 'curso-1',
    studentId: 'est-1',
    teacherUid: 'doc-1',
    status: 'activo',
    enrolledAt: ts('2026-03-01T12:00:00.000Z'),
    activePeriods: [
      { startedAt: ts('2026-03-01T12:00:00.000Z'), endedAt: ts('2026-03-10T12:00:00.000Z') },
      { startedAt: ts('2026-03-15T12:00:00.000Z'), endedAt: null },
    ],
    createdAt: ts(createdAt),
    updatedAt: ts(updatedAt),
  })
  assert.equal(row.id, 'curso-1_est-1')
  assert.equal(row.activePeriods.length, 2)
  assert.equal(row.activePeriods[0].endedAt.toISOString(), '2026-03-10T12:00:00.000Z')
  assert.equal(row.activePeriods[1].endedAt, null)

  const legacy = convertEnrollment('curso-1_est-2', {
    courseId: 'curso-1',
    studentId: 'est-2',
    teacherUid: 'doc-1',
    status: 'retirado',
    enrolledAt: ts('2026-03-01T12:00:00.000Z'),
    createdAt: ts(createdAt),
    updatedAt: ts(updatedAt),
  })
  assert.deepEqual(legacy.activePeriods, [
    { startedAt: new Date('2026-03-01T12:00:00.000Z'), endedAt: new Date(updatedAt) },
  ])
})

test('los enums con guion se traducen al valor de Prisma', () => {
  const calendar = convertAcademicCalendar('cal-1', {
    dateKey: '2026-05-01',
    kind: 'no-laborable',
    courseIds: ['curso-1'],
    reason: 'Día no laborable',
    active: true,
    createdBy: 'admin-1',
    updatedBy: 'admin-1',
    createdAt: ts(createdAt),
    updatedAt: ts(updatedAt),
  })
  assert.equal(calendar.kind, 'no_laborable')

  const audit = convertScheduleAudit('horario-1_v2', {
    target: 'schedule-version',
    targetId: 'horario-1_v2',
    action: 'version-created',
    actorUid: 'doc-1',
    actorRole: 'docente',
    scheduleId: 'horario-1',
    courseId: 'curso-1',
    previousVersion: 1,
    version: 2,
    effectiveFrom: '2026-04-01',
    dateKey: null,
    reason: 'Cambio de aula',
    createdAt: ts(createdAt),
  })
  assert.equal(audit.target, 'schedule_version')
  assert.equal(audit.action, 'version_created')
})

test('convertSession y convertAttendance conservan campos opcionales', () => {
  const session = convertSession('horario-1_2026-04-06', {
    courseId: 'curso-1',
    scheduleId: 'horario-1',
    teacherUid: 'doc-1',
    dateKey: '2026-04-06',
    startsAt: ts('2026-04-06T13:00:00.000Z'),
    closesAt: ts('2026-04-06T15:00:00.000Z'),
    status: 'cerrada',
    openedBy: 'doc-1',
    closedAt: ts('2026-04-06T15:00:00.000Z'),
    automaticallyPrepared: true,
    absencesGeneratedAt: ts('2026-04-06T15:05:00.000Z'),
    absencesGeneratedBy: 'system-attendance-tick',
    location: { latitude: -13.525, longitude: -71.972, radiusMeters: 100, mode: 'enforce' },
    createdAt: ts(createdAt),
    updatedAt: ts(updatedAt),
  })
  assert.equal(session.absencesGeneratedBy, 'system-attendance-tick')
  assert.deepEqual(session.location, {
    latitude: -13.525,
    longitude: -71.972,
    radiusMeters: 100,
    mode: 'enforce',
  })

  const attendance = convertAttendance('sesion-1_est-1', {
    sessionId: 'sesion-1',
    courseId: 'curso-1',
    studentId: 'est-1',
    teacherUid: 'doc-1',
    status: 'tardanza',
    origin: 'qr',
    markedAt: ts('2026-04-06T13:12:00.000Z'),
    validatedBy: 'doc-1',
    qrVersion: 'AQ1',
    tokenSlot: 4,
    locationStatus: 'dentro',
    locationAccuracyMeters: 12,
    createdAt: ts(createdAt),
  })
  assert.equal(attendance.qrVersion, 'AQ1')
  assert.equal(attendance.tokenSlot, 4)
  assert.equal(attendance.locationStatus, 'dentro')
  assert.equal(attendance.locationAccuracyMeters, 12)
})

test('convertCourse y convertAttendanceSettings aplican valores por defecto', () => {
  const course = convertCourse('curso-1', {
    code: 'AIS63',
    name: 'Gerencia de Proyectos TI',
    period: '2026-1',
    teacherUid: 'doc-1',
    status: 'activo',
    createdAt: ts(createdAt),
    updatedAt: ts(updatedAt),
  })
  assert.equal(course.cycle, '')
  assert.equal(course.section, '')
  assert.equal(course.enrollmentCode, '')
  assert.equal(course.location, null)

  const settings = convertAttendanceSettings('attendance', {
    presentMinutes: 10,
    lateMinutes: 20,
    qrWindowSeconds: 45,
    timezone: 'America/Lima',
    updatedAt: ts(updatedAt),
  })
  assert.equal(settings.id, 'attendance')
  assert.equal(settings.qrWindowSeconds, 45)
})
