import { readFileSync } from 'node:fs'
import test, { after } from 'node:test'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'

const PROJECT_ID = 'demo-asiste-qr'

const testEnv = await initializeTestEnvironment({
  projectId: PROJECT_ID,
  firestore: {
    rules: readFileSync('firestore.rules', 'utf8'),
  },
})

const UIDS = {
  admin: 'admin-1',
  teacher: 'docente-1',
  teacherOther: 'docente-2',
  student: 'estudiante-1',
  studentOther: 'estudiante-2',
  newcomer: 'nuevo-1',
}

const COURSE = 'curso-01'
const COURSE_OTHER = 'curso-02'
const SCHEDULE = 'horario-01'
const SESSION = `${SCHEDULE}_2026-04-06`
const ATTENDANCE = `${SESSION}_${UIDS.student}`
const ATTENDANCE_OTHER = `horario-02_2026-04-06_${UIDS.studentOther}`
const ENROLLMENT = `${COURSE}_${UIDS.student}`
const NOTIFICATION = 'notif-1'

const stamp = new Date('2026-04-06T12:00:00Z')

function userDoc(uid, role) {
  return {
    uid,
    fullName: `Usuario ${uid}`,
    email: `${uid}@asiste.test`,
    role,
    status: 'activo',
    emailVerified: true,
    legacyId: null,
    createdAt: stamp,
    updatedAt: stamp,
  }
}

console.log('Sembrando datos de prueba en el emulador…')

