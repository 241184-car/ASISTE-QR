# Backend — ASISTE QR

El backend concentra la lógica de negocio, la persistencia, la autorización y las
automatizaciones. Nada de esto se ejecuta en el navegador.

```text
src/backend/
├── access/          # reglas de autorización reutilizables
├── auth/            # sesión de la aplicación
├── collections/     # modelo de datos Payload
├── config/          # registro de colecciones, globals y jobs
├── globals/         # configuración global
├── jobs/            # motor de automatización
├── services/        # casos de uso server-only
└── validations/     # validación de entradas
```

`src/payload.config.ts` solo compone la configuración de Figma Cloud con los
registros de `backend/config`. No contiene lógica de dominio.

---

## 1. Colecciones

### Seguridad y cuentas

| Slug                       | Rol        | Notas                                                                              |
| -------------------------- | ---------- | ---------------------------------------------------------------------------------- |
| `admins`                   | CMS        | Solo Figma/Payload Admin. `create: () => false`; el resto solo lo ve un admin CMS. |
| `users`                    | Aplicación | Cuentas de la app. `role`: administrador/docente/estudiante.                       |
| `media`, `folders`, `tags` | Plataforma | Subidas y organización de archivos.                                                |

`users` usa autenticación Payload:

```ts
auth: {
  tokenExpiration: 60 * 60 * 8,     // 8 horas
  maxLoginAttempts: 8,               // bloqueo por intentos
  lockTime: 15 * 60 * 1000,
  useSessions: false,                // JWT + cookie httpOnly
}
```

### Gestión académica (`collections/academic/`)

| Archivo                  | Slug                   | Propósito                                  |
| ------------------------ | ---------------------- | ------------------------------------------ |
| `students.ts`            | `estudiantes`          | Ficha académica ligada a `users`.          |
| `teachers.ts`            | `docentes`             | Ficha docente ligada a `users`.            |
| `courses.ts`             | `cursos`               | Curso con docente responsable.             |
| `enrollments.ts`         | `matriculas`           | Matrícula estudiante–curso–periodo.        |
| `schedules.ts`           | `horarios`             | Horario semanal recurrente.                |
| `calendar-exceptions.ts` | `calendario-academico` | Feriados, suspensiones, cambios.           |
| `sessions.ts`            | `sesiones`             | Sesión concreta con ventana de asistencia. |
| `qr-codes.ts`            | `codigos-qr`           | Tokens temporales por sesión.              |
| `attendances.ts`         | `asistencias`          | Registro final por estudiante y sesión.    |

### Operaciones (`collections/operations/`)

| Archivo                  | Slug                    | Propósito                                  |
| ------------------------ | ----------------------- | ------------------------------------------ |
| `events.ts`              | `eventos`               | Eventos universitarios.                    |
| `event-registrations.ts` | `inscripciones-eventos` | Inscripción/ingreso a eventos.             |
| `notifications.ts`       | `notificaciones`        | Avisos por usuario.                        |
| `automations.ts`         | `automatizaciones`      | Interruptores de los procesos automáticos. |
| `audit.ts`               | `auditoria`             | Trazabilidad de acciones críticas.         |

`collections/index.ts` exporta todas las colecciones; `config/collections.ts` las
registra **una sola vez**. El orden de registro se mantiene igual al anterior.

---

## 2. Autorización

`src/backend/access/app-access.ts` expone:

| Helper                                 | Permite                                    |
| -------------------------------------- | ------------------------------------------ |
| `identity(user)`                       | Normaliza `req.user`.                      |
| `isCmsAdmin`                           | Usuario de la colección `admins`.          |
| `isAppAdmin`                           | `users` con rol `administrador`.           |
| `isStaff`                              | Admin CMS, admin de app o docente.         |
| `adminOnly` / `staffOnly` / `signedIn` | Reglas directas para Payload.              |
| `appUserOrAdmin`                       | El propio usuario o un admin.              |
| `ownUserRecordOrStaff(field)`          | El propio registro (por relación) o staff. |

Reglas clave:

- Un estudiante solo lee/actualiza su ficha y sus asistencias.
- Un docente opera sesiones y asistencias de sus cursos (verificado además en los
  servicios/acciones, no solo en la colección).
- `auditoria` no permite `create` desde la API: los servicios escriben con
  `overrideAccess: true`.
- `admins` no se usa para el login público.

---

## 3. Autenticación de la aplicación

`src/backend/auth/app-auth.ts`:

