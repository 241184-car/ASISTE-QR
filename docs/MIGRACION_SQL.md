# Migración de la capa de datos a PostgreSQL (Vercel Postgres + Prisma)

ASISTE QR sigue usando **Firestore** como fuente de verdad en producción. La
capa de PostgreSQL es **aditiva**: conviven ambos esquemas hasta que se migren
los servicios y se valide la paridad funcional.

## Componentes añadidos

| Archivo                                                       | Propósito                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                        | Esquema relacional que refleja las colecciones de `src/shared/models` (usuarios, perfiles, cursos, matrículas, horarios, sesiones, asistencia, auditoría, notificaciones y límites de tasa).                                                                                  |
| `prisma7.config.ts`                                           | Configuración de Prisma 7 que carga `.env.local` (desarrollo) y las variables de entorno de Vercel (producción). La CLI prefiere `DATABASE_URL_UNPOOLED` (conexión directa) y cae a `DATABASE_URL` si no existe.                                                              |
| `src/backend/lib/db.ts`                                       | Singleton de `PrismaClient` con `@prisma/adapter-pg`, solo disponible en servidor (`server-only`).                                                                                                                                                                            |
| `src/backend/modules/teacher/services/teacher-profile-sql.ts` | Ejemplo de servicio SQL equivalente a `createOwnTeacherProfile` con las mismas validaciones de rol, estado, departamento cerrado e idempotencia.                                                                                                                              |
| `src/app/api/teacher/profile-sql/route.ts`                    | Ruta de ejemplo `POST /api/teacher/profile-sql` para probar la capa SQL sin tocar la ruta actual `/api/teacher/profile`.                                                                                                                                                      |
| `src/backend/modules/identity/services/accounts-sql.ts`       | Servicios SQL de identidad: registro de cuenta + perfil, lectura de perfil, perfil estudiantil, cambio de rol/estado, aprobación/rechazo docente y guardado administrativo de perfiles académicos. Mantiene las validaciones, la idempotencia y la autorización de Firestore. |
| `src/app/api/account/register/route.ts`                       | Endpoint para registrar en PostgreSQL la cuenta de aplicación y el perfil académico desde la identidad de Firebase Auth. Todavía no está conectado al formulario del cliente.                                                                                                 |
| `src/app/api/account/me/route.ts`                             | Devuelve el perfil de aplicación del usuario autenticado leyendo desde PostgreSQL. Sustituirá la lectura directa de `users/{uid}` en el cliente.                                                                                                                              |
| `src/app/api/student/profile-sql/route.ts`                    | Ruta de ejemplo `POST /api/student/profile-sql` equivalente a `/api/student/profile`.                                                                                                                                                                                         |
| `src/backend/lib/data-backend.ts`                             | Interruptor `DATA_BACKEND=postgres`: activa la lectura desde PostgreSQL en los servicios ya migrados. Se desactiva siempre bajo emuladores para que las pruebas no escriban en Neon.                                                                                          |
| `src/backend/lib/identity-store.ts`                           | Lectura de cuentas (`users`) con prioridad PostgreSQL y respaldo en Firestore, más `requireActiveAccount` para las verificaciones de rol/estado de paneles y rutas.                                                                                                           |
| `src/backend/lib/schedule-store.ts`                          | Lectura de horarios, versiones, calendario, excepciones y auditoría con prioridad PostgreSQL y respaldo por registro en Firestore.                                                                                                                                           |
| `scripts/migrate-firestore-to-postgres.mjs`                   | Migración idempotente Firestore → PostgreSQL de las 20 tablas, en orden de dependencias y conservando los IDs históricos. Simula por defecto y escribe con `--apply`.                                                                                                         |
| `scripts/migration-mappers.mjs`                               | Conversores puros de documentos Firestore al modelo de Prisma, reutilizando los mappers de la aplicación. Con pruebas unitarias en `tests/unit/migration-mappers.test.mjs`.                                                                                                   |

## Modelo relacional

- Los **UID de Firebase Auth** se conservan como clave primaria de `users`,
  `teachers` y `students` (`uid`), por lo que la identidad no cambia.
