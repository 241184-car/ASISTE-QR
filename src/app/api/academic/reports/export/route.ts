import { HttpError } from '@/backend/lib/firebase/server-auth'
import {
  createAttendancePdf,
  createAttendanceWorkbook,
} from '@/backend/modules/reports/services/attendance-exports'
import {
  parseAttendanceReportFilters,
  readAttendanceReport,
} from '@/backend/modules/reports/services/attendance-reports'
import { verifyAttendanceReportActor } from '@/backend/modules/reports/services/report-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function queryInput(request: Request): Record<string, unknown> {
  const params = new URL(request.url).searchParams
  const allowed = new Set(['format', 'fromDate', 'toDate', 'courseId', 'academicPeriod'])
  const input: Record<string, unknown> = {}
  for (const key of params.keys()) {
    if (!allowed.has(key) || params.getAll(key).length !== 1) {
      throw new HttpError(400, 'invalid-argument', 'Los filtros de exportación no son válidos.')
    }
    input[key] = params.get(key)
  }
  return input
}

function failure(error: unknown): Response {
  const status = error instanceof HttpError ? error.status : 500
  const message =
    error instanceof HttpError ? error.message : 'No se pudo exportar el reporte de asistencia.'
  return Response.json({ message }, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

function responseBody(bytes: Uint8Array): ArrayBuffer {
  const body = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(body).set(bytes)
  return body
}

export async function GET(request: Request) {
  try {
    const actor = await verifyAttendanceReportActor(request)
    const input = queryInput(request)
    const format = input.format
    if (format !== 'xlsx' && format !== 'pdf') {
      throw new HttpError(400, 'invalid-argument', 'El formato de exportación no es válido.')
    }
    const filters = parseAttendanceReportFilters(input)
    const report = await readAttendanceReport(actor, filters)
    const baseName = `asiste-qr-${filters.fromDate}-${filters.toDate}`

    if (format === 'xlsx') {
      const workbook = await createAttendanceWorkbook(report)
      return new Response(responseBody(workbook), {
        headers: {
          'Cache-Control': 'private, no-store',
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${baseName}.xlsx"`,
        },
      })
    }

    const pdf = await createAttendancePdf(report)
    return new Response(responseBody(pdf), {
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${baseName}.pdf"`,
      },
    })
  } catch (error) {
    return failure(error)
  }
}
