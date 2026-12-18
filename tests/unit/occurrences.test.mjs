import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addDateKeyDays,
  canChangeScheduleSameDay,
  deriveOccurrenceStatus,
  isDateKey,
  isTime,
  limaWeekday,
  listOccurrencesForRange,
  resolveOccurrence,
  resolveOccurrencesForDate,
  selectScheduleVersion,
} from '../../src/shared/attendance/occurrences.ts'
import { limaDateParts, limaDateTime } from '../../src/shared/attendance/rules.ts'

const courseA = 'curso-AIS63'
const courseB = 'curso-AIS99'
const teacherA = 'docente-A'
const teacherB = 'docente-B'
const monday = '2026-04-06'
const tuesday = '2026-04-07'
const settings = { presentMinutes: 10, lateMinutes: 10 }
const nowBefore = new Date('2026-04-06T07:00:00-05:00')

function version(overrides = {}) {
  return {
    scheduleId: 'horario-AIS63',
    version: 1,
    courseId: courseA,
    teacherUid: teacherA,
    dayOfWeek: 1,
    startTime: '08:00',
    endTime: '10:00',
    classroom: 'A-201',
    validFrom: '2026-03-01',
    validTo: '2026-07-31',
    status: 'activo',
    ...overrides,
  }
}

function resolve(overrides = {}) {
  return resolveOccurrence({
    scheduleId: 'horario-AIS63',
    dateKey: monday,
    versions: [version()],
    settings,
    now: nowBefore,
    ...overrides,
  })
}

