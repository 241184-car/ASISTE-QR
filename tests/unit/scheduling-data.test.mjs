import assert from 'node:assert/strict'
import test from 'node:test'
import { validateOccurrenceInputs } from '../../src/shared/attendance/occurrence-input.ts'
import {
  mapAcademicCalendarRecord,
  mapLegacyScheduleVersion,
  mapScheduleAuditEntry,
  mapScheduleExceptionRecord,
  mapScheduleVersion,
} from '../../src/backend/modules/academic/services/mappers.ts'
import { prepareOccurrenceInputs } from '../../src/backend/modules/academic/services/occurrence-input.ts'
import { scheduleExceptionDocId, scheduleVersionDocId } from '../../src/shared/models/ids.ts'

const stamp = new Date('2026-12-01T12:00:00Z')

function version(overrides = {}) {
  const scheduleId = 'horario-AIS63'
  return {
    id: scheduleVersionDocId(scheduleId, 1),
    scheduleId,
    version: 1,
    courseId: 'curso-AIS63',
    teacherUid: 'docente-01',
    dayOfWeek: 1,
    startTime: '08:00',
    endTime: '10:00',
    classroom: 'A-201',
    validFrom: '2026-03-01',
    validTo: '2026-07-31',
    status: 'activo',
    createdAt: stamp,
    createdBy: 'admin-01',
    updatedAt: stamp,
    updatedBy: 'admin-01',
    ...overrides,
  }
}

function occurrenceVersion(overrides = {}) {
  const { id, createdAt, createdBy, updatedAt, updatedBy, ...value } = version(overrides)
  return value
}

test('mapea una versión válida y rechaza identidad, horas o vigencia inválidas', () => {
  const record = version()
  assert.deepEqual(mapScheduleVersion(record.id, record), record)
  assert.equal(mapScheduleVersion('horario-otro_v1', record), null)
  assert.equal(mapScheduleVersion(record.id, { ...record, endTime: '08:00' }), null)
  assert.equal(
    mapScheduleVersion(record.id, { ...record, endTime: '10:00:00' })?.endTime,
    '10:00:00',
  )
  assert.equal(mapScheduleVersion(record.id, { ...record, validTo: '2026-02-28' }), null)
  assert.equal(mapScheduleVersion(record.id, { ...record, createdAt: new Date(Number.NaN) }), null)
  assert.equal(mapScheduleVersion(record.id, { ...record, createdBy: ' ' }), null)
})

test('adapta un horario histórico a versión 1 sin cambiar el horario ni asignar autor', () => {
  const legacy = mapLegacyScheduleVersion(
    'horario-AIS63',
    {
      courseId: 'curso-AIS63',
      dayOfWeek: 1,
      startTime: '08:00',
      endTime: '10:00',
      classroom: 'A-201',
      validFrom: '2026-03-01',
      validTo: null,
      status: 'activo',
      createdAt: stamp,
      updatedAt: stamp,
    },
    'docente-01',
  )

  assert.ok(legacy)
  assert.equal(legacy.id, 'horario-AIS63_v1')
  assert.equal(legacy.version, 1)
  assert.equal(legacy.teacherUid, 'docente-01')
  assert.equal(legacy.createdBy, null)
  assert.equal(legacy.validFrom, '2026-03-01')
})

test('mapea entradas de calendario y rechaza cursos duplicados o fechas inválidas', () => {
  const record = {
    id: 'feriado-2027',
    dateKey: '2027-01-01',
    kind: 'feriado',
    courseIds: ['curso-AIS63'],
    reason: 'Feriado',
    active: true,
    createdAt: stamp,
    createdBy: 'admin-01',
    updatedAt: stamp,
    updatedBy: 'admin-01',
  }
  assert.deepEqual(mapAcademicCalendarRecord(record.id, record), record)
  assert.equal(
    mapAcademicCalendarRecord(record.id, { ...record, courseIds: ['curso-AIS63', 'curso-AIS63'] }),
    null,
  )
  assert.equal(mapAcademicCalendarRecord(record.id, { ...record, dateKey: '2027-02-30' }), null)
  assert.equal(mapAcademicCalendarRecord(record.id, { ...record, reason: '  ' }), null)
})

test('mapea excepciones con identidad determinista y metadatos de auditoría', () => {
  const id = scheduleExceptionDocId('horario-AIS63', '2027-01-04')
  const record = {
    id,
    scheduleId: 'horario-AIS63',
    dateKey: '2027-01-04',
    type: 'reprogramada',
    newDateKey: '2027-01-05',
    newStartTime: '09:00',
    newEndTime: '11:00',
    classroom: 'B-102',
    reason: 'Reprogramación institucional',
    createdAt: stamp,
    createdBy: 'docente-01',
  }
  assert.deepEqual(mapScheduleExceptionRecord(id, record), record)
  assert.equal(mapScheduleExceptionRecord(id, { ...record, newEndTime: '08:00' }), null)
  assert.equal(
    mapScheduleExceptionRecord(id, {
      ...record,
      type: 'cancelada',
    }),
    null,
  )
  assert.equal(mapScheduleExceptionRecord('otro-id', record), null)
})

