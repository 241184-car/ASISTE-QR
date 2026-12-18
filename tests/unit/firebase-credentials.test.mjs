import assert from 'node:assert/strict'
import { createPrivateKey, generateKeyPairSync } from 'node:crypto'
import test from 'node:test'
import {
  normalizePrivateKey,
  parseServiceAccountJson,
  readServiceAccountFromEnv,
  ServiceAccountError,
} from '../../src/backend/lib/firebase/service-account.ts'

// Clave ficticia: estas pruebas solo validan normalización y forma PEM.
const PEM =
  '-----BEGIN PRIVATE KEY-----\nMIIBVAIBADANBgkqhkiG9w0BAQEFAASCAT4wggE6AgEAAkEA\n-----END PRIVATE KEY-----'

const account = {
  type: 'service_account',
  project_id: 'asiste-qr',
  client_email: 'servicio@asiste-qr.iam.gserviceaccount.com',
  private_key: PEM,
}

test('normaliza claves privadas con saltos escapados o CRLF', () => {
  assert.equal(normalizePrivateKey('linea1\\nlinea2'), 'linea1\nlinea2\n')
  assert.equal(normalizePrivateKey('linea1\r\nlinea2'), 'linea1\nlinea2\n')
  assert.equal(normalizePrivateKey('linea1\\r\\nlinea2\\n'), 'linea1\nlinea2\n')
  assert.equal(normalizePrivateKey('"linea1\\nlinea2"'), 'linea1\nlinea2\n')
})

test('parsea el JSON plano de la cuenta de servicio', () => {
  const parsed = parseServiceAccountJson(JSON.stringify(account))
  assert.equal(parsed.projectId, 'asiste-qr')
  assert.equal(parsed.clientEmail, account.client_email)
  assert.equal(parsed.privateKey, PEM + '\n')
})

test('parsea JSON con claves privadas doblemente escapadas', () => {
  const raw = `{"project_id":"asiste-qr","client_email":"servicio@asiste-qr.iam.gserviceaccount.com","private_key":"-----BEGIN PRIVATE KEY-----\\\\nMIIBVAIB\\\\n-----END PRIVATE KEY-----"}`
  const parsed = parseServiceAccountJson(raw)
  assert.match(parsed.privateKey, /-----BEGIN PRIVATE KEY-----\nMIIBVAIB\n/)
})

test('parsea JSON stringificado y JSON con comillas envolventes', () => {
  const doubleEncoded = JSON.stringify(JSON.stringify(account))
  assert.equal(parseServiceAccountJson(doubleEncoded).clientEmail, account.client_email)

  const wrapped = `'${JSON.stringify(account)}'`
  assert.equal(parseServiceAccountJson(wrapped).projectId, 'asiste-qr')
})

test('acepta claves en camelCase', () => {
  const parsed = parseServiceAccountJson(
    JSON.stringify({
      projectId: 'asiste-qr',
      clientEmail: account.client_email,
      privateKey: PEM,
    }),
  )
  assert.equal(parsed.projectId, 'asiste-qr')
  assert.equal(parsed.clientEmail, account.client_email)
})

test('rechaza credenciales incompletas sin filtrar su contenido', () => {
  assert.throws(
    () => parseServiceAccountJson('no-es-json'),
    (error) => {
      assert.ok(error instanceof ServiceAccountError)
      assert.match(error.message, /no contiene JSON válido/)
      return true
    },
  )

  assert.throws(
    () =>
      parseServiceAccountJson(
        JSON.stringify({ project_id: 'asiste-qr', client_email: account.client_email }),
      ),
    (error) => {
      assert.ok(error instanceof ServiceAccountError)
      assert.match(error.message, /no incluye private_key/)
      return true
    },
  )

  assert.throws(
    () =>
      parseServiceAccountJson(
        JSON.stringify({
          project_id: 'asiste-qr',
          client_email: account.client_email,
          private_key: 'clave-en-base64',
        }),
      ),
    (error) => {
      assert.ok(error instanceof ServiceAccountError)
      assert.match(error.message, /no parece una clave PEM/)
      assert.ok(!error.message.includes('clave-en-base64'))
      return true
    },
  )
})

test('la clave normalizada es un PEM válido para OpenSSL', () => {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  })

  // Caso real de Vercel: la clave guardada con `\n` literales en el JSON.
  const escapedKey = privateKey.replace(/\n/g, '\\n')
  const raw = JSON.stringify({
    ...account,
    private_key: escapedKey,
  })
  const parsed = parseServiceAccountJson(raw)
  assert.doesNotThrow(() => createPrivateKey(parsed.privateKey))

  // Caso con la clave ya normalizada pero con CRLF.
  const crlf = privateKey.replace(/\n/g, '\r\n')
  assert.doesNotThrow(() => createPrivateKey(normalizePrivateKey(crlf)))
})

test('usa FIREBASE_CLIENT_EMAIL y FIREBASE_PRIVATE_KEY como alternativa', () => {
  const credentials = readServiceAccountFromEnv({
    FIREBASE_CLIENT_EMAIL: account.client_email,
    FIREBASE_PRIVATE_KEY: PEM.replace(/\n/g, '\\n'),
    FIREBASE_PROJECT_ID: 'asiste-qr',
  })
  assert.ok(credentials)
  assert.equal(credentials.source, 'split-env')
  assert.equal(credentials.account.projectId, 'asiste-qr')
  assert.equal(credentials.account.clientEmail, account.client_email)
  assert.equal(credentials.account.privateKey, PEM + '\n')

  assert.equal(readServiceAccountFromEnv({}), null)
})

test('exige ambas variables separadas o ninguna', () => {
  assert.throws(
    () =>
      readServiceAccountFromEnv({
        FIREBASE_CLIENT_EMAIL: account.client_email,
      }),
    (error) => {
      assert.ok(error instanceof ServiceAccountError)
      assert.match(error.message, /FIREBASE_CLIENT_EMAIL y FIREBASE_PRIVATE_KEY/)
      return true
    },
  )

  assert.throws(
    () =>
      readServiceAccountFromEnv({
        FIREBASE_PRIVATE_KEY: PEM,
      }),
    /deben configurarse juntas/,
  )
})
