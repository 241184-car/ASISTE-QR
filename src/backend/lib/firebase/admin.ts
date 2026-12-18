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
import { logServerError } from '@/backend/lib/observability'
import { readServiceAccountFromEnv, type ServiceAccountCredentials } from './service-account'

const ADMIN_APP_NAME = 'asiste-qr-admin'

let cachedApp: App | null = null

/** El SDK de administración solo debe usarse en el servidor de Next.js. */
export function isFirebaseEmulator(): boolean {
  return Boolean(process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST)
}

export function isFirebaseAdminConfigured(): boolean {
  return (
    Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) ||
    Boolean(process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) ||
    Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS) ||
    isFirebaseEmulator()
  )
}

function resolveProjectId(accountProjectId: string | null): string {
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GCLOUD_PROJECT ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    accountProjectId

  if (!projectId) {
    throw new Error(
      'Firebase Admin: falta FIREBASE_PROJECT_ID (o GCLOUD_PROJECT) en el entorno del servidor.',
    )
  }
  return projectId
}

function toServiceAccount(
  credentials: ServiceAccountCredentials,
  projectId: string,
): ServiceAccount {
  return {
    projectId,
    clientEmail: credentials.account.clientEmail,
    privateKey: credentials.account.privateKey,
  }
}

export function getAdminApp(): App {
  if (cachedApp) return cachedApp

  const existing = getApps().find((app) => app.name === ADMIN_APP_NAME)
  if (existing) {
    cachedApp = existing
    return existing
  }

  let source = 'application-default'
  try {
    const credentials = readServiceAccountFromEnv()
    const projectId = resolveProjectId(credentials?.account.projectId ?? null)

    if (credentials) {
      source = credentials.source
      cachedApp = initializeApp(
        { projectId, credential: cert(toServiceAccount(credentials, projectId)) },
        ADMIN_APP_NAME,
      )
    } else if (isFirebaseEmulator()) {
      // Los emuladores no validan credenciales: nunca se usa esto en producción.
      source = 'emulator'
      cachedApp = initializeApp({ projectId }, ADMIN_APP_NAME)
    } else {
      cachedApp = initializeApp({ projectId, credential: applicationDefault() }, ADMIN_APP_NAME)
    }

    if (source !== 'emulator') {
      console.info('[firebase-admin] SDK inicializado', { projectId, source })
    }
    return cachedApp
  } catch (error) {
    logServerError('firebase-admin', error, { source, emulator: isFirebaseEmulator() })
    throw error
  }
}

export function getAdminFirestore(): Firestore {
  return getFirestore(getAdminApp())
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp())
}
