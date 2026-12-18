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
  app/                  Rutas de Next.js: solo conecta páginas y endpoints
    api/                Route Handlers (endpoints delgados)
    login/ panel/ ...   Pantallas y estilos (páginas delgadas)
  backend/              Todo lo que se ejecuta en el servidor
    lib/                Firebase Admin, autenticación, observabilidad
    qr/                 Firma y verificación de tokens QR
    modules/            Lógica de negocio y acceso a Firestore
      academic/         Horarios, sesiones, matrículas y comandos
      admin/            Servicios del panel administrador
      attendance/       Asistencia, QR, monitor y tareas automáticas
      reports/          Reportes, exportaciones y auditoría
      student/          Servicios del panel estudiante
      teacher/          Servicios del panel docente
  frontend/             Todo lo que se ejecuta en el navegador
    lib/                SDK web de Firebase y ajustes visuales del sitio
    hooks/              Hooks de cliente (reloj del servidor)
    utils/              Utilidades de formato para la interfaz
    modules/            Componentes y clientes HTTP por dominio
      admin/            Panel administrador
      attendance/       Monitor QR
      authentication/   Login, registro, recuperación y sesión
      reports/          Panel de reportes
      student/          Panel estudiante y escáner QR
      teacher/          Panel docente
  shared/               Contratos y reglas puras usados por ambos
    contracts/          Tipos de vista y respuestas por dominio
    models/             Modelos de Firestore
    attendance/         Reglas puras de tiempo, asistencia y ocurrencias
    constants/          Valores predeterminados compartidos
    types/              Roles de la aplicación
  migrations/           Esquemas históricos conservados (no se editan)
tests/
  unit/                 Pruebas puras sin emuladores
  server/               Servicios y operaciones contra Firestore Emulator
  rules/                Seguridad de Firestore
  panels/               Integración de los paneles
  qr/                   Flujo QR completo con emuladores y Next.js
```

Las dependencias van en una sola dirección: `frontend/` y `backend/` usan
`shared/`, pero nunca se importan entre sí. `app/` es el pegamento de Next.js:
las páginas montan componentes de `frontend/` y los endpoints llaman servicios
de `backend/`. Dentro de cada bloque, `modules/<dominio>/components/` guarda la
interfaz, `services/` la lógica y el acceso a datos, y `contracts/` en
`shared/` los tipos que cruzan del servidor al navegador.

## Documentación

- [Arquitectura](docs/ARCHITECTURE.md) describe los módulos, las rutas y las reglas académicas.
- [Firebase](docs/FIREBASE.md) describe la configuración local y el estado de Auth, Firestore, Storage, Functions y App Check.
- [Modelo de datos](docs/DATABASE.md) define las entidades previstas, los permisos y la integridad.
- [Despliegue](docs/DEPLOYMENT.md) describe la verificación de producción y los requisitos de una publicación futura.
- [Contribución](docs/CONTRIBUTING.md) describe la organización y las comprobaciones de cambios.
