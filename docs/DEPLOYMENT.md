# Verificación y despliegue

## Verificar la aplicación local

Usa las versiones de `.mise.toml`.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm verify
pnpm build
pnpm start
```

Comprueba que `/` redirige a `/login` y que login, registro, panel y recuperación cargan sus estilos e identidad. Las vistas muestran el estado de preparación de la autenticación.

## Preparar una futura publicación

- Usa un host compatible con el runtime de Next.js. `vercel.json` identifica el framework y ejecuta el mismo build; `.vercelignore` controla los archivos transferidos.
- Configura las variables públicas de Firebase a partir de `.env.example` en el entorno previsto. Mantén las credenciales privadas en el entorno del servidor.
- Prueba la matriz de permisos de Auth, Firestore y Storage en emuladores. Valida las operaciones privilegiadas y App Check antes de habilitar tráfico real.
- Verifica en producción la navegación y las operaciones disponibles. Coordina la configuración y publicación de Firebase por separado cuando estén aprobadas e implementadas las reglas y funciones.

`.figma/` mantiene su integración de diseño. [Estado de Firebase](FIREBASE.md)
