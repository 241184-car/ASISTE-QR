import { NextResponse } from 'next/server'
import { HttpError } from '@/backend/lib/firebase/server-auth'
import {
  correctAttendanceStatus,
  type CorrectAttendanceInput,
} from '@/backend/modules/attendance/services/attendance-corrections'
import { generateSessionAbsences } from '@/backend/modules/attendance/services/automatic-absences'
import {
  parseAttendanceReportFilters,
  readAttendanceReport,
} from '@/backend/modules/reports/services/attendance-reports'
import { verifyAttendanceReportActor } from '@/backend/modules/reports/services/report-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

function failure(error: unknown) {
  if (error instanceof HttpError) return json({ message: error.message }, error.status)
  return json({ message: 'No se pudo completar el reporte de asistencia.' }, 500)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readQuery(request: Request): Record<string, unknown> {
  const params = new URL(request.url).searchParams
  const allowed = new Set(['fromDate', 'toDate', 'courseId', 'academicPeriod'])
  const input: Record<string, unknown> = {}
  for (const key of params.keys()) {
    if (!allowed.has(key) || params.getAll(key).length !== 1) {
      throw new HttpError(400, 'invalid-argument', 'Los filtros del reporte no son válidos.')
    }
    input[key] = params.get(key)
  }
  return input
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text()
  if (text.length > 10_000) {
    throw new HttpError(413, 'payload-too-large', 'La solicitud supera el tamaño permitido.')
  }
  let input: unknown
  try {
    input = JSON.parse(text)
  } catch {
    throw new HttpError(400, 'invalid-argument', 'El cuerpo de la solicitud no es JSON válido.')
  }
  if (!isRecord(input)) {
    throw new HttpError(400, 'invalid-argument', 'Los datos de la solicitud no son válidos.')
  }
  return input
}

export async function GET(request: Request) {
  try {
    const actor = await verifyAttendanceReportActor(request)
    const filters = parseAttendanceReportFilters(readQuery(request))
    return json(await readAttendanceReport(actor, filters))
  } catch (error) {
    return failure(error)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await verifyAttendanceReportActor(request)
    const input = await readBody(request)
    if (input.action === 'generate-absences') {
      if (typeof input.sessionId !== 'string') {
        throw new HttpError(400, 'invalid-argument', 'Debes indicar la sesión.')
      }
      return json(await generateSessionAbsences(actor, input.sessionId))
    }
    if (input.action === 'correct-attendance') {
      return json(
        await correctAttendanceStatus(actor, {
          sessionId: input.sessionId,
          studentId: input.studentId,
          status: input.status,
          reason: input.reason,
          requestId: input.requestId,
        } satisfies CorrectAttendanceInput),
      )
    }
    throw new HttpError(400, 'invalid-argument', 'La acción solicitada no es válida.')
  } catch (error) {
    return failure(error)
  }
}
