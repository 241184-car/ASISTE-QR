# ASISTE QR

Sistema de asistencia académica de la Universidad Nacional Micaela Bastidas. La aplicación usa Next.js 16, React, TypeScript y Tailwind CSS. La autenticación y el modelo de datos de Firebase están implementados y verificados en los emuladores; falta activar Authentication y Firestore en la consola.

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
pnpm emulators:demo
```

## Documentación

- [Arquitectura](docs/ARCHITECTURE.md) describe los módulos, las rutas y las reglas académicas.
- [Firebase](docs/FIREBASE.md) describe la configuración local y el estado de Auth, Firestore, Storage, Functions y App Check.
- [Modelo de datos](docs/DATABASE.md) define las entidades previstas, los permisos y la integridad.
- [Despliegue](docs/DEPLOYMENT.md) describe la verificación de producción y los requisitos de una publicación futura.
- [Contribución](docs/CONTRIBUTING.md) describe la organización y las comprobaciones de cambios.
