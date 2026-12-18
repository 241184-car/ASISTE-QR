import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ENROLLMENT_CODE_LENGTH,
  generateEnrollmentCode,
  normalizeEnrollmentCode,
} from '../../src/backend/modules/academic/services/enrollment-code.ts'

test('normaliza el código de matrícula a mayúsculas sin espacios ni guiones', () => {
  assert.equal(normalizeEnrollmentCode('  abc-234 '), 'ABC234')
  assert.equal(normalizeEnrollmentCode('join26'), 'JOIN26')
  assert.equal(normalizeEnrollmentCode('ab12'), null)
  assert.equal(normalizeEnrollmentCode('ABCDEFGHI'), null)
  assert.equal(normalizeEnrollmentCode('ABC_234'), null)
  assert.equal(normalizeEnrollmentCode(''), null)
})

test('genera códigos de matrícula únicos con el alfabeto permitido', () => {
  const codes = new Set()
  for (let index = 0; index < 200; index += 1) {
    const code = generateEnrollmentCode()
    assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/)
    assert.equal(code.length, ENROLLMENT_CODE_LENGTH)
    assert.equal(normalizeEnrollmentCode(code), code)
    codes.add(code)
  }
  assert.ok(codes.size > 190)
})
