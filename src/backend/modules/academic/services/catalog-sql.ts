import 'server-only'
import { createHash, randomUUID } from 'node:crypto'
import { Prisma } from '@/generated/prisma/client'
import { getPrisma } from '@/backend/lib/db'
import { fromSqlEnrollment } from '@/backend/lib/academic-store'
import { readTeacherProfile } from '@/backend/lib/identity-store'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import {
  generateEnrollmentCode,
  normalizeEnrollmentCode,
} from '@/backend/modules/academic/services/enrollment-code'
import type { EnrollmentOutcome } from '@/backend/modules/academic/services/admin-commands'
import type { AppRole } from '@/shared/types/roles'
import { assertIdPart, enrollmentDocId } from '@/shared/models/ids'

const ADMIN_ONLY: readonly AppRole[] = ['administrador']

/** Límites de intentos de matrícula por ventana deslizante fija. */
const RATE_WINDOW_MS = 10 * 60_000
const USER_MAX_ATTEMPTS = 10
const IP_MAX_ATTEMPTS = 30

function badRequest(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function notFound(message: string): never {
  throw new HttpError(404, 'not-found', message)
}

function conflict(message: string): never {
  throw new HttpError(409, 'conflict', message)
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

function isEnrollmentCodeCollision(error: unknown): boolean {
  return (
    (error instanceof HttpError && error.code === 'enrollment-code-taken') ||
    isUniqueConstraintError(error)
  )
}

function assertText(value: unknown, label: string, max = 200): string {
  if (typeof value !== 'string') badRequest(`${label} es obligatorio.`)
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > max) {
    badRequest(`${label} debe tener entre 1 y ${max} caracteres.`)
  }
  return trimmed
}

/**
 * Crea (o reintenta de forma idempotente) un curso en PostgreSQL y reserva su
 * código de matrícula en `enrollment_codes` dentro de la misma transacción.
 */
export async function createCourseSql(
  actor: ServerActor,
  input: {
    courseId?: string
    code: string
    name: string
    period: string
    cycle?: string
    section?: string
    teacherUid: string
    enrollmentCode?: string
  },
): Promise<{ id: string; enrollmentCode: string }> {
  requireRoles(actor, ADMIN_ONLY)

  const code = assertText(input.code, 'El código', 40)
  const name = assertText(input.name, 'El nombre', 160)
  const period = assertText(input.period, 'El periodo', 20)
  const teacherUid = assertIdPart(input.teacherUid, 'teacherUid')
  const courseId = input.courseId ? assertIdPart(input.courseId, 'courseId') : randomUUID()
  const rawEnrollmentCode = input.enrollmentCode?.trim() ?? ''
  const requestedEnrollmentCode = rawEnrollmentCode
    ? normalizeEnrollmentCode(rawEnrollmentCode)
    : null
  if (rawEnrollmentCode && !requestedEnrollmentCode) {
    badRequest('El código de matrícula debe tener entre 6 y 8 caracteres alfanuméricos.')
  }

  const teacher = await readTeacherProfile(teacherUid)
  if (!teacher) notFound('El docente no existe.')
  if (teacher.status !== 'activo') conflict('El docente debe estar activo.')

  const fields = {
    code,
    name,
    period,
    cycle: input.cycle?.trim() ?? '',
    section: input.section?.trim() ?? '',
    teacherUid,
  }
  const db = getPrisma()

  async function createWithEnrollmentCode(enrollmentCode: string) {
    return db.$transaction(async (transaction) => {
      const existing = await transaction.course.findUnique({ where: { id: courseId } })
      if (existing) {
        const sameFields =
          existing.code === fields.code &&
          existing.name === fields.name &&
          existing.period === fields.period &&
          existing.cycle === fields.cycle &&
          existing.section === fields.section &&
          existing.teacherUid === fields.teacherUid
        if (!sameFields) conflict('Ya existe un curso distinto con ese identificador.')
        const stored = existing.enrollmentCode ?? ''
        if (stored) {
          if (requestedEnrollmentCode && stored !== requestedEnrollmentCode) {
            conflict('El curso existente tiene otro código de matrícula.')
          }
          return { id: existing.id, enrollmentCode: stored }
        }
        // Curso legado sin código: se asigna el mismo en la transacción.
        const codeRow = await transaction.enrollmentCode.findUnique({
          where: { code: enrollmentCode },
        })
        if (codeRow && codeRow.courseId !== courseId) {
          throw new HttpError(
            409,
            'enrollment-code-taken',
            'El código de matrícula ya está en uso por otro curso.',
          )
        }
        await transaction.course.update({
          where: { id: courseId },
          data: { enrollmentCode },
        })
        await transaction.enrollmentCode.upsert({
          where: { code: enrollmentCode },
          create: { code: enrollmentCode, courseId },
          update: { courseId },
        })
        return { id: courseId, enrollmentCode }
      }

      const codeRow = await transaction.enrollmentCode.findUnique({
        where: { code: enrollmentCode },
      })
      if (codeRow && codeRow.courseId !== courseId) {
        throw new HttpError(
          409,
          'enrollment-code-taken',
          'El código de matrícula ya está en uso por otro curso.',
        )
      }

      await transaction.course.create({
        data: {
          id: courseId,
          ...fields,
          enrollmentCode,
          status: 'activo',
        },
      })
      await transaction.enrollmentCode.upsert({
        where: { code: enrollmentCode },
        create: { code: enrollmentCode, courseId },
        update: { courseId },
      })
      return { id: courseId, enrollmentCode }
    })
  }

  const maxAttempts = requestedEnrollmentCode ? 1 : 5
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const enrollmentCode = requestedEnrollmentCode ?? generateEnrollmentCode()
    try {
      return await createWithEnrollmentCode(enrollmentCode)
    } catch (error) {
      if (!isEnrollmentCodeCollision(error)) throw error
      if (isUniqueConstraintError(error)) {
        const duplicateCourse = await db.course.findUnique({ where: { id: courseId } })
        if (duplicateCourse) conflict('Ya existe un curso distinto con ese identificador.')
        const collision = new HttpError(
          409,
          'enrollment-code-taken',
          'El código de matrícula ya está en uso por otro curso.',
        )
        if (attempt + 1 >= maxAttempts) throw collision
      } else if (attempt + 1 >= maxAttempts) {
        throw error
      }
    }
  }
  conflict('No se pudo generar un código de matrícula único; intenta de nuevo.')
}

