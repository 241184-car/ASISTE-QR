import assert from 'node:assert/strict'
import test from 'node:test'
import {
  effectiveOccurrenceCloseMs,
  formatRemaining,
  occurrencePhase,
  selectCurrentClass,
} from '../src/modules/teacher/current-class.ts'

function occurrence(overrides = {}) {
  return {
    sessionKey: 'horario-1_2026-04-06',
    scheduleId: 'horario-1',
    courseId: 'curso-1',
    courseCode: 'AIS63',
    courseName: 'Gerencia de Proyectos TI',
    dateKey: '2026-04-06',
    startsAt: '2026-04-06T08:00:00.000-05:00',
    endsAt: '2026-04-06T10:00:00.000-05:00',
    presentUntil: '2026-04-06T08:10:00.000-05:00',
    registrationClosesAt: '2026-04-06T08:20:00.000-05:00',
    classroom: 'A-201',
    status: 'programada',
    source: 'regular',
    cancellationReason: null,
    ...overrides,
  }
}

const at = (iso) => new Date(iso).getTime()

test('usa el menor entre el cierre de registro y el fin del bloque', () => {
  const normal = occurrence()
  assert.equal(
    effectiveOccurrenceCloseMs(normal),
    at('2026-04-06T08:20:00.000-05:00'),
  )
  const shortBlock = occurrence({ endsAt: '2026-04-06T08:15:00.000-05:00' })
  assert.equal(
    effectiveOccurrenceCloseMs(shortBlock),
    at('2026-04-06T08:15:00.000-05:00'),
  )
})

test('clasifica la fase de una ocurrencia según la hora del servidor', () => {
  const item = occurrence()
  assert.equal(occurrencePhase(item, at('2026-04-06T07:59:00.000-05:00')), 'proxima')
  assert.equal(occurrencePhase(item, at('2026-04-06T08:00:00.000-05:00')), 'activa')
  assert.equal(occurrencePhase(item, at('2026-04-06T08:19:59.000-05:00')), 'activa')
  assert.equal(occurrencePhase(item, at('2026-04-06T08:20:00.000-05:00')), 'finalizada')
  assert.equal(
    occurrencePhase(occurrence({ status: 'cancelada' }), at('2026-04-06T08:05:00.000-05:00')),
    'cancelada',
  )
  assert.equal(
    occurrencePhase(occurrence({ status: 'cerrada' }), at('2026-04-06T08:05:00.000-05:00')),
    'finalizada',
  )
})

test('elige primero la clase activa, luego la próxima y al final la última finalizada', () => {
  const now = at('2026-04-06T09:00:00.000-05:00')
  const active = occurrence({
    scheduleId: 'activa',
    sessionKey: 'activa_2026-04-06',
    startsAt: '2026-04-06T08:55:00.000-05:00',
    endsAt: '2026-04-06T10:55:00.000-05:00',
    registrationClosesAt: '2026-04-06T09:15:00.000-05:00',
  })
  const upcoming = occurrence({
    scheduleId: 'proxima',
    sessionKey: 'proxima_2026-04-06',
    startsAt: '2026-04-06T10:00:00.000-05:00',
    endsAt: '2026-04-06T12:00:00.000-05:00',
    registrationClosesAt: '2026-04-06T10:20:00.000-05:00',
  })
  const finished = occurrence({
    scheduleId: 'finalizada',
    sessionKey: 'finalizada_2026-04-06',
    startsAt: '2026-04-06T06:00:00.000-05:00',
    endsAt: '2026-04-06T07:00:00.000-05:00',
    registrationClosesAt: '2026-04-06T06:20:00.000-05:00',
  })

  const selectedActive = selectCurrentClass([finished, upcoming, active], now)
  assert.equal(selectedActive?.occurrence.scheduleId, 'activa')
  assert.equal(selectedActive?.phase, 'activa')
  assert.equal(selectedActive?.countdownSeconds, 15 * 60)

  const selectedUpcoming = selectCurrentClass([finished, upcoming], now)
  assert.equal(selectedUpcoming?.occurrence.scheduleId, 'proxima')
  assert.equal(selectedUpcoming?.phase, 'proxima')
  assert.equal(selectedUpcoming?.countdownSeconds, 60 * 60)

  const selectedFinished = selectCurrentClass([finished], now)
  assert.equal(selectedFinished?.occurrence.scheduleId, 'finalizada')
  assert.equal(selectedFinished?.phase, 'finalizada')
  assert.equal(selectedFinished?.countdownSeconds, 0)
})

test('muestra una cancelada solo si no hay otra clase relevante', () => {
  const now = at('2026-04-06T08:05:00.000-05:00')
  const canceled = occurrence({
    scheduleId: 'cancelada',
    sessionKey: 'cancelada_2026-04-06',
    status: 'cancelada',
    cancellationReason: 'Feriado',
  })
  const finished = occurrence({
    scheduleId: 'finalizada',
    sessionKey: 'finalizada_2026-04-06',
    startsAt: '2026-04-06T06:00:00.000-05:00',
    endsAt: '2026-04-06T07:00:00.000-05:00',
    registrationClosesAt: '2026-04-06T06:20:00.000-05:00',
  })
  assert.equal(selectCurrentClass([canceled], now)?.phase, 'cancelada')
  assert.equal(selectCurrentClass([canceled, finished], now)?.occurrence.scheduleId, 'finalizada')
  assert.equal(selectCurrentClass([], now), null)
})

test('formatea la cuenta atrás y acota valores inválidos', () => {
  assert.equal(formatRemaining(0), '00:00')
  assert.equal(formatRemaining(59), '00:59')
  assert.equal(formatRemaining(125), '02:05')
  assert.equal(formatRemaining(3661), '01:01:01')
  assert.equal(formatRemaining(-10), '00:00')
  assert.equal(formatRemaining(Number.NaN), '00:00')
})