await testEnv.withSecurityRulesDisabled(async (context) => {
  const db = context.firestore()

  await setDoc(doc(db, 'users', UIDS.admin), userDoc(UIDS.admin, 'administrador'))
  await setDoc(doc(db, 'users', UIDS.teacher), userDoc(UIDS.teacher, 'docente'))
  await setDoc(doc(db, 'users', UIDS.teacherOther), userDoc(UIDS.teacherOther, 'docente'))
  await setDoc(doc(db, 'users', UIDS.student), userDoc(UIDS.student, 'estudiante'))
  await setDoc(doc(db, 'users', UIDS.studentOther), userDoc(UIDS.studentOther, 'estudiante'))

  await setDoc(doc(db, 'students', UIDS.student), {
    uid: UIDS.student,
    code: '20260001',
    fullName: 'Estudiante Uno',
    email: `${UIDS.student}@asiste.test`,
    program: 'Ingeniería de Sistemas',
    status: 'activo',
    legacyId: null,
    createdAt: stamp,
    updatedAt: stamp,
  })
  await setDoc(doc(db, 'students', UIDS.studentOther), {
    uid: UIDS.studentOther,
    code: '20260002',
    fullName: 'Estudiante Dos',
    email: `${UIDS.studentOther}@asiste.test`,
    program: 'Ingeniería de Sistemas',
    status: 'activo',
    legacyId: null,
    createdAt: stamp,
    updatedAt: stamp,
  })

  await setDoc(doc(db, 'teachers', UIDS.teacher), {
    uid: UIDS.teacher,
    code: 'DOC001',
    fullName: 'Docente Uno',
    email: `${UIDS.teacher}@asiste.test`,
    department: 'Sistemas',
    status: 'activo',
    legacyId: null,
    createdAt: stamp,
    updatedAt: stamp,
  })
  await setDoc(doc(db, 'teachers', UIDS.teacherOther), {
    uid: UIDS.teacherOther,
    code: 'DOC002',
    fullName: 'Docente Dos',
    email: `${UIDS.teacherOther}@asiste.test`,
    department: 'Sistemas',
    status: 'activo',
    legacyId: null,
    createdAt: stamp,
    updatedAt: stamp,
  })

  await setDoc(doc(db, 'courses', COURSE), {
    code: 'AIS63',
    name: 'Gerencia de Proyectos TI',
    period: '2026-1',
    cycle: 'IX',
    section: 'A',
    teacherUid: UIDS.teacher,
    status: 'activo',
    createdAt: stamp,
    updatedAt: stamp,
  })
  await setDoc(doc(db, 'courses', COURSE_OTHER), {
    code: 'AIS99',
    name: 'Curso de otro docente',
    period: '2026-1',
    cycle: 'IX',
    section: 'B',
    teacherUid: UIDS.teacherOther,
    status: 'activo',
    createdAt: stamp,
    updatedAt: stamp,
  })

  await setDoc(doc(db, 'enrollments', ENROLLMENT), {
    courseId: COURSE,
    studentId: UIDS.student,
    teacherUid: UIDS.teacher,
    status: 'activo',
    enrolledAt: stamp,
    createdAt: stamp,
    updatedAt: stamp,
  })

  await setDoc(doc(db, 'schedules', SCHEDULE), {
    courseId: COURSE,
    dayOfWeek: 1,
    startTime: '08:00',
    endTime: '10:00',
    classroom: 'A-201',
    validFrom: '2026-03-30',
    validTo: null,
    status: 'activo',
    createdAt: stamp,
    updatedAt: stamp,
  })

  await setDoc(doc(db, 'sessions', SESSION), {
    courseId: COURSE,
    scheduleId: SCHEDULE,
    teacherUid: UIDS.teacher,
    dateKey: '2026-04-06',
    startsAt: stamp,
    closesAt: stamp,
    status: 'activa',
    openedBy: UIDS.teacher,
    closedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
  })

  await setDoc(doc(db, 'attendance', ATTENDANCE), {
    sessionId: SESSION,
    courseId: COURSE,
    studentId: UIDS.student,
    teacherUid: UIDS.teacher,
    status: 'presente',
    origin: 'qr',
    markedAt: stamp,
    validatedBy: UIDS.teacher,
    createdAt: stamp,
  })
  await setDoc(doc(db, 'attendance', ATTENDANCE_OTHER), {
    sessionId: `horario-02_2026-04-06`,
    courseId: COURSE_OTHER,
    studentId: UIDS.studentOther,
    teacherUid: UIDS.teacherOther,
    status: 'presente',
    origin: 'manual',
    markedAt: stamp,
    validatedBy: UIDS.teacherOther,
    createdAt: stamp,
  })

  await setDoc(doc(db, 'notifications', NOTIFICATION), {
    userUid: UIDS.student,
    title: 'Bienvenido',
    body: 'Notificación de prueba',
    type: 'sistema',
    read: false,
    createdAt: stamp,
  })

  await setDoc(doc(db, 'settings', 'attendance'), {
    presentMinutes: 10,
    lateMinutes: 10,
    qrWindowSeconds: 30,
    timezone: 'America/Lima',
    updatedAt: stamp,
  })

  await setDoc(doc(db, 'qrRateLimits', UIDS.student), {
    windowStartedAt: stamp,
    count: 1,
    updatedAt: stamp,
  })
})

function dbFor(uid, role) {
  return testEnv
    .authenticatedContext(uid, {
      role,
      email: `${uid}@asiste.test`,
      email_verified: true,
    })
    .firestore()
}

const anonDb = () => testEnv.unauthenticatedContext().firestore()
const adminDb = () => dbFor(UIDS.admin, 'administrador')
const teacherDb = () => dbFor(UIDS.teacher, 'docente')
const teacherOtherDb = () => dbFor(UIDS.teacherOther, 'docente')
const studentDb = () => dbFor(UIDS.student, 'estudiante')
const studentOtherDb = () => dbFor(UIDS.studentOther, 'estudiante')

// ---------------------------------------------------------------------------
// users
// ---------------------------------------------------------------------------

test('anónimo no puede leer perfiles', async () => {
  await assertFails(getDoc(doc(anonDb(), 'users', UIDS.student)))
})

test('el estudiante lee su propio perfil', async () => {
  await assertSucceeds(getDoc(doc(studentDb(), 'users', UIDS.student)))
})

