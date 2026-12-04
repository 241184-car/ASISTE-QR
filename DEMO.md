# ASISTE QR — Guía de ejecución y demostración

Sistema inteligente y automatizado de asistencia académica mediante códigos QR
dinámicos para aulas y eventos universitarios.

- **Institución:** Universidad Nacional Micaela Bastidas de Apurímac (UNAMBA)
- **Facultad:** Ingeniería
- **Escuela:** Ingeniería Informática y de Sistemas
- **Stack:** Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · Payload CMS 4 · PostgreSQL en Supabase

---

## Preparación del entorno

Instala las dependencias y configura PostgreSQL según [MIGRACION.md](MIGRACION.md). Ejecuta `pnpm payload migrate` antes de crear cuentas o cargar datos demo.

## 5. Comandos exactos

```powershell
# Desarrollo (Windows, macOS y Linux)
pnpm dev

# Verificación TypeScript
pnpm typecheck

# Pruebas de reglas de asistencia
pnpm test

# Formato
pnpm format:check
pnpm format

# Producción (requiere backend conectado)
pnpm build
pnpm start
```

La aplicación queda en:

```text
http://localhost:3000
```

`pnpm dev` usa `scripts/dev.mjs` y respeta `PORT` (por defecto `3000`) y
`APP_HOST` (por defecto `0.0.0.0`). Ya no depende de la sintaxis
POSIX `${VAR:-default}`, que fallaba en PowerShell.

---

## 6. Cuentas y datos DEMO

### Primera cuenta administradora

La colección `admins` es exclusiva del panel CMS y usa credenciales de Payload.
Para crear la primera cuenta de la **aplicación** (`users` con rol
`administrador`):

1. Entra a `/admin`. Si el esquema es nuevo, crea primero la cuenta CMS mientras la instancia tiene acceso restringido.
2. En **Seguridad → Users**, crea un usuario con rol `Administrador general`,
   estado `Activo` y una contraseña.
3. Inicia sesión en `/login` con ese usuario.

### Cargar datos DEMO desde la aplicación

1. Inicia sesión como administrador.
2. Ve a **Configuración**.
3. Pulsa **Cargar datos DEMO** y confirma.

Se crean solo si no existen:

| Rol           | Correo                          | Contraseña  |
| ------------- | ------------------------------- | ----------- |
| Administrador | `admin.demo@unamba.edu.pe`      | `Demo2026!` |
| Docente       | `docente.demo@unamba.edu.pe`    | `Demo2026!` |
| Estudiante    | `estudiante.demo@unamba.edu.pe` | `Demo2026!` |

También se crean el curso `DEMO-101`, un horario, una matrícula y un evento.
Los registros están marcados como DEMO. Si ya existían, **no se modifican**.

> La contraseña DEMO es pública a propósito. Cámbiala antes de usar el sistema
> con datos reales.

---

## 7. Guion de demostración (10–12 minutos)

### Preparación

1. Abre la aplicación en Chrome o Edge (para lectura de QR con cámara).
2. Ten dos ventanas: una normal y otra de incógnito.
3. Verifica que el backend esté conectado.

### Secuencia

1. **Administrador:** inicia sesión con `admin.demo@unamba.edu.pe`.
2. Muestra el **Dashboard**: estudiantes, cursos, sesiones activas y porcentaje.
3. Abre **Usuarios**, **Cursos**, **Horarios** y **Eventos**.
4. Ve a **Configuración** y muestra **Cargar datos DEMO** (si aún no se cargó).
5. Cierra sesión e inicia como **Docente** (`docente.demo@unamba.edu.pe`).
6. Abre **Proyectar QR**.
7. Selecciona `DEMO-101` y la ventana **“Ahora · PRESENTE”**.
8. Pulsa **Iniciar sesión DEMO y generar QR**.
9. Muestra el QR, el contador de renovación y el cierre del registro.
10. En la ventana de incógnito, inicia sesión como **Estudiante**
    (`estudiante.demo@unamba.edu.pe`).
11. Abre **Escanear QR**:
    - Pulsa **Activar cámara** y apunta al QR, o
    - copia el token y usa **Token QR para ingreso manual**.
12. Resultado esperado: **“Asistencia registrada.”**
13. Intenta escanear/validar el mismo token otra vez:
    **“Tu asistencia ya fue registrada.”** (duplicado rechazado).
14. Vuelve a la ventana del docente:
    - **Asistencias** muestra el registro del estudiante.
    - **Cerrar y calcular ausencias** cierra la sesión y genera las faltas.
    - **Reportes** permite exportar CSV e imprimir.

### Demostrar tardanza y cierre sin esperar 20 minutos

En **Proyectar QR → Nueva sesión DEMO**, elige:

| Opción                   | Resultado al escanear                        |
| ------------------------ | -------------------------------------------- |
| `Ahora · PRESENTE`       | Asistencia `presente`                        |
| `Hace 11 min · TARDANZA` | Asistencia `tardanza`                        |
| `Hace 21 min · CERRADO`  | La API responde “La sesión no está abierta.” |

