# Modelo de datos de ASISTE QR (Firestore)

Implementado en la Fase 2. Los tipos viven en `src/shared/models/` y la capa de acceso en `src/modules/academic/services/`.

## Colecciones

| Ruta                                 | Campos principales                                                                                          | Notas                                               |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `users/{uid}`                        | `uid`, `fullName`, `email`, `role`, `status`, `emailVerified`, `legacyId`, `createdAt`, `updatedAt`         | Perfil de aplicación. **Nunca guarda contraseñas.** |
| `students/{uid}`                     | `uid`, `code`, `fullName`, `email`, `program`, `status`, `legacyId`                                         | Perfil académico. El ID es el UID de Auth.          |
| `teachers/{uid}`                     | `uid`, `code`, `fullName`, `email`, `department`, `status`, `legacyId`                                      | Igual que `students`.                               |
| `courses/{courseId}`                 | `code`, `name`, `period`, `cycle`, `section`, `teacherUid`, `status`                                        | Catálogo legible por usuarios autenticados.         |
| `enrollments/{courseId}_{studentId}` | `courseId`, `studentId`, `teacherUid`, `status`, `enrolledAt`                                               | ID determinista → sin matrículas duplicadas.        |
| `schedules/{scheduleId}`             | `courseId`, `dayOfWeek` (0=domingo), `startTime`, `endTime`, `classroom`, `validFrom`, `validTo`, `status`  |                                                     |
| `sessions/{scheduleId}_{dateKey}`    | `courseId`, `scheduleId`, `teacherUid`, `dateKey`, `startsAt`, `closesAt`, `status`, `openedBy`, `closedAt`, `location?` | ID determinista → una sesión por horario y día. `location` es opcional. |
| `attendance/{sessionId}_{studentId}` | `sessionId`, `courseId`, `studentId`, `teacherUid`, `status`, `origin`, `markedAt`, `validatedBy`, `qrVersion?`, `tokenSlot?`, `locationStatus?`, `locationAccuracyMeters?` | ID determinista → sin asistencias duplicadas. No guarda el token ni coordenadas exactas. |
| `notifications/{notificationId}`     | `userUid`, `title`, `body`, `type`, `read`, `createdAt`                                                     | Privadas por usuario.                               |
| `settings/attendance`                | `presentMinutes`, `lateMinutes`, `qrWindowSeconds`, `timezone`                                              | Solo lectura desde el cliente.                      |
| `qrRateLimits/{uid}`                 | `windowStartedAt`, `count`, `updatedAt`                                                                     | Solo Admin SDK; limita intentos por estudiante.     |

`teacherUid` se desnormaliza en matrículas, sesiones y asistencias para que las
reglas de seguridad puedan autorizar consultas sin `get()` por documento.

## Autorización

- El rol efectivo proviene **solo** del custom claim `role` del token
  (`request.auth.token.role`). El campo `users.role` es informativo y no concede
  permisos por sí mismo.
- Los claims se asignan únicamente desde el servidor con
  `adminSetUserRole()` (`firebase-admin`), que además revoca los refresh tokens.
- Todas las escrituras de catálogo, matrículas, sesiones y asistencias están
  denegadas al cliente (`allow write: if false`) y se ejecutan en Route Handlers
  con Admin SDK.
- El registro público solo puede crear `users/{uid}` con rol `estudiante` y el
  correo del token; no puede fijar roles ni `emailVerified`.
- Un estudiante solo lee sus propias matrículas y asistencias. Un docente lee las
  de los cursos donde es `teacherUid`.

## Operaciones críticas

`src/modules/academic/services/admin-commands.ts` implementa, con transacciones:

- `assignUserRole` — administrador; actualiza el documento y luego los claims.
- `createCourse` — administrador.
- `enrollStudent` — administrador; idempotente y con reactivación.
- `openSession` / `closeSession` — administrador o docente titular.
- `markAttendance` — administrador o docente titular; rechaza sesiones cerradas y
  estudiantes no matriculados; no sobrescribe registros existentes.
- `issueQrToken` — docente propietario; emite el token HMAC de una sesión activa y
  dentro de la ventana de registro.
- `scanQrAttendance` — estudiante autenticado; deriva el `studentId` de su UID,
  verifica firma, franja, sesión, curso, matrícula y ventana, y registra con una
  transacción idempotente. Aplica un límite de intentos por UID.
- `createNotification` y `updateAttendanceSettings` — administrador.

El Admin SDK omite las Security Rules, por lo que cada función verifica el rol
del actor y el ámbito del curso de forma explícita antes de escribir.

## Índices

`firestore.indexes.json` declara los índices compuestos de las consultas
implementadas: cursos por docente, matrículas por estudiante/curso, horarios por
curso, sesiones por curso y fecha, asistencias por sesión/estudiante/curso,
asistencias por docente/sesión/fecha (listener en vivo del QR), notificaciones
por usuario y fecha, usuarios por rol/estado y perfiles por estado.

## Emuladores y datos DEMO

- `pnpm emulators` inicia Auth (9099) y Firestore (8080) con el proyecto
  `demo-asiste-qr`.
- `pnpm test:rules` ejecuta `tests/firestore-rules.test.mjs` en el emulador.
- `pnpm emulators:demo` siembra datos DEMO y asigna custom claims en el emulador
  de Auth. El script se niega a ejecutarse si el proyecto no empieza por `demo-`.

Ningún script de esta fase escribe en el proyecto real `asiste-qr-35ddb`.
