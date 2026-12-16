import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { HttpError } from '@/lib/firebase/server-auth'
import {
  runAttendanceTick,
  type AttendanceTickResult,
} from '@/modules/attendance/services/attendance-tick'

export type AttendanceTickRunner = () => Promise<AttendanceTickResult>

export type AttendanceTickHttpResult = {
  status: number
  body: unknown
}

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

/**
 * Tick programado de asistencia. Se invoca desde un scheduler externo
 * autenticado con `Authorization: Bearer <CRON_SECRET>`; no usa Cloud Functions
 * ni Cloud Scheduler. La hora siempre es la del servidor.
 */
export async function executeAttendanceTick(
  request: Request,
  runTick: AttendanceTickRunner = () => runAttendanceTick(),
): Promise<AttendanceTickHttpResult> {
  const expected = configuredSecret()
  if (!expected) {
    return failure(
      503,
      'cron-not-configured',
      'CRON_SECRET no está configurado en el servidor.',
    )
  }

  const provided = readBearer(request)
  if (!provided) {
    return failure(401, 'unauthenticated', 'Falta el secreto de automatización.')
  }
  if (!secretsMatch(provided, expected)) {
    return failure(403, 'forbidden', 'El secreto de automatización no es válido.')
  }

  try {
    return { status: 200, body: await runTick() }
  } catch (error) {
    if (error instanceof HttpError) {
      return failure(error.status, error.code, error.message)
    }
    return failure(500, 'internal', 'No se pudo ejecutar el tick de asistencia.')
  }
}