- Los **IDs históricos de Firestore** se conservan en las columnas `id` de
  cursos, matrículas, horarios, sesiones, asistencias, auditoría y
  notificaciones; los perfiles guardan además `legacy_id` cuando aplique.
- Los **enums** replican los valores de la aplicación; los valores con guion
  (`no-laborable`, `schedule-version`, `version-created`, etc.) usan `@map`
  para no alterar los datos existentes.
- Las **fechas** se guardan como `timestamptz`/`timestamp` de PostgreSQL según
  la inferencia de Prisma; convertir los `Timestamp` de Firestore con
  `Date` preserva el instante.
- `activePeriods` de las matrículas se normaliza en la tabla
  `enrollment_periods` (relación uno a muchos).

## Puesta en marcha local

1. Copia la cadena de conexión real de tu base PostgreSQL en `.env.local`.
   Con la integración de Neon en Vercel puedes obtener el bloque completo desde
   **Guides → `.env.local`** (allí aparecen `DATABASE_URL` y
   `DATABASE_URL_UNPOOLED`):

   ```dotenv
   DATABASE_URL="postgresql://usuario:contraseña@host-pooler:5432/base?sslmode=require"
   DATABASE_URL_UNPOOLED="postgresql://usuario:contraseña@host-directo:5432/base?sslmode=require"
   ```

   No subas `.env.local` al repositorio ni pegues la contraseña en el chat.

2. Instala dependencias (el `postinstall` ejecuta `prisma generate`):

   ```bash
   pnpm install
   ```

3. Genera el cliente y sincroniza el esquema con la base:

   ```bash
   pnpm prisma:generate
   pnpm db:push
   ```

   `pnpm db:push` crea las tablas sin borrar datos existentes. Cuando el
   esquema se estabilice, cambia a migraciones versionadas:

   ```bash
   pnpm exec prisma migrate dev --name init
   ```

4. Opcional: inspecciona la base con `pnpm db:studio`.

## Configuración en Vercel

1. En **Project Settings → Environment Variables** verifica que `DATABASE_URL`
   (y, si tu proveedor la entrega, `DATABASE_URL_UNPOOLED`) estén definidas
   para los entornos _Production_, _Preview_ y _Development_. La integración de
   Neon en Vercel las agrega automáticamente al conectar el proyecto.
2. Vuelve a desplegar. El `postinstall` ejecuta `prisma generate` durante la
   compilación.
3. Si tu proveedor exige un certificado TLS adicional, configura el adaptador
   en `src/backend/lib/db.ts` o añade los parámetros `sslmode` necesarios a la
   URL.

## Probar la ruta SQL de ejemplo

Con un usuario docente autenticado (token de Firebase en `Authorization: Bearer`):

```bash
curl -X POST http://localhost:3000/api/teacher/profile-sql \
  -H "Authorization: Bearer <ID_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"code":"DOC-001","department":"Ingeniería de Sistemas"}'
```

Respuestas esperadas: `201` al crear, `200` si es un reintento idéntico,
`403` si la cuenta no es docente pendiente/activa y `409` si el perfil ya
existe con otros datos.

## Migrar los datos de Firestore

El script copia todas las colecciones y los documentos `settings/attendance` y
`settings/attendance-tick`. Es idempotente (usa upserts por ID), así que puede
repetirse tras corregir datos o reintentar la ejecución. Valida cada documento
con los mismos mappers que usa la aplicación y reporta los inválidos.

```bash
# 1. Simulación: solo lee Firestore y valida, sin escribir en PostgreSQL.
pnpm db:migrate-firestore

# 2. Aplicar tras revisar el reporte.
pnpm db:migrate-firestore --apply

# Opciones útiles:
pnpm db:migrate-firestore --apply --only=users,teachers,students
pnpm db:migrate-firestore --apply --allow-invalid
```

