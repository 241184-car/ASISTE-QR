# Modelo de datos de ASISTE QR (Firestore)

Implementado en la Fase 2. Los tipos viven en `src/shared/models/` y la capa de acceso en `src/backend/modules/academic/services/`.

## Colecciones

| Ruta                                         | Campos principales                                                                                                                                                          | Notas                                                                                                |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `users/{uid}`                                | `uid`, `fullName`, `email`, `role`, `status`, `emailVerified`, `legacyId`, `createdAt`, `updatedAt`                                                                         | Perfil de aplicación. **Nunca guarda contraseñas.**                                                  |
| `students/{uid}`                             | `uid`, `code`, `fullName`, `email`, `program`, `status`, `legacyId`                                                                                                         | Perfil académico. El ID es el UID de Auth.                                                           |
| `teachers/{uid}`                             | `uid`, `code`, `fullName`, `email`, `department`, `status`, `legacyId`                                                                                                      | Igual que `students`.                                                                                |
| `courses/{courseId}`                         | `code`, `name`, `period`, `cycle`, `section`, `teacherUid`, `enrollmentCode`, `status`                                                                                      | Catálogo legible por usuarios autenticados.                                                          |
| `enrollmentCodes/{code}`                     | `courseId`, `createdAt`                                                                                                                                                     | Reserva de unicidad del código de matrícula; solo Admin SDK.                                         |
| `enrollmentRateLimits/{limitId}`             | `windowStartedAt`, `count`, `updatedAt`                                                                                                                                     | Solo Admin SDK; limita intentos de auto-matrícula por estudiante e IP.                               |
| `enrollments/{courseId}_{studentId}`         | `courseId`, `studentId`, `teacherUid`, `status`, `enrolledAt`, `activePeriods`                                                                                              | ID determinista; periodos semiabiertos `[startedAt, endedAt)` preservan vigencia histórica.          |
| `schedules/{scheduleId}`                     | `courseId`, `dayOfWeek` (0=domingo), `startTime`, `endTime`, `classroom`, `validFrom`, `validTo`, `status`                                                                  | Documento legado compatible con paneles y motor de ocurrencias; el panel administrativo lo gestiona. |
| `scheduleVersions/{scheduleId}_v{version}`   | `scheduleId`, `version`, `courseId`, `teacherUid`, horas, vigencia y auditoría                                                                                              | Snapshots versionados; versión 1 se adapta de `schedules/{scheduleId}` sin migración masiva.         |
| `academicCalendar/{entryId}`                 | `dateKey`, `kind`, `courseIds`, `reason`, `active`, autoría y timestamps                                                                                                    | `courseIds` vacío aplica a todos los cursos.                                                         |
| `scheduleExceptions/{scheduleId}_{dateKey}`  | `scheduleId`, `dateKey`, `type`, destino/horas opcionales, `reason`, autoría                                                                                                | ID determinista: una cancelación o reprogramación por horario y fecha original.                      |
| `scheduleAudit/{auditId}`                    | recurso, acción, actor, versiones/fechas afectadas, motivo y `createdAt`                                                                                                    | Solo Admin SDK; registra altas de versión, excepción y calendario.                                   |
| `sessions/{scheduleId}_{dateKey}`            | `courseId`, `scheduleId`, `teacherUid`, `dateKey`, `startsAt`, `closesAt`, `status`, `openedBy`, `closedAt`, `absencesGeneratedAt?`, `absencesGeneratedBy?`, `location?`    | ID determinista → una sesión por horario y día. `location` es opcional.                              |
| `attendance/{sessionId}_{studentId}`         | `sessionId`, `courseId`, `studentId`, `teacherUid`, `status`, `origin`, `markedAt`, `validatedBy`, `qrVersion?`, `tokenSlot?`, `locationStatus?`, `locationAccuracyMeters?` | ID determinista; el origen identifica QR, registro manual o ausencia automática.                     |
| `attendanceAudit/{attendanceId}_{requestId}` | asistencia y estados anterior/nuevo, actor, motivo, `createdAt`                                                                                                             | Auditoría append-only de correcciones; solo Admin SDK.                                               |
| `notifications/{notificationId}`             | `userUid`, `title`, `body`, `type`, `read`, `createdAt`                                                                                                                     | Privadas por usuario.                                                                                |
| `settings/attendance`                        | `presentMinutes`, `lateMinutes`, `qrWindowSeconds`, `timezone`                                                                                                              | Solo lectura desde el cliente.                                                                       |
| `qrRateLimits/{uid}`                         | `windowStartedAt`, `count`, `updatedAt`                                                                                                                                     | Solo Admin SDK; limita intentos por estudiante.                                                      |