test('el mapper de auditoría valida actor, acción, objetivo y fechas', () => {
  const record = {
    id: 'horario-AIS63_v2',
    target: 'schedule-version',
    targetId: 'horario-AIS63_v2',
    action: 'version-created',
    actorUid: 'docente-01',
    actorRole: 'docente',
    scheduleId: 'horario-AIS63',
    courseId: 'curso-AIS63',
    previousVersion: 1,
    version: 2,
    effectiveFrom: '2027-01-04',
    dateKey: null,
    reason: 'Cambio aprobado',
    createdAt: stamp,
  }
  assert.deepEqual(mapScheduleAuditEntry(record.id, record), record)
  assert.equal(mapScheduleAuditEntry(record.id, { ...record, actorRole: 'estudiante' }), null)
  assert.equal(mapScheduleAuditEntry(record.id, { ...record, effectiveFrom: '2027-02-30' }), null)
  assert.equal(mapScheduleAuditEntry(record.id, { ...record, version: 3 }), null)
})

test('el validador rechaza versiones repetidas y rangos activos solapados', () => {
  const first = occurrenceVersion()
  const duplicate = occurrenceVersion({ startTime: '09:00' })
  const duplicateResult = validateOccurrenceInputs({ versions: [first, duplicate] })
  assert.equal(duplicateResult.ok, false)
  assert.ok(duplicateResult.issues.some((issue) => issue.code === 'duplicate-schedule-version'))

  const overlapping = occurrenceVersion({ version: 2, validFrom: '2026-07-01', validTo: null })
  const overlapResult = validateOccurrenceInputs({ versions: [first, overlapping] })
  assert.equal(overlapResult.ok, false)
  assert.ok(overlapResult.issues.some((issue) => issue.code === 'overlapping-schedule-versions'))
})

test('el validador detecta entradas y destinos de reprogramación duplicados', () => {
  const base = occurrenceVersion({
    validFrom: '2026-01-01',
    validTo: null,
  })
  const result = validateOccurrenceInputs({
    versions: [base],
    calendar: [
      { dateKey: '2027-01-01', kind: 'feriado', courseIds: ['curso-AIS63'] },
      { dateKey: '2027-01-01', kind: 'no-laborable', courseIds: ['curso-AIS63'] },
    ],
    exceptions: [
      {
        scheduleId: 'horario-AIS63',
        dateKey: '2027-01-04',
        type: 'reprogramada',
        newDateKey: '2027-01-05',
      },
      {
        scheduleId: 'horario-AIS63',
        dateKey: '2027-01-06',
        type: 'reprogramada',
        newDateKey: '2027-01-05',
      },
    ],
  })

  assert.equal(result.ok, false)
  assert.ok(result.issues.some((issue) => issue.code === 'duplicate-calendar-entry'))
  assert.ok(result.issues.some((issue) => issue.code === 'duplicate-rescheduled-target'))
})

test('el validador rechaza excepciones que no corresponden a horarios vigentes', () => {
  const result = validateOccurrenceInputs({
    versions: [occurrenceVersion()],
    exceptions: [
      {
        scheduleId: 'horario-inexistente',
        dateKey: '2027-01-04',
        type: 'cancelada',
      },
      {
        scheduleId: 'horario-AIS63',
        dateKey: '2026-03-03',
        type: 'cancelada',
      },
    ],
  })

  assert.equal(result.ok, false)
  assert.ok(result.issues.some((issue) => issue.code === 'exception-schedule-missing'))
  assert.ok(result.issues.some((issue) => issue.code === 'exception-source-not-scheduled'))
})

test('prepara el contrato del resolvedor y omite entradas inactivas de calendario', () => {
  const schedule = version()
  const activeCalendar = {
    id: 'feriado-1',
    dateKey: '2027-01-01',
    kind: 'feriado',
    courseIds: [],
    reason: 'Feriado',
    active: true,
    createdAt: stamp,
    createdBy: 'admin-01',
    updatedAt: stamp,
    updatedBy: 'admin-01',
  }
  const inactiveCalendar = { ...activeCalendar, id: 'feriado-2', active: false }
  const prepared = prepareOccurrenceInputs({
    versions: [schedule],
    calendar: [activeCalendar, inactiveCalendar],
  })

  assert.equal(prepared.ok, true)
  if (prepared.ok) {
    assert.equal(prepared.versions.length, 1)
    assert.equal(prepared.calendar.length, 1)
    assert.equal(prepared.calendar[0].kind, 'feriado')
  }
})
