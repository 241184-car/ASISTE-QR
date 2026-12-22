import 'server-only'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import type { Prisma } from '@/generated/prisma/client'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { logServerError } from '@/backend/lib/observability'
import { readSessionsByDateAndStatus } from '@/backend/lib/session-store'
import { runSerializableTransaction } from '@/backend/lib/sql-transaction'
import { HttpError, type ServerActor } from '@/backend/lib/firebase/server-auth'
import { limaDateParts } from '@/shared/attendance/rules'
import { ATTENDANCE_TICK_DOC, COLLECTIONS, SETTINGS_COLLECTION } from '@/shared/models/collections'
import {
  advanceAllPreparedSessions,
  prepareAllSessions,
  type BatchAdvanceSummary,
  type SessionPreparationSummary,
} from '@/backend/modules/academic/services/session-preparation'
import {
  generateSessionAbsences,
  type AutomaticAbsenceResult,
} from '@/backend/modules/attendance/services/automatic-absences'

const MAX_CLOSED_SESSIONS_SCANNED = 100
const MAX_ABSENCE_SESSIONS_PER_TICK = 25

/**
 * Identidad sintética del tick: el rol administrativo habilita la generación de
 * ausencias de cualquier curso sin depender de un docente autenticado. Solo se
 * usa dentro del servidor; nunca proviene de una solicitud cliente.
 */
const TICK_ACTOR: ServerActor = {
  uid: 'system-attendance-tick',
  email: null,
  emailVerified: true,
  role: 'administrador',
  token: {} as ServerActor['token'],
}

export type AttendanceTickCounters = {
  prepared: SessionPreparationSummary
  advanced: BatchAdvanceSummary
  absences: {
    scanned: number
    pending: number
    processed: number
    created: number
    existing: number
    skipped: number
    failed: number
    remaining: number
    truncated: boolean
  }
}

export type AttendanceTickResult = {
  ok: true
  dateKey: string
  lastTickAt: string
  stale: boolean
  runs: number
  counters: AttendanceTickCounters
}

function isClosedWithoutAbsences(data: Record<string, unknown>): boolean {
  if (data.status !== 'cerrada') return false
  const generatedAt = data.absencesGeneratedAt
  return generatedAt === undefined || generatedAt === null
}

/**
 * Ejecuta el ciclo programado de asistencia:
 * 1. Materializa las sesiones de hoy dentro de los 10 minutos previos al inicio.
 * 2. Avanza el estado de las sesiones preparadas automáticamente.
 * 3. Genera ausencias en lotes acotados para sesiones cerradas pendientes.
 * 4. Registra los contadores y `lastTickAt` de forma idempotente.
 *
 * Todas las escrituras dependen de IDs deterministas o transacciones, por lo
 * que repetir el tick (o recibirlo en paralelo) no duplica sesiones ni ausencias.
 */
