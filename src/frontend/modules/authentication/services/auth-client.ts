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
import { resolveTeacherDepartment } from '@/shared/constants/departments'
import { normalizeText } from '@/shared/text/utf8'
import { isAppRole, type AppRole } from '@/shared/types/roles'
import {
  validateRegistration,
  type RegistrationInput,
  type RegistrationRole,
} from '@/shared/validation/registration'

export type AppProfile = {
  uid: string
  fullName: string
  email: string
  role: AppRole
  status: string
  emailVerified: boolean
}

export type AuthResult = { ok: true } | { ok: false; error: string }

export type RegisterResult =
  | { ok: true; role: RegistrationRole; status: 'activo' | 'pendiente' }
  | { ok: false; error: string }

const NOT_CONFIGURED =
  'Firebase no está configurado. Falta completar las variables NEXT_PUBLIC_FIREBASE_* en .env.local.'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

// Debe coincidir con DATA_BACKEND=postgres en el servidor: activa el registro
// y la lectura de perfil contra las rutas SQL (/api/account/*).
const USE_POSTGRES = process.env.NEXT_PUBLIC_DATA_BACKEND === 'postgres'

export function validateStudentRegistration(input: {
  fullName: string
  email: string
  password: string
  confirmation: string
  code: string
  program: string
}): string | null {
  return validateRegistration({ ...input, role: 'estudiante' })
}

export async function loadProfile(uid: string): Promise<AppProfile | null> {
  const client = getFirebaseClient()
  if (!client) return null

  if (USE_POSTGRES) {
    try {
      const user = client.auth.currentUser
      if (!user || user.uid !== uid) return null
      const response = await fetch('/api/account/me', {
        headers: { Authorization: `Bearer ${await user.getIdToken()}` },
        cache: 'no-store',
      })
      if (!response.ok) return null
      const body = (await response.json()) as {
        profile?: {
          uid?: unknown
          fullName?: unknown
          email?: unknown
          role?: unknown
          status?: unknown
          emailVerified?: unknown
        }
      }
      const profile = body.profile
      if (!profile || profile.uid !== uid || !isAppRole(profile.role)) return null
      return {
        uid,
        fullName: typeof profile.fullName === 'string' ? profile.fullName : '',
        email: typeof profile.email === 'string' ? profile.email : '',
        role: profile.role,
        status: typeof profile.status === 'string' ? profile.status : 'activo',
        emailVerified: profile.emailVerified === true,
      }
    } catch {
      return null
    }
  }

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

export async function registerAccount(input: RegistrationInput): Promise<RegisterResult> {
  const validation = validateRegistration(input)
  if (validation) return { ok: false, error: validation }

  const client = getFirebaseClient()
  if (!client) return { ok: false, error: NOT_CONFIGURED }

  const role: RegistrationRole = input.role === 'docente' ? 'docente' : 'estudiante'
  const fullName = normalizeText(input.fullName)
  const email = input.email.trim().toLowerCase()
  const code = normalizeText(input.code)
  const program = role === 'estudiante' ? normalizeText(input.program ?? '') : ''
  const department = role === 'docente' ? resolveTeacherDepartment(input.department) : null
  if (role === 'docente' && !department) {
    return { ok: false, error: 'Selecciona un departamento académico válido.' }
  }
  // Los docentes se registran pendientes de aprobación administrativa; los
  // estudiantes quedan activos y solo requieren verificar su correo.
  const status = role === 'docente' ? 'pendiente' : 'activo'

  try {
    const credential = await createUserWithEmailAndPassword(client.auth, email, input.password)

    try {
      await updateProfile(credential.user, { displayName: fullName })
      if (!USE_POSTGRES) {
        await setDoc(doc(client.firestore, 'users', credential.user.uid), {
          uid: credential.user.uid,
          fullName,
          email,
          role,
          status,
          emailVerified: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      }
    } catch {
      await signOut(client.auth).catch(() => undefined)
      return {
        ok: false,
        error:
          'La cuenta se creó pero no se pudo guardar el perfil. Contacta al administrador antes de volver a registrarte.',
      }
    }

    // En modo PostgreSQL el servidor crea `users` y el perfil académico en una
    // sola transacción. En modo Firestore el perfil (`students/{uid}` o
    // `teachers/{uid}`) lo crea el servidor con Admin SDK; las Security Rules
    // no permiten escrituras de cliente en esas colecciones.
    const profileResponse = await fetch(
      USE_POSTGRES
        ? '/api/account/register'
        : role === 'docente'
          ? '/api/teacher/profile'
          : '/api/student/profile',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${await credential.user.getIdToken()}`,
        },
        body: JSON.stringify(
          USE_POSTGRES
            ? {
                role,
                fullName,
                code,
                ...(role === 'docente' ? { department } : { program }),
              }
            : role === 'docente'
              ? { code, department }
              : { code, program },
        ),
        cache: 'no-store',
      },
    ).catch(() => null)
    if (!profileResponse?.ok) {
      const body = (await profileResponse?.json().catch(() => null)) as { message?: unknown } | null
      await signOut(client.auth).catch(() => undefined)
      return {
        ok: false,
        error:
          typeof body?.message === 'string'
            ? body.message
            : role === 'docente'
              ? 'La cuenta se creó pero no se pudo guardar el perfil docente. Contacta al administrador.'
              : 'La cuenta se creó pero no se pudo guardar el perfil académico. Contacta al administrador.',
      }
    }

    await sendEmailVerification(credential.user).catch(() => undefined)
    await signOut(client.auth).catch(() => undefined)
    return { ok: true, role, status }
  } catch (error) {
    return { ok: false, error: translateAuthError(error) }
  }
}

/** Compatibilidad con el flujo anterior, solo para estudiantes. */
export async function registerStudent(input: {
  fullName: string
  email: string
  password: string
  code: string
  program: string
  confirmation?: string
}): Promise<RegisterResult> {
  return registerAccount({
    fullName: input.fullName,
    email: input.email,
    role: 'estudiante',
    code: input.code,
    program: input.program,
    department: '',
    password: input.password,
    confirmation: input.confirmation ?? input.password,
  })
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
