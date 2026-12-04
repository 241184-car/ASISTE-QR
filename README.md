# ASISTE QR — Sistema de asistencia académica con QR

Sistema de control de asistencia para la Universidad Nacional Micaela Bastidas de
Apurímac (UNAMBA). Docentes proyectan un código QR dinámico; los estudiantes lo
escanean y el servidor registra la asistencia aplicando las reglas académicas de
puntualidad en `America/Lima`.

- **Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 ·
  Payload CMS 4 · PostgreSQL en Supabase
- **Backend:** Payload CMS con su adaptador oficial PostgreSQL y Supabase Storage opcional.
- **Reglas académicas:** `08:00–<08:10` PRESENTE · `08:10–<08:20` TARDANZA ·
  `>=08:20` REGISTRO CERRADO. El QR se renueva cada 30 segundos.

Consulta [Migración a Supabase](MIGRACION.md) para configurar el entorno y recuperar datos del origen.

---

## 1. Requisitos

| Herramienta | Versión                    |
| ----------- | -------------------------- |
| Node.js     | `^24.22.3` o `>=26.13.1`   |
| pnpm        | `^9`, `^10`, `^11` o `^12` |
| Backend     | Supabase Free / PostgreSQL      |

```powershell
node -v
pnpm -v
pnpm install --frozen-lockfile
```

No se debe bajar el rango de `engines.node` para “hacer pasar” la instalación.
Si Node está por debajo, actualízalo:

```powershell
pnpm env use --global 24.22.3
```

---

## 2. Ejecutar en desarrollo

```powershell
pnpm dev
```

Abre <http://localhost:3000>.

- `/` redirige a `/panel` si hay sesión o a `/login` si no.
- `/login` es el acceso de la aplicación.
- `/panel` es el dashboard por rol.
- `/admin` es el panel CMS de Payload con cuentas locales en `admins`.

El servidor escucha en `$PORT` (3000 por defecto) mediante `scripts/dev.mjs`, que
funciona igual en Windows, macOS y Linux (no usa sintaxis POSIX).

### Variables de entorno

Configura `.env.local` según [MIGRACION.md](MIGRACION.md) y ejecuta `pnpm payload migrate` antes del primer arranque.

---

## 3. Scripts

| Comando             | Qué hace                                          |
| ------------------- | ------------------------------------------------- |
| `pnpm dev`          | Servidor de desarrollo                            |
| `pnpm typecheck`    | Verificación TypeScript real (`tsc --noEmit`)     |
| `pnpm test`         | Pruebas del motor de asistencia (`node --test`)   |
| `pnpm verify`       | `typecheck` + `test`                              |
| `pnpm build`        | Build de producción (requiere backend conectado)  |
| `pnpm start`        | Sirve el build de producción                      |
| `pnpm format`       | Formatea con `oxfmt`                              |
| `pnpm format:check` | Verifica formato                                  |
| `pnpm payload ...`  | Comandos de Payload a través de `scripts/run.mjs` |

---

## 4. Estructura

```text
src/
├── app/
│   ├── (frontend)/          # Rutas de la aplicación (Next.js)
│   │   ├── actions/         # Server Actions: adaptadores de casos de uso
│   │   ├── api/             # Route Handlers: adaptadores HTTP
│   │   ├── login/
│   │   └── panel/
│   └── (payload)/           # Panel y API de Payload (no editar)
├── backend/
│   ├── access/              # Reglas de autorización de Payload
│   ├── auth/                # Sesión de la aplicación (cookie JWT)
│   ├── collections/         # Colecciones Payload por dominio
│   ├── config/              # Registro de colecciones, globals y jobs
│   ├── globals/             # Configuración global de asistencia
│   ├── jobs/                # Automatización de sesiones y QR
│   ├── services/            # Lógica de negocio server-only
│   └── validations/         # Validación de entradas
├── frontend/
│   └── features/            # Componentes por capacidad (auth, dashboard, qr…)
├── shared/                  # Tipos, constantes y reglas puras compartidas
├── lib/                     # Utilidades de plataforma (Payload, Make)
└── payload.config.ts        # Entrada de Payload (delgada)
```

Detalle completo en [`ARCHITECTURE.md`](./ARCHITECTURE.md).

---

## 5. Documentación

| Documento                              | Contenido                                  |
| -------------------------------------- | ------------------------------------------ |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Arquitectura anterior/nueva y flujos       |
| [`BACKEND.md`](./BACKEND.md)           | Colecciones, access, servicios, jobs, auth |
| [`FRONTEND.md`](./FRONTEND.md)         | Features, rutas, límites cliente/servidor  |
| [`API.md`](./API.md)                   | Endpoints, server actions y contratos      |
| [`DATABASE.md`](./DATABASE.md)         | Modelo de datos, relaciones e índices      |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | Flujo de trabajo de los tres integrantes   |
| [`DEMO.md`](./DEMO.md)                 | Guía de ejecución y guion de demostración  |

---

## 6. Estado de verificación

```text
pnpm install --frozen-lockfile  → OK
pnpm typecheck                  → OK
pnpm test                       → 12/12
pnpm verify                     → OK
GET /login                      → 200
GET /                           → 307
GET /panel (sin sesión)         → 307
```

La verificación de datos y archivos reales se realiza después de configurar Supabase.

---

## 7. Conectar el proyecto con GitHub

Antes de publicar cambios, verifica que las credenciales y respaldos queden fuera del repositorio.

```powershell
git init
git add .
git status                      # confirma que .env.local, .next y node_modules NO aparecen
git commit -m "chore: reorganización backend/frontend de ASISTE QR"
git branch -M main
git remote add origin https://github.com/<organizacion>/<repositorio>.git
git push -u origin main
```

Comprobaciones antes del primer push:

- `.gitignore` ya excluye `node_modules/`, `.next/`, `.env*` (excepto
  `.env.example`) y `.tmp-*`.
- No incluir capturas con credenciales ni archivos de respaldo.
- No ejecutar `git push` sin autorización del equipo.

---

## 8. Seguridad

- Las operaciones sensibles viven solo en el servidor.
- El token QR se valida en el servidor y expira en segundos.
- Un estudiante solo puede registrar y ver su propia asistencia.
- Un docente solo opera sesiones de sus propios cursos.
- Las correcciones de asistencia quedan auditadas.
- Los datos DEMO están etiquetados y se crean de forma idempotente.