export async function runAttendanceTick(now: Date = new Date()): Promise<AttendanceTickResult> {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new HttpError(400, 'invalid-argument', 'La hora del tick no es válida.')
  }
  const dateKey = limaDateParts(now).dateKey
  const useSql = isPostgresBackendEnabled()

  const prepared = await prepareAllSessions(now)
  const advanced = await advanceAllPreparedSessions(now)

  let truncated: boolean
  let pendingCount: number
  let pendingIds: string[]
  let closedScanned = 0
  if (useSql) {
    const records = await readSessionsByDateAndStatus(
      dateKey,
      'cerrada',
      MAX_CLOSED_SESSIONS_SCANNED + 1,
    )
    truncated = records.length > MAX_CLOSED_SESSIONS_SCANNED
    const closedRecords = records.slice(0, MAX_CLOSED_SESSIONS_SCANNED)
    const pending = closedRecords.filter((record) => isClosedWithoutAbsences(record.raw))
    pendingCount = pending.length
    pendingIds = pending.slice(0, MAX_ABSENCE_SESSIONS_PER_TICK).map((record) => record.session.id)
    closedScanned = closedRecords.length
  } else {
    const db = getAdminFirestore()
    const closedSnapshot = await db
      .collection(COLLECTIONS.sessions)
      .where('dateKey', '==', dateKey)
      .where('status', '==', 'cerrada')
      .limit(MAX_CLOSED_SESSIONS_SCANNED + 1)
      .get()
    truncated = closedSnapshot.size > MAX_CLOSED_SESSIONS_SCANNED
    const closedDocs = closedSnapshot.docs.slice(0, MAX_CLOSED_SESSIONS_SCANNED)
    const pendingDocs = closedDocs.filter((document) =>
      isClosedWithoutAbsences(document.data() ?? {}),
    )
    pendingCount = pendingDocs.length
    pendingIds = pendingDocs.slice(0, MAX_ABSENCE_SESSIONS_PER_TICK).map((document) => document.id)
    closedScanned = closedDocs.length
  }

  let processed = 0
  let created = 0
  let existing = 0
  let skipped = 0
  let failed = 0
  for (const sessionId of pendingIds) {
    try {
      const result: AutomaticAbsenceResult = await generateSessionAbsences(
        TICK_ACTOR,
        sessionId,
        now,
      )
      processed += 1
      created += result.created
      existing += result.existing
      skipped += result.skipped
    } catch (error) {
      // No se aborta el tick completo por una sesión: se registra la causa
      // real y se informa en el contador `failed`.
      failed += 1
      logServerError('attendance-tick:absences', error, {
        sessionId,
        dateKey,
      })
    }
  }

  const counters: AttendanceTickCounters = {
    prepared,
    advanced,
    absences: {
      scanned: closedScanned,
      pending: pendingCount,
      processed,
      created,
      existing,
      skipped,
      failed,
      remaining: pendingCount - pendingIds.length,
      truncated,
    },
  }

  let recorded: { stale: boolean; lastTickAt: Date; runs: number }
  if (useSql) {
    recorded = await runSerializableTransaction(async (transaction) => {
      const row = await transaction.attendanceTick.findUnique({
        where: { id: 'attendance-tick' },
      })
      const runsValue = row && Number.isInteger(row.runs) ? row.runs : 0
      if (row && row.lastTickAt.getTime() >= now.getTime()) {
        return { stale: true, lastTickAt: row.lastTickAt, runs: runsValue }
      }
      const runs = runsValue + 1
      const data = {
        lastTickAt: now,
        lastDateKey: dateKey,
        lastCounters: counters as unknown as Prisma.InputJsonValue,
        runs,
        updatedAt: now,
      }
      await transaction.attendanceTick.upsert({
        where: { id: 'attendance-tick' },
        create: { id: 'attendance-tick', ...data },
        update: data,
      })
      return { stale: false, lastTickAt: now, runs }
    })
  } else {
    const db = getAdminFirestore()
    const tickRef = db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_TICK_DOC)
    recorded = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(tickRef)
      const previous = snapshot.exists ? snapshot.get('lastTickAt') : null
      const previousRuns = snapshot.exists ? snapshot.get('runs') : null
      const runsValue =
        typeof previousRuns === 'number' && Number.isInteger(previousRuns) ? previousRuns : 0

      if (previous instanceof Timestamp && previous.toMillis() >= now.getTime()) {
        return { stale: true, lastTickAt: previous.toDate(), runs: runsValue }
      }

      const runs = runsValue + 1
      transaction.set(tickRef, {
        lastTickAt: Timestamp.fromDate(now),
        lastDateKey: dateKey,
        lastCounters: counters,
        runs,
        updatedAt: FieldValue.serverTimestamp(),
      })
      return { stale: false, lastTickAt: now, runs }
    })
  }

  return {
    ok: true,
    dateKey,
    lastTickAt: recorded.lastTickAt.toISOString(),
    stale: recorded.stale,
    runs: recorded.runs,
    counters,
  }
}
