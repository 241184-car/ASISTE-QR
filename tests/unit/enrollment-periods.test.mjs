import assert from 'node:assert/strict'
import test from 'node:test'
import { isEnrollmentActiveAt } from '../../src/shared/attendance/enrollment.ts'

const firstStart = new Date('2026-03-01T00:00:00.000Z')
const firstEnd = new Date('2026-03-15T00:00:00.000Z')
const secondStart = new Date('2026-04-01T00:00:00.000Z')
const enrollment = {
  activePeriods: [
    { startedAt: firstStart, endedAt: firstEnd },
    { startedAt: secondStart, endedAt: null },
  ],
}

test('determina la vigencia histórica y respeta los límites del intervalo', () => {
  assert.equal(isEnrollmentActiveAt(enrollment, new Date('2026-02-28T23:59:59.999Z')), false)
  assert.equal(isEnrollmentActiveAt(enrollment, firstStart), true)
  assert.equal(isEnrollmentActiveAt(enrollment, firstEnd), false)
  assert.equal(isEnrollmentActiveAt(enrollment, new Date('2026-03-20T12:00:00.000Z')), false)
  assert.equal(isEnrollmentActiveAt(enrollment, secondStart), true)
  assert.equal(isEnrollmentActiveAt(enrollment, new Date('2026-12-01T12:00:00.000Z')), true)
})

test('rechaza fechas inválidas sin considerar vigente la matrícula', () => {
  assert.equal(isEnrollmentActiveAt(enrollment, new Date(Number.NaN)), false)
})
