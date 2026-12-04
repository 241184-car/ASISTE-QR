# Puesta en marcha de ASISTE QR

## Supabase Free y cuenta inicial

1. En [Supabase Dashboard](https://supabase.com/dashboard), crea un proyecto **Free** llamado `asiste-qr`. Elige una región cercana al campus o al host de Next.js y guarda la contraseña de base de datos en un gestor. Deja el esquema `asiste_qr` fuera de los esquemas expuestos por la Data API. [Conexiones PostgreSQL](https://supabase.com/docs/guides/database/connecting-to-postgres)
2. En **Connect → Session pooler**, copia la URI a `DATABASE_URL` en una copia local de `.env.example` llamada `.env.local`. Completa la contraseña, codificada para URI cuando contenga caracteres reservados. Configura TLS verificado siguiendo las instrucciones de Supabase. Si usas `DATABASE_SSL_CA` (PEM), omite los parámetros `sslmode` y `sslrootcert` de la URI para que node-postgres conserve la configuración de verificación del adaptador. También puedes usar una conexión directa si hay IPv6.
3. En **Storage → New bucket**, crea el bucket privado `asiste-qr-media`. En **Storage → Configuration → S3**, activa S3 y genera las credenciales. Completa `SUPABASE_S3_BUCKET`, `SUPABASE_S3_ENDPOINT`, `SUPABASE_S3_REGION`, `SUPABASE_S3_ACCESS_KEY_ID` y `SUPABASE_S3_SECRET_ACCESS_KEY`. Las claves son exclusivamente de servidor y tienen acceso a todos los buckets del proyecto. [Credenciales S3 de Supabase](https://supabase.com/docs/guides/storage/s3/authentication)
4. Genera `PAYLOAD_SECRET` y `CRON_SECRET` por separado en un gestor de contraseñas, con al menos 32 bytes de aleatoriedad. Guárdalos en `.env.local` y ejecuta `node scripts/check-deploy-env.mjs`. El script valida presencia y formato básico sin imprimir valores.
5. Con un proyecto nuevo y vacío confirmado, ejecuta `pnpm payload migrate` y `pnpm payload migrate:status`. Levanta la aplicación solo en el equipo local (`$env:APP_HOST = '127.0.0.1'`, luego `pnpm dev`) y crea el primer administrador de Payload en `/admin` antes de publicar la URL. Desde el CMS crea cuentas de ensayo de **Administrador general**, **Docente** y **Estudiante** en `Users`, separadas de la cuenta CMS. Usa contraseñas aleatorias.
6. Si existe un proyecto anterior en Figma Cloud, verifica su inventario y resguarda base y archivos siguiendo [MIGRACION.md](MIGRACION.md) antes de una importación. Mantén los primeros ensayos aislados con registros sintéticos.

## Hosting gratuito

Si todavía no hay un repositorio remoto, crea un repositorio privado en tu cuenta de GitHub y conecta el repositorio local cuando estés listo para subir esta versión. Confirma con `git status` que `.env.local` y los respaldos queden fuera de lo que se va a subir. Autoriza al proveedor de hosting solo para este repositorio.

- **Vercel Hobby** para una demostración personal no comercial que cumpla sus términos. Importa el repositorio desde una cuenta personal o usa la CLI autenticada. Selecciona **Next.js**, usa el build `pnpm build` y verifica la versión real de Node admitida por `package.json`. Aplica las migraciones desde un entorno privado antes de publicar. El proyecto necesita Supabase Storage para archivos persistentes en Vercel. [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Versiones de Node](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
- **Render Free** como opción de ensayo fuera de Vercel. Crea un **Web Service**, plan **Free**, runtime Node, con build `corepack enable && pnpm install --frozen-lockfile && pnpm build` y start `pnpm start`. Fija `NODE_VERSION=24.22.3` o un parche compatible disponible. El servicio duerme tras 15 minutos sin tráfico y puede tardar cerca de un minuto en despertar. Para uso institucional que necesite ventanas de asistencia predecibles, un equipo existente de la universidad con HTTPS evita ese retraso y un cobro de hosting. [Render Free](https://render.com/docs/free) · [Configurar Node](https://render.com/docs/node-version)

En el host, copia las variables de servidor desde el panel de secretos, configura `NEXT_PUBLIC_SITE_URL` con el origen HTTPS definitivo y usa `ASISTE_JOB_RUNNER=false` si cron-job.org es el programador. Deja `APP_HOST=0.0.0.0` en un servicio Node alojado y respeta su `PORT` provisto. Las credenciales SMTP son opcionales para la entrega de correo y se validan por separado.

## Cron y QR

Crea una cuenta gratuita en [cron-job.org](https://cron-job.org/) y un trabajo con URL `https://<sitio>/api/automation/cron`, método **POST**, frecuencia de **un minuto** mientras haya clases, zona **America/Lima** y cabecera `Authorization: Bearer <valor de CRON_SECRET>`. El token va en cabeceras, fuera de la URL. Activa las notificaciones de error y comprueba una ejecución desde el historial. El endpoint devuelve conteos sin datos personales. Cron-job.org espera hasta 30 segundos por respuesta. En un host que duerme, verifica una ejecución desde frío y deja margen antes de la primera clase. El modo manual de recuperación del administrador conserva su ruta separada. [Frecuencia, cabeceras y métodos de cron-job.org](https://cron-job.org/en/faq/)

El cron prepara, inicia y cierra sesiones sin acción docente. La consola abierta detecta la sesión nueva en aproximadamente 15 segundos después de la activación. El QR dura 30 segundos por defecto, según el reloj del servidor, y la consola solicita su renovación al vencer. Cron-job.org por sí solo no garantiza una emisión cada 30 segundos si no hay consola abierta. Para emitir continuamente sin navegador, usa el cron interno de Payload en un proceso Node permanente como único programador.

Para que Codex cree y pruebe el trabajo remotamente, puedes generar una API key en cron-job.org y guardarla como `CRON_JOB_ORG_API_KEY` en `.env.local`. Esa clave se usa para gestionar la programación y se queda fuera del host web. [API de cron-job.org](https://docs.cron-job.org/rest-api.html)

## Informe de aceptación

Registra el resultado y la evidencia de cada prueba, con fecha y zona horaria. Omite credenciales, enlaces de restablecimiento y tokens QR.

| Caso | Evidencia esperada en el entorno real |
| --- | --- |
| PostgreSQL | Las dos migraciones aplicadas, conexión cifrada y esquema fuera de la Data API. |
| Storage privado | Carga, visualización, reemplazo y eliminación de dos imágenes sintéticas, con dimensiones válidas servidas por Payload. |
| CMS | Primer administrador creado en privado, nuevo registro inicial rechazado, acceso y cierre de sesión. |
| Administrador de la aplicación | Gestión de horarios, usuarios, excepciones, reportes y auditoría. |
| Docente | Abrir la consola antes de la clase, ver aparecer la sesión automática y comprobar renovación sin clics. Intentar operar un curso ajeno y confirmar que se deniega. |
| Estudiante | Confirmar matrícula, leer el QR desde un celular real, registrar presencia y tardanza, rechazar QR vencido y duplicado, y comprobar aislamiento de datos. |
| Cron | Historial del trabajo con activación y cierre, 401 sin credencial y ausencia de duplicados con dos solicitudes simultáneas. |
| URL móvil y escritorio | HTTPS, inicio de sesión en ambos dispositivos, permiso de cámara en el celular y panel visible en escritorio. |