- `currentUser()` lee la cookie `app-session`, valida el JWT con Payload y, como
  compatibilidad con Payload 4 beta, verifica firma/expiración con `jose` y
  recarga el usuario desde la base.
- `login(email, password)` usa `payload.login({ collection: 'users' })` y guarda
  el token en una cookie `httpOnly`, `sameSite: 'lax'`, `secure` en producción,
  `maxAge: 8 h`.
- `logout()` elimina la cookie.

Flujo de recuperación: `forgotPasswordAction` llama a
`payload.forgotPassword({ collection: 'users' })` y responde siempre igual para
evitar enumeración de cuentas. El envío real de correo depende del proveedor
configurado en Payload/Figma Cloud.

---

## 4. Servicios

### `attendance-service.ts`

Único punto de registro de asistencia. Recibe `{ user, token, headers }` y
devuelve `{ status, body }`.

Pasos:

1. Valida el formato del token (`validations/attendance.ts`).
2. Busca un token activo y comprueba `expiresAt`.
3. Clasifica la asistencia con `classifyAttendance` (`America/Lima`).
4. Rechaza sesión inactiva, no iniciada o cerrada.
5. Verifica matrícula activa en el curso de la sesión.
6. Rechaza duplicados y audita el intento.
7. Crea `asistencias` con `overrideAccess: false` y el usuario autenticado.

### `dashboard-service.ts`

`getDashboardData(user)` consulta Payload con `overrideAccess: false` y recorta
los datos según el rol:

- **Administrador:** visión completa.
- **Docente:** solo sus cursos, horarios, sesiones, asistencias y QR.
- **Estudiante:** solo cursos matriculados, sus asistencias y su resumen.

Los errores de consulta se degradan a listas vacías para que el panel muestre
estados vacíos en lugar de romperse.

> **Repositorios:** Payload ya implementa la capa de acceso a datos (colecciones,
> hooks, índices y Local API). Los servicios son el único punto que la invoca; no
> se crea una segunda capa de repositorios para evitar duplicación.

---

## 5. Motor de automatización

`src/backend/jobs/process-attendance.ts`:

- **Preparación:** detecta horarios del día, aplica excepciones del calendario y
  crea sesiones `programada`/`cancelada`/`suspendida`.
- **Activación:** al llegar `startsAt`, marca la sesión `activa` y genera el
  primer token.
- **Rotación:** invalida el token anterior y genera uno nuevo cada
  `qrLifetimeSeconds` (30 s por defecto).
- **Cierre:** al vencer `registrationClosesAt`, invalida tokens, crea ausencias
  faltantes, calcula el resumen, notifica al docente y audita.
- **Errores:** guarda `automationError`, marca `automationStatus: 'error'` y
  permite reintentos (3 intentos, backoff exponencial).

Registro en `src/backend/config/jobs.ts`:

```ts
export const attendanceAutoRun =
  process.env.NODE_ENV === 'production'
    ? [{ cron: '*/15 * * * * *', queue: 'attendance', limit: 5 }]
    : []
```

En desarrollo no hay cron: el administrador usa
`POST /api/automation/run` o el panel QR.

> La automatización **no se declara operativa en producción** hasta probarla en
> el entorno desplegado. En este checkout no hay backend conectado.

---

## 6. Validaciones

`src/backend/validations/attendance.ts`:

- `validateQrToken` (32–200 caracteres).
- `validateCredentials` (correo con `@`, contraseña ≥ 8).
- `isAttendanceRecordStatus`, `isDemoMode`.

Los servicios y acciones vuelven a validar; nunca confían en el cliente.

---

## 7. Cómo añadir una colección

1. Crear `src/backend/collections/<dominio>/<nombre>.ts`.
2. Definir `access` explícito (no confiar en defaults para datos privados).
3. Exportarla en `index.ts` del dominio.
4. Importarla en `src/backend/config/collections.ts`.
5. No editar `payload-types.ts`: Payload lo regenera.
6. Añadir pruebas de reglas puras en `tests/` si aplica.

## 8. Cómo añadir un servicio

1. Crear `src/backend/services/<caso-de-uso>.ts` con `import 'server-only'`.
2. Validar la entrada y la autorización dentro del servicio.
3. Usar `overrideAccess: false` + `user` para operaciones de usuario.
4. Devolver un resultado serializable (sin lanzar errores al cliente).
5. Consumirlo desde un Server Action o un Route Handler.
