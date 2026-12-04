# Base de datos — ASISTE QR

## 1. Motor y propiedad

La base de datos, el almacenamiento de archivos y el secreto de Payload son
provistos por **Figma Cloud** a través de `@payloadcms/figma`. El proyecto:

- **no** declara un adaptador `db` (Mongo/Postgres/SQLite);
- **no** incluye migraciones ni DDL;
- **no** debe ejecutar `@payloadcms/figma init` sin autorización.

`src/payload.config.ts` usa `buildFigmaConfig()`. El esquema se define en
`src/backend/collections/` y `src/backend/globals/`; `src/payload-types.ts` es
generado automáticamente por Payload y **no se edita a mano**.

Separación de entornos: la resolución de entorno (`FIGMA_EID` /
`FIGMA_PROJECT_ID` + `FIGMA_ENVIRONMENT_NAME`) la hace la plataforma. No hay
cadenas de conexión ni credenciales en el repositorio.

> En este checkout no hay backend conectado: cualquier consulta real falla con
> `FigmaEnvironmentError`. El esquema, sin embargo, es el mismo que ya estaba en
> producción; la reorganización **no cambió slugs, campos ni relaciones**.

---

## 2. Diagrama de relaciones

```text
users (1) ──── (1) estudiantes
users (1) ──── (1) docentes
users (1) ──── (N) cursos          [cursos.teacher]
users (1) ──── (N) matriculas      [matriculas.student]
users (1) ──── (N) sesiones        [sesiones.teacher]
users (1) ──── (N) asistencias     [asistencias.student]
users (1) ──── (N) notificaciones  [notificaciones.recipient]
users (1) ──── (N) inscripciones-eventos [participant]
users (1) ──── (N) auditoria       [actor]

cursos (1) ──── (N) matriculas
cursos (1) ──── (N) horarios
cursos (1) ──── (N) sesiones
cursos (1) ──── (N) calendario-academico

horarios (1) ──── (N) sesiones
sesiones (1) ──── (N) codigos-qr
sesiones (1) ──── (N) asistencias

eventos (1) ──── (N) inscripciones-eventos
```

---

## 3. Seguridad y cuentas

### `admins`

| Campo                                                          | Tipo       | Notas                     |
| -------------------------------------------------------------- | ---------- | ------------------------- |
| `email`                                                        | email      | Añadido por `auth: true`. |
| `figmaHandle`, `figmaImageUrl`, `userGroups`, `makePermission` | plataforma | Gestionados por Figma.    |

Acceso: solo un usuario de `admins`. `create: () => false`.

### `users`

| Campo               | Tipo   | Notas                                                          |
| ------------------- | ------ | -------------------------------------------------------------- |
| `fullName`          | text   | Requerido.                                                     |
| `role`              | select | `administrador` / `docente` / `estudiante`. `saveToJWT: true`. |
| `status`            | select | `activo` / `inactivo` / `suspendido`.                          |
| `lastAccess`        | date   | Último acceso.                                                 |
| `email`, `password` | auth   | Gestionados por Payload.                                       |

Índices/restricciones: `email` único (auth), bloqueo tras 8 intentos durante
15 minutos.

### `estudiantes`

| Campo                     | Tipo                   | Restricción                          |
| ------------------------- | ---------------------- | ------------------------------------ |
| `user`                    | relationship → `users` | Requerido, único, indexado.          |
| `studentCode`             | text                   | Requerido, único, indexado.          |
| `dni`                     | text                   | Requerido, único.                    |
| `firstNames`, `lastNames` | text                   | Requeridos.                          |
| `phone`                   | text                   | Opcional.                            |
| `school`                  | text                   | Requerido, valor por defecto UNAMBA. |
| `cycle`                   | number                 | 1–10.                                |
| `status`                  | select                 | `activo` / `inactivo`.               |

### `docentes`

| Campo                     | Tipo                   | Restricción                 |
| ------------------------- | ---------------------- | --------------------------- |
| `user`                    | relationship → `users` | Requerido, único, indexado. |
| `teacherCode`             | text                   | Requerido, único, indexado. |
| `dni`                     | text                   | Requerido, único.           |
| `firstNames`, `lastNames` | text                   | Requeridos.                 |
| `specialty`               | text                   | Requerido.                  |
| `phone`                   | text                   | Opcional.                   |
| `status`                  | select                 | `activo` / `inactivo`.      |

---

## 4. Gestión académica

### `cursos`

`code` (único, indexado), `name`, `description`, `teacher` (→ `users`, requerido,
indexado), `academicPeriod`, `cycle` (1–10), `section`, `status`.

### `matriculas`

`key` (único, oculto, generado como `student:course:period`), `student`
(→ `users`, requerido, indexado), `course` (→ `cursos`, requerido, indexado),
`period`, `enrolledAt`, `status`.

### `horarios`

`course` (→ `cursos`, requerido, indexado), `teacher` (→ `users`, requerido),
`day` (lunes–sábado), `startTime`, `endTime`, `classroom`, `academicPeriod`,
`automatic`, `validFrom`, `validUntil`.

### `calendario-academico`

