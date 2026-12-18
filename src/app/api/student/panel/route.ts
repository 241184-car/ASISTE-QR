import { NextResponse } from 'next/server'
import { HttpError } from '@/backend/lib/firebase/server-auth'
import {
  readStudentPanel,
  runStudentCommand,
  verifyPanelStudent,
} from '@/backend/modules/student/services/student-panel'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

function failure(error: unknown) {
  if (error instanceof HttpError) return json({ message: error.message }, error.status)
  return json({ message: 'No se pudo completar la operación del estudiante.' }, 500)
}

export async function GET(request: Request) {
  try {
    const actor = await verifyPanelStudent(request)
    return json(await readStudentPanel(actor))
  } catch (error) {
    return failure(error)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await verifyPanelStudent(request)
    const input = await request.json().catch(() => null)
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return json({ message: 'Datos de operación inválidos.' }, 400)
    }
    return json(await runStudentCommand(actor, input as Record<string, unknown>))
  } catch (error) {
    return failure(error)
  }
}
