import { NextResponse } from 'next/server'
import { HttpError, verifyRequestActor } from '@/backend/lib/firebase/server-auth'

export const dynamic = 'force-dynamic'

/**
 * Devuelve la identidad verificada en el servidor. Sirve como punto de control
 * para que el cliente confirme el rol emitido por custom claims y nunca
 * deduzca permisos desde datos que él mismo puede escribir.
 */
export async function GET(request: Request) {
  try {
    const actor = await verifyRequestActor(request)
    return NextResponse.json({
      uid: actor.uid,
      email: actor.email,
      emailVerified: actor.emailVerified,
      role: actor.role,
    })
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json(
        { error: error.code, message: error.message },
        { status: error.status },
      )
    }
    return NextResponse.json({ error: 'server-error' }, { status: 500 })
  }
}
