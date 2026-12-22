import { NextResponse } from 'next/server'
import { HttpError, verifyRequestActor } from '@/backend/lib/firebase/server-auth'
import { logServerError } from '@/backend/lib/observability'
import { createOwnStudentProfileSql } from '@/backend/modules/identity/services/accounts-sql'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

/**
 * Ruta de ejemplo con PostgreSQL (Prisma) equivalente a `/api/student/profile`.
 * Convive con la ruta actual de Firestore hasta completar la migración.
 */
export async function POST(request: Request) {
  try {
    const actor = await verifyRequestActor(request)
    const input = await request.json().catch(() => null)
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return json({ message: 'Datos de registro inválidos.' }, 400)
    }
    const result = await createOwnStudentProfileSql(actor, input as Record<string, unknown>)
    return json({ ok: true, ...result }, result.created ? 201 : 200)
  } catch (error) {
    if (error instanceof HttpError) return json({ message: error.message }, error.status)
    logServerError('student-profile-sql-route', error)
    return json({ message: 'No se pudo guardar el perfil académico en PostgreSQL.' }, 500)
  }
}
