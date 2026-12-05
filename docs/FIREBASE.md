# Firebase

## Estado del repositorio

- `src/lib/firebase/client.ts` prepara Authentication, Firestore, Storage y el cliente para invocar Cloud Functions. Devuelve `null` fuera del navegador o si falta configuración pública.
- `firebase.json` define emuladores de Auth en el puerto 9099, Firestore en el 8080 y Storage en el 9199. El SDK web todavía requiere cablear explícitamente esos emuladores para usarlos desde la interfaz.
- `firestore.rules` y `storage.rules` deniegan lecturas y escrituras. `firestore.indexes.json` comienza vacío.
- [`functions/`](../functions/) está reservado para el backend de Cloud Functions. Aún no hay funciones ejecutables ni configuración para desplegarlas.

## Cloud Functions

El SDK web permite invocar funciones. Al implementar la primera función se añadirá un manifiesto propio en `functions/` y se registrará el directorio en `firebase.json`.

Las funciones invocables validarán identidad, rol, datos y ámbito de acceso. Las operaciones de QR y asistencia exigirán App Check. Los cierres programados y el registro de ausencias deberán tolerar reintentos.

## Configuración web

Los nombres de las variables públicas están en `.env.example`. Los valores pueden quedar vacíos durante el desarrollo de interfaz. La inicialización opcional de App Check usa la clave pública de sitio de reCAPTCHA Enterprise. Las credenciales de servidor deben permanecer fuera de las variables `NEXT_PUBLIC_*`. [Configuración web de App Check](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider)

## Pruebas e implementación

Primero se deben probar el acceso y las denegaciones en los emuladores. Las futuras funciones de asistencia, cambio de rol y gestión de sesión deben verificar identidad, ámbito y datos de entrada en servidor. App Check complementa las comprobaciones de identidad y permisos. [Emulator Suite](https://firebase.google.com/docs/emulator-suite/install_and_configure) · [Reglas de Firestore](https://firebase.google.com/docs/firestore/security/rules-conditions)
