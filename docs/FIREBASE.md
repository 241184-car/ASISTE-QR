# Firebase

## Estado del repositorio

- Proyecto: `asiste-qr-35ddb`. El alias está en `.firebaserc`.
- `src/lib/firebase/client.ts` inicializa Authentication, Firestore, Storage y el cliente de Functions bajo demanda. Devuelve `null` en servidor o si falta configuración pública.
- Los emuladores se activan con `NEXT_PUBLIC_FIREBASE_USE_EMULATORS=true` (Auth 9099, Firestore 8080, Storage 9199) y no consumen cuota real.
- `firestore.rules` ya protege `users/{uid}`: alta pública solo como `estudiante`, lectura propia o de administrador, y cambios de rol reservados al administrador.
- `storage.rules` continúa denegando todo hasta la fase de archivos.
- `functions/` queda vacío a propósito: Cloud Functions exige el plan Blaze.

## Decisión de arquitectura

Las operaciones privilegiadas (validar QR, registrar asistencia, asignar roles, cerrar sesiones) se ejecutan en **Route Handlers o Server Actions de Next.js** con `firebase-admin`. Es equivalente funcional a Cloud Functions, mantiene la validación en servidor y no exige Blaze.

La automatización programada usa un cron externo (cron-job.org) contra una ruta de Next.js con secreto compartido y escrituras idempotentes. No se usan triggers de Firestore.

## Cloud Functions

No se desplegarán mientras el proyecto permanezca en Spark. La documentación oficial lo confirma: desplegar Functions requiere Blaze. El directorio `functions/` no tiene manifiesto ni código.

## Configuración web

Los nombres de las variables públicas están en `.env.example`. Los valores se copian desde la consola de Firebase. La inicialización opcional de App Check usa reCAPTCHA Enterprise, que tiene **10,000 evaluaciones gratuitas al mes**; por eso se activa solo en endpoints sensibles. Las credenciales de servidor deben permanecer fuera de las variables `NEXT_PUBLIC_*`.

## Autenticación (Fase 1)

- Registro público: crea la cuenta en Auth y el documento `users/{uid}` con rol `estudiante`.
- El formulario no puede asignar privilegios: la regla de Firestore rechaza cualquier otro rol.
- Inicio y cierre de sesión, recuperación de contraseña y verificación de correo usan el SDK web.
- `RouteGuard` exige correo verificado, perfil válido y rol autorizado.
- Las cuentas de docente y administrador se crearán desde el servidor en la Fase 2.

## Pruebas e implementación

Primero se prueban accesos y denegaciones en los emuladores. Las operaciones sensibles deben verificar identidad, ámbito y datos de entrada en servidor. [Emulator Suite](https://firebase.google.com/docs/emulator-suite/install_and_configure) · [Reglas de Firestore](https://firebase.google.com/docs/firestore/security/rules-conditions)
