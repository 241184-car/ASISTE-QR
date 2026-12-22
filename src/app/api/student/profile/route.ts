import { NextResponse } from 'next/server'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { HttpError, verifyRequestActor } from '@/backend/lib/firebase/server-auth'
import { logServerError } from '@/backend/lib/observability'
import { createOwnStudentProfile } from '@/backend/modules/student/services/student-profile'
import { createOwnStudentProfileSql } from '@/backend/modules/identity/services/accounts-sql'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(request: Request) {
  try {
    const actor = await verifyRequestActor(request)
    const input = await request.json().catch(() => null)
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return json({ message: 'Datos de registro inválidos.' }, 400)
    }
    const createProfile = isPostgresBackendEnabled()
      ? createOwnStudentProfileSql
      : createOwnStudentProfile
    const result = await createProfile(actor, input as Record<string, unknown>)
    return json({ ok: true, ...result }, result.created ? 201 : 200)
  } catch (error) {
    if (error instanceof HttpError) return json({ message: error.message }, error.status)
    logServerError('student-profile-route', error)
    return json({ message: 'No se pudo guardar el perfil académico.' }, 500)
  }
}