`teacherUid` se desnormaliza en matrículas, sesiones y asistencias para que las
reglas de seguridad puedan autorizar consultas sin `get()` por documento.

## Autorización

- El rol efectivo proviene del custom claim `role` del token
  (`request.auth.token.role`), que es lo que leen las Security Rules. Al
  verificar cada petición, `src/backend/lib/firebase/server-auth.ts` reconcilia el
  claim con `users/{uid}.role` (documento que solo el administrador o el
  servidor pueden modificar): si faltaba —caso del registro público— o quedó
  obsoleto, lo actualiza con `setCustomUserClaims` y aplica el rol del perfil.
- El registro público crea `users/{uid}` como `estudiante` sin poder fijar
  claims; tras iniciar sesión, el cliente consulta `/api/session` y refresca el
  token si el claim cambió, para que las reglas de Firestore lo vean.
- Los cambios de rol de administrador siguen escribiendo primero el perfil y
  luego los claims (`assignUserRole`) y revocan los refresh tokens.
- Todas las escrituras de catálogo, matrículas, sesiones y asistencias están
  denegadas al cliente (`allow write: if false`) y se ejecutan en Route Handlers
  con Admin SDK.
- Las versiones de horarios, calendario, excepciones y auditoría son inaccesibles
  al cliente. `POST /api/academic/scheduling` valida identidad, correo, rol y
  propiedad del curso antes de escribir.
- Los códigos de matrícula (`enrollmentCodes`) y los contadores de intentos de
  auto-matrícula (`enrollmentRateLimits`) los usa solo el Admin SDK; las
  Security Rules deniegan su lectura y escritura desde el cliente.
- Las asistencias y su auditoría siguen sin escrituras directas de cliente.
  `POST /api/academic/reports` valida identidad, rol, titularidad del curso y
  matrícula vigente antes de generar ausencias o corregir una asistencia.
- El registro público solo puede crear `users/{uid}` con rol `estudiante` y el
  correo del token; no puede fijar roles ni `emailVerified`.
- Un estudiante solo lee sus propias matrículas y asistencias. Un docente lee las
  de los cursos donde es `teacherUid`.

## Operaciones críticas

`src/backend/modules/academic/services/admin-commands.ts` implementa, con transacciones:

- `assignUserRole` — administrador; actualiza el documento y luego los claims.
- `createCourse` — administrador; genera o normaliza un `enrollmentCode` único
  (6–8 alfanuméricos) y lo reserva en `enrollmentCodes/{code}` en la misma
  transacción que crea el curso. Reintentar con el mismo `requestId` devuelve el
  curso y su código sin duplicar.
- `regenerateEnrollmentCode` — administrador; reemplaza el código del curso,
  reserva el nuevo y libera el anterior en una transacción.
- `enrollStudent` — administrador; idempotente y con reactivación.
- `enrollWithCode` — estudiante autenticado; busca el curso activo por su
  `enrollmentCode` y reutiliza la transacción de matrícula con `studentId =
  actor.uid`. Exige perfil académico activo, limita intentos por estudiante e IP
  y responde de forma idempotente si ya estaba matriculado.
- `openSession` / `closeSession` — administrador o docente titular.
- `markAttendance` — administrador o docente titular; rechaza sesiones cerradas y
  estudiantes no matriculados; no sobrescribe registros existentes.
- `issueQrToken` — docente propietario o administrador activo; emite el token HMAC
  de una sesión vigente dentro de la ventana de registro y revalida el horario
  para sesiones automáticas. `readQrMonitor` — administrador o docente; prepara
  las sesiones del horario y resume el estado del día sin emitir tokens.
