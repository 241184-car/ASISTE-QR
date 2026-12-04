import config from '@payload-config'
import { createPayloadRequest, getPayload } from 'payload'
import { appAuth } from '@/backend/auth/app-auth'
import { runAttendanceAutomation } from '@/backend/jobs/process-attendance'

export async function POST(request: Request) {
  const user = await appAuth.currentUser()
  if (!user || user.role !== 'administrador') {
    return Response.json({ ok: false, message: 'Acceso no autorizado.' }, { status: 401 })
  }

  const payload = await getPayload({ config })
  const req = await createPayloadRequest({
    payload,
    user,
    req: { headers: request.headers },
  })
  try {
    const result = await runAttendanceAutomation({ payload, req })
    return Response.json({ ok: true, result })
  } catch (error) {
    return Response.json(
      {
        ok: false,
        message: error instanceof Error ? error.message : 'Falló la recuperación automática.',
      },
      { status: 500 },
    )
  }
}