En Vercel (o en local con las credenciales de Firebase de producción),
ejecuta el script con las variables de entorno del proyecto; `DATABASE_URL` es
la de PostgreSQL/Neon y las credenciales de Firebase Admin provienen de
`FIREBASE_SERVICE_ACCOUNT`/`GOOGLE_APPLICATION_CREDENTIALS` o del entorno
equivalente. Con los emuladores locales:

```bash
firebase emulators:exec --project demo-asiste-qr --only firestore \
  "node scripts/seed-emulator.mjs && pnpm db:migrate-firestore --apply"
```

La migración no borra ni modifica Firestore. Si un documento se reporta como
inválido, corrígelo en Firestore (o amplía el mapper) y vuelve a ejecutar.

## Plan de migración por fases

1. **Identidad y perfiles**: `users`, `students`, `teachers` y registro/aprobación.
   - **Avance actual**: fase conectada de extremo a extremo. Con
     `DATA_BACKEND=postgres` y `NEXT_PUBLIC_DATA_BACKEND=postgres`:
     - `server-auth` y los verificadores de cuenta (`requireActiveAccount`) leen
       rol/estado de `users` en PostgreSQL con respaldo en Firestore.
     - Los paneles de estudiante, docente, reportes, QR, matrícula y el listado
       de usuarios/perfiles del panel administrador leen identidad desde
       PostgreSQL con respaldo por registro en Firestore.
     - Las escrituras de identidad (registro de cuenta y perfil, perfiles
       propios de estudiante/docente, cambio de rol/estado, aprobación/rechazo
       docente y guardado administrativo de perfiles) escriben en PostgreSQL.
     - El cliente registra la cuenta y carga el perfil mediante
       `/api/account/register` y `/api/account/me`.
   - Sin el interruptor activo todo sigue exactamente en Firestore; las
     pruebas con emuladores siempre usan Firestore.
   - Pendiente de fases posteriores: sesiones, asistencia, notificaciones y
     ajustes siguen en Firestore.
2. **Oferta académica**: `courses`, `enrollment_codes`, `enrollments` y `enrollment_periods`.
   - **Avance actual**: fase conectada. Con `DATA_BACKEND=postgres`:
     - `src/backend/lib/academic-store.ts` lee cursos, matrículas, códigos y
       periodos desde PostgreSQL con respaldo por registro en Firestore y
       paginación keyset.
     - `src/backend/modules/academic/services/catalog-sql.ts` implementa en SQL
       la creación idempotente de cursos, la regeneración del código de
       matrícula, la matrícula/reactivación de estudiantes y el límite de
       intentos por estudiante/IP (`enrollment_rate_limits`).
     - `admin-commands`, `student-enrollment`, el registro por código, los
       paneles administrativo/docente/estudiante, los reportes, la consulta de
       ocurrencias, el monitor QR, QR token/scan y las lecturas de curso o
       matrícula de asistencia y ausencias automáticas usan las lecturas SQL con
       respaldo en Firestore.
   - Sin el interruptor activo todo sigue exactamente en Firestore; las
     pruebas con emuladores siempre usan Firestore.
3. **Programación**: `schedules`, `schedule_versions`, `academic_calendar`,
   `schedule_exceptions` y `schedule_audit`.
   - **Avance actual**: fase conectada. Con `DATA_BACKEND=postgres`:
     - `src/backend/lib/schedule-store.ts` lee horarios, versiones, calendario,
       excepciones y auditoría desde PostgreSQL con respaldo por registro en
       Firestore.
     - `src/backend/modules/academic/services/schedule-commands.ts` crea,
       actualiza, cambia estado y elimina horarios; versiona horarios con
       auditoría; registra excepciones y entradas de calendario de forma
       transaccional e idempotente en PostgreSQL, con las mismas validaciones
       de rol, propiedad del curso, conflictos con sesiones/asistencias y
       rangos de vigencia que la rama Firestore.
     - La resolución de ocurrencias (`occurrence-queries.ts`), la preparación
       de sesiones (`session-preparation.ts`), el registro QR
       (`qr-scan.ts`), la apertura de sesiones (`admin-commands.ts`) y los
       paneles docente/estudiante leen la programación desde PostgreSQL con
       respaldo en Firestore. Las sesiones, asistencias, notificaciones y
       ajustes todavía se escriben y leen en Firestore hasta las fases 4 y 5.
   - Sin el interruptor activo todo sigue exactamente en Firestore; las
     pruebas con emuladores siempre usan Firestore.