/**
 * Regenera el código de matrícula de un curso en PostgreSQL y libera el código
 * anterior, igual que la transacción de Firestore.
 */
export async function regenerateEnrollmentCodeSql(
  actor: ServerActor,
  input: { courseId: string },
): Promise<{ courseId: string; enrollmentCode: string }> {
  requireRoles(actor, ADMIN_ONLY)

  const courseId = assertIdPart(input.courseId, 'courseId')
  const db = getPrisma()

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const enrollmentCode = generateEnrollmentCode()
    try {
      return await db.$transaction(async (transaction) => {
        const course = await transaction.course.findUnique({ where: { id: courseId } })
        if (!course) notFound('El curso no existe.')
        const previous = course.enrollmentCode
        if (previous === enrollmentCode) {
          throw new HttpError(
            409,
            'enrollment-code-taken',
            'No se pudo generar un código de matrícula distinto; intenta de nuevo.',
          )
        }

        const codeRow = await transaction.enrollmentCode.findUnique({
          where: { code: enrollmentCode },
        })
        if (codeRow && codeRow.courseId !== courseId) {
          throw new HttpError(
            409,
            'enrollment-code-taken',
            'El código de matrícula ya está en uso por otro curso.',
          )
        }

        await transaction.course.update({
          where: { id: courseId },
          data: { enrollmentCode },
        })
        await transaction.enrollmentCode.upsert({
          where: { code: enrollmentCode },
          create: { code: enrollmentCode, courseId },
          update: { courseId, createdAt: new Date() },
        })
        if (typeof previous === 'string' && previous && previous !== enrollmentCode) {
          await transaction.enrollmentCode.deleteMany({ where: { code: previous, courseId } })
        }
        return { courseId, enrollmentCode }
      })
    } catch (error) {
      if (!isEnrollmentCodeCollision(error)) throw error
      if (attempt === 4) {
        if (isUniqueConstraintError(error)) {
          throw new HttpError(
            409,
            'enrollment-code-taken',
            'El código de matrícula ya está en uso por otro curso.',
          )
        }
        throw error
      }
    }
  }
  conflict('No se pudo regenerar el código de matrícula; intenta de nuevo.')
}

/**
 * Equivalente SQL de `applyEnrollment`: matrícula con ID determinista,
 * validación de curso/estudiante activos e historial de periodos.
 */
