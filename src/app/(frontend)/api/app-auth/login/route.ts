import { appAuth } from '@/backend/auth/app-auth'

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    email?: unknown
    password?: unknown
  } | null
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''

  if (!email.includes('@') || password.length < 8) {
    return Response.json({ ok: false, message: 'Datos de acceso no válidos.' }, { status: 400 })
  }

  try {
    const user = await appAuth.login(email, password)
    if (!user || user.status !== 'activo') {
      await appAuth.logout()
      return Response.json({ ok: false, message: 'La cuenta no está activa.' }, { status: 403 })
    }
    return Response.json({ ok: true, role: user.role })
  } catch {
    return Response.json({ ok: false, message: 'Credenciales no válidas.' }, { status: 401 })
  }
}
