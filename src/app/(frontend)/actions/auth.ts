'use server'

import config from '@payload-config'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'
import { appAuth } from '@/backend/auth/app-auth'

export type AuthState = {
  error?: string
  message?: string
}

export async function loginAction(_previous: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get('email') || '')
    .trim()
    .toLowerCase()
  const password = String(formData.get('password') || '')

  if (!email || !email.includes('@') || password.length < 8) {
    return { error: 'Ingresa un correo válido y una contraseña de al menos 8 caracteres.' }
  }

  try {
    const user = await appAuth.login(email, password)
    if (!user || user.status !== 'activo') {
      await appAuth.logout()
      return { error: 'Esta cuenta no se encuentra activa.' }
    }
  } catch {
    return { error: 'Las credenciales no son válidas o la cuenta está bloqueada temporalmente.' }
  }

  redirect('/panel')
}

export async function logoutAction() {
  await appAuth.logout()
  redirect('/login')
}

export async function forgotPasswordAction(
  _previous: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = String(formData.get('email') || '')
    .trim()
    .toLowerCase()
  if (!email || !email.includes('@')) return { error: 'Ingresa un correo válido.' }

  try {
    const payload = await getPayload({ config })
    await payload.forgotPassword({
      collection: 'users',
      overrideAccess: true,
      data: { email },
    })
  } catch {
    // Keep the response identical to avoid account enumeration.
  }

  return {
    message:
      'Si la cuenta existe y el servicio de correo está configurado, recibirás instrucciones.',
  }
}

export async function resetPasswordAction(
  token: string,
  _previous: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const password = formData.get('password')
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return { error: 'Ingresa una contraseña de entre 8 y 128 caracteres.' }
  }
  if (password !== formData.get('confirmation')) {
    return { error: 'Las contraseñas deben coincidir.' }
  }
  try {
    const payload = await getPayload({ config })
    await payload.resetPassword({
      collection: 'users',
      overrideAccess: false,
      data: { token, password },
    })
    await appAuth.logout()
  } catch {
    return { error: 'El enlace no es válido o ha vencido. Solicita uno nuevo.' }
  }
  redirect('/login')
}