- `scanQrAttendance` — estudiante autenticado; deriva el `studentId` de su UID,
  verifica firma, franja, sesión, curso, matrícula y ventana, y registra con una
  transacción idempotente. Aplica un límite de intentos por UID.
- `createNotification` y `updateAttendanceSettings` — administrador.
- `createSchedule`, `updateSchedule`, `setScheduleStatus` y `deleteSchedule` —
  administrador; validan día de semana `0–6`, horas `HH:MM` en `America/Lima`,
  vigencia y curso existente/activo. La creación usa `requestId` como ID
  determinista e idempotente. No se modifican horarios con versiones
  persistidas, ni se cambian datos con sesiones/excepciones registradas o se
  eliminan horarios con historial; la siguiente consulta del motor de
  ocurrencias y de la preparación de sesiones toma los cambios de inmediato.

El Admin SDK omite las Security Rules, por lo que cada función verifica el rol
del actor y el ámbito del curso de forma explícita antes de escribir.

## Persistencia del motor de horarios (etapa 5B)

- `ScheduleVersionRecord`, `AcademicCalendarRecord`,
  `ScheduleExceptionRecord` y `ScheduleAuditEntry` definen los contratos
  tipados; los mappers rechazan IDs, fechas, horas y metadatos inconsistentes.
- `prepareOccurrenceInputs()` adapta los documentos validados al contrato de
  `occurrences.ts`; `validateOccurrenceInputs()` detecta versiones duplicadas
  o solapadas, excepciones duplicadas, destinos reprogramados repetidos y
  referencias a fechas sin horario vigente.
- Los horarios existentes no se migran en lote. Se interpretan como versión 1;
  al crear la versión 2, la transacción conserva una copia de ese horario,
  limita su vigencia y registra la autoría del cambio.
- Las versiones nuevas solo entran en vigor en fechas futuras. No se modifican
  sesiones ni asistencias; las sesiones y asistencias históricas mantienen sus
  IDs deterministas actuales.
- El docente titular o un administrador puede versionar horarios y crear
  excepciones. Solo un administrador puede añadir entradas al calendario. Las
  operaciones son transaccionales, auditadas e idempotentes.
- La etapa 5B no prepara sesiones automáticamente ni escribe ausencias. El
  detalle docente existente sigue consultando los estados `presente`,
  `tardanza`, `ausente` y `justificado` por `sessionId`.

## Consulta de ocurrencias (etapa 5C)

- `GET /api/academic/occurrences?dateKey=YYYY-MM-DD` resuelve una fecha usando
  `America/Lima`, la configuración de asistencia (o los valores predeterminados
  compartidos) y `now` del servidor.
- El docente solo consulta cursos cuya propiedad actual (`teacherUid`) coincide
  con su UID verificado. Un `courseId` solicitado se vuelve a comprobar en
  servidor; no concede acceso por sí mismo. El administrador puede consultar
  todos los cursos o acotar la lectura a uno.
- Se leen versiones nuevas y se adapta el horario legado a versión 1 solo si no
  existe una versión persistida. Calendario y excepciones se mapean y validan
  antes de llamar al resolvedor. Un registro corrupto o incompatible falla la
  consulta en lugar de omitirse silenciosamente.
- Las clases devueltas conservan `sessionKey` determinista, incluyen estados
  `programada`, `activa`, `cerrada` y `cancelada`, y exponen conflictos de
  reprogramación sin devolver ocurrencias duplicadas.
- La ruta es de solo lectura y no consulta ni modifica asistencias. Solo lee
  documentos de sesión ya existentes para reflejar un cierre explícito; no crea
  sesiones ni genera ausencias. Aún no está conectada a los paneles.

## Preparación automática de sesiones (etapa 5D)

- La carga del panel docente invoca un `POST` autenticado que deriva el UID del
  token y resuelve únicamente ocurrencias de la fecha actual en `America/Lima`.
  No recibe `teacherUid`, cursos ni fecha como autoridad desde el navegador.
