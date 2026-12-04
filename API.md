# API — ASISTE QR

La aplicación expone tres endpoints propios y usa la API de Payload para el
panel CMS. Las mutaciones de la interfaz usan Server Actions.

Convenciones:

- Todas las respuestas son JSON.
- Los errores incluyen `ok: false` y `message` en español.
- La sesión de la aplicación viaja en la cookie `httpOnly` `app-session`.
- El servidor nunca confía en el reloj ni en los datos del navegador.

Tipos compartidos: `src/shared/types/api.ts`.

---

## 1. `POST /api/app-auth/login`

Inicia sesión de la aplicación.

**Request**

```json
{ "email": "docente.demo@unamba.edu.pe", "password": "Demo2026!" }
```

**Respuestas**

| Código | Cuerpo                                                      | Cuándo                                    |
| ------ | ----------------------------------------------------------- | ----------------------------------------- |
| `200`  | `{ "ok": true, "role": "docente" }`                         | Credenciales válidas y cuenta activa.     |
| `400`  | `{ "ok": false, "message": "Datos de acceso no válidos." }` | Correo o contraseña con formato inválido. |
| `401`  | `{ "ok": false, "message": "Credenciales no válidas." }`    | Usuario/contraseña incorrectos.           |
| `403`  | `{ "ok": false, "message": "La cuenta no está activa." }`   | Estado distinto de `activo`.              |

En éxito también se crea la auditoría `INICIO_SESION`.

---

## 2. `POST /api/asistencia`

Registra la asistencia de un estudiante a partir del token QR.

**Autorización:** cookie de estudiante (`role: 'estudiante'`).

**Request**

```json
{ "token": "cadena-base64url-de-32-bytes" }
```

**Respuestas**

| Código | Cuerpo                                                                                                                     | Cuándo                                   |
| ------ | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `200`  | `{ "ok": true, "message": "Asistencia registrada.", "status": "presente", "validationId": "uuid", "registeredAt": "ISO" }` | Registro exitoso.                        |
| `200`  | `{ "ok": true, "message": "Tardanza registrada.", "status": "tardanza", … }`                                               | Dentro de la ventana de tardanza.        |
| `400`  | `{ "ok": false, "message": "Código QR no válido." }`                                                                       | Token vacío o con longitud inválida.     |
| `401`  | `{ "ok": false, "message": "Acceso no autorizado." }`                                                                      | Sin sesión o rol distinto de estudiante. |
| `403`  | `{ "ok": false, "message": "No tienes matrícula activa en este curso." }`                                                  | El estudiante no está matriculado.       |
| `409`  | `{ "ok": false, "message": "La sesión no está abierta." }`                                                                 | Sesión inactiva, no iniciada o cerrada.  |
| `409`  | `{ "ok": false, "message": "Tu asistencia ya fue registrada." }`                                                           | Duplicado (se audita).                   |
| `410`  | `{ "ok": false, "message": "El código expiró o ya fue invalidado." }`                                                      | Token vencido o inactivo.                |

**Implementación:** `src/backend/services/attendance-service.ts`.

Reglas aplicadas:

1. `classifyAttendance(startsAt, now, presentMinutes, lateMinutes)`.
2. `America/Lima`, hora del servidor.
3. Matrícula activa obligatoria.
4. Un registro por `student + session`.

---

## 3. `POST /api/automation/run`

Ejecuta manualmente el motor de automatización.

**Autorización:** `administrador`.

**Respuesta `200`**

```json
{
  "ok": true,
  "result": {
    "prepared": 1,
    "activated": 1,
    "rotated": 1,
    "closed": 0,
    "skipped": 0,
    "failed": 0
  }
}
```

| Código | Cuerpo                                                |
| ------ | ----------------------------------------------------- |
| `401`  | `{ "ok": false, "message": "Acceso no autorizado." }` |
| `500`  | `{ "ok": false, "message": "…" }`                     |

**Implementación:** `src/backend/jobs/process-attendance.ts`.

---

## 4. API de Payload (CMS)

Gestionada por Payload; no se modifica desde la app:

| Ruta                      | Uso                                                            |
| ------------------------- | -------------------------------------------------------------- |
| `/api/[collection]`       | REST de colecciones (requiere sesión/autorización de Payload). |
| `/api/graphql`            | GraphQL de Payload.                                            |
| `/api/graphql-playground` | Explorador GraphQL.                                            |
| `/admin`                  | Panel CMS (Figma SSO).                                         |

Las reglas de acceso de las colecciones se aplican también aquí. Consulta
[`DATABASE.md`](./DATABASE.md).

---

## 5. Server Actions

Son el contrato entre la UI y el backend para formularios y botones.

### Autenticación — `actions/auth.ts`

```ts
loginAction(previous: AuthState, formData: FormData): Promise<AuthState>
logoutAction(): Promise<never>            // redirige a /login
forgotPasswordAction(previous: AuthState, formData: FormData): Promise<AuthState>
```

`AuthState = { error?: string; message?: string }`.

### Asistencia — `actions/attendance-operations.ts`

```ts
correctAttendance(id: string, attendanceStatus: string): Promise<{ ok: boolean; message: string }>
createCalendarException(previous: CalendarState, formData: FormData): Promise<CalendarState>
```

- Estado permitido: `presente | tardanza | ausente | justificado`.
- Un docente solo corrige sesiones propias.
- El cambio queda auditado.

### Configuración — `actions/attendance-settings.ts`

```ts
updateAttendanceSettings(previous, formData): Promise<AttendanceSettingsState>
```

Valida enteros: `presentMinutes` 1–60, `lateMinutes` 1–60,
`qrLifetimeSeconds` 15–300, `preparationLeadMinutes` 1–120. Solo administrador.

### Sesiones y QR — `actions/session-control.ts`

```ts
startDemoSession(input: {
  courseId?: unknown
  mode?: 'ahora' | 'tardanza' | 'cerrado'
  presentMinutes?: unknown
  lateMinutes?: unknown
  qrLifetimeSeconds?: unknown
}): Promise<ActionResult>

rotateQrToken(sessionId: string): Promise<RotateResult>
closeSessionNow(sessionId: string): Promise<CloseResult>
```

`ActionResult` en éxito:

```ts
{
  ok: true
  message: string
  sessionId: string
  token: string
  expiresAt: string
  title: string
  courseName: string
  presentUntil: string
  registrationClosesAt: string
}
```

Notas:

- Solo administrador o docente.
- El docente solo opera sesiones de sus cursos.
- `mode` solo desplaza `startsAt`; la clasificación la hace el servidor.
- `closeSessionNow` genera ausencias faltantes.

### Datos DEMO — `actions/demo-seed.ts`

```ts
seedDemoData(): Promise<{
  ok: boolean
  message: string
  credentials?: { email: string; password: string; role: string }[]
}>
```

- Solo administrador de la aplicación.
- Idempotente: no modifica registros existentes.
- Si una cuenta existe con otro rol, devuelve error y no continúa.

---

## 6. Códigos de estado usados

| Código | Significado                                              |
| ------ | -------------------------------------------------------- |
| `200`  | Operación correcta.                                      |
| `307`  | Redirección de Next.js (`/` y `/panel` sin sesión).      |
| `400`  | Entrada inválida.                                        |
| `401`  | Sin sesión o rol incorrecto.                             |
| `403`  | Sin permiso sobre el recurso.                            |
| `409`  | Conflicto de estado o duplicado.                         |
| `410`  | Recurso expirado (token QR).                             |
| `500`  | Error interno (backend no disponible, fallo inesperado). |
