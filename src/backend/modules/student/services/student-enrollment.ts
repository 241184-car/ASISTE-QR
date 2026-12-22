import 'server-only'
import { createHash } from 'node:crypto'
import {
  FieldValue,
  Timestamp,
  type DocumentSnapshot,
  type Firestore,
} from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { findCoursesByEnrollmentCode } from '@/backend/lib/academic-store'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { readStudentProfile } from '@/backend/lib/identity-store'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import {
  applyEnrollment,
  type EnrollmentOutcome,
} from '@/backend/modules/academic/services/admin-commands'
import {
  applyEnrollmentSql,
  consumeEnrollmentRateLimitSql,
} from '@/backend/modules/academic/services/catalog-sql'
import { normalizeEnrollmentCode } from '@/backend/modules/academic/services/enrollment-code'
import { mapCourse, mapStudent } from '@/backend/modules/academic/services/mappers'
import { COLLECTIONS } from '@/shared/models/collections'

const STUDENT_ROLES = ['estudiante'] as const

/** Límites de intentos de matrícula por ventana deslizante fija. */
const RATE_WINDOW_MS = 10 * 60_000
const USER_MAX_ATTEMPTS = 10
const IP_MAX_ATTEMPTS = 30

function badRequest(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function hashIp(ip: string): string {
  return createHash('sha256')
    .update(ip || 'unknown')
    .digest('hex')
    .slice(0, 32)
}

function rateState(snapshot: DocumentSnapshot, nowMs: number) {
  let windowStartedMs = nowMs
  let count = 0
  if (snapshot.exists) {
    const data = snapshot.data() ?? {}
    const started = data.windowStartedAt
    const startedMs = started instanceof Timestamp ? started.toMillis() : Number.NaN
    const elapsed = nowMs - startedMs
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < RATE_WINDOW_MS) {
      windowStartedMs = startedMs
      count = typeof data.count === 'number' ? data.count : 0
    }
  }
  return { windowStartedMs, count }
}

/**
 * Limita los intentos de matrícula por estudiante y por IP. Los contadores son
 * documentos independientes que solo usa el Admin SDK y guardan la IP como hash.
 */
