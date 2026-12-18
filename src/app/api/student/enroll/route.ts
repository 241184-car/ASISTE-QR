import { NextResponse } from 'next/server'
import { HttpError } from '@/backend/lib/firebase/server-auth'
import { logServerError } from '@/backend/lib/observability'
import { enrollWithCode } from '@/backend/modules/student/services/student-enrollment'
import { verifyPanelStudent } from '@/backend/modules/student/services/student-panel'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown'
}

export async function POST(request: Request) {
  try {
    const actor = await verifyPanelStudent(request)
    const input = await request.json().catch(() => null)
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return json({ message: 'Datos de matrícula inválidos.' }, 400)
    }
    const result = await enrollWithCode(actor, input as Record<string, unknown>, clientIp(request))
    return json({ ok: true, ...result }, result.created ? 201 : 200)
  } catch (error) {
    if (error instanceof HttpError) return json({ message: error.message }, error.status)
    logServerError('student-enroll-route', error)
    return json({ message: 'No se pudo completar la matrícula.' }, 500)
  }
}
