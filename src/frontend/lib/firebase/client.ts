import { getApp, getApps, initializeApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { getFunctions } from 'firebase/functions'
import { connectStorageEmulator, getStorage } from 'firebase/storage'

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
}

const appName = 'asiste-qr'
const useEmulators = process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === 'true'
const emulatorHost = process.env.NEXT_PUBLIC_FIREBASE_EMULATOR_HOST || '127.0.0.1'

let appCheck: AppCheck | undefined
let emulatorsConnected = false

/**
 * La configuración web de Firebase es pública por diseño. Las credenciales de
 * servidor (cuenta de servicio) nunca deben llegar al navegador.
 */
export function isFirebaseConfigured() {
  return Object.values(config).every((value) => Boolean(value))
}

export function getFirebaseClient() {
  if (typeof window === 'undefined' || !isFirebaseConfigured()) {
    return null
  }

  const app = getApps().some((existing) => existing.name === appName)
    ? getApp(appName)
    : initializeApp(config, appName)

  const auth = getAuth(app)
  const firestore = getFirestore(app)
  const storage = getStorage(app)
  const functions = getFunctions(app)

  if (useEmulators && !emulatorsConnected) {
    connectAuthEmulator(auth, `http://${emulatorHost}:9099`, { disableWarnings: true })
    connectFirestoreEmulator(firestore, emulatorHost, 8080)
    connectStorageEmulator(storage, emulatorHost, 9199)
    emulatorsConnected = true
  }

  const siteKey = process.env.NEXT_PUBLIC_FIREBASE_RECAPTCHA_SITE_KEY

  if (siteKey && !useEmulators) {
    appCheck ??= initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    })
  }

  return { auth, firestore, storage, functions }
}
