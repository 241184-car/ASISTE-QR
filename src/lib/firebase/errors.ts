import { FirebaseError } from 'firebase/app'

/**
 * Traduce códigos de Firebase Auth a mensajes que la interfaz puede mostrar.
 * Nunca se expone el código interno ni detalles del proveedor al usuario.
 */
export function translateAuthError(error: unknown): string {
  if (error instanceof FirebaseError) {
    // El SDK deriva el código del mensaje del servidor: la API key inválida
    // llega como `auth/api-key-not-valid.-please-pass-a-valid-api-key.`.
    if (error.code === 'auth/invalid-api-key' || error.code.startsWith('auth/api-key-not-valid')) {
      return 'La configuración de Firebase del sitio no es válida. Contacta al administrador.'
    }
    if (error.code.startsWith('auth/requests-from-referer')) {
      return 'Este dominio no está autorizado en Firebase.'
    }
    switch (error.code) {
      case 'auth/invalid-email':
        return 'El correo no tiene un formato válido.'
      case 'auth/missing-password':
        return 'Ingresa tu contraseña.'
      case 'auth/weak-password':
        return 'La contraseña debe tener al menos 8 caracteres.'
      case 'auth/email-already-in-use':
        return 'Ya existe una cuenta con ese correo.'
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Correo o contraseña incorrectos.'
      case 'auth/user-disabled':
        return 'Esta cuenta está deshabilitada. Contacta al administrador.'
      case 'auth/too-many-requests':
        return 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.'
      case 'auth/network-request-failed':
        return 'No se pudo conectar con el servidor. Revisa tu conexión.'
      case 'auth/expired-action-code':
        return 'El enlace expiró. Solicita uno nuevo.'
      case 'auth/invalid-action-code':
        return 'El enlace no es válido o ya fue utilizado.'
      case 'auth/operation-not-allowed':
        return 'El acceso con correo y contraseña no está habilitado.'
      case 'auth/configuration-not-found':
        return 'La autenticación aún no está habilitada en Firebase. Un administrador debe activarla en la consola.'
      case 'auth/app-not-authorized':
      case 'auth/unauthorized-domain':
        return 'Este dominio no está autorizado en Firebase.'
      default:
        return `No se pudo completar la operación (${error.code}).`
    }
  }

  if (error instanceof Error && /permission|insufficient/i.test(error.message)) {
    return 'No tienes permisos para realizar esta operación.'
  }

  return 'Ocurrió un error inesperado. Vuelve a intentarlo.'
}
