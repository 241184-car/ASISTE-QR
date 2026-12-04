# ASISTE QR — Guía de ejecución y demostración

Sistema inteligente y automatizado de asistencia académica mediante códigos QR
dinámicos para aulas y eventos universitarios.

- **Institución:** Universidad Nacional Micaela Bastidas de Apurímac (UNAMBA)
- **Facultad:** Ingeniería
- **Escuela:** Ingeniería Informática y de Sistemas
- **Stack:** Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · Payload CMS 4 · Figma Cloud

---

## 1. Diagnóstico rápido

El código de la aplicación compila y las pruebas unitarias pasan. El único
bloqueo para ejecutar **localmente** es la conexión al backend administrado por
Figma Cloud: este checkout no tiene `.env` ni `FIGMA_EID`, y
`.figma/make/payload.json` está vacío (`{}`). Sin ese dato, Payload lanza:

```text
FigmaEnvironmentError: Environment ID could not be resolved.
Set FIGMA_EID or initialize the project.
```

Ese error es de **infraestructura de Figma Cloud**, no del código de ASISTE QR.
No se inventaron credenciales ni se reemplazó el backend por datos estáticos.

La aplicación sí arranca y `/login` responde `200`. Las rutas que consultan
Payload (login real, `/panel` autenticado, `/admin`) necesitan el backend
conectado.

---

## 2. Requisitos

| Herramienta | Versión esperada                   | Estado detectado                            |
| ----------- | ---------------------------------- | ------------------------------------------- |
| Node.js     | `^24.22.3` o `>=26.13.1`           | `v24.16.0` (por debajo del rango declarado) |
| pnpm        | `^9`, `^10`, `^11` o `^12`         | `12.11.2` (compatible)                      |
| Backend     | Figma Cloud / Payload administrado | **No conectado en este checkout**           |

### Actualizar Node.js (recomendado)

```powershell
# Opción A: con pnpm
pnpm env use --global 24.22.3

# Opción B: instalador oficial de Node.js 24 LTS
# https://nodejs.org/
```

Después verifica:

```powershell
node -v
pnpm -v
```

> No se bajó artificialmente el rango de `engines.node`. El proyecto declara
> `^24.22.3 || >=26.13.1` y se mantiene así.

---

## 3. Instalación local (Windows PowerShell)

```powershell
cd "C:\Users\USUARIO\OneDrive\Documentos\1.UNAMBA\SEMESTRE 26-2\03_AIS63_Gerencia_de_Proyectos_TI\PROYECTOFINAL"

pnpm install --frozen-lockfile
```

El archivo `.npmrc` desactiva solo la política de antigüedad de pnpm 12 para el
paquete fijado en el lockfile (`lucide-react@1.87.0`). El lockfile sigue siendo
la fuente de verdad. `pnpm-workspace.yaml` declara `allowBuilds` para que
`esbuild` ejecute su `postinstall` (binario nativo que usa Payload).

Verificado en este entorno: `pnpm install --frozen-lockfile` termina con código
`0`. Si en otra máquina pnpm vuelve a pedir aprobación:

```powershell
pnpm approve-builds --all
```

---

## 4. Conectar el backend de Figma Cloud

La base de datos, el almacenamiento y `PAYLOAD_SECRET` son propiedad de Figma
Cloud. **No los inventes ni los pegues en el chat.**

1. Abre el proyecto en Figma Make.
2. Conecta/abre el recurso Payload del proyecto (CMS).
3. Copia los valores de conexión que entrega la plataforma a un `.env.local`
   local (nunca lo subas al repositorio):

```powershell
Copy-Item .env.example .env.local
notepad .env.local
```

Variables mínimas para desarrollo local:

