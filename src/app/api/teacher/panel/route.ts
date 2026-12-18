import { NextResponse } from 'next/server'
import { HttpError } from '@/backend/lib/firebase/server-auth'
import {
  readTeacherPanel,
  readTeacherSessionDetail,
  runTeacherCommand,
  verifyPanelTeacher,
} from '@/backend/modules/teacher/services/teacher-panel'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

function failure(error: unknown) {
  if (error instanceof HttpError) return json({ message: error.message }, error.status)
  return json({ message: 'No se pudo completar la operación docente.' }, 500)
}

export async function GET(request: Request) {
  try {
    const actor = await verifyPanelTeacher(request)
    const sessionId = new URL(request.url).searchParams.get('sessionId')
    if (sessionId !== null) {
      if (!sessionId || sessionId.length > 128) return json({ message: 'Consulta inválida.' }, 400)
      return json(await readTeacherSessionDetail(actor, sessionId))
    }
    return json(await readTeacherPanel(actor))
  } catch (error) {
    return failure(error)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await verifyPanelTeacher(request)
    const input = await request.json().catch(() => null)
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return json({ message: 'Datos de operación inválidos.' }, 400)
    }
    return json(await runTeacherCommand(actor, input as Record<string, unknown>))
  } catch (error) {
    return failure(error)
  }
}
