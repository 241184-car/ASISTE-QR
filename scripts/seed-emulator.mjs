import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { attendanceDocId, enrollmentDocId, sessionDocId } from '../src/shared/models/ids.ts'

const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST
const projectId =
  process.env.GCLOUD_PROJECT ||
  process.env.FIREBASE_PROJECT_ID ||
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID

function abort(message) {
  console.error(`\n[seed] ${message}\n`)
  process.exit(1)
}

if (!firestoreHost) {
  abort(
    'Falta FIRESTORE_EMULATOR_HOST. Ejecuta: firebase emulators:exec --project demo-asiste-qr --only auth,firestore "node scripts/seed-emulator.mjs"',
  )
}

if (!projectId || !projectId.startsWith('demo-')) {
  abort(
    `El proyecto "${projectId ?? 'desconocido'}" no es un proyecto demo-*. El sembrado se niega a tocar producción.`,
  )
}

const DEMO_PASSWORD = 'Demo-AsisteQR-2026!'
const LIMA_TZ = 'America/Lima'

const IDS = {
  admin: 'demo-admin-0001',
  teacher: 'demo-docente-0001',
  student1: 'demo-estudiante-0001',
  student2: 'demo-estudiante-0002',
  course: 'demo-curso-0001',
  schedule: 'demo-horario-0001',
  dateKey: '2026-04-06',
}

const app = initializeApp({ projectId }, `seed-${Date.now()}`)
const db = getFirestore(app)
const auth = getAuth(app)

const enrollment1 = enrollmentDocId(IDS.course, IDS.student1)
const enrollment2 = enrollmentDocId(IDS.course, IDS.student2)
const sessionId = sessionDocId(IDS.schedule, IDS.dateKey)

async function ensureAuthUser({ uid, email, role, displayName }) {
  try {
    await auth.getUser(uid)
  } catch {
    await auth.createUser({ uid, email, password: DEMO_PASSWORD, displayName, emailVerified: true })
  }
  await auth.setCustomUserClaims(uid, { role })
}

