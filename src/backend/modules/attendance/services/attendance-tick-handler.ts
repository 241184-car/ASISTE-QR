import 'server-only'
import { NextResponse } from 'next/server'
import { logServerError } from '@/backend/lib/observability'
import {
  executeAttendanceTick,
  type AttendanceTickRunner,
} from '@/backend/modules/attendance/services/attendance-tick-endpoint'

const NO_STORE = { 'Cache-Control': 'private, no-store' } as const

export function createAttendanceTickHandler(
  runTick?: AttendanceTickRunner,
): (request: Request) => Promise<NextResponse> {
  return async function handleAttendanceTick(request: Request) {
    try {
      const result = await executeAttendanceTick(request, runTick)
      return NextResponse.json(result.body, {
        status: result.status,
        headers: NO_STORE,
      })
    } catch (error) {
      // Red de seguridad: aunque `executeAttendanceTick` ya registra sus
      // errores, aquí se garantiza que nunca se responda un 500 sin log.
      logServerError('attendance-tick-route', error)
      return NextResponse.json(
        { message: 'No se pudo ejecutar el tick de asistencia.', code: 'internal' },
        { status: 500, headers: NO_STORE },
      )
    }
  }
}
