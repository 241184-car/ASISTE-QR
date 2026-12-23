# Firebase

## Estado del repositorio

- Proyecto: `asiste-qr-35ddb`. El alias está en `.firebaserc`.
- `src/frontend/lib/firebase/client.ts` inicializa Authentication, Firestore, Storage y el cliente de Functions bajo demanda. Devuelve `null` en servidor o si falta configuración pública.
- Los emuladores se activan con `NEXT_PUBLIC_FIREBASE_USE_EMULATORS=true` (Auth 9099, Firestore 8080, Storage 9199) y no consumen cuota real.
- `firestore.rules` ya protege `users/{uid}`: alta pública solo como `estudiante`, lectura propia o de administrador, y cambios de rol reservados al administrador.
- `storage.rules` continúa denegando todo hasta la fase de archivos.
- `functions/` queda vacío a propósito: Cloud Functions exige el plan Blaze.

## Decisión de arquitectura

Las operaciones privilegiadas (validar QR, registrar asistencia, asignar roles, cerrar sesiones) se ejecutan en **Route Handlers o Server Actions de Next.js** con `firebase-admin`. Es equivalente funcional a Cloud Functions, mantiene la validación en servidor y no exige Blaze.

La preparación bajo demanda puede ejecutarse cuando una persona carga el panel
docente o solicita un token QR. Para la ejecución desatendida, `vercel.json`
declara un Cron diario (plan Hobby de Vercel: máximo una ejecución al día) que
invoca `GET /api/internal/attendance/tick` a las 12:00 UTC (07:00 en
America/Lima); exige `CRON_SECRET` en el entorno de Production (Vercel lo envía
como `Authorization: Bearer <CRON_SECRET>`). Sin ese secreto el endpoint responde
503 `cron-not-configured` y lo registra en los logs. Para intervalos de 5 a 10
minutos, configura un disparador externo (GitHub Actions, cron-job.org u otro)
que llame al mismo endpoint (GET o POST) con `Authorization: Bearer <CRON_SECRET>`.
Cloud Scheduler y Cloud Functions no se usan en Spark.

## Cloud Functions

No se desplegarán mientras el proyecto permanezca en Spark. La documentación oficial lo confirma: desplegar Functions requiere Blaze. El directorio `functions/` no tiene manifiesto ni código.

## Configuración web

Los nombres de las variables públicas están en `.env.example`. Los valores se copian desde la consola de Firebase. La inicialización opcional de App Check usa reCAPTCHA Enterprise, que tiene **10,000 evaluaciones gratuitas al mes**; por eso se activa solo en endpoints sensibles. Las credenciales de servidor deben permanecer fuera de las variables `NEXT_PUBLIC_*`.

## Estado verificado de la conexión

Comprobado el 2026-12-05 sin crear usuarios ni escribir datos:

| Comprobación                   | Resultado                                                          |
| ------------------------------ | ------------------------------------------------------------------ |
| Proyecto                       | `asiste-qr-35ddb` (coincide con el SDK oficial de la app web)      |
| App web                        | `ASISTE QR WEB`, appId `1:661049249393:web:37bf84b3fbc2fc598595d0` |
| `authDomain` / `storageBucket` | Coinciden con la configuración registrada                          |
| `.env.local`                   | 6 variables `NEXT_PUBLIC_FIREBASE_*`; ignorado por Git             |
| SDK del navegador              | Inicializa y llega a `identitytoolkit.googleapis.com`              |
| Authentication                 | **Sin inicializar**: responde `400 CONFIGURATION_NOT_FOUND`        |
| Firestore                      | **Sin crear**: la API está deshabilitada en el proyecto            |
| Hosting                        | Sin desplegar (`/__/firebase/init.json` → 404)                     |

Mientras Authentication no se active en la consola, cualquier inicio de sesión devuelve
`auth/configuration-not-found`. La interfaz ya muestra ese estado con un mensaje claro.

### Activación pendiente en la consola

1. **Authentication → Comenzar** y habilitar el proveedor **Correo electrónico/Contraseña**.
2. **Authentication → Settings → Authorized domains**: añadir `localhost` y el dominio final.
3. **Authentication → Templates → Password reset**: URL de acción `https://<dominio>/recuperar`.
4. **Firestore → Crear base de datos** (modo producción, región cercana).
5. Desplegar `firestore.rules` cuando se autorice.