- Se prepara una sesión desde 10 minutos antes de su inicio hasta el cierre de
  su ventana de registro. Las canceladas, fuera de horario, con conflictos o
  de cursos/horarios inactivos se omiten.
- La transacción vuelve a validar el horario, sus versiones, calendario,
  excepciones, titularidad y asistencias antes de crear la sesión con
  `sessionDocId(scheduleId, dateKey)`. Solicitudes repetidas o concurrentes
  devuelven la sesión existente sin duplicarla.
- `automaticallyPrepared` distingue las sesiones creadas por este mecanismo.
  Solo esas sesiones pueden avanzar de `programada` a `activa` y `cerrada`;
  las sesiones manuales e históricas se conservan sin cambios. No se crean,
  actualizan ni borran documentos de asistencia.
- No se generan sesiones futuras o pasadas de forma masiva ni ausencias. La
  preparación sucede cuando el panel docente o una petición de QR invoca el
  servidor. Sin solicitudes no hay ejecución.

## Ausencias y reportes (etapa 5E)

- `POST /api/academic/reports` permite procesar una sesión solo tras el cierre
  explícito o al vencer la ventana configurada. El servidor obtiene matrículas
  vigentes en `session.startsAt`; las ausencias usan el ID histórico
  `attendanceDocId(sessionId, studentId)`, `origin: automatico` y la marca de
  cierre. Solicitudes repetidas o concurrentes no duplican ni reemplazan
  registros presentes, tardíos o justificados.
- La generación se invoca bajo demanda desde el reporte. No hay cron,
  Cloud Scheduler ni Cloud Functions desplegados, por lo que no se promete
  procesamiento desatendido ni puntual sin una solicitud autenticada.
- El historial `activePeriods` permite resolver reactivaciones en fechas
  pasadas. Los documentos antiguos sin ese campo se adaptan desde `enrolledAt`
  y, cuando existe, `updatedAt`; no requiere migrar documentos históricos.
- Correcciones autorizadas requieren un motivo de 5–500 caracteres y guardan
  estado anterior/nuevo, actor, fecha y motivo en `attendanceAudit`. El ID de
  auditoría incorpora `requestId` para hacer idempotentes los reintentos; una
  solicitud con el mismo ID y contenido distinto se rechaza.
- `GET /api/academic/reports` valida cursos en servidor, devuelve estados,
  hora y origen por estudiante, y agrega por sesión, curso, docente, estudiante
  y periodo. La tasa considera presentes, tardanzas y ausencias; justificados y
  pendientes no forman parte del denominador. Se limita el rango a 366 días,
  500 sesiones y 10 000 matrículas/asistencias para controlar consultas.
- `GET /api/academic/reports/export?format=xlsx|pdf` vuelve a consultar y
  autorizar con los mismos filtros. Los archivos incluyen datos académicos
  privados y no se almacenan públicamente.

## Índices

`firestore.indexes.json` declara los índices compuestos de las consultas
implementadas: cursos por docente, matrículas por estudiante/curso, horarios por
curso, sesiones por curso y por horario/fecha, versiones y excepciones por horario,
calendario por fecha, asistencias por sesión/estudiante/curso,
asistencias por docente/sesión/fecha (listener en vivo del QR), notificaciones
por usuario y fecha, usuarios por rol/estado y perfiles por estado.

## Emuladores y datos DEMO

- `pnpm emulators` inicia Auth (9099) y Firestore (8080) con el proyecto
  `demo-asiste-qr`.
- `pnpm test:rules` ejecuta `tests/rules/firestore-rules.test.mjs` en el emulador.
- `pnpm test:server` prueba comandos académicos, persistencia de horarios,
  consulta de ocurrencias, preparación, ausencias, correcciones, reportes y
  exportaciones con el emulador;
  `pnpm test` ejecuta las pruebas puras de modelos y contratos.
- `pnpm emulators:demo` siembra datos DEMO y asigna custom claims en el emulador
  de Auth. El script se niega a ejecutarse si el proyecto no empieza por `demo-`.

Ningún script de esta fase escribe en el proyecto real `asiste-qr-35ddb`.
