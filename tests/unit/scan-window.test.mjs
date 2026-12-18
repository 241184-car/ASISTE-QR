import assert from 'node:assert/strict'
import test from 'node:test'
import {
  effectiveQrCloseMs,
  evaluateQrScanTiming,
  qrWindowPhaseAt,
} from '../../src/shared/attendance/scan-window.ts'

const startsAt = new Date('2026-04-06T08:00:00-05:00')
const atMinute = (minute, seconds = 0) =>
  new Date(startsAt.getTime() + minute * 60_000 + seconds * 1000)
const assess = (now, closesAt) =>
  evaluateQrScanTiming({
    startsAt,
    closesAt,
    now,
    presentMinutes: 10,
    lateMinutes: 10,
  })

test('clasifica presente y tardanza dentro de la ventana 0-20', () => {
  assert.deepEqual(assess(atMinute(2), atMinute(120)), {
    ok: true,
    classification: 'presente',
  })
  assert.deepEqual(assess(atMinute(12), atMinute(120)), {
    ok: true,
    classification: 'tardanza',
  })
})

test('bloquea antes del inicio y al cerrar la ventana de registro', () => {
  assert.deepEqual(assess(atMinute(-1), atMinute(120)), {
    ok: false,
    reason: 'not-started',
  })
  assert.deepEqual(assess(atMinute(20), atMinute(120)), {
    ok: false,
    reason: 'window-closed',
  })
})

test('el fin del bloque bloquea aunque la ventana de tardanza siga abierta', () => {
  assert.deepEqual(assess(atMinute(9), atMinute(8)), {
    ok: false,
    reason: 'block-closed',
  })
  assert.deepEqual(assess(atMinute(8), atMinute(8)), {
    ok: false,
    reason: 'block-closed',
  })
  assert.deepEqual(assess(atMinute(8, -1), atMinute(8)), {
    ok: true,
    classification: 'presente',
  })
})

test('la fase del QR usa la hora del servidor y el cierre efectivo del bloque', () => {
  const registrationClosesAt = new Date('2026-04-06T08:20:00-05:00')
  const blockClosesAt = new Date('2026-04-06T10:00:00-05:00')

  assert.equal(
    effectiveQrCloseMs(registrationClosesAt, blockClosesAt),
    registrationClosesAt.getTime(),
  )
  assert.equal(
    effectiveQrCloseMs(registrationClosesAt, new Date('2026-04-06T08:15:00-05:00')),
    atMinute(15).getTime(),
  )

  const phase = (now, closesAt = blockClosesAt) =>
    qrWindowPhaseAt({
      startsAt,
      registrationClosesAt,
      closesAt,
      now,
    })

  assert.equal(phase(atMinute(-1)), 'not-started')
  assert.equal(phase(atMinute(0)), 'open')
  assert.equal(phase(atMinute(19, 59)), 'open')
  assert.equal(phase(atMinute(20)), 'closed')
  assert.equal(phase(atMinute(5), atMinute(3)), 'closed')
  assert.equal(
    qrWindowPhaseAt({
      startsAt: 'fecha-invalida',
      registrationClosesAt,
      now: atMinute(5),
    }),
    'closed',
  )
})
