import { NextResponse } from 'next/server'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import {
  HttpError,
  requireRoles,
  requireVerifiedEmail,
  verifyRequestActor,
} from '@/backend/lib/firebase/server-auth'
import {
  createAcademicCalendarEntry,
  createScheduleException,
  createScheduleVersion,
} from '@/backend/modules/academic/services/schedule-commands'
import { COLLECTIONS } from '@/shared/models/collections'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Input = Record<string, unknown>

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

function invalid(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function requiredString(input: Input, key: string): string {
  const value = input[key]
  if (typeof value !== 'string') invalid(`El campo ${key} no es válido.`)
  return value
}

function optionalString(input: Input, key: string): string | undefined {
  const value = input[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string') invalid(`El campo ${key} no es válido.`)
  return value
}

function integer(input: Input, key: string): number {
  const value = input[key]
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    invalid(`El campo ${key} debe ser un entero.`)
  }
  return value
}

function stringArray(input: Input, key: string): string[] | undefined {
  const value = input[key]
  if (value === undefined) return undefined
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    invalid(`El campo ${key} debe ser una lista de identificadores.`)
  }
  return value
}

function calendarKind(input: Input): 'feriado' | 'no-laborable' {
  const value = requiredString(input, 'kind')
  if (value !== 'feriado' && value !== 'no-laborable') {
    invalid('El tipo de calendario no es válido.')
  }
  return value
}

function scheduleStatus(input: Input): 'activo' | 'inactivo' {
  const value = requiredString(input, 'status')
  if (value !== 'activo' && value !== 'inactivo') {
    invalid('El estado del horario no es válido.')
  }
  return value
}

function exceptionType(input: Input): 'cancelada' | 'reprogramada' {
  const value = requiredString(input, 'type')
  if (value !== 'cancelada' && value !== 'reprogramada') {
    invalid('El tipo de excepción no es válido.')
  }
  return value
}

async function verifyActor(
  request: Request,
  allowedRoles: readonly ('administrador' | 'docente')[],
) {
  const actor = await verifyRequestActor(request, { checkRevoked: true })
  requireVerifiedEmail(actor)
  requireRoles(actor, allowedRoles)

  const account = await getAdminFirestore().collection(COLLECTIONS.users).doc(actor.uid).get()
  if (account.get('status') !== 'activo' || account.get('role') !== actor.role) {
    throw new HttpError(
      403,
      'inactive-account',
      'La cuenta debe estar activa y tener el rol vigente.',
    )
  }
  return actor
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json().catch(() => null)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return json({ message: 'Datos de operación inválidos.' }, 400)
    }

    const input = body as Input
    const operation = requiredString(input, 'operation')
    if (operation === 'create-calendar-entry') {
      const actor = await verifyActor(request, ['administrador'])
      return json(
        await createAcademicCalendarEntry(actor, {
          requestId: requiredString(input, 'requestId'),
          dateKey: requiredString(input, 'dateKey'),
          kind: calendarKind(input),
          courseIds: stringArray(input, 'courseIds'),
          reason: requiredString(input, 'reason'),
        }),
      )
    }

    const actor = await verifyActor(request, ['administrador', 'docente'])
    if (operation === 'create-schedule-version') {
      return json(
        await createScheduleVersion(actor, {
          scheduleId: requiredString(input, 'scheduleId'),
          version: integer(input, 'version'),
          dayOfWeek: integer(input, 'dayOfWeek'),
          startTime: requiredString(input, 'startTime'),
          endTime: requiredString(input, 'endTime'),
          classroom: optionalString(input, 'classroom'),
          validFrom: requiredString(input, 'validFrom'),
          validTo: optionalString(input, 'validTo'),
          status: scheduleStatus(input),
          reason: requiredString(input, 'reason'),
        }),
      )
    }

    if (operation === 'create-schedule-exception') {
      return json(
        await createScheduleException(actor, {
          scheduleId: requiredString(input, 'scheduleId'),
          dateKey: requiredString(input, 'dateKey'),
          type: exceptionType(input),
          newDateKey: optionalString(input, 'newDateKey'),
          newStartTime: optionalString(input, 'newStartTime'),
          newEndTime: optionalString(input, 'newEndTime'),
          classroom: optionalString(input, 'classroom'),
          reason: requiredString(input, 'reason'),
        }),
      )
    }

    return json({ message: 'La operación solicitada no existe.' }, 400)
  } catch (error) {
    if (error instanceof HttpError) {
      return json({ message: error.message, code: error.code }, error.status)
    }
    return json({ message: 'No se pudo guardar la configuración académica.' }, 500)
  }
}