```dotenv
FIGMA_EID=...                 # o FIGMA_PROJECT_ID + FIGMA_ENVIRONMENT_NAME
FIGMA_PROJECT_ID=...
FIGMA_ENVIRONMENT_NAME=...
FIGMA_CONTENT_API_CONTENT_SYSTEM_ID=...
FIGMA_CONTENT_API_URL=...
FIGMA_PUBLIC_URL=http://localhost:3000
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

> `FIGMA_CONTENT_API_ACCESS_KEY` y `PAYLOAD_SECRET` son secretos de plataforma.
> No se documentan valores ni se versionan.

Si no tienes estos valores, la demostración debe hacerse en la **preview de
Figma Make**, donde el backend ya está inyectado por la plataforma.

---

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
`FIGMA_DEV_SERVER_HOST` (por defecto `0.0.0.0`). Ya no depende de la sintaxis
POSIX `${VAR:-default}`, que fallaba en PowerShell.

---

## 6. Cuentas y datos DEMO

### Primera cuenta administradora

La colección `admins` es exclusiva del panel CMS y usa el acceso de Figma.
Para crear la primera cuenta de la **aplicación** (`users` con rol
`administrador`):

1. Entra a `/admin` con tu acceso de Figma.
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

## 10. Resultados de verificación

Ejecutado en este entorno:

```text
pnpm typecheck  → OK (sin errores)
pnpm test       → 12 pruebas, 12 aprobadas, 0 fallidas
pnpm verify     → OK (typecheck + test)
pnpm dev        → Next.js 16.4.6 en http://localhost:3000
GET /           → 307 (redirige a /login)
GET /login      → 200
GET /panel      → 307 (redirige a /login sin sesión)
```

Pendiente por infraestructura:

```text
GET /admin      → 500 (FigmaEnvironmentError: falta FIGMA_EID)
Login real      → requiere backend Figma Cloud conectado
pnpm build      → se detiene en `payload build` con el mismo error de FIGMA_EID
```

`pnpm format:check` todavía reporta archivos preexistentes que ya estaban fuera
del formato (incluye `.figma/make/*.json`, `src/app/(payload)/admin/importMap.js`
y componentes que no se tocaron en esta revisión). Los archivos modificados y
creados aquí sí pasan la verificación de formato.

---

## 11. Limitaciones conocidas

1. **Sin backend Figma Cloud no hay login ni datos.** Es una dependencia de
   plataforma, no un fallo del código. Conecta el proyecto en Figma Make o
   proporciona `FIGMA_EID`/`FIGMA_PROJECT_ID` en `.env.local`.
2. **Node 24.16.0** está por debajo de `^24.22.3`. Typecheck y pruebas pasan,
   pero actualiza a `24.22.3` para cumplir el rango declarado.
3. **Lectura automática de QR:** `BarcodeDetector` está disponible en
   Chrome/Edge. En otros navegadores usa el ingreso manual del token.
4. **Cron automático en desarrollo:** desactivado a propósito. Usa
   **Ejecutar recuperación ahora** o el panel QR.
5. **`next.config.ts` ignora errores de TypeScript en el build** por la
   configuración de la plataforma. Por eso existe `pnpm typecheck` como
   verificación real.
6. **La contraseña DEMO es pública.** No usar en producción.

---

## 12. Seguridad

- No subas `.env`, `.env.local` ni secretos al repositorio.
- No pegues `PAYLOAD_SECRET`, `FIGMA_CONTENT_API_ACCESS_KEY` ni tokens en el
  chat, capturas o documentación.
- El token QR se valida solo en el servidor y expira en segundos.
- Un docente solo puede operar sesiones de sus propios cursos.
- Un estudiante solo ve sus propias asistencias.
- Las correcciones de asistencia quedan auditadas.
- El botón de datos DEMO solo está disponible para administradores y no borra
  registros existentes.

---

## 13. Solución de problemas

### `Environment ID could not be resolved`

Falta la conexión con Figma Cloud. Revisa `.env.local` y conecta el recurso
Payload en Figma Make. No ejecutes `@payloadcms/figma init` sin autorización.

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