async function main() {
  const people = [
    {
      uid: IDS.admin,
      email: 'admin@demo.asiste.test',
      role: 'administrador',
      name: 'Administrador DEMO',
    },
    { uid: IDS.teacher, email: 'docente@demo.asiste.test', role: 'docente', name: 'Docente DEMO' },
    {
      uid: IDS.student1,
      email: 'estudiante1@demo.asiste.test',
      role: 'estudiante',
      name: 'Estudiante Uno DEMO',
    },
    {
      uid: IDS.student2,
      email: 'estudiante2@demo.asiste.test',
      role: 'estudiante',
      name: 'Estudiante Dos DEMO',
    },
  ]

  if (authHost) {
    for (const person of people) {
      await ensureAuthUser({
        uid: person.uid,
        email: person.email,
        role: person.role,
        displayName: person.name,
      })
    }
  }

  const now = FieldValue.serverTimestamp()
  const batch = db.batch()

  for (const person of people) {
    batch.set(db.collection('users').doc(person.uid), {
      uid: person.uid,
      fullName: person.name,
      email: person.email,
      role: person.role,
      status: 'activo',
      emailVerified: true,
      legacyId: null,
      createdAt: now,
      updatedAt: now,
    })
  }

  batch.set(db.collection('teachers').doc(IDS.teacher), {
    uid: IDS.teacher,
    code: 'DOC-DEMO-01',
    fullName: 'Docente DEMO',
    email: 'docente@demo.asiste.test',
    department: 'Ingeniería de Sistemas',
    status: 'activo',
    legacyId: null,
    createdAt: now,
    updatedAt: now,
  })

  const students = [
    {
      uid: IDS.student1,
      code: '2026-DEMO-01',
      name: 'Estudiante Uno DEMO',
      email: 'estudiante1@demo.asiste.test',
    },
    {
      uid: IDS.student2,
      code: '2026-DEMO-02',
      name: 'Estudiante Dos DEMO',
      email: 'estudiante2@demo.asiste.test',
    },
  ]

  for (const student of students) {
    batch.set(db.collection('students').doc(student.uid), {
      uid: student.uid,
      code: student.code,
      fullName: student.name,
      email: student.email,
      program: 'Ingeniería de Sistemas',
      status: 'activo',
      legacyId: null,
      createdAt: now,
      updatedAt: now,
    })
  }

  batch.set(db.collection('courses').doc(IDS.course), {
    code: 'AIS63-DEMO',
    name: 'Gerencia de Proyectos TI (DEMO)',
    period: '2026-1',
    cycle: 'IX',
    section: 'A',
    teacherUid: IDS.teacher,
    status: 'activo',
    createdAt: now,
    updatedAt: now,
  })

  batch.set(db.collection('enrollments').doc(enrollment1), {
    courseId: IDS.course,
    studentId: IDS.student1,
    teacherUid: IDS.teacher,
    status: 'activo',
    enrolledAt: now,
    createdAt: now,
    updatedAt: now,
  })

  batch.set(db.collection('enrollments').doc(enrollment2), {
    courseId: IDS.course,
    studentId: IDS.student2,
    teacherUid: IDS.teacher,
    status: 'activo',
    enrolledAt: now,
    createdAt: now,
    updatedAt: now,
  })

  batch.set(db.collection('schedules').doc(IDS.schedule), {
    courseId: IDS.course,
    dayOfWeek: 1,
    startTime: '08:00',
    endTime: '10:00',
    classroom: 'A-201',
    validFrom: '2026-03-30',
    validTo: null,
    status: 'activo',
    createdAt: now,
    updatedAt: now,
  })

  batch.set(db.collection('sessions').doc(sessionId), {
    courseId: IDS.course,
    scheduleId: IDS.schedule,
    teacherUid: IDS.teacher,
    dateKey: IDS.dateKey,
    startsAt: new Date(`${IDS.dateKey}T08:00:00-05:00`),
    closesAt: new Date(`${IDS.dateKey}T10:00:00-05:00`),
    status: 'activa',
    openedBy: IDS.teacher,
    closedAt: null,
    createdAt: now,
    updatedAt: now,
  })

  batch.set(db.collection('attendance').doc(attendanceDocId(sessionId, IDS.student1)), {
    sessionId,
    courseId: IDS.course,
    studentId: IDS.student1,
    teacherUid: IDS.teacher,
    status: 'presente',
    origin: 'manual',
    markedAt: now,
    validatedBy: IDS.teacher,
    createdAt: now,
  })

  batch.set(db.collection('attendance').doc(attendanceDocId(sessionId, IDS.student2)), {
    sessionId,
    courseId: IDS.course,
    studentId: IDS.student2,
    teacherUid: IDS.teacher,
    status: 'tardanza',
    origin: 'manual',
    markedAt: now,
    validatedBy: IDS.teacher,
    createdAt: now,
  })

  batch.set(db.collection('notifications').doc('demo-notificacion-0001'), {
    userUid: IDS.student1,
    title: 'Bienvenido a ASISTE QR',
    body: 'Este es un dato de demostración generado en el emulador.',
    type: 'sistema',
    read: false,
    createdAt: now,
  })

  batch.set(db.collection('settings').doc('attendance'), {
    presentMinutes: 10,
    lateMinutes: 10,
    qrWindowSeconds: 30,
    timezone: LIMA_TZ,
    updatedAt: now,
  })

  await batch.commit()

  console.log('\n[seed] Datos DEMO sembrados en el emulador (nunca en producción).')
  console.log(`[seed] Proyecto: ${projectId}`)
  console.log(`[seed] Usuarios: ${people.map((p) => `${p.email} (${p.role})`).join(', ')}`)
  console.log(`[seed] Contraseña DEMO: definida en scripts/seed-emulator.mjs`)
  console.log(`[seed] Curso: ${IDS.course} · Sesión: ${sessionId}`)
  console.log(
    `[seed] Auth emulator: ${authHost ? 'sí (custom claims asignados)' : 'no (solo Firestore)'}\n`,
  )
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('[seed] Error:', error.message)
    process.exit(1)
  })