async function consumeEnrollmentRateLimit(
  db: Firestore,
  uid: string,
  ip: string,
  now: Date,
): Promise<void> {
  const collection = db.collection(COLLECTIONS.enrollmentRateLimits)
  const userRef = collection.doc(`user_${uid}`)
  const ipRef = collection.doc(`ip_${hashIp(ip)}`)
  const nowMs = now.getTime()

  await db.runTransaction(async (transaction) => {
    const [userSnapshot, ipSnapshot] = await transaction.getAll(userRef, ipRef)
    const userState = rateState(userSnapshot, nowMs)
    const ipState = rateState(ipSnapshot, nowMs)

    const userExceeded = userState.count + 1 > USER_MAX_ATTEMPTS
    const ipExceeded = ipState.count + 1 > IP_MAX_ATTEMPTS
    if (userExceeded || ipExceeded) {
      const state = userExceeded ? userState : ipState
      const retryAfter = Math.max(
        1,
        Math.ceil((state.windowStartedMs + RATE_WINDOW_MS - nowMs) / 1000),
      )
      throw new HttpError(
        429,
        'rate-limited',
        `Demasiados intentos de matrícula. Espera ${retryAfter} segundos antes de intentarlo de nuevo.`,
      )
    }

    transaction.set(
      userRef,
      {
        windowStartedAt: Timestamp.fromMillis(userState.windowStartedMs),
        count: userState.count + 1,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    )
    transaction.set(
      ipRef,
      {
        windowStartedAt: Timestamp.fromMillis(ipState.windowStartedMs),
        count: ipState.count + 1,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    )
  })
}

export type StudentEnrollmentResult = EnrollmentOutcome & {
  courseId: string
  courseCode: string
  courseName: string
  message: string
}

/**
 * Auto-matrícula del estudiante autenticado mediante el código del curso.
 *
 * El `studentId` siempre es `actor.uid`; el estudiante nunca puede indicar otro
 * UID. La escritura reutiliza la transacción de `enrollStudent`: ID determinista,
 * curso activo, docente asignado y perfil académico activo.
 */
export async function enrollWithCode(
  actor: ServerActor,
  input: Record<string, unknown>,
  clientIp: string,
): Promise<StudentEnrollmentResult> {
  requireRoles(actor, STUDENT_ROLES)

  const rawCode = input.code
  if (typeof rawCode !== 'string' || rawCode.length > 32) {
    badRequest('El código de matrícula es obligatorio.')
  }
  const code = normalizeEnrollmentCode(rawCode)
  if (!code) {
    badRequest('El código de matrícula debe tener entre 6 y 8 caracteres alfanuméricos.')
  }

  const db = getAdminFirestore()
  const useSql = isPostgresBackendEnabled()
  if (useSql) {
    await consumeEnrollmentRateLimitSql(actor.uid, clientIp, new Date())
  } else {
    await consumeEnrollmentRateLimit(db, actor.uid, clientIp, new Date())
  }

  if (useSql) {
    const profile = await readStudentProfile(actor.uid)
    if (!profile) {
      throw new HttpError(
        409,
        'profile-required',
        'Completa tu perfil académico antes de matricularte en un curso.',
      )
    }
    if (profile.status !== 'activo') {
      throw new HttpError(
        409,
        'profile-inactive',
        'Tu perfil académico debe estar activo para matricularte.',
      )
    }
  } else {
    const profileSnapshot = await db.collection(COLLECTIONS.students).doc(actor.uid).get()
    if (!profileSnapshot.exists) {
      throw new HttpError(
        409,
        'profile-required',
        'Completa tu perfil académico antes de matricularte en un curso.',
      )
    }
    if (profileSnapshot.get('status') !== 'activo') {
      throw new HttpError(
        409,
        'profile-inactive',
        'Tu perfil académico debe estar activo para matricularte.',
      )
    }
    if (!mapStudent(profileSnapshot.id, profileSnapshot.data())) {
      throw new HttpError(
        409,
        'profile-invalid',
        'Tu perfil académico tiene datos inválidos; contacta a administración.',
      )
    }
  }

  let course
  if (useSql) {
    const matches = await findCoursesByEnrollmentCode(code, 2)
    if (matches.length === 0) {
      throw new HttpError(
        404,
        'invalid-code',
        'El código de matrícula no existe o ya no está vigente.',
      )
    }
    if (matches.length > 1) {
      throw new HttpError(
        409,
        'ambiguous-code',
        'El código de matrícula está asignado a más de un curso; contacta a administración.',
      )
    }
    course = matches[0]
  } else {
    const matches = await db
      .collection(COLLECTIONS.courses)
      .where('enrollmentCode', '==', code)
      .limit(2)
      .get()
    if (matches.empty) {
      throw new HttpError(
        404,
        'invalid-code',
        'El código de matrícula no existe o ya no está vigente.',
      )
    }
    if (matches.size > 1) {
      throw new HttpError(
        409,
        'ambiguous-code',
        'El código de matrícula está asignado a más de un curso; contacta a administración.',
      )
    }
    course = mapCourse(matches.docs[0].id, matches.docs[0].data())
    if (!course) {
      throw new HttpError(409, 'invalid-course', 'El curso del código tiene datos inválidos.')
    }
  }
  if (!course) {
    throw new HttpError(409, 'invalid-course', 'El curso del código tiene datos inválidos.')
  }
  if (course.status !== 'activo') {
    throw new HttpError(409, 'course-inactive', 'El curso no está activo para nuevas matrículas.')
  }

  const outcome = useSql
    ? await applyEnrollmentSql(course.id, actor.uid)
    : await db.runTransaction((transaction) =>
        applyEnrollment(db, transaction, course.id, actor.uid),
      )

  const label = `${course.code} · ${course.name}`
  const message = outcome.created
    ? `Te matriculaste en ${label}.`
    : outcome.reactivated
      ? `Reactivamos tu matrícula en ${label}.`
      : `Ya estabas matriculado en ${label}.`

  return {
    ...outcome,
    courseId: course.id,
    courseCode: course.code,
    courseName: course.name,
    message,
  }
}