`date` (indexado), `kind` (`feriado` / `cancelacion` / `suspension` /
`cambio_horario`), `reason`, `course` (opcional), `schedule` (opcional),
`overrideStartTime`, `overrideEndTime`, `active`.

### `sesiones`

| Campo                                   | Tipo                      | Notas                                                           |
| --------------------------------------- | ------------------------- | --------------------------------------------------------------- |
| `title`                                 | text                      | Requerido.                                                      |
| `course`                                | relationship → `cursos`   | Requerido, indexado.                                            |
| `schedule`                              | relationship → `horarios` | Opcional.                                                       |
| `teacher`                               | relationship → `users`    | Requerido, indexado.                                            |
| `startsAt`, `endsAt`                    | date                      | Requeridos, indexados.                                          |
| `status`                                | select                    | programada/activa/cerrada/cancelada/suspendida/error. Indexado. |
| `toleranceMinutes`                      | number                    | Ventana de presente (por defecto 10).                           |
| `lateMinutes`                           | number                    | Ventana de tardanza (por defecto 10).                           |
| `qrLifetimeSeconds`                     | number                    | ≥ 15, por defecto 30.                                           |
| `automationKey`                         | text                      | Único, oculto (`scheduleId:dateKey`).                           |
| `source`                                | select                    | `automatico` / `manual`.                                        |
| `automationStatus`                      | select                    | pendiente/preparada/activa/completada/omitida/error. Indexado.  |
| `presentUntil`, `registrationClosesAt`  | date                      | Ventanas calculadas. Indexados.                                 |
| `preparedAt`, `activatedAt`, `closedAt` | date                      | Marcas de tiempo.                                               |
| `automationError`                       | textarea                  | Último error.                                                   |
| `summary`                               | json                      | Resumen de cierre/conteos.                                      |

### `codigos-qr`

`session` (→ `sesiones`, requerido, indexado), `token` (texto único, indexado,
solo visible para staff), `expiresAt` (requerido, indexado), `active` (checkbox,
indexado).

### `asistencias`

| Campo              | Tipo                      | Notas                                            |
| ------------------ | ------------------------- | ------------------------------------------------ |
| `key`              | text                      | Único, oculto (`student:session`).               |
| `student`          | relationship → `users`    | Requerido, indexado.                             |
| `session`          | relationship → `sesiones` | Requerido, indexado.                             |
| `registeredAt`     | date                      | Hora del servidor.                               |
| `attendanceStatus` | select                    | presente/tardanza/ausente/justificado. Indexado. |
| `validationId`     | text                      | Único.                                           |
| `technical`        | json                      | Solo staff; incluye origen y user-agent.         |

Hook `afterChange`: si cambia `attendanceStatus`, crea `auditoria`
(`ASISTENCIA_CORREGIDA`) salvo que `req.context.skipAttendanceAudit` sea true.

---

## 5. Operaciones

### `eventos`

`name`, `description`, `startsAt`, `endsAt`, `venue`, `capacity` (≥ 1), `status`
(programado/activo/cerrado/cancelado).

### `inscripciones-eventos`

`key` (único, `event:participant`), `event` (→ `eventos`), `participant`
(→ `users`), `registeredAt`, `checkedInAt`, `status`
(inscrito/presente/ausente).

### `notificaciones`

`recipient` (→ `users`, indexado), `title`, `message`, `type`
(informacion/exito/advertencia/alerta), `read` (indexado).

### `automatizaciones`

`name`, `kind` (detectar_horarios/renovar_qr/cerrar_sesiones/generar_alertas),
`enabled`, `cron`, `lastRunAt`, `lastResult` (json).

### `auditoria`

`actor` (→ `users`), `action` (indexado), `resource`, `resourceId`, `details`
(json), `ip`.

Acceso: `create: () => false`, `read: adminOnly`, sin update/delete. Los servicios
escriben con `overrideAccess: true`.

---

## 6. Integridad y concurrencia

- `matriculas.key` evita duplicar la misma matrícula.
- `codigos-qr.token` es único y se invalida (`active: false`) al rotar.
- `asistencias.key` es único: dos escaneos simultáneos no crean dos registros.
- `sesiones.automationKey` evita crear dos sesiones para el mismo horario y día.
- Las ausencias se calculan con `missingStudentIds` (idempotente).
- `auditoria` registra inicios de sesión, correcciones, rotaciones, cierres,
  duplicados y fallos de automatización.

---

## 7. Reglas temporales

- Zona horaria: `America/Lima` (UTC-5, sin horario de verano).
- Ventana de presente: `[startsAt, startsAt + presentMinutes)`.
- Ventana de tardanza: `[presentUntil, presentUntil + lateMinutes)`.
- Desde `registrationClosesAt`: registro cerrado.
- La hora válida es la del servidor, no la del dispositivo.

---

## 8. Cambios de esquema

Antes de eliminar/renombrar campos, cambiar tipos, añadir `required`/`unique` o
alterar cardinalidad:

1. Clasificar el cambio (aditivo, opcional o destructivo).
2. Revisar documentos existentes.
3. Explicar el impacto en rutas, consultas y datos.
4. Pedir confirmación explícita para cambios destructivos.
5. No ejecutar migraciones ni borrados sin autorización.

La reorganización actual **no modificó el esquema**.
