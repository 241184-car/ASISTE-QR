import { appAuth } from '@/backend/auth/app-auth'
import { registerAttendance } from '@/backend/services/attendance-service'

/**
 * QR attendance endpoint.
 *
 * Thin transport adapter: authentication + JSON parsing live here, while the
 * attendance engine (windows, enrollment, duplicates, persistence) lives in
 * `src/backend/services/attendance-service.ts`.
 */
export async function POST(request: Request) {
  const user = await appAuth.currentUser()
  if (!user || user.role !== 'estudiante') {
    return Response.json({ ok: false, message: 'Acceso no autorizado.' }, { status: 401 })
  }

  const body = (await request.json().catch(() => null)) as { token?: unknown } | null
  const result = await registerAttendance({
    user,
    token: body?.token,
    headers: request.headers,
  })

  return Response.json(result.body, { status: result.status })
}
