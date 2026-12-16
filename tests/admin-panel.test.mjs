import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import test, { after, before } from 'node:test'
import { fileURLToPath } from 'node:url'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'

const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST
const localHost = /^(localhost|127\.0\.0\.1):\d+$/
assert.ok(
  projectId?.startsWith('demo-') &&
    localHost.test(authHost ?? '') &&
    localHost.test(firestoreHost ?? ''),
  'Usa exclusivamente emuladores locales y un proyecto demo-*.',
)
const app = initializeApp({ projectId })
const db = getFirestore(app)
const auth = getAuth(app)
const suffix = Date.now().toString(36)
const password = 'ClaveEmulador2026!'
let next
let base
let output = ''
let admin
let teacher
let student
let suspended

async function seedAccount(role, label, status = 'activo') {
  const uid = label + '-' + suffix
  const email = uid + '@asiste.test'
  await auth.createUser({ uid, email, password, emailVerified: true })
  await auth.setCustomUserClaims(uid, { role })
  await db.collection('users').doc(uid).set({
    uid,
    email,
    fullName: label,
    role,
    status,
    legacyId: null,
    emailVerified: true,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  })
  const response = await fetch(
    'http://' +
      authHost +
      '/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  )
  assert.equal(response.status, 200)
  return { uid, token: (await response.json()).idToken }
}

async function call(account, resource, data) {
  const response = await fetch(base + '/api/admin/panel' + (resource ? '?' + resource : ''), {
    method: data ? 'POST' : 'GET',
    headers: {
      ...(account && { Authorization: 'Bearer ' + account.token }),
      ...(data && { 'Content-Type': 'application/json' }),
    },
    body: data ? JSON.stringify(data) : undefined,
  })
  assert.match(response.headers.get('cache-control'), /no-store/)
  return { status: response.status, body: await response.json() }
}

before(
  async () => {
    const socket = createServer()
    socket.listen(0, '127.0.0.1')
    await once(socket, 'listening')
    const { port } = socket.address()
    await new Promise((resolve) => socket.close(resolve))
    base = 'http://127.0.0.1:' + port
    next = spawn(
      process.execPath,
      [
        fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url)),
        'start',
        '--hostname',
        '127.0.0.1',
        '--port',
        String(port),
      ],
      {
        env: {
          ...process.env,
          FIREBASE_PROJECT_ID: projectId,
          FIREBASE_SERVICE_ACCOUNT_JSON: '',
          GOOGLE_APPLICATION_CREDENTIALS: '',
          NEXT_TELEMETRY_DISABLED: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      },
    )
    next.stdout.on('data', (chunk) => {
      output += chunk
    })
    next.stderr.on('data', (chunk) => {
      output += chunk
    })
    ;[admin, teacher, student, suspended] = await Promise.all([
      seedAccount('administrador', 'admin'),
      seedAccount('docente', 'docente'),
      seedAccount('estudiante', 'estudiante'),
      seedAccount('administrador', 'suspendido', 'suspendido'),
    ])
    for (let attempt = 0; attempt < 60 && next.exitCode === null; attempt++) {
      const response = await fetch(base + '/panel').catch(() => null)
      if (response?.ok) return
      await delay(250)
    }
    assert.fail('Next.js no arrancó. Ejecuta pnpm build antes de la prueba.\n' + output)
  },
  { timeout: 45_000 },
)

after(async () => {
  next?.kill()
  await deleteApp(app)
})

test('protege lectura y escritura con token verificado, rol y estado', async () => {
  assert.equal((await call(null, 'resource=users')).status, 401)
  assert.equal((await call({ token: 'invalid' }, 'resource=users')).status, 401)
  for (const actor of [teacher, student, suspended]) {
    assert.equal((await call(actor, 'resource=users')).status, 403)
    assert.equal((await call(actor, '', { operation: 'settings', presentMinutes: 12 })).status, 403)
  }
  const users = await call(admin, 'resource=users')
  assert.equal(users.status, 200)
  assert.ok(users.body.rows.some((row) => row.id === student.uid))
  assert.equal((await call(admin, 'resource=private')).status, 400)
})

