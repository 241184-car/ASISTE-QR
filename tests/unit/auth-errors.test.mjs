import assert from 'node:assert/strict'
import test from 'node:test'
import { FirebaseError } from 'firebase/app'
import { translateAuthError } from '../../src/frontend/lib/firebase/errors.ts'

const INVALID_CONFIG =
  'La configuración de Firebase del sitio no es válida. Contacta al administrador.'
const DOMAIN = 'Este dominio no está autorizado en Firebase.'

test('traduce la API key inválida sin exponer el código interno', () => {
  assert.equal(
    translateAuthError(
      new FirebaseError(
        'auth/api-key-not-valid.-please-pass-a-valid-api-key.',
        'API key not valid. Please pass a valid API key.',
      ),
    ),
    INVALID_CONFIG,
  )
  assert.equal(
    translateAuthError(new FirebaseError('auth/invalid-api-key', 'Your API key is invalid.')),
    INVALID_CONFIG,
  )
})

test('traduce restricciones de dominio y referer', () => {
  assert.equal(
    translateAuthError(
      new FirebaseError(
        'auth/requests-from-referer-https://asiste-qr.vercel.app-are-blocked.',
        'Requests from referer are blocked.',
      ),
    ),
    DOMAIN,
  )
  assert.equal(
    translateAuthError(new FirebaseError('auth/app-not-authorized', 'Not authorized.')),
    DOMAIN,
  )
  assert.equal(
    translateAuthError(new FirebaseError('auth/unauthorized-domain', 'Not authorized.')),
    DOMAIN,
  )
})

test('mantiene los mensajes existentes de credenciales', () => {
  assert.equal(
    translateAuthError(new FirebaseError('auth/invalid-credential', 'Invalid credential.')),
    'Correo o contraseña incorrectos.',
  )
  assert.equal(
    translateAuthError(new FirebaseError('auth/too-many-requests', 'Too many requests.')),
    'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.',
  )
})
