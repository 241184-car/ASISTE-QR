import { NextResponse } from 'next/server'
import { HttpError } from '@/backend/lib/firebase/server-auth'
import { scanQrAttendance } from '@/backend/modules/attendance/services/qr-scan'
import { verifyPanelStudent } from '@/backend/modules/student/services/student-panel'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

function failure(error: unknown) {
  if (error instanceof HttpError) {
    return json({ message: error.message, code: error.code }, error.status)
  }
  return json({ message: 'No se pudo registrar la asistencia.' }, 500)
}

export async function POST(request: Request) {
  try {
    const actor = await verifyPanelStudent(request)
    const input = await request.json().catch(() => null)
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return json({ message: 'Datos de la solicitud inválidos.' }, 400)
    }
    return json(await scanQrAttendance(actor, input as Record<string, unknown>))
  } catch (error) {
    return failure(error)
  }
}