test('guarda perfiles, crea curso y matricula sin duplicar reintentos', async () => {
  for (const [account, kind] of [
    [teacher, 'teachers'],
    [student, 'students'],
  ]) {
    const payload = {
      operation: 'profile',
      uid: account.uid,
      kind,
      code: 'PRUEBA',
      area: 'Sistemas',
    }
    assert.equal((await call(admin, '', payload)).status, 200)
    const result = await call(admin, 'resource=' + kind)
    assert.ok(result.body.rows.some((row) => row.id === account.uid))
  }
  const mismatch = await call(admin, '', {
    operation: 'profile',
    uid: student.uid,
    kind: 'teachers',
    code: 'X',
    area: 'X',
  })
  assert.equal(mismatch.status, 409)
  const courseId = 'curso-' + suffix
  const course = {
    operation: 'course',
    requestId: courseId,
    code: 'INF-01',
    name: 'Curso de ensayo',
    period: '2026-2',
    teacherUid: teacher.uid,
  }
  assert.equal((await call(admin, '', course)).status, 200)
  assert.equal((await call(admin, '', course)).status, 200)
  assert.equal((await call(admin, '', { ...course, name: 'Otro curso' })).status, 409)
  const enrollment = { operation: 'enrollment', courseId, studentId: student.uid }
  assert.equal((await call(admin, '', enrollment)).status, 200)
  const repeated = await call(admin, '', enrollment)
  assert.equal(repeated.status, 200)
  assert.match(repeated.body.message, /ya está activa/)
  assert.equal((await db.collection('enrollments').where('courseId', '==', courseId).get()).size, 1)
})

test('guarda avisos y ajustes con validación del servidor', async () => {
  const notice = {
    operation: 'notification',
    requestId: 'aviso-' + suffix,
    userUid: student.uid,
    title: 'Anuncio',
    body: 'Mensaje de ensayo',
  }
  assert.equal((await call(admin, '', notice)).status, 200)
  assert.equal((await call(admin, '', notice)).status, 200)
  assert.equal(
    (await db.collection('notifications').where('userUid', '==', student.uid).get()).size,
    1,
  )
  assert.equal((await call(admin, '', { ...notice, body: 'Otro mensaje' })).status, 409)
  const settings = {
    operation: 'settings',
    presentMinutes: 12,
    lateMinutes: 8,
    qrWindowSeconds: 30,
  }
  assert.equal((await call(admin, '', { ...settings, presentMinutes: 0 })).status, 400)
  assert.equal((await call(admin, '', settings)).status, 200)
  const result = await call(admin, 'resource=settings')
  assert.equal(result.body.settings.presentMinutes, 12)
})

test('reconcilia el rol cuando el perfil administrativo cambia en Firestore', async () => {
  const promoted = await seedAccount('estudiante', 'ascendido')
  assert.equal((await call(promoted, 'resource=users')).status, 403)

  await db.collection('users').doc(promoted.uid).set({ role: 'administrador' }, { merge: true })

  const panel = await call(promoted, 'resource=users')
  assert.equal(panel.status, 200)
  assert.ok(panel.body.rows.some((row) => row.id === promoted.uid))
  assert.equal((await auth.getUser(promoted.uid)).customClaims?.role, 'administrador')
})

test('muestra, valida y regenera el código de matrícula del curso', async () => {
  const courseId = 'curso-codigo-' + suffix
  const created = await call(admin, '', {
    operation: 'course',
    requestId: courseId,
    code: 'INF-02',
    name: 'Curso con código',
    period: '2026-2',
    teacherUid: teacher.uid,
    enrollmentCode: 'ab-1234',
  })
  assert.equal(created.status, 200)
  assert.match(created.body.message, /AB1234/)

  let page = await call(admin, 'resource=courses')
  let row = page.body.rows.find((item) => item.id === courseId)
  assert.equal(row.code, 'AB1234')

  const duplicate = await call(admin, '', {
    operation: 'course',
    requestId: 'curso-duplicado-' + suffix,
    code: 'INF-03',
    name: 'Curso duplicado',
    period: '2026-2',
    teacherUid: teacher.uid,
    enrollmentCode: 'AB1234',
  })
  assert.equal(duplicate.status, 409)

  const invalid = await call(admin, '', {
    operation: 'course',
    requestId: 'curso-invalido-' + suffix,
    code: 'INF-04',
    name: 'Curso con código inválido',
    period: '2026-2',
    teacherUid: teacher.uid,
    enrollmentCode: 'x',
  })
  assert.equal(invalid.status, 400)

  const regenerated = await call(admin, '', { operation: 'regenerate-code', courseId })
  assert.equal(regenerated.status, 200)
  const newCode = /([A-Z0-9]{8})$/.exec(regenerated.body.message)?.[1]
  assert.ok(newCode)
  assert.notEqual(newCode, 'AB1234')

  page = await call(admin, 'resource=courses')
  row = page.body.rows.find((item) => item.id === courseId)
  assert.equal(row.code, newCode)
  assert.equal((await db.collection('enrollmentCodes').doc('AB1234').get()).exists, false)
  assert.equal(
    (await db.collection('enrollmentCodes').doc(newCode).get()).get('courseId'),
    courseId,
  )

  assert.equal((await call(student, '', { operation: 'regenerate-code', courseId })).status, 403)
  assert.equal(
    (await call(admin, '', { operation: 'regenerate-code', courseId: 'no-existe-' + suffix }))
      .status,
    404,
  )
})
