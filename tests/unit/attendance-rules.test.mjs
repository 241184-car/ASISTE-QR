import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canGenerateAbsences,
  clampInteger,
  classifyAttendance,
  demoSessionStart,
  isTokenUsable,
  missingStudentIds,
} from '../../src/shared/attendance/rules.ts'

const classStart = new Date('2026-04-06T08:00:00-05:00')
const atMinute = (minute, seconds = 0) =>
  new Date(classStart.getTime() + minute * 60_000 + seconds * 1000)

test('minuto 2 se clasifica como presente', () => {
  assert.equal(classifyAttendance(classStart, atMinute(2), 10, 10), 'presente')
})

test('minuto 9 continúa como presente', () => {
  assert.equal(classifyAttendance(classStart, atMinute(9, 59), 10, 10), 'presente')
})

test('minuto 10 se clasifica como tardanza', () => {
  assert.equal(classifyAttendance(classStart, atMinute(10), 10, 10), 'tardanza')
})

test('minuto 15 continúa como tardanza', () => {
  assert.equal(classifyAttendance(classStart, atMinute(15), 10, 10), 'tardanza')
})

test('minuto 20 cierra el registro', () => {
  assert.equal(classifyAttendance(classStart, atMinute(20), 10, 10), 'cerrado')
})

test('rechaza un token expirado', () => {
  assert.equal(isTokenUsable(true, atMinute(1), atMinute(2)), false)
  assert.equal(isTokenUsable(false, atMinute(3), atMinute(2)), false)
})

test('el cálculo de ausentes es idempotente', () => {
  const first = missingStudentIds(['a', 'b', 'c'], ['a'])
  const repeated = missingStudentIds(['a', 'b', 'c'], ['a', ...first])
  assert.deepEqual(first, ['b', 'c'])
  assert.deepEqual(repeated, [])
})

test('sesiones canceladas o suspendidas no generan ausencias', () => {
  assert.equal(canGenerateAbsences('cancelada'), false)
  assert.equal(canGenerateAbsences('suspendida'), false)
  assert.equal(canGenerateAbsences('error', 'error'), false)
  assert.equal(canGenerateAbsences('activa', 'activa'), true)
})

test('el modo DEMO "ahora" produce una asistencia presente', () => {
  const now = new Date('2026-04-06T08:00:00-05:00')
  const startsAt = demoSessionStart(now, 'ahora', 10, 10)
  assert.equal(classifyAttendance(startsAt, now, 10, 10), 'presente')
})

test('el modo DEMO "tardanza" produce tardanza sin esperar', () => {
  const now = new Date('2026-04-06T08:00:00-05:00')
  const startsAt = demoSessionStart(now, 'tardanza', 10, 10)
  assert.equal(classifyAttendance(startsAt, now, 10, 10), 'tardanza')
})

test('el modo DEMO "cerrado" cierra el registro sin esperar', () => {
  const now = new Date('2026-04-06T08:00:00-05:00')
  const startsAt = demoSessionStart(now, 'cerrado', 10, 10)
  assert.equal(classifyAttendance(startsAt, now, 10, 10), 'cerrado')
})

test('clampInteger limita y usa respaldo para valores inválidos', () => {
  assert.equal(clampInteger(30, 15, 300, 30), 30)
  assert.equal(clampInteger(1, 15, 300, 30), 15)
  assert.equal(clampInteger(999, 15, 300, 30), 300)
  assert.equal(clampInteger('no-numero', 15, 300, 30), 30)
})
