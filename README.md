# ASISTE QR

Sistema de asistencia académica de la Universidad Nacional Micaela Bastidas. La aplicación usa Next.js 16, React, TypeScript y Tailwind CSS. La autenticación, el modelo de datos, los paneles de administrador, docente y estudiante y el registro de asistencia mediante QR dinámico se pueden verificar con emuladores de Firebase.

## Desarrollo local

Usa las versiones de Node.js y pnpm de `.mise.toml`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

`/` redirige a `/login`. También están disponibles `/registro`, `/panel` y `/recuperar/[token]`. Los formularios de cuenta usan Firebase Authentication y muestran un mensaje claro cuando el servicio aún no está activado. Las variables públicas de `.env.example` pueden quedar vacías para navegar y compilar.

```sh
pnpm typecheck
pnpm verify
pnpm build
pnpm start
```

Las reglas y las operaciones de servidor se prueban contra los emuladores, sin
cuota real:

```sh
pnpm test:rules
pnpm test:server
pnpm test:admin-panel
pnpm test:teacher-panel
pnpm test:student-panel
pnpm test:qr
pnpm emulators:demo
```

`test:admin-panel`, `test:teacher-panel`, `test:student-panel` y `test:qr` usan el build anterior de Next.js y arrancan una instancia local contra los emuladores de Auth y Firestore del proyecto ficticio `demo-asiste-qr`.

## Organización del código

```text
src/
  app/                  Rutas, layouts y Route Handlers de Next.js
    (frontend)/         Pantallas y estilos
    api/                Endpoints por dominio
  lib/                  Infraestructura compartida (Firebase, observabilidad, sitio)
  migrations/           Esquemas históricos conservados (no se editan)
  modules/              Código por dominio académico
    admin/              Panorama y gestión administrativa
    attendance/         Asistencia, QR y Monitor QR
    authentication/     Sesión, registro y recuperación
    academic/           Servicios de horarios, sesiones, matrículas y comandos
    reports/            Reportes, exportaciones y correcciones
    student/            Panel estudiante
    teacher/            Panel docente
  shared/               Modelos, reglas puras y utilidades sin estado
tests/
  unit/                 Pruebas puras sin emuladores
  server/               Servicios y operaciones contra Firestore Emulator
  rules/                Seguridad de Firestore
  panels/               Integración de los paneles
  qr/                   Flujo QR completo con emuladores y Next.js
```

Cada módulo sigue la misma convención: `components/` contiene interfaz cliente,
`services/` contiene acceso a datos y lógica de servidor o cliente, `types.ts`
define los contratos de vista del dominio y `utils/` agrupa funciones puras del
módulo. Las reglas reutilizables y los modelos de Firestore viven en `src/shared/`.

## Documentación

- [Arquitectura](docs/ARCHITECTURE.md) describe los módulos, las rutas y las reglas académicas.
- [Firebase](docs/FIREBASE.md) describe la configuración local y el estado de Auth, Firestore, Storage, Functions y App Check.
- [Modelo de datos](docs/DATABASE.md) define las entidades previstas, los permisos y la integridad.
- [Despliegue](docs/DEPLOYMENT.md) describe la verificación de producción y los requisitos de una publicación futura.
- [Contribución](docs/CONTRIBUTING.md) describe la organización y las comprobaciones de cambios.
