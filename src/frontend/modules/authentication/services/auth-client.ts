'use client'

import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth'
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { getFirebaseClient } from '@/frontend/lib/firebase/client'
import { translateAuthError } from '@/frontend/lib/firebase/errors'
import { isAppRole, type AppRole } from '@/shared/types/roles'

export type AppProfile = {
  uid: string
  fullName: string
  email: string
  role: AppRole
  status: string
  emailVerified: boolean
}

export type AuthResult = { ok: true } | { ok: false; error: string }

const NOT_CONFIGURED =
  'Firebase no está configurado. Falta completar las variables NEXT_PUBLIC_FIREBASE_* en .env.local.'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function validateStudentRegistration(input: {
  fullName: string
  email: string
  password: string
  confirmation: string
  code: string
  program: string
}): string | null {
  const fullName = input.fullName.trim().replace(/\s+/g, ' ')
  if (fullName.length < 2 || fullName.length > 120) {
    return 'Escribe tu nombre completo (entre 2 y 120 caracteres).'
  }
  if (!EMAIL_PATTERN.test(input.email.trim())) {
    return 'El correo no tiene un formato válido.'
  }
  const code = input.code.trim()
  if (code.length === 0 || code.length > 40) {
    return 'Ingresa tu código institucional (entre 1 y 40 caracteres).'
  }
  const program = input.program.trim()
  if (program.length < 2 || program.length > 120) {
    return 'Escribe tu programa o carrera (entre 2 y 120 caracteres).'
  }
  if (input.password.length < 8 || input.password.length > 128) {
    return 'La contraseña debe tener entre 8 y 128 caracteres.'
  }
  if (input.password !== input.confirmation) {
    return 'Las contraseñas no coinciden.'
  }
  return null
}

export async function loadProfile(uid: string): Promise<AppProfile | null> {
  const client = getFirebaseClient()
  if (!client) return null

  try {
    const snapshot = await getDoc(doc(client.firestore, 'users', uid))
    if (!snapshot.exists()) return null
    const data = snapshot.data()
    const role = data.role as unknown

    if (!isAppRole(role)) return null

    return {
      uid,
      fullName: typeof data.fullName === 'string' ? data.fullName : '',
      email: typeof data.email === 'string' ? data.email : '',
      role,
      status: typeof data.status === 'string' ? data.status : 'activo',
      emailVerified: data.emailVerified === true,
    }
  } catch {
    return null
  }
}

export async function registerStudent(input: {
  fullName: string
  email: string
  password: string
  code: string
  program: string
}): Promise<AuthResult> {
  const client = getFirebaseClient()
  if (!client) return { ok: false, error: NOT_CONFIGURED }

  const fullName = input.fullName.trim().replace(/\s+/g, ' ')
  const email = input.email.trim().toLowerCase()
  const code = input.code.trim()
  const program = input.program.trim().replace(/\s+/g, ' ')

  try {
    const credential = await createUserWithEmailAndPassword(client.auth, email, input.password)

    try {
      await updateProfile(credential.user, { displayName: fullName })
      await setDoc(doc(client.firestore, 'users', credential.user.uid), {
        uid: credential.user.uid,
        fullName,
        email,
        role: 'estudiante' as AppRole,
        status: 'activo',
        emailVerified: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    } catch {
      await signOut(client.auth).catch(() => undefined)
      return {
        ok: false,
        error:
          'La cuenta se creó pero no se pudo guardar el perfil. Contacta al administrador antes de volver a registrarte.',
      }
    }

    // El perfil académico `students/{uid}` lo crea el servidor con Admin SDK
    // (las Security Rules no permiten escrituras de cliente en esa colección).
    const profileResponse = await fetch('/api/student/profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${await credential.user.getIdToken()}`,
      },
      body: JSON.stringify({ code, program }),
      cache: 'no-store',
    }).catch(() => null)
    if (!profileResponse?.ok) {
      const body = (await profileResponse?.json().catch(() => null)) as { message?: unknown } | null
      await signOut(client.auth).catch(() => undefined)
      return {
        ok: false,
        error:
          typeof body?.message === 'string'
            ? body.message
            : 'La cuenta se creó pero no se pudo guardar el perfil académico. Contacta al administrador.',
      }
    }

    await sendEmailVerification(credential.user).catch(() => undefined)
    await signOut(client.auth).catch(() => undefined)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: translateAuthError(error) }
  }
}

