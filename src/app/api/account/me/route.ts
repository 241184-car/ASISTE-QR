import { NextResponse } from 'next/server'
import { HttpError, verifyRequestActor } from '@/backend/lib/firebase/server-auth'
import { logServerError } from '@/backend/lib/observability'
import { loadAccountProfileSql } from '@/backend/modules/identity/services/accounts-sql'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

/**
 * Perfil de aplicación del usuario autenticado en PostgreSQL. Sustituirá a la
 * lectura directa de `users/{uid}` desde el cliente cuando se complete la
 * migración de la capa de identidad.
 */
export async function GET(request: Request) {
  try {
    const actor = await verifyRequestActor(request)
    const profile = await loadAccountProfileSql(actor.uid)
    if (!profile) return json({ message: 'El perfil del usuario no existe.' }, 404)
    return json({ ok: true, profile })
  } catch (error) {
    if (error instanceof HttpError) return json({ message: error.message }, error.status)
    logServerError('account-me-route', error)
    return json({ message: 'No se pudo consultar el perfil en PostgreSQL.' }, 500)
  }
}