## Autenticación (Fase 1)

- Registro público: el formulario pide nombre, correo, **código institucional** y
  **programa/carrera**; crea la cuenta en Auth y el documento `users/{uid}` con rol
  `estudiante`, y luego `POST /api/student/profile` (con el ID token recién emitido)
  crea el perfil académico `students/{uid}` con Admin SDK. Así el estudiante aparece
  de inmediato en Administración → Estudiantes sin que el administrador lo cargue a
  mano; el alta es idempotente y solo puede crear el perfil propio.
- La auto-matrícula de cursos usa `POST /api/student/enroll` con el código único
  del curso (`enrollmentCode`, 6–8 alfanuméricos). El estudiante solo puede
  matricularse a sí mismo; `enrollments`, `enrollmentCodes` y
  `enrollmentRateLimits` siguen sin escritura directa desde el cliente.
- El formulario no puede asignar privilegios: la regla de Firestore rechaza cualquier otro rol.
- Inicio y cierre de sesión, recuperación de contraseña y verificación de correo usan el SDK web.
- `RouteGuard` exige correo verificado, perfil válido y rol autorizado.
- Las cuentas de docente y administrador se crearán desde el servidor en la Fase 2.

## Pruebas e implementación

Primero se prueban accesos y denegaciones en los emuladores. Las operaciones sensibles deben verificar identidad, ámbito y datos de entrada en servidor. [Emulator Suite](https://firebase.google.com/docs/emulator-suite/install_and_configure) · [Reglas de Firestore](https://firebase.google.com/docs/firestore/security/rules-conditions)

## Fase 2: modelo, servidor y reglas

- El modelo completo está en `src/shared/models/` y documentado en
  [DATABASE.md](DATABASE.md).
- `src/backend/lib/firebase/admin.ts` inicializa `firebase-admin` solo en servidor. Acepta
  la cuenta de servicio como JSON (`FIREBASE_SERVICE_ACCOUNT_JSON`, plano o
  "stringificado") o separada en `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`,
  normaliza claves con `\n` escapados y detecta el emulador automáticamente. Los
  errores de inicialización se registran con `[firebase-admin]` antes de fallar.
- Los errores del servidor se registran con mensaje, stack y causa mediante
  `src/backend/lib/observability.ts`; nunca se responde un 500 silencioso.
- `src/backend/lib/firebase/server-auth.ts` verifica el ID token, toma el rol del custom
  claim `role` y lo reconcilia con `users/{uid}.role` cuando el claim falta o
  quedó obsoleto; nunca confía en datos enviados por el cliente.
- Para habilitar un administrador en producción basta con editar en Firestore
  Console el campo `role` de su documento `users/{uid}` a `administrador` (con
  `status: "activo"` y correo verificado). La siguiente petición sincroniza el
  custom claim automáticamente; no hace falta ejecutar scripts con Admin SDK.
- `src/backend/modules/academic/services/admin-commands.ts` concentra las mutaciones
  privilegiadas con transacciones y verificación explícita de rol y ámbito.
- `firestore.rules` cubre las colecciones: lectura acotada por rol y
  relación académica, escritura del cliente denegada en catálogo, matrículas,
  sesiones, asistencia, contadores QR, versiones de horario, calendario,
  excepciones y auditoría.
- `firestore.indexes.json` declara los índices de las consultas implementadas.
- `GET /api/session` devuelve la identidad verificada y el rol del token.

## Fase 4: QR dinámico

- `src/backend/qr/token.ts` implementa el token determinista
  `AQ1.<franjaBase36>.<sesión>.<HMAC>` con HMAC-SHA256, comparación en tiempo
  constante y rechazo estricto de franjas anteriores o futuras.
- `POST /api/attendance/qr/token` lo emite el docente propietario o un
  administrador activo para una sesión vigente y dentro de la ventana de
  registro; el rol se toma del claim reconciliado y nunca del cliente.
  `POST /api/attendance/qr/scan` registra la asistencia del estudiante
  autenticado con transacción, ID determinista, límite de intentos y GPS
  complementario.
- `GET /api/attendance/qr/monitor` devuelve las sesiones activas, cerradas y
  próximas del día según los horarios en `America/Lima`, junto con la hora del
  servidor, el tramo (`presente`/`tardanza`/`cerrado`) y los ajustes de ventana;
  no expone tokens. El monitor QR del panel administrativo y docente sondea cada
  20 s, refresca al volver a la pestaña y prepara las sesiones del horario sin
  exigir apertura manual. Solo incluye los cursos del docente o todos los del
  administrador.
- El secreto de producción se configura en `QR_TOKEN_SECRET` (base64, mínimo 32
  bytes). En emuladores se usa un secreto de desarrollo; sin secreto en producción
  el endpoint falla cerrado.
- El QR rota según `qrWindowSeconds` y se muestra únicamente mientras la ventana
  de registro está abierta. La vista docente conserva el listener de Firestore y
  el sondeo de respaldo para las asistencias en vivo.

## Etapa 5B: persistencia del motor de horarios

- `scheduleVersions`, `academicCalendar`, `scheduleExceptions` y `scheduleAudit`
  se escriben exclusivamente desde `POST /api/academic/scheduling` con Admin
  SDK. Las Security Rules niegan tanto lectura como escritura del cliente.
- El docente solo puede versionar horarios o crear excepciones de sus cursos;
  el administrador puede hacerlo para cualquier curso y es el único que modifica
  el calendario académico. Cada operación valida cuenta activa, rol, fechas y
  datos del curso dentro del servidor.
- El panel administrativo gestiona los horarios legados mediante
  `POST /api/admin/panel` (solo rol `administrador`): alta idempotente por
  `requestId`, edición, activación/desactivación y eliminación con validación de
  curso activo, día `0–6`, horas `HH:MM` en `America/Lima` y vigencia. Las
  Security Rules mantienen `schedules` como solo lectura autenticada y escritura
  exclusiva del Admin SDK; los horarios con versiones o historial incompatible
  no se modifican ni eliminan desde este panel.
- La primera versión de un horario legado se adapta desde su documento actual.
  Al añadir una versión, la transacción conserva el snapshot anterior, limita su
  vigencia y registra actor y motivo. No hay migración de producción ni cambios
  a los IDs históricos de sesiones y asistencias.
- Las mutaciones afectan únicamente fechas futuras y rechazan cambios cuando ya
  existe una sesión materializada. Esta etapa no conecta los contratos a los
  paneles ni genera sesiones o ausencias.

## Etapa 5C: consulta de ocurrencias

- `GET /api/academic/occurrences?dateKey=YYYY-MM-DD` valida token vigente,
  correo verificado, rol y cuenta activa; los datos se consultan exclusivamente
  con Admin SDK en servidor.
- El ámbito docente se deriva de los cursos asignados en Firestore. Si se envía
  `courseId`, el servidor comprueba su titularidad antes de resolver; el
  administrador puede acotar la consulta o consultar todos los cursos.
- La ruta usa los mappers y el validador de 5B, y después llama al resolvedor
  puro de 5A con el reloj del servidor y los valores de asistencia configurados
  para `America/Lima`.
- Es una integración de lectura: no crea sesiones, no genera ausencias y no lee
  ni escribe asistencias. Las reglas de Firestore no se modificaron.

## Etapa 5D: preparación bajo demanda

- La carga del panel docente envía `POST /api/teacher/panel` con la acción
  `prepare-sessions`; la identidad y el ámbito se derivan en servidor del token
  verificado. La petición no acepta curso, docente o fecha para autorizar.
- Se resuelve la fecha actual de Lima y se preparan en transacciones solo
  sesiones dentro de la ventana de preparación de 10 minutos. Las colisiones,
  cancelaciones y horarios inactivos no producen documentos.
- El ID determinista evita duplicados bajo reintentos y concurrencia. Los
  registros manuales e históricos se dejan intactos; solo los automáticos
  avanzan de `programada` a `activa` o `cerrada`.
- El endpoint de token QR promueve una sesión automática cuando corresponde y
  usa la hora del servidor para rechazar solicitudes antes del inicio o fuera
  de la ventana. Esto habilita la emisión bajo demanda, no muestra por sí mismo
  el QR en un kiosco ni lo renueva si nadie solicita el endpoint.
- La generación automática de ausencias no forma parte de 5D.

## Etapa 5E: ausencias y reportes

- `GET /api/academic/reports` y `GET /api/academic/reports/export` verifican
  token revocado, correo, rol y estado activo de la cuenta. El servicio deriva
  la titularidad desde Firestore, acota las lecturas y entrega la misma
  autorización para datos y exportaciones XLSX/PDF.
- `POST /api/academic/reports` admite generación de ausencias y correcciones.
  La generación usa transacciones y IDs históricos deterministas; solo considera
  matrículas activas en la fecha de clase y nunca sobrescribe una asistencia
  existente. Las correcciones verifican titularidad, motivo e idempotencia, y
  crean registros de auditoría no accesibles al cliente.
- Las lecturas sensibles y las escrituras se ejecutan con Admin SDK en Next.js.
  No se modificaron Security Rules ni índices. Ningún acceso de cliente escribe
  en sesiones, asistencias, matrículas o auditorías.
- El procesamiento es **bajo demanda**: un usuario autorizado debe consultar o
  solicitar la generación después del cierre. Firebase Spark no aporta aquí un
  invocador desatendido; no se configuró cron, Scheduler ni Functions y no se
  garantiza ejecución puntual si nadie hace la solicitud.
- Las consultas se limitan a 500 sesiones, 10 000 matrículas/asistencias y un
  rango máximo de 366 días. El denominador de asistencia excluye justificados y
  pendientes. Los archivos exportados se generan por solicitud y no se guardan
  en un bucket público.

### Verificación local (sin costo)

```bash
pnpm test:rules    # 33 pruebas de Security Rules en el emulador
pnpm test:server   # servicios académicos y etapa 5E con Firestore Emulator
pnpm test:qr       # 12 pruebas del token y escaneo con emuladores
pnpm emulators:demo # siembra datos DEMO y custom claims (solo demo-*)
```

Los scripts se niegan a ejecutarse contra el proyecto real: el sembrado exige un
ID `demo-*` y los emuladores no acceden a servicios no emulados.

### Pendiente de autorización

Desplegar reglas e índices (`firebase deploy --only firestore`) y crear las
cuentas de docente/administrador queda pendiente hasta que la consola esté
activada y el usuario lo autorice.

## Tick programado de asistencia

- `GET` y `POST /api/internal/attendance/tick` exigen
  `Authorization: Bearer <CRON_SECRET>` con comparación en tiempo constante.
  Sin secreto responde 401/403 sin ejecutar nada; si `CRON_SECRET` falta en el
  servidor responde 503 `cron-not-configured` y lo deja en los logs.
- `vercel.json` programa un Cron diario en `/api/internal/attendance/tick`
  (`0 12 * * *`, 07:00 en America/Lima): en el plan Hobby de Vercel el máximo es
  una ejecución al día. Vercel Cron lo llama con `GET` y el header Bearer;
  configura `CRON_SECRET` en Vercel Production o el cron recibirá 503.
- Para intervalos de 5 a 10 minutos, usa un disparador externo (como GitHub
  Actions o cron-job.org) contra el mismo endpoint con
  `Authorization: Bearer <CRON_SECRET>`; Vercel Hobby no permite cron más
  frecuente.
- El tick materializa las sesiones de hoy, avanza las preparadas automáticamente,
  genera ausencias en lotes acotados y guarda `lastTickAt`/contadores de forma
  idempotente. Las sesiones manuales no se cierran solas.
- Cada ejecución correcta deja `[attendance-tick] ejecución completada` con los
  contadores. Los fallos se registran con `[attendance-tick]` (mensaje, stack y
  causa) o `[attendance-tick:absences]` cuando el error afecta a una sesión
  concreta; `[attendance-tick-route]` cubre cualquier error no controlado.
- En Vercel configura `CRON_SECRET`, `FIREBASE_PROJECT_ID` y la cuenta de
  servicio (`FIREBASE_SERVICE_ACCOUNT_JSON` o `FIREBASE_CLIENT_EMAIL` +
  `FIREBASE_PRIVATE_KEY`). El 500 ya no se responde en silencio: los runtime logs
  muestran la causa real antes de la respuesta.