test('el estudiante no puede leer el perfil de otro', async () => {
  await assertFails(getDoc(doc(studentDb(), 'users', UIDS.studentOther)))
})

test('el administrador lee cualquier perfil', async () => {
  await assertSucceeds(getDoc(doc(adminDb(), 'users', UIDS.student)))
})

test('el registro público crea su perfil como estudiante', async () => {
  const db = testEnv
    .authenticatedContext(UIDS.newcomer, {
      email: `${UIDS.newcomer}@asiste.test`,
      email_verified: false,
    })
    .firestore()

  await assertSucceeds(
    setDoc(doc(db, 'users', UIDS.newcomer), {
      uid: UIDS.newcomer,
      fullName: 'Nuevo Estudiante',
      email: `${UIDS.newcomer}@asiste.test`,
      role: 'estudiante',
      status: 'activo',
      emailVerified: false,
      legacyId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  )
})

test('el registro público no puede autoproclamarse administrador', async () => {
  const uid = 'intruso-1'
  const db = testEnv
    .authenticatedContext(uid, {
      email: `${uid}@asiste.test`,
      email_verified: false,
    })
    .firestore()

  await assertFails(
    setDoc(doc(db, 'users', uid), {
      uid,
      fullName: 'Intruso',
      email: `${uid}@asiste.test`,
      role: 'administrador',
      status: 'activo',
      emailVerified: false,
      legacyId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  )
})

test('el registro público no puede falsificar el correo', async () => {
  const uid = 'intruso-2'
  const db = testEnv
    .authenticatedContext(uid, {
      email: `${uid}@asiste.test`,
      email_verified: false,
    })
    .firestore()

  await assertFails(
    setDoc(doc(db, 'users', uid), {
      uid,
      fullName: 'Intruso',
      email: 'otro@asiste.test',
      role: 'estudiante',
      status: 'activo',
      emailVerified: false,
      legacyId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  )
})

test('el registro público crea docentes pendientes de aprobación', async () => {
  const uid = 'docente-pendiente-1'
  const email = `${uid}@asiste.test`
  const db = testEnv
    .authenticatedContext(uid, {
      email,
      email_verified: false,
    })
    .firestore()

  await assertSucceeds(
    setDoc(doc(db, 'users', uid), {
      uid,
      fullName: 'Docente Pendiente',
      email,
      role: 'docente',
      status: 'pendiente',
      emailVerified: false,
      legacyId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  )
})

test('el registro público no puede activar un docente sin aprobación', async () => {
  const uid = 'docente-activo-1'
  const email = `${uid}@asiste.test`
  const db = testEnv
    .authenticatedContext(uid, {
      email,
      email_verified: false,
    })
    .firestore()

  await assertFails(
    setDoc(doc(db, 'users', uid), {
      uid,
      fullName: 'Docente Activo',
      email,
      role: 'docente',
      status: 'activo',
      emailVerified: false,
      legacyId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  )
})

test('el registro público no puede crear administradores ni monitores', async () => {
  for (const [uid, role, status] of [
    ['intruso-admin-1', 'administrador', 'activo'],
    ['intruso-monitor-1', 'monitor', 'pendiente'],
  ]) {
    const email = `${uid}@asiste.test`
    const db = testEnv
      .authenticatedContext(uid, {
        email,
        email_verified: false,
      })
      .firestore()
    await assertFails(
      setDoc(doc(db, 'users', uid), {
        uid,
        fullName: 'Intruso',
        email,
        role,
        status,
        emailVerified: false,
        legacyId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    )
  }
})

test('el administrador puede marcar una cuenta como pendiente', async () => {
  const uid = 'docente-pendiente-admin-1'
  const email = `${uid}@asiste.test`
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'users', uid), {
      ...userDoc(uid, 'docente'),
      email,
      status: 'pendiente',
    })
  })
  await assertSucceeds(
    updateDoc(doc(adminDb(), 'users', uid), {
      status: 'pendiente',
      updatedAt: serverTimestamp(),
    }),
  )
})

test('el estudiante puede cambiar su nombre', async () => {
  await assertSucceeds(
    updateDoc(doc(studentDb(), 'users', UIDS.student), {
      fullName: 'Estudiante Uno Actualizado',
      updatedAt: serverTimestamp(),
    }),
  )
})

test('el estudiante no puede cambiar su rol', async () => {
  await assertFails(
    updateDoc(doc(studentDb(), 'users', UIDS.student), {
      role: 'administrador',
      updatedAt: serverTimestamp(),
    }),
  )
})

test('el estudiante no puede vaciar su nombre', async () => {
  await assertFails(
    updateDoc(doc(studentDb(), 'users', UIDS.student), {
      fullName: '',
      updatedAt: serverTimestamp(),
    }),
  )
})

test('el registro público no puede marcarse como verificado', async () => {
  const uid = 'intruso-3'
  const db = testEnv
    .authenticatedContext(uid, {
      email: `${uid}@asiste.test`,
      email_verified: false,
    })
    .firestore()

  await assertFails(
    setDoc(doc(db, 'users', uid), {
      uid,
      fullName: 'Intruso',
      email: `${uid}@asiste.test`,
      role: 'estudiante',
      status: 'activo',
      emailVerified: true,
      legacyId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  )
})

test('el administrador corrige el rol de un usuario', async () => {
  await assertSucceeds(
    updateDoc(doc(adminDb(), 'users', UIDS.studentOther), {
      role: 'docente',
      status: 'activo',
      updatedAt: serverTimestamp(),
    }),
  )
})

test('el administrador no puede asignar un rol inexistente', async () => {
  await assertFails(
    updateDoc(doc(adminDb(), 'users', UIDS.studentOther), {
      role: 'superadmin',
      updatedAt: serverTimestamp(),
    }),
  )
})

// ---------------------------------------------------------------------------
// Catálogo académico y escrituras
// ---------------------------------------------------------------------------

test('un usuario autenticado lee cursos y horarios del catálogo', async () => {
  await assertSucceeds(getDoc(doc(studentDb(), 'courses', COURSE)))
  await assertSucceeds(getDoc(doc(studentDb(), 'schedules', SCHEDULE)))
  await assertSucceeds(getDoc(doc(studentDb(), 'sessions', SESSION)))
})

test('un anónimo no puede leer el catálogo', async () => {
  await assertFails(getDoc(doc(anonDb(), 'courses', COURSE)))
})

test('el estudiante no puede escribir cursos ni sesiones', async () => {
  await assertFails(updateDoc(doc(studentDb(), 'courses', COURSE), { name: 'Curso alterado' }))
  await assertFails(updateDoc(doc(studentDb(), 'sessions', SESSION), { status: 'cerrada' }))
})

test('versiones, calendario, excepciones y auditoría solo se gestionan en servidor', async () => {
  const paths = [
    ['scheduleVersions', `${SCHEDULE}_v2`],
    ['academicCalendar', 'feriado-2027-01-01'],
    ['scheduleExceptions', `${SCHEDULE}_2027-01-04`],
    ['scheduleAudit', `${SCHEDULE}_v2`],
  ]

  for (const [collectionName, id] of paths) {
    await assertFails(getDoc(doc(teacherDb(), collectionName, id)))
    await assertFails(
      setDoc(doc(adminDb(), collectionName, id), {
        scheduleId: SCHEDULE,
        dateKey: '2027-01-04',
      }),
    )
  }
})

// ---------------------------------------------------------------------------
// Matrículas
// ---------------------------------------------------------------------------

test('el estudiante lee su propia matrícula', async () => {
  await assertSucceeds(getDoc(doc(studentDb(), 'enrollments', ENROLLMENT)))
})

test('otro estudiante no lee una matrícula ajena', async () => {
  await assertFails(getDoc(doc(studentOtherDb(), 'enrollments', ENROLLMENT)))
})

test('el docente del curso lee sus matrículas', async () => {
  await assertSucceeds(getDoc(doc(teacherDb(), 'enrollments', ENROLLMENT)))
})

test('otro docente no lee matrículas ajenas', async () => {
  await assertFails(getDoc(doc(teacherOtherDb(), 'enrollments', ENROLLMENT)))
})

test('nadie crea matrículas desde el cliente', async () => {
  await assertFails(
    setDoc(doc(studentDb(), 'enrollments', `${COURSE}_${UIDS.studentOther}`), {
      courseId: COURSE,
      studentId: UIDS.studentOther,
      teacherUid: UIDS.teacher,
      status: 'activo',
      enrolledAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  )
})

// ---------------------------------------------------------------------------
// Asistencia
// ---------------------------------------------------------------------------

test('el estudiante lee su propia asistencia', async () => {
  await assertSucceeds(getDoc(doc(studentDb(), 'attendance', ATTENDANCE)))
})

test('un estudiante no lee la asistencia de otro', async () => {
  await assertFails(getDoc(doc(studentDb(), 'attendance', ATTENDANCE_OTHER)))
})

test('el docente del curso lee la asistencia de su curso', async () => {
  await assertSucceeds(getDoc(doc(teacherDb(), 'attendance', ATTENDANCE)))
})

test('otro docente no lee asistencias ajenas', async () => {
  await assertFails(getDoc(doc(teacherOtherDb(), 'attendance', ATTENDANCE)))
})

test('ningún estudiante escribe su asistencia', async () => {
  await assertFails(
    setDoc(doc(studentDb(), 'attendance', `${SESSION}_${UIDS.studentOther}`), {
      sessionId: SESSION,
      courseId: COURSE,
      studentId: UIDS.studentOther,
      teacherUid: UIDS.teacher,
      status: 'presente',
      origin: 'qr',
      markedAt: serverTimestamp(),
      validatedBy: UIDS.studentOther,
      createdAt: serverTimestamp(),
    }),
  )
})

test('el docente consulta la asistencia de su sesión con ámbito propio', async () => {
  const own = query(
    collection(teacherDb(), 'attendance'),
    where('teacherUid', '==', UIDS.teacher),
    where('sessionId', '==', SESSION),
  )
  await assertSucceeds(getDocs(own))

  const foreign = query(
    collection(teacherDb(), 'attendance'),
    where('teacherUid', '==', UIDS.teacherOther),
    where('sessionId', '==', SESSION),
  )
  await assertFails(getDocs(foreign))
})

test('los contadores del límite QR son inaccesibles desde el cliente', async () => {
  await assertFails(getDoc(doc(studentDb(), 'qrRateLimits', UIDS.student)))
  await assertFails(
    setDoc(doc(teacherDb(), 'qrRateLimits', UIDS.teacher), {
      windowStartedAt: serverTimestamp(),
      count: 0,
    }),
  )
})

// ---------------------------------------------------------------------------
// Notificaciones y configuración
// ---------------------------------------------------------------------------

test('el estudiante lee su notificación pero no la ajena', async () => {
  await assertSucceeds(getDoc(doc(studentDb(), 'notifications', NOTIFICATION)))
  await assertFails(getDoc(doc(studentOtherDb(), 'notifications', NOTIFICATION)))
})

test('el estudiante marca como leída su notificación', async () => {
  await assertSucceeds(updateDoc(doc(studentDb(), 'notifications', NOTIFICATION), { read: true }))
})

test('el estudiante no puede alterar el contenido de la notificación', async () => {
  await assertFails(
    updateDoc(doc(studentDb(), 'notifications', NOTIFICATION), { title: 'Alterado' }),
  )
})

test('la configuración es legible pero no escribible desde el cliente', async () => {
  await assertSucceeds(getDoc(doc(studentDb(), 'settings', 'attendance')))
  await assertFails(updateDoc(doc(studentDb(), 'settings', 'attendance'), { presentMinutes: 60 }))
})

after(async () => {
  await testEnv.cleanup()
})
