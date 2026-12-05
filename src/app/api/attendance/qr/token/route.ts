import { NextResponse } from 'next/server'
import { HttpError } from '@/lib/firebase/server-auth'
import { issueQrToken } from '@/modules/attendance/services/qr-token'
import { verifyPanelTeacher } from '@/modules/teacher/services/teacher-panel'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

function failure(error: unknown) {
  if (error instanceof HttpError) {
    return json({ message: error.message, code: error.code }, error.status)
  }
  return json({ message: 'No se pudo generar el código QR.' }, 500)
}

export async function POST(request: Request) {
  try {
    const actor = await verifyPanelTeacher(request)
    const input = await request.json().catch(() => null)
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return json({ message: 'Datos de la solicitud inválidos.' }, 400)
    }
    return json(await issueQrToken(actor, input as Record<string, unknown>))
  } catch (error) {
    return failure(error)
  }
}