export async function signInApp(email: string, password: string): Promise<AuthResult> {
  const client = getFirebaseClient()
  if (!client) return { ok: false, error: NOT_CONFIGURED }

  try {
    await signInWithEmailAndPassword(client.auth, email.trim().toLowerCase(), password)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: translateAuthError(error) }
  }
}

export async function signOutApp(): Promise<void> {
  const client = getFirebaseClient()
  if (!client) return
  await signOut(client.auth).catch(() => undefined)
}

export async function sendReset(email: string): Promise<AuthResult> {
  const client = getFirebaseClient()
  if (!client) return { ok: false, error: NOT_CONFIGURED }

  try {
    const normalized = email.trim().toLowerCase()
    if (!EMAIL_PATTERN.test(normalized)) {
      return { ok: false, error: 'El correo no tiene un formato válido.' }
    }
    await sendPasswordResetEmail(client.auth, normalized)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: translateAuthError(error) }
  }
}

export async function verifyResetCode(oobCode: string): Promise<string | null> {
  const client = getFirebaseClient()
  if (!client) return null

  try {
    return await verifyPasswordResetCode(client.auth, oobCode)
  } catch {
    return null
  }
}

export async function confirmReset(oobCode: string, password: string): Promise<AuthResult> {
  const client = getFirebaseClient()
  if (!client) return { ok: false, error: NOT_CONFIGURED }

  if (password.length < 8 || password.length > 128) {
    return { ok: false, error: 'La contraseña debe tener entre 8 y 128 caracteres.' }
  }

  try {
    await confirmPasswordReset(client.auth, oobCode, password)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: translateAuthError(error) }
  }
}

export async function resendVerification(): Promise<AuthResult> {
  const client = getFirebaseClient()
  if (!client?.auth.currentUser) {
    return { ok: false, error: 'No hay una sesión activa.' }
  }

  try {
    await sendEmailVerification(client.auth.currentUser)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: translateAuthError(error) }
  }
}

export async function refreshVerification(): Promise<boolean> {
  const client = getFirebaseClient()
  if (!client?.auth.currentUser) return false

  try {
    await reload(client.auth.currentUser)
    return client.auth.currentUser.emailVerified
  } catch {
    return false
  }
}

/**
 * Pide al servidor que reconcilie el custom claim del rol con el perfil y, si
 * cambió, fuerza un token nuevo para que Firestore Security Rules lo vean.
 */
async function syncSessionRole(user: User): Promise<void> {
  try {
    const current = await user.getIdTokenResult()
    const response = await fetch('/api/session', {
      headers: { Authorization: `Bearer ${await user.getIdToken()}` },
      cache: 'no-store',
    })
    if (!response.ok) return
    const body = (await response.json()) as { role?: unknown }
    if ((body.role ?? null) !== (current.claims.role ?? null)) {
      await user.getIdToken(true)
    }
  } catch {
    // Un fallo de red no bloquea la sesión: los paneles reconcilian al reintentar.
  }
}

export function subscribeToAuth(
  onChange: (state: { user: User | null; profile: AppProfile | null }) => void,
): () => void {
  const client = getFirebaseClient()
  if (!client) {
    onChange({ user: null, profile: null })
    return () => undefined
  }

  return onAuthStateChanged(client.auth, (user) => {
    if (!user) {
      onChange({ user: null, profile: null })
      return
    }

    void (async () => {
      await syncSessionRole(user)
      const profile = await loadProfile(user.uid)
      onChange({ user, profile })
    })()
  })
}
