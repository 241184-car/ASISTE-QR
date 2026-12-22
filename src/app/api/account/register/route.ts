import { NextResponse } from 'next/server'
import { HttpError, verifyRequestActor } from '@/backend/lib/firebase/server-auth'
import { logServerError } from '@/backend/lib/observability'
import { registerAccountSql } from '@/backend/modules/identity/services/accounts-sql'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

/**
 * Crea en PostgreSQL la cuenta de aplicación y el perfil académico del usuario
 * recién creado en Firebase Auth. Requiere un ID token válido del propio uid;
 * el rol permitido se limita a estudiante o docente.
 */
export async function POST(request: Request) {
  try {
    const actor = await verifyRequestActor(request)
    const input = await request.json().catch(() => null)
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return json({ message: 'Datos de registro inválidos.' }, 400)
    }
    const result = await registerAccountSql(actor, input as Record<string, unknown>)
    return json({ ok: true, ...result }, result.created ? 201 : 200)
  } catch (error) {
    if (error instanceof HttpError) return json({ message: error.message }, error.status)
    logServerError('account-register-route', error)
    return json({ message: 'No se pudo guardar la cuenta en PostgreSQL.' }, 500)
  }
}
