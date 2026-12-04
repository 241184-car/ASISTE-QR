import { createHash, timingSafeEqual } from 'node:crypto'
import config from '@payload-config'
import { createPayloadRequest, getPayload } from 'payload'
import { runAttendanceAutomation } from '@/backend/jobs/process-attendance'

export const runtime = 'nodejs'
export const maxDuration = 55

const digest = (value: string) => createHash('sha256').update(value).digest()

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET
  const authorization = request.headers.get('authorization') ?? ''
  if (!secret || secret.length < 32) {
    return Response.json(
      { ok: false, message: 'Programador externo sin configurar.' },
      { status: 503 },
    )
  }
  if (!timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) {
    return Response.json({ ok: false, message: 'Acceso no autorizado.' }, { status: 401 })
  }

  try {
    const payload = await getPayload({ config })
    // Keep the advisory lock on this connection until the run completes, even
    // when consecutive requests reach different server instances.
    const lock = await payload.db.pool.connect()
    let connectionError: Error | undefined
    try {
      await lock.query('BEGIN')
      const { rows } = await lock.query<{ acquired: boolean }>(
        'SELECT pg_try_advisory_xact_lock($1, $2) AS acquired',
        [42713, 1],
      )
      if (!rows[0]?.acquired) {
        return Response.json({ ok: true, running: true })
      }

      const req = await createPayloadRequest({ payload })
      const result = await runAttendanceAutomation({ payload, req })
      return Response.json(
        { ok: result.failed === 0, result },
        { status: result.failed ? 500 : 200 },
      )
    } finally {
      try {
        await lock.query('ROLLBACK')
      } catch (error) {
        connectionError =
          error instanceof Error ? error : new Error('Falló la conexión del bloqueo.')
      }
      lock.release(connectionError)
    }
  } catch (error) {
    console.error(
      'Falló la ejecución programada de asistencia.',
      error instanceof Error ? error.name : '',
    )
    return Response.json({ ok: false, message: 'Falló la ejecución programada.' }, { status: 500 })
  }
}
