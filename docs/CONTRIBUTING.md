# Contribuir a ASISTE QR

## Entorno y flujo

1. Instala con las versiones de `.mise.toml` y `pnpm install --frozen-lockfile`.
2. Trabaja en una rama con cambios acotados al módulo correspondiente. Evita mezclar cambios de diseño, lógica académica y configuración de despliegue si pueden revisarse por separado.
3. Ejecuta `pnpm typecheck`, `pnpm verify` y `pnpm build`. Si cambias rutas o componentes, verifica las vistas afectadas con `pnpm dev` y el build con `pnpm start`.
4. Describe el cambio, los contratos afectados y las verificaciones antes de solicitar revisión.

## Límites del proyecto

- Las rutas viven en `src/app/(frontend)` y los endpoints en `src/app/api`. La interfaz por dominio vive en `src/frontend/modules` y los servicios de servidor en `src/backend/modules`.
- `frontend/` y `backend/` nunca se importan entre sí: ambos comparten únicamente `src/shared/` (`contracts/`, `models/`, reglas puras). Dentro de cada bloque, `components/` es interfaz, `services/` es lógica y acceso a datos, y `contracts/` define los tipos que cruzan del servidor al navegador.
- Mantén las reglas académicas puras y las pruebas de sus límites. Cuando se incorpore Firebase, prueba también que los accesos fuera de rol o ámbito se denieguen.
- Los datos de demostración deben identificarse y quedar aislados de los datos reales.
- Conserva la integración de diseño en `.figma` y los esquemas históricos en `src/migrations`.
- Mantén credenciales, archivos de datos locales y copias históricas fuera de Git. Actualiza `.env.example` solo con nombres de variables y ejemplos públicos.
- Actualiza [Arquitectura](ARCHITECTURE.md), [Firebase](FIREBASE.md) o [Modelo de datos](DATABASE.md) al cambiar sus contratos.

## Responsabilidades del equipo

- Desarrollo principal mantiene el backend, la seguridad y los contratos de datos.
- Jon mantiene QR, escaneo y pruebas de los límites de tiempo y duplicados.
- Jhojan mantiene las vistas por rol, formularios, reportes y estados de interfaz.
