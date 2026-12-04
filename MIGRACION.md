# Migración de ASISTE QR a Supabase

## Destino y presupuesto

Crea un proyecto **Supabase Free** y usa una base de ensayo separada para ensayar la restauración. El plan tiene 500 MB de base y 1 GB de archivos. El servicio puede pausar un proyecto inactivo y el plan no incluye copias automáticas. Un proceso Node.js de ASISTE QR sigue siendo necesario. La ejecución en un equipo de la universidad evita un cargo de hosting y el proceso debe permanecer activo para que opere la cola automática de asistencia. `pnpm start` habilita el procesador. Si hay varias instancias, usa `ASISTE_JOB_RUNNER=false` en las réplicas que solo sirven tráfico. Utiliza HTTPS para acceso fuera de localhost. [Límites de Supabase Free](https://supabase.com/pricing)

1. En **Connect** copia la cadena PostgreSQL directa si el equipo tiene IPv6 o la cadena del pooler de **sesión** si solo tiene IPv4. Configura `DATABASE_URL` en `.env.local` con TLS verificado y la CA publicada por Supabase cuando sea necesaria. Guarda un `PAYLOAD_SECRET` aleatorio propio y la URL pública real en `NEXT_PUBLIC_SITE_URL`. Usa variables privadas del hosting en producción.
2. Las tablas se crean en `asiste_qr`. Impide que la Data API de Supabase exponga este esquema. Si no utilizas dicha API, puedes desactivarla desde el panel. Payload realiza sus propias comprobaciones de acceso.
3. Ejecuta `pnpm install --frozen-lockfile`, `pnpm payload migrate` y `pnpm payload migrate:status`. El adaptador tiene sincronización automática deshabilitada. Usa el mismo esquema y versiones al ensayar y al efectuar el cambio definitivo.
4. Para Storage, crea un bucket privado, habilita S3 en Supabase y toma los cinco valores `SUPABASE_S3_*` del panel. El adaptador oficial S3 sirve los archivos mediante el endpoint de Payload y conserva las reglas de acceso de `media`. Comprueba carga, descarga, reemplazo y eliminación en ensayo. Si el ensayo de Storage falla, usa el directorio persistente `media/` y respáldalo por separado. Cambiar de backend de archivos requiere copiar también los archivos existentes. [Compatibilidad S3](https://supabase.com/docs/guides/storage/s3/compatibility)

## Correo de recuperación

Configura `SMTP_HOST`, `SMTP_PORT` y `SMTP_FROM` con el servidor institucional si el equipo dispone de uno. Si exige autenticación, define también `SMTP_USER` y `SMTP_PASSWORD` en privado. Usa la URL pública de ASISTE QR en `NEXT_PUBLIC_SITE_URL`. Prueba el restablecimiento desde la aplicación y desde el CMS con cuentas de ensayo. Sin SMTP no se envían mensajes.

## Inventario y respaldo del origen

1. El propietario debe identificar y abrir el proyecto anterior, con acceso autorizado de solo lectura para el inventario. Registrar el total de documentos por colección y global, estados, versiones disponibles y los archivos descargables. Un proyecto sin registros se documenta con sus conteos. Un proyecto inaccesible sigue siendo un origen sin verificar.
2. Exportar los datos a profundidad 0, con paginación completa e identificadores, y los ajustes globales. Preferir un respaldo nativo que incluya tablas y tipos si el proveedor permite exportarlo. Descargar aparte los binarios de media con sus nombres, tamaños y SHA-256. Resguardar datos personales, hashes de contraseñas y secretos antiguos fuera del repositorio, cifrados y con acceso restringido.
3. Conservar el respaldo original. Si existen registros reales, hacer una importación de prueba tras inspeccionar el formato de exportación y los identificadores. Mantener UUID válidos cuando el formato lo permita y registrar una correspondencia completa si se necesitan IDs nuevos. Importar primero cuentas y catálogos, luego perfiles, cursos, horarios y matrículas, después sesiones, asistencias, eventos, inscripciones y auditoría. Resolver referencias circulares en dos pasadas. Incluir ajustes y relaciones de media.
4. Las cuentas CMS antes asociadas a SSO requieren cuentas de Payload autorizadas. Preservar el vínculo histórico con sus registros cuando existan referencias. Verificar si el origen permite trasladar hashes compatibles de las cuentas de aplicación. Si solo exporta datos públicos del usuario, emitir restablecimientos por un canal institucional y verificar los accesos. Regenerar las sesiones de autenticación y planificar el corte con las sesiones de asistencia cerradas.

## Pruebas antes del cambio

- Comparar conteos y relaciones entre origen y ensayo, incluidos ajustes, roles, auditoría y estado histórico. Comparar tamaños y SHA-256 de binarios. Verificar que las referencias válidas resuelven y que el proceso puede repetirse desde un destino limpio.
- Ejecutar `pnpm verify` y `pnpm build`. Arrancar con `pnpm start` y visitar `/`, `/login`, `/panel` y `/admin`. Crear el primer administrador CMS en una instancia privada antes de exponerla. Verificar inicio y cierre de sesión, perfiles por rol, QR vigente y expirado, registro duplicado, cierre, corrección, auditoría y automatización.
- Congelar las escrituras del origen durante el corte, tomar el respaldo final, migrar, repetir las comprobaciones y solo entonces cambiar la URL de acceso. Conservar el respaldo y una ventana de reversión. Si se registraron asistencias en el destino durante esa ventana, exportarlas y conciliarlas antes de revertir.

## Respaldos del destino

Exportar el esquema `asiste_qr` con `pg_dump --format=custom --schema=asiste_qr` usando la cadena de conexión en un entorno privado. Guardar objetos de Storage o el directorio de uploads por separado con sus checksums. Probar que la copia se puede restaurar en una base vacía. Supabase Free requiere programar y custodiar estas copias fuera de la plataforma. [Respaldos de Supabase](https://supabase.com/docs/guides/platform/backups)
