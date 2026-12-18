import { NextResponse } from 'next/server'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import {
  HttpError,
  requireRoles,
  requireVerifiedEmail,
  verifyRequestActor,
} from '@/backend/lib/firebase/server-auth'
import { readOccurrencesForDate } from '@/backend/modules/academic/services/occurrence-queries'
import { COLLECTIONS } from '@/shared/models/collections'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const READ_ROLES = ['administrador', 'docente'] as const

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

function failure(error: unknown) {
  if (error instanceof HttpError) {
    return json({ message: error.message, code: error.code }, error.status)
  }
  return json({ message: 'No se pudieron consultar las ocurrencias académicas.' }, 500)
}

export async function GET(request: Request) {
  try {
    const actor = await verifyRequestActor(request, { checkRevoked: true })
    requireVerifiedEmail(actor)
    requireRoles(actor, READ_ROLES)

    const account = await getAdminFirestore().collection(COLLECTIONS.users).doc(actor.uid).get()
    if (account.get('status') !== 'activo' || account.get('role') !== actor.role) {
      throw new HttpError(
        403,
        'inactive-account',
        'La cuenta debe estar activa y tener el rol vigente.',
      )
    }

    const params = new URL(request.url).searchParams
    const dates = params.getAll('dateKey')
    const requestedCourses = params.getAll('courseId')
    if (
      dates.length !== 1 ||
      requestedCourses.length > 1 ||
      requestedCourses.some((courseId) => !courseId)
    ) {
      return json({ message: 'La consulta de ocurrencias no es válida.' }, 400)
    }

    return json(await readOccurrencesForDate(actor, dates[0], requestedCourses[0]))
  } catch (error) {
    return failure(error)
  }
}