function resolveDay(overrides = {}) {
  return resolveOccurrencesForDate({
    dateKey: monday,
    versions: [version()],
    settings,
    now: nowBefore,
    ...overrides,
  })
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

// ---------------------------------------------------------------------------
// Zona horaria de Lima
// ---------------------------------------------------------------------------

test('Lima cambia de fecha a las 05:00 UTC, no a medianoche UTC', () => {
  assert.equal(limaDateParts(new Date('2026-04-06T04:59:59Z')).dateKey, '2026-04-05')
  assert.equal(limaDateParts(new Date('2026-04-06T05:00:00Z')).dateKey, '2026-04-06')
  assert.equal(limaDateParts(new Date('2026-04-06T05:00:00Z')).dayName, 'lunes')
  assert.equal(limaWeekday(monday), 1)
  assert.equal(limaWeekday('2026-04-05'), 0)
})

test('Lima mantiene UTC-05:00 en enero y julio (sin horario de verano)', () => {
  assert.equal(limaDateTime('2026-01-15', '08:00').toISOString(), '2026-01-15T13:00:00.000Z')
  assert.equal(limaDateTime('2026-07-15', '08:00').toISOString(), '2026-07-15T13:00:00.000Z')
})

test('una clase de las 23:00 en Lima no se confunde con el día UTC siguiente', () => {
  const late = version({ startTime: '23:00', endTime: '23:59' })
  const occurrence = resolve({
    versions: [late],
    now: new Date('2026-04-06T22:00:00-05:00'),
  })
  assert.ok(occurrence)
  assert.equal(occurrence.dateKey, monday)
  assert.equal(occurrence.startsAt.toISOString(), '2026-04-07T04:00:00.000Z')
})

test('valida formatos de fecha y hora', () => {
  assert.equal(isDateKey('2026-04-06'), true)
  assert.equal(isDateKey('2026-02-30'), false)
  assert.equal(isDateKey('06-04-2026'), false)
  assert.equal(isTime('08:00'), true)
  assert.equal(isTime('08:00:30'), true)
  assert.equal(isTime('24:00'), false)
  assert.equal(isTime('08:60'), false)
  assert.equal(addDateKeyDays('2026-12-31', 1), '2027-01-01')
})

// ---------------------------------------------------------------------------
// Ventana y estado
// ---------------------------------------------------------------------------

test('calcula la ventana de asistencia con la hora del servidor', () => {
  const occurrence = resolve()
  assert.ok(occurrence)
  assert.equal(occurrence.startsAt.toISOString(), '2026-04-06T13:00:00.000Z')
  assert.equal(occurrence.endsAt.toISOString(), '2026-04-06T15:00:00.000Z')
  assert.equal(occurrence.presentUntil.toISOString(), '2026-04-06T13:10:00.000Z')
  assert.equal(occurrence.registrationClosesAt.toISOString(), '2026-04-06T13:20:00.000Z')
  assert.equal(occurrence.sessionKey, 'horario-AIS63_2026-04-06')
  assert.equal(occurrence.source, 'regular')
  assert.equal(occurrence.status, 'programada')
})

test('el estado cambia exactamente en los límites de la ventana', () => {
  const occurrence = resolve()
  assert.ok(occurrence)

  const at = (date) => new Date(date)
  assert.equal(
    deriveOccurrenceStatus(
      occurrence.startsAt,
      occurrence.registrationClosesAt,
      at('2026-04-06T12:59:59.999Z'),
    ),
    'programada',
  )
  assert.equal(
    deriveOccurrenceStatus(
      occurrence.startsAt,
      occurrence.registrationClosesAt,
      occurrence.startsAt,
    ),
    'activa',
  )
  assert.equal(
    deriveOccurrenceStatus(
      occurrence.startsAt,
      occurrence.registrationClosesAt,
      occurrence.presentUntil,
    ),
    'activa',
  )
  assert.equal(
    deriveOccurrenceStatus(
      occurrence.startsAt,
      occurrence.registrationClosesAt,
      new Date(occurrence.registrationClosesAt.getTime() - 1),
    ),
    'activa',
  )
  assert.equal(
    deriveOccurrenceStatus(
      occurrence.startsAt,
      occurrence.registrationClosesAt,
      occurrence.registrationClosesAt,
    ),
    'cerrada',
  )
})

test('no genera ocurrencia si la fecha no corresponde al día del horario', () => {
  assert.equal(resolve({ dateKey: tuesday }), null)
})

test('respeta la vigencia del horario', () => {
  assert.equal(resolve({ dateKey: '2026-02-23' }), null)
  assert.ok(resolve({ dateKey: '2026-03-02' }))
  assert.equal(resolve({ dateKey: '2026-08-03' }), null)
  assert.ok(
    resolve({
      dateKey: '2026-08-03',
      versions: [version({ validTo: null })],
    }),
  )
})

test('ignora versiones inactivas y datos inválidos', () => {
  assert.equal(resolve({ versions: [version({ status: 'inactivo' })] }), null)
  assert.equal(resolve({ versions: [version({ startTime: '25:00' })] }), null)
  assert.equal(resolve({ versions: [version({ endTime: '08:00' })] }), null)
  assert.equal(resolve({ dateKey: '2026-13-01' }), null)
})

// ---------------------------------------------------------------------------
// Versiones y cambios de horario
// ---------------------------------------------------------------------------

test('elige la versión vigente y conserva la misma clave de sesión', () => {
  const v1 = version({ version: 1, validFrom: '2026-03-01', validTo: '2026-03-31' })
  const v2 = version({
    version: 2,
    validFrom: '2026-04-01',
    validTo: '2026-07-31',
    startTime: '10:00',
    endTime: '12:00',
  })

  const march = resolve({ dateKey: '2026-03-02', versions: [v1, v2] })
  const april = resolve({ dateKey: monday, versions: [v1, v2] })
  assert.ok(march)
  assert.ok(april)
  assert.equal(march.scheduleVersion, 1)
  assert.equal(april.scheduleVersion, 2)
  assert.equal(march.startsAt.toISOString(), '2026-03-02T13:00:00.000Z')
  assert.equal(april.startsAt.toISOString(), '2026-04-06T15:00:00.000Z')
  assert.equal(march.sessionKey, 'horario-AIS63_2026-03-02')
  assert.equal(april.sessionKey, 'horario-AIS63_2026-04-06')
})

test('si hay versiones solapadas gana la de mayor número y no se duplica la sesión', () => {
  const v1 = version({ version: 1, startTime: '08:00' })
  const v2 = version({ version: 2, startTime: '09:00' })
  const selected = selectScheduleVersion([v1, v2], 'horario-AIS63', monday)
  assert.equal(selected?.version, 2)
  assert.equal(selected?.startTime, '09:00')

  const day = resolveDay({ versions: [v1, v2] })
  assert.equal(day.occurrences.length, 1)
  assert.equal(day.occurrences[0].scheduleVersion, 2)
})

test('solo permite cambiar el horario del mismo día sin asistencias y antes del cierre', () => {
  const occurrence = resolve()
  assert.ok(occurrence)

  const allowed = canChangeScheduleSameDay({
    dateKey: monday,
    now: nowBefore,
    hasAttendance: false,
    occurrence,
  })
  assert.equal(allowed.allowed, true)
  assert.equal(allowed.auditRequired, true)

  const withAttendance = canChangeScheduleSameDay({
    dateKey: monday,
    now: nowBefore,
    hasAttendance: true,
    occurrence,
  })
  assert.equal(withAttendance.allowed, false)
  assert.equal(withAttendance.reason, 'attendance-exists')

  const historical = canChangeScheduleSameDay({
    dateKey: '2026-04-05',
    now: nowBefore,
    hasAttendance: false,
    occurrence,
  })
  assert.equal(historical.allowed, false)
  assert.equal(historical.reason, 'historical')

  const closed = canChangeScheduleSameDay({
    dateKey: monday,
    now: new Date('2026-04-06T08:30:00-05:00'),
    hasAttendance: false,
    occurrence,
  })
  assert.equal(closed.allowed, false)
  assert.equal(closed.reason, 'session-closed')

  const future = canChangeScheduleSameDay({
    dateKey: tuesday,
    now: nowBefore,
    hasAttendance: false,
    occurrence,
  })
  assert.equal(future.allowed, true)
  assert.equal(future.auditRequired, true)

  const missing = canChangeScheduleSameDay({
    dateKey: monday,
    now: nowBefore,
    hasAttendance: false,
    occurrence: null,
  })
  assert.equal(missing.allowed, false)
  assert.equal(missing.reason, 'not-scheduled')

  const cancelled = resolve({
    exceptions: [{ scheduleId: 'horario-AIS63', dateKey: monday, type: 'cancelada' }],
  })
  const cancelledDecision = canChangeScheduleSameDay({
    dateKey: monday,
    now: nowBefore,
    hasAttendance: false,
    occurrence: cancelled,
  })
  assert.equal(cancelledDecision.allowed, false)
  assert.equal(cancelledDecision.reason, 'cancelled')
})

// ---------------------------------------------------------------------------
// Feriados
// ---------------------------------------------------------------------------

test('un feriado global cancela la ocurrencia y conserva sus horas', () => {
  const entry = {
    dateKey: monday,
    kind: 'feriado',
    reason: 'Feriado nacional',
  }
  const occurrence = resolve({ calendar: [entry] })
  assert.ok(occurrence)
  assert.equal(occurrence.status, 'cancelada')
  assert.equal(occurrence.cancellationReason, 'Feriado nacional')
  assert.equal(occurrence.startsAt.toISOString(), '2026-04-06T13:00:00.000Z')
})

test('un feriado puede aplicar solo a un curso', () => {
  const entry = { dateKey: monday, kind: 'no-laborable', courseIds: [courseA] }
  const affected = resolve({ calendar: [entry] })
  const other = resolve({
    calendar: [entry],
    scheduleId: 'horario-AIS99',
    versions: [
      version({
        scheduleId: 'horario-AIS99',
        courseId: courseB,
        teacherUid: teacherB,
      }),
    ],
  })
  assert.equal(affected?.status, 'cancelada')
  assert.equal(affected?.cancellationReason, 'Día no laborable')
  assert.equal(other?.status, 'programada')
})

test('un feriado de otra fecha no afecta la ocurrencia', () => {
  const occurrence = resolve({ calendar: [{ dateKey: tuesday, kind: 'feriado' }] })
  assert.equal(occurrence?.status, 'programada')
})

// ---------------------------------------------------------------------------
// Excepciones
// ---------------------------------------------------------------------------

test('una cancelación explícita gana sobre el feriado y conserva el motivo', () => {
  const occurrence = resolve({
    calendar: [{ dateKey: monday, kind: 'feriado', reason: 'Feriado' }],
    exceptions: [
      {
        scheduleId: 'horario-AIS63',
        dateKey: monday,
        type: 'cancelada',
        reason: 'Clase suspendida por el docente',
      },
    ],
  })
  assert.equal(occurrence?.status, 'cancelada')
  assert.equal(occurrence?.cancellationReason, 'Clase suspendida por el docente')
})

test('una reprogramación en el mismo día cambia horas y aula sin cambiar la clave', () => {
  const occurrence = resolve({
    exceptions: [
      {
        scheduleId: 'horario-AIS63',
        dateKey: monday,
        type: 'reprogramada',
        newStartTime: '10:00',
        newEndTime: '12:00',
        classroom: 'B-101',
        reason: 'Cambio de aula',
      },
    ],
  })
  assert.ok(occurrence)
  assert.equal(occurrence.sessionKey, 'horario-AIS63_2026-04-06')
  assert.equal(occurrence.startsAt.toISOString(), '2026-04-06T15:00:00.000Z')
  assert.equal(occurrence.endsAt.toISOString(), '2026-04-06T17:00:00.000Z')
  assert.equal(occurrence.classroom, 'B-101')
  assert.equal(occurrence.status, 'programada')
})

test('una reprogramación a otra fecha cancela el día original y crea la ocurrencia destino', () => {
  const exception = {
    scheduleId: 'horario-AIS63',
    dateKey: monday,
    type: 'reprogramada',
    newDateKey: tuesday,
    newStartTime: '09:00',
    newEndTime: '11:00',
    classroom: 'B-202',
    reason: 'Clase movida',
  }

  const original = resolve({ exceptions: [exception] })
  assert.equal(original?.status, 'cancelada')
  assert.equal(original?.cancellationReason, 'Clase movida')

  const target = resolveDay({ dateKey: tuesday, exceptions: [exception] })
  assert.equal(target.occurrences.length, 1)
  assert.equal(target.conflicts.length, 0)
  const moved = target.occurrences[0]
  assert.equal(moved.sessionKey, 'horario-AIS63_2026-04-07')
  assert.equal(moved.source, 'rescheduled')
  assert.equal(moved.movedFromDateKey, monday)
  assert.equal(moved.startsAt.toISOString(), '2026-04-07T14:00:00.000Z')
  assert.equal(moved.classroom, 'B-202')
})

test('detecta colisión cuando la reprogramación cae en un día que ya tiene clase', () => {
  const v1 = version({ version: 1, dayOfWeek: 1, validFrom: '2026-03-01', validTo: monday })
  const v2 = version({
    version: 2,
    dayOfWeek: 2,
    validFrom: tuesday,
    validTo: '2026-07-31',
    startTime: '14:00',
    endTime: '16:00',
  })
  const exception = {
    scheduleId: 'horario-AIS63',
    dateKey: monday,
    type: 'reprogramada',
    newDateKey: tuesday,
    newStartTime: '09:00',
    newEndTime: '11:00',
  }

  const day = resolveDay({ dateKey: tuesday, versions: [v1, v2], exceptions: [exception] })
  assert.equal(day.occurrences.length, 1)
  assert.equal(day.conflicts.length, 1)
  assert.equal(day.conflicts[0].reason, 'regular-and-rescheduled')
  assert.equal(day.conflicts[0].sessionKey, 'horario-AIS63_2026-04-07')
})

test('una excepción de otro horario o de otra fecha no se aplica', () => {
  const occurrence = resolve({
    exceptions: [
      {
        scheduleId: 'horario-otro',
        dateKey: monday,
        type: 'cancelada',
      },
      {
        scheduleId: 'horario-AIS63',
        dateKey: tuesday,
        type: 'cancelada',
      },
    ],
  })
  assert.equal(occurrence?.status, 'programada')
})

test('una reprogramación a un feriado destino también queda cancelada', () => {
  const exception = {
    scheduleId: 'horario-AIS63',
    dateKey: monday,
    type: 'reprogramada',
    newDateKey: tuesday,
  }
  const target = resolveDay({
    dateKey: tuesday,
    exceptions: [exception],
    calendar: [{ dateKey: tuesday, kind: 'feriado', reason: 'Feriado trasladado' }],
  })
  assert.equal(target.occurrences.length, 1)
  assert.equal(target.occurrences[0].status, 'cancelada')
  assert.equal(target.occurrences[0].cancellationReason, 'Feriado trasladado')
})

// ---------------------------------------------------------------------------
// Día, rango y filtros
// ---------------------------------------------------------------------------

test('resuelve varias ocurrencias del día en orden y aplica filtros', () => {
  const versions = [
    version({ scheduleId: 'horario-AIS63', courseId: courseA, teacherUid: teacherA }),
    version({
      scheduleId: 'horario-AIS99',
      courseId: courseB,
      teacherUid: teacherB,
      startTime: '09:00',
      endTime: '11:00',
    }),
  ]

  const day = resolveDay({ versions })
  assert.equal(day.occurrences.length, 2)
  assert.deepEqual(
    day.occurrences.map((occurrence) => occurrence.sessionKey),
    ['horario-AIS63_2026-04-06', 'horario-AIS99_2026-04-06'],
  )

  assert.equal(resolveDay({ versions, courseIds: [courseA] }).occurrences.length, 1)
  assert.equal(resolveDay({ versions, teacherUid: teacherB }).occurrences.length, 1)
  assert.equal(resolveDay({ versions, scheduleIds: ['horario-AIS99'] }).occurrences.length, 1)
})

test('el rango de fechas incluye solo los días con horario y respeta feriados', () => {
  const range = listOccurrencesForRange({
    fromDateKey: monday,
    toDateKey: addDateKeyDays(monday, 6),
    versions: [version()],
    settings,
    now: nowBefore,
    calendar: [{ dateKey: monday, kind: 'feriado' }],
  })

  assert.equal(range.days.length, 7)
  assert.equal(range.occurrences.length, 1)
  assert.equal(range.occurrences[0].status, 'cancelada')
  assert.equal(range.truncated, false)
})

test('un rango inválido no produce ocurrencias', () => {
  const range = listOccurrencesForRange({
    fromDateKey: tuesday,
    toDateKey: monday,
    versions: [version()],
    settings,
    now: nowBefore,
  })
  assert.equal(range.days.length, 0)
  assert.equal(range.occurrences.length, 0)
})

// ---------------------------------------------------------------------------
// Pureza y seguridad de datos
// ---------------------------------------------------------------------------

test('el resolvedor no muta horarios, calendario, excepciones ni ajustes', () => {
  const versions = deepFreeze([version()])
  const calendar = deepFreeze([{ dateKey: monday, kind: 'feriado' }])
  const exceptions = deepFreeze([
    {
      scheduleId: 'horario-AIS63',
      dateKey: monday,
      type: 'reprogramada',
      newStartTime: '09:00',
      newEndTime: '11:00',
      classroom: 'B-101',
    },
  ])
  const frozenSettings = deepFreeze({ presentMinutes: 10, lateMinutes: 10 })

  assert.doesNotThrow(() => {
    resolveOccurrence({
      scheduleId: 'horario-AIS63',
      dateKey: monday,
      versions,
      calendar,
      exceptions,
      settings: frozenSettings,
      now: nowBefore,
    })
    resolveOccurrencesForDate({
      dateKey: monday,
      versions,
      calendar,
      exceptions,
      settings: frozenSettings,
      now: nowBefore,
    })
    selectScheduleVersion(versions, 'horario-AIS63', monday)
  })
})

test('un horario sin aula usa cadena vacía y no rompe la resolución', () => {
  const occurrence = resolve({ versions: [version({ classroom: '' })] })
  assert.equal(occurrence?.classroom, '')
})

test('los minutos negativos o inválidos se normalizan a cero', () => {
  const occurrence = resolve({ settings: { presentMinutes: -5, lateMinutes: Number.NaN } })
  assert.ok(occurrence)
  assert.equal(occurrence.presentUntil.getTime(), occurrence.startsAt.getTime())
  assert.equal(occurrence.registrationClosesAt.getTime(), occurrence.startsAt.getTime())
})