4. **Sesiones y asistencia**: `sessions`, `attendance`, `attendance_audit`, QR y límites de tasa.
5. **Notificaciones y configuración**: `notifications`, `attendance_settings` y `attendance_tick`.

Para cada fase:

- Migrar los datos de Firestore respetando el orden de dependencias y los UUID
  históricos.
- Cambiar los servicios de `src/backend/modules/*` para usar Prisma.
- Mantener la autorización en servidor: verificar el token de Firebase y
  consultar rol/estado en la tabla `users`; nunca exponer `DATABASE_URL` al
  cliente.
- Sustituir las pruebas de reglas de Firestore por pruebas de integración de
  los servicios SQL.
- Retirar las reglas y el SDK de Firestore solo cuando todas las rutas usen
  PostgreSQL y la paridad esté verificada.

## Activar PostgreSQL en producción

El interruptor está compuesto por dos variables de entorno:

- `DATA_BACKEND=postgres` (servidor): los servicios de identidad ya conectados
  leen y escriben en las tablas `users`, `teachers` y `students`, y las rutas
  `/api/account/register`, `/api/account/me`, `/api/teacher/profile` y
  `/api/student/profile` operan contra PostgreSQL.
- `NEXT_PUBLIC_DATA_BACKEND=postgres` (cliente): el registro y la carga del
  perfil usan las rutas SQL anteriores en lugar de escribir `users/{uid}` en
  Firestore. Debe tener el mismo valor que `DATA_BACKEND`.

Además `DATABASE_URL` debe existir. Bajo emuladores (`FIRESTORE_EMULATOR_HOST`
o `FIREBASE_AUTH_EMULATOR_HOST`) el servidor ignora `DATA_BACKEND` y sigue
usando Firestore, por lo que las pruebas nunca escriben en Neon.

Antes de activarlo en producción:

1. Define las variables en Vercel y vuelve a desplegar sin activar aún el
   interruptor.
2. Ejecuta `pnpm db:migrate-firestore` y luego `pnpm db:migrate-firestore --apply`
   con las credenciales de producción; confirma que no hay inválidos y que los
   conteos coinciden con Firestore.
3. Activa `DATA_BACKEND=postgres` y `NEXT_PUBLIC_DATA_BACKEND=postgres` y vuelve
   a desplegar. Para revertir, elimina ambas variables (Firestore conserva los
   datos históricos; los cambios hechos en PostgreSQL durante la ventana de
   pruebas deben revisarse antes de volver atrás).

## Verificación

```bash
pnpm typecheck
pnpm verify
pnpm build
```

Mientras las rutas sigan usando Firestore, las pruebas existentes
(`pnpm test:rules`, paneles y QR) deben seguir pasando sin cambios.

### Pruebas de integración contra PostgreSQL real

`pnpm test:integration` ejecuta `tests/integration/attendance-postgres.test.mjs`
contra una base PostgreSQL desechable (no usa emuladores de Firestore). Define
`TEST_DATABASE_URL` (o `DATABASE_URL`) apuntando a una base de prueba, sincroniza
el esquema con `pnpm db:push` y ejecuta:

```bash
pnpm prisma db push --url "$TEST_DATABASE_URL"
TEST_DATABASE_URL="postgresql://..." pnpm test:integration
```

Usa `--url` explícito porque `prisma7.config.ts` prioriza `.env.local` en desarrollo
y `pnpm db:push` podría apuntar a esa base aunque exportes otra variable.

La prueba valida las restricciones `UNIQUE` de `attendance` y `enrollments`,
la matrícula transaccional idempotente y una ejecución real de
`runAttendanceTick` (sesiones, ausencias, `lastTickAt`, contadores y repetición
sin duplicados). Si no hay URL de base de datos definida, la prueba se marca
como omitida. No la apuntes a la base de producción de Neon.
