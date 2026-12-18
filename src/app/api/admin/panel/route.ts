import { NextResponse } from 'next/server'
import { HttpError } from '@/backend/lib/firebase/server-auth'
import { isAdminResource } from '@/shared/contracts/admin'
import {
  readAdminPage,
  runAdminPanelCommand,
  verifyPanelAdministrator,
} from '@/backend/modules/admin/services/admin-panel'

export const runtime = 'nodejs'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

function failure(error: unknown) {
  if (error instanceof HttpError) return json({ message: error.message }, error.status)
  return json({ message: 'No se pudo completar la operación administrativa.' }, 500)
}

export async function GET(request: Request) {
  try {
    const actor = await verifyPanelAdministrator(request)
    const params = new URL(request.url).searchParams
    const resource = params.get('resource')
    const cursor = params.get('cursor') ?? undefined

    if (
      !isAdminResource(resource) ||
      (cursor !== undefined && (!cursor || cursor.length > 512 || cursor.includes('/')))
    ) {
      return json({ message: 'Consulta inválida.' }, 400)
    }
    return json(await readAdminPage(actor, resource, cursor))
  } catch (error) {
    return failure(error)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await verifyPanelAdministrator(request)
    const input = await request.json().catch(() => null)
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return json({ message: 'Datos de operación inválidos.' }, 400)
    }
    return json({ message: await runAdminPanelCommand(actor, input) })
  } catch (error) {
    return failure(error)
  }
}