export async function applyEnrollmentSql(
  courseIdInput: string,
  studentIdInput: string,
): Promise<EnrollmentOutcome> {
  const courseId = assertIdPart(courseIdInput, 'courseId')
  const studentId = assertIdPart(studentIdInput, 'studentId')
  const id = enrollmentDocId(courseId, studentId)
  const db = getPrisma()

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await db.$transaction(async (transaction) => {
        const course = await transaction.course.findUnique({ where: { id: courseId } })
        if (!course) notFound('El curso no existe.')
        if (course.status !== 'activo') conflict('El curso debe estar activo.')
        const teacherUid = course.teacherUid
        if (typeof teacherUid !== 'string' || !teacherUid) {
          notFound('El curso no tiene docente asignado.')
        }

        const student = await transaction.student.findUnique({ where: { uid: studentId } })
        if (!student) notFound('El estudiante no existe.')
        if (student.status !== 'activo') conflict('El estudiante debe estar activo.')

        const existing = await transaction.enrollment.findUnique({
          where: { id },
          include: { activePeriods: { orderBy: { id: 'asc' } } },
        })

        if (existing) {
          const enrollment = fromSqlEnrollment(existing)
          if (!enrollment) conflict('La matrícula existente tiene datos inválidos.')
          if (enrollment.status === 'activo') {
            return { id, created: false, reactivated: false }
          }
          if (enrollment.activePeriods.length >= 100) {
            conflict('El historial de matrícula alcanzó su límite de periodos.')
          }
          const reactivatedAt = new Date()
          await transaction.enrollment.update({
            where: { id },
            data: {
              status: 'activo',
              teacherUid,
              enrolledAt: reactivatedAt,
            },
          })
          await transaction.enrollmentPeriod.create({
            data: {
              enrollmentId: id,
              startedAt: reactivatedAt,
              endedAt: null,
            },
          })
          return { id, created: false, reactivated: true }
        }

        const enrolledAt = new Date()
        await transaction.enrollment.create({
          data: {
            id,
            courseId,
            studentId,
            teacherUid,
            status: 'activo',
            enrolledAt,
            activePeriods: {
              create: { startedAt: enrolledAt, endedAt: null },
            },
          },
        })
        return { id, created: true, reactivated: false }
      })
    } catch (error) {
      if (isUniqueConstraintError(error) && attempt === 0) continue
      throw error
    }
  }
  conflict('No se pudo completar la matrícula; intenta de nuevo.')
}

export async function enrollStudentSql(
  actor: ServerActor,
  input: { courseId: string; studentId: string },
): Promise<EnrollmentOutcome> {
  requireRoles(actor, ADMIN_ONLY)
  const courseId = assertIdPart(input.courseId, 'courseId')
  const studentId = assertIdPart(input.studentId, 'studentId')
  return applyEnrollmentSql(courseId, studentId)
}

function hashIp(ip: string): string {
  return createHash('sha256')
    .update(ip || 'unknown')
    .digest('hex')
    .slice(0, 32)
}

function rateState(
  row: { windowStartedAt: Date | null; count: number } | undefined,
  nowMs: number,
) {
  let windowStartedMs = nowMs
  let count = 0
  if (row) {
    const startedMs = row.windowStartedAt ? row.windowStartedAt.getTime() : Number.NaN
    const elapsed = nowMs - startedMs
    if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < RATE_WINDOW_MS) {
      windowStartedMs = startedMs
      count = row.count
    }
  }
  return { windowStartedMs, count }
}

/**
 * Limita los intentos de matrícula por estudiante y por IP usando la tabla
 * `enrollment_rate_limits` con las mismas claves y ventana que Firestore.
 */
export async function consumeEnrollmentRateLimitSql(
  uid: string,
  ip: string,
  now: Date,
): Promise<void> {
  const userKey = `user_${uid}`
  const ipKey = `ip_${hashIp(ip)}`
  const nowMs = now.getTime()
  const db = getPrisma()

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await db.$transaction(
        async (transaction) => {
          const rows = await transaction.enrollmentRateLimit.findMany({
            where: { key: { in: [userKey, ipKey] } },
          })
          const byKey = new Map(rows.map((row) => [row.key, row]))
          const userState = rateState(byKey.get(userKey), nowMs)
          const ipState = rateState(byKey.get(ipKey), nowMs)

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

          for (const [key, state] of [
            [userKey, userState],
            [ipKey, ipState],
          ] as const) {
            const windowStartedAt = new Date(state.windowStartedMs)
            const count = state.count + 1
            await transaction.enrollmentRateLimit.upsert({
              where: { key },
              create: { key, windowStartedAt, count },
              update: { windowStartedAt, count },
            })
          }
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      )
      return
    } catch (error) {
      const retryable =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: unknown }).code === 'P2034'
      if (!retryable || attempt === 2) throw error
    }
  }
}
