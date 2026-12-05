import 'server-only'
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app'
import { getAuth, type Auth } from 'firebase-admin/auth'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'

const ADMIN_APP_NAME = 'asiste-qr-admin'

let cachedApp: App | null = null

/** El SDK de administración solo debe usarse en el servidor de Next.js. */
export function isFirebaseEmulator(): boolean {
  return Boolean(process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST)
}

export function isFirebaseAdminConfigured(): boolean {
  return (
    Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) ||
    Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS) ||
    isFirebaseEmulator()
  )
}

function resolveProjectId(): string {
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GCLOUD_PROJECT ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID

  if (!projectId) {
    throw new Error(
      'Firebase Admin: falta FIREBASE_PROJECT_ID (o GCLOUD_PROJECT) en el entorno del servidor.',
    )
  }
  return projectId
}

function readServiceAccount(): ServiceAccount {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (!raw) throw new Error('Firebase Admin: FIREBASE_SERVICE_ACCOUNT_JSON está vacío.')

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('Firebase Admin: FIREBASE_SERVICE_ACCOUNT_JSON no contiene JSON válido.')
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Firebase Admin: la cuenta de servicio no tiene el formato esperado.')
  }
  return parsed as ServiceAccount
}

export function getAdminApp(): App {
  if (cachedApp) return cachedApp

  const existing = getApps().find((app) => app.name === ADMIN_APP_NAME)
  if (existing) {
    cachedApp = existing
    return existing
  }

  const projectId = resolveProjectId()
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON

  if (serviceAccount) {
    cachedApp = initializeApp({ projectId, credential: cert(readServiceAccount()) }, ADMIN_APP_NAME)
  } else if (isFirebaseEmulator()) {
    // Los emuladores no validan credenciales: nunca se usa esto en producción.
    cachedApp = initializeApp({ projectId }, ADMIN_APP_NAME)
  } else {
    cachedApp = initializeApp({ projectId, credential: applicationDefault() }, ADMIN_APP_NAME)
  }

  return cachedApp
}

export function getAdminFirestore(): Firestore {
  return getFirestore(getAdminApp())
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp())
}
