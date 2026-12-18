import assert from 'node:assert/strict'
import test from 'node:test'
import {
  QR_TOKEN_VERSION,
  QR_WINDOW_SECONDS,
  QrSecretError,
  createQrToken,
  decodeQrSecret,
  qrSlotState,
  verifyQrToken,
} from '../../src/backend/qr/token.ts'

const secret = Buffer.alloc(32, 7).toString('base64')
const otherSecret = Buffer.alloc(32, 9).toString('base64')
const sessionId = 'horario_7f3a9c_2026-12-05'
const base = new Date('2026-12-05T15:29:41.000Z')
const at = (seconds) => new Date(base.getTime() + seconds * 1000)

test('genera un token con versión, sesión, franja y vencimiento de 30 s', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  assert.equal(issue.version, QR_TOKEN_VERSION)
  assert.equal(issue.sessionId, sessionId)
  assert.equal(issue.windowSeconds, QR_WINDOW_SECONDS)
  assert.equal(issue.token.split('.').length, 4)
  assert.equal(issue.token.split('.')[0], 'AQ1')
  assert.equal(issue.expiresAt.getTime() - issue.slotStart.getTime(), 30_000)
  assert.ok(issue.expiresAt.getTime() > base.getTime())
})

test('verifica un token de la franja actual', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const result = verifyQrToken({ secret, token: issue.token, now: base })
  assert.equal(result.ok, true)
  assert.equal(result.sessionId, sessionId)
  assert.equal(result.slot, issue.slot)
  assert.equal(result.expiresAt.getTime(), issue.expiresAt.getTime())
})

test('el token es determinista dentro de la misma franja', () => {
  const first = createQrToken({ secret, sessionId, now: base })
  const second = createQrToken({ secret, sessionId, now: at(10) })
  assert.equal(first.token, second.token)
})

test('cambia el token al pasar a la siguiente franja', () => {
  const first = createQrToken({ secret, sessionId, now: base })
  const second = createQrToken({ secret, sessionId, now: at(30) })
  assert.notEqual(first.token, second.token)
  assert.equal(second.slot, first.slot + 1)
})

test('rechaza un token de la franja anterior como expirado', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const result = verifyQrToken({ secret, token: issue.token, now: at(30) })
  assert.deepEqual(result, { ok: false, reason: 'expired' })
})

test('rechaza el token justo en el instante de vencimiento', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const result = verifyQrToken({ secret, token: issue.token, now: issue.expiresAt })
  assert.deepEqual(result, { ok: false, reason: 'expired' })
})

test('rechaza un token de una franja futura', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const previousSlot = new Date(issue.slotStart.getTime() - 1)
  const result = verifyQrToken({ secret, token: issue.token, now: previousSlot })
  assert.deepEqual(result, { ok: false, reason: 'future' })
})

test('rechaza un MAC manipulado', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const parts = issue.token.split('.')
  const mac = parts[3]
  parts[3] = (mac[0] === 'A' ? 'B' : 'A') + mac.slice(1)
  const result = verifyQrToken({ secret, token: parts.join('.'), now: base })
  assert.deepEqual(result, { ok: false, reason: 'bad-signature' })
})

test('rechaza una sesión manipulada aunque tenga forma válida', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const parts = issue.token.split('.')
  parts[2] = 'horario_otro_2026-12-05'
  const result = verifyQrToken({ secret, token: parts.join('.'), now: base })
  assert.deepEqual(result, { ok: false, reason: 'bad-signature' })
})

test('rechaza una franja manipulada', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const parts = issue.token.split('.')
  parts[1] = (issue.slot + 1).toString(36)
  const result = verifyQrToken({ secret, token: parts.join('.'), now: base })
  assert.deepEqual(result, { ok: false, reason: 'bad-signature' })
})

test('rechaza un token firmado con otro secreto', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const result = verifyQrToken({ secret: otherSecret, token: issue.token, now: base })
  assert.deepEqual(result, { ok: false, reason: 'bad-signature' })
})

test('rechaza tokens mal formados sin lanzar excepciones', () => {
  const oversized = 'A'.repeat(300)
  for (const token of [
    '',
    'no-es-un-token',
    'AQ1.abc.sesion',
    'AQ1.abc.sesion.mac.extra',
    oversized,
  ]) {
    assert.deepEqual(verifyQrToken({ secret, token, now: base }), {
      ok: false,
      reason: 'malformed',
    })
  }
})

test('rechaza una versión desconocida', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const parts = issue.token.split('.')
  parts[0] = 'AQ2'
  const result = verifyQrToken({ secret, token: parts.join('.'), now: base })
  assert.deepEqual(result, { ok: false, reason: 'unsupported-version' })
})

test('rechaza una sesión con caracteres inválidos', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const parts = issue.token.split('.')
  parts[2] = '-inicio-invalido'
  const result = verifyQrToken({ secret, token: parts.join('.'), now: base })
  assert.deepEqual(result, { ok: false, reason: 'invalid-session' })
})

test('un token con segmentos extra se rechaza como mal formado', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const result = verifyQrToken({ secret, token: `${issue.token}.extra`, now: base })
  assert.deepEqual(result, { ok: false, reason: 'malformed' })
})

test('el MAC usa base64url de 43 caracteres', () => {
  const issue = createQrToken({ secret, sessionId, now: base })
  const mac = issue.token.split('.')[3]
  assert.match(mac, /^[A-Za-z0-9_-]{43}$/)
})

test('exige un secreto de al menos 32 bytes', () => {
  const short = Buffer.alloc(16, 1).toString('base64')
  assert.throws(() => decodeQrSecret(short), QrSecretError)
  assert.throws(() => createQrToken({ secret: short, sessionId, now: base }), QrSecretError)
  assert.deepEqual(verifyQrToken({ secret: short, token: 'x', now: base }), {
    ok: false,
    reason: 'invalid-secret',
  })
})

test('acepta secretos base64url sin relleno', () => {
  const url = Buffer.alloc(32, 3).toString('base64url')
  assert.equal(decodeQrSecret(url).length, 32)
})

test('valida el identificador de sesión al generar', () => {
  assert.throws(() => createQrToken({ secret, sessionId: '', now: base }), TypeError)
  assert.throws(() => createQrToken({ secret, sessionId: 'a.b', now: base }), TypeError)
  assert.throws(() => createQrToken({ secret, sessionId: '-inicio', now: base }), TypeError)
})

test('valida la ventana entre 5 y 300 segundos', () => {
  assert.throws(() => qrSlotState(base, 4), RangeError)
  assert.throws(() => qrSlotState(base, 301), RangeError)
  assert.throws(() => qrSlotState(base, 15.5), RangeError)
  const custom = createQrToken({ secret, sessionId, now: base, windowSeconds: 60 })
  assert.equal(custom.windowSeconds, 60)
  assert.equal(
    verifyQrToken({ secret, token: custom.token, now: base, windowSeconds: 60 }).ok,
    true,
  )
})

test('dos sesiones distintas producen tokens distintos en la misma franja', () => {
  const first = createQrToken({ secret, sessionId, now: base })
  const second = createQrToken({
    secret,
    sessionId: 'horario_otro_2026-12-05',
    now: base,
  })
  assert.notEqual(first.token, second.token)
})