La sesión y la asistencia son **registros reales** de Payload. Solo se ajusta
`startsAt` para no esperar; no se falsifican estados ni se simulan respuestas.

### Demostrar la automatización

Como administrador, en **Automatizaciones**, pulsa
**Ejecutar recuperación ahora**. El motor:

- detecta horarios del día,
- prepara/activa sesiones,
- renueva el QR,
- cierra sesiones y genera ausencias,
- registra auditoría y notificaciones.

En desarrollo el cron automático está desactivado (`attendanceAutoRun` solo se
registra en producción), por eso se usa el botón manual o el panel QR.

---

## 8. Reglas académicas implementadas

- Zona horaria: `America/Lima` (UTC-5).
- Clase de 08:00:
  - `08:00` a `< 08:10` → **PRESENTE**
  - `08:10` a `< 08:20` → **TARDANZA**
  - `>= 08:20` → **REGISTRO CERRADO**
- El token QR:
  - se genera con 32 bytes aleatorios (`base64url`),
  - vive 30 segundos por defecto,
  - se valida solo en el servidor,
  - se invalida al renovarse o cerrar la sesión,
  - rechaza tokens expirados y registros duplicados.
- La hora guardada es la del servidor, no la del navegador.
- Las ausencias se calculan de forma idempotente (sin duplicados).
- Cada acción crítica queda en `auditoria`.

---

## 9. Reorganización backend/frontend (2026-12-04)

Se separaron las capas sin cambiar el esquema ni el comportamiento:

| Elemento anterior                         | Ubicación nueva                                  |
| ----------------------------------------- | ------------------------------------------------ |
| `src/access/app-access.ts`                | `src/backend/access/app-access.ts`               |
| `src/collections/*`                       | `src/backend/collections/{academic,operations}/` |
| `src/globals/AttendanceSettings.ts`       | `src/backend/globals/attendance-settings.ts`     |
| `src/lib/app-auth.ts`                     | `src/backend/auth/app-auth.ts`                   |
| `src/lib/dashboard-data.ts`               | `src/backend/services/dashboard-service.ts`      |
| `src/lib/attendance-rules.ts`             | `src/shared/attendance/rules.ts`                 |
| `src/jobs/process-attendance.ts`          | `src/backend/jobs/process-attendance.ts`         |
| `src/app/(frontend)/panel/panel-app.tsx`  | `src/frontend/features/dashboard/panel-app.tsx`  |
| `src/app/(frontend)/panel/qr-console.tsx` | `src/frontend/features/qr/qr-console.tsx`        |
| `src/app/(frontend)/panel/demo-seed.tsx`  | `src/frontend/features/admin/demo-seed.tsx`      |
| `src/app/(frontend)/login/login-form.tsx` | `src/frontend/features/auth/login-form.tsx`      |
| Lógica del registro QR en la ruta         | `src/backend/services/attendance-service.ts`     |

Documentación añadida: `README.md`, `ARCHITECTURE.md`, `BACKEND.md`,
`FRONTEND.md`, `API.md`, `DATABASE.md`, `CONTRIBUTING.md`.

La ruta `/api/asistencia` ahora es un adaptador delgado; el motor de asistencia
vive en el servicio y conserva exactamente las mismas reglas y mensajes.

---

## 10. Verificación

Ejecuta `pnpm verify` y sigue las pruebas de [MIGRACION.md](MIGRACION.md).

## 12. Seguridad

- No subas `.env`, `.env.local` ni secretos al repositorio.
- No pegues `PAYLOAD_SECRET`, `DATABASE_URL` ni tokens en el
  chat, capturas o documentación.
- El token QR se valida solo en el servidor y expira en segundos.
- Un docente solo puede operar sesiones de sus propios cursos.
- Un estudiante solo ve sus propias asistencias.
- Las correcciones de asistencia quedan auditadas.
- El botón de datos DEMO solo está disponible para administradores y no borra
  registros existentes.

---

## 13. Solución de problemas

### Fallo de conexión a PostgreSQL

Revisa `.env.local`, el estado del proyecto de Supabase, la conectividad y TLS.

### `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`

Ya está resuelto por `.npmrc`. Si aparece de nuevo:

```powershell
pnpm install --frozen-lockfile --config.minimumReleaseAge=0
```

### `ERR_PNPM_IGNORED_BUILDS`

```powershell
pnpm approve-builds --all
```

### El puerto 3000 está ocupado

```powershell
$env:PORT=3001; pnpm dev
```

### La cámara no abre

- Usa `localhost` o HTTPS (no `file://`).
- Concede permiso de cámara al navegador.
- Si el navegador no soporta `BarcodeDetector`, usa el token manual.

---

**Comando para iniciar la demostración:**

```powershell
pnpm dev
```

Luego abre `http://localhost:3000`.
