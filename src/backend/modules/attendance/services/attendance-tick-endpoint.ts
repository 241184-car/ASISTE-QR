import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { logServerError } from '@/backend/lib/observability'
import { HttpError } from '@/backend/lib/firebase/server-auth'
import {
  runAttendanceTick,
  type AttendanceTickResult,
} from '@/backend/modules/attendance/services/attendance-tick'

export type AttendanceTickRunner = () => Promise<AttendanceTickResult>

export type AttendanceTickHttpResult = {
  status: number
  body: unknown
}

const INTERNAL_ERROR_MESSAGE = 'No se pudo ejecutar el tick de asistencia.'

function failure(status: number, code: string, message: string): AttendanceTickHttpResult {
  return { status, body: { message, code } }
}

function configuredSecret(): string | null {
  const value = process.env.CRON_SECRET?.trim() ?? ''
  return value.length > 0 ? value : null
}

function readBearer(request: Request): string | null {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  return match?.[1]?.trim() || null
}

function secretsMatch(provided: string, expected: string): boolean {
  const left = Buffer.from(provided, 'utf8')
  const right = Buffer.from(expected, 'utf8')
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

function logTickResult(result: AttendanceTickResult): void {
  console.info('[attendance-tick] ejecución completada', {
    dateKey: result.dateKey,
    stale: result.stale,
    runs: result.runs,
    prepared: result.counters.prepared,
    advanced: result.counters.advanced,
    absences: result.counters.absences,
  })
}

/**
 * Tick programado de asistencia. Se invoca desde un scheduler externo
 * autenticado con `Authorization: Bearer <CRON_SECRET>`; no usa Cloud Functions
 * ni Cloud Scheduler. La hora siempre es la del servidor.
 *
 * Cualquier fallo se registra con `console.error` (mensaje, stack y causa)
 * antes de responder 500, para que quede visible en los runtime logs.
 */
export async function executeAttendanceTick(
  request: Request,
  runTick: AttendanceTickRunner = () => runAttendanceTick(),
): Promise<AttendanceTickHttpResult> {
  const expected = configuredSecret()
  if (!expected) {
    console.error('[attendance-tick] CRON_SECRET no está configurado; se rechaza la ejecución.')
    return failure(503, 'cron-not-configured', 'CRON_SECRET no está configurado en el servidor.')
  }

  const provided = readBearer(request)
  if (!provided) {
    return failure(401, 'unauthenticated', 'Falta el secreto de automatización.')
  }
  if (!secretsMatch(provided, expected)) {
    return failure(403, 'forbidden', 'El secreto de automatización no es válido.')
  }

  const startedAt = Date.now()
  try {
    const result = await runTick()
    logTickResult(result)
    return { status: 200, body: result }
  } catch (error) {
    const elapsedMs = Date.now() - startedAt
    if (error instanceof HttpError) {
      if (error.status >= 500) {
        logServerError('attendance-tick', error, {
          status: error.status,
          code: error.code,
          elapsedMs,
        })
      } else {
        // Un 4xx del dominio indica datos o configuración a revisar, no un bug.
        console.warn('[attendance-tick] ejecución rechazada', {
          status: error.status,
          code: error.code,
          message: error.message,
          elapsedMs,
        })
      }
      return failure(error.status, error.code, error.message)
    }

    logServerError('attendance-tick', error, { status: 500, elapsedMs })
    return failure(500, 'internal', INTERNAL_ERROR_MESSAGE)
  }
}
