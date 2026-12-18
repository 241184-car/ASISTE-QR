# Arquitectura de ASISTE QR

## Organización del código

El proyecto separa presentación, dominio e infraestructura:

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

Las dependencias van en una sola dirección: `frontend/` y `backend/` pueden
importar `shared/`, pero nunca se importan entre sí. `app/` es el único punto de
unión: las páginas montan componentes de `frontend/` y los endpoints llaman
servicios de `backend/`.

## Aplicación actual

| Ruta o directorio                               | Responsabilidad                                                                        |
| ----------------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/app/`                                      | Páginas, layout, metadatos y estilos de Next.js                                        |
| `src/app/api/`                                  | Route Handlers de administración, docentes, estudiantes, horarios, QR y reportes       |
| `src/backend/`                                  | Servicios de servidor: Firebase Admin, QR, comandos académicos, asistencias y reportes |
| `src/frontend/`                                 | Interfaz de cliente: componentes, hooks, formato y clientes HTTP de los paneles        |
| `src/shared/`                                   | Contratos, roles, modelos y reglas puras de tiempo, QR y asistencia                    |
| `src/frontend/lib/firebase/client.ts`           | Inicialización bajo demanda del SDK web de Firebase                                    |
| `functions/`                                    | Directorio previsto para el código de Cloud Functions                                  |
| `.figma/`, `src/frontend/lib/site-*`, `public/` | Integración de diseño, metadatos configurables y recursos                              |
| `tests/`                                        | Pruebas unitarias, de reglas, servidor, paneles y flujo QR                             |

Las rutas componen las pantallas. La Fase 1 conecta Authentication con Firestore para el registro público como estudiante, la verificación de correo, la sesión persistente y las guardas por rol. La Fase 2 aporta los modelos, reglas y comandos de Firestore.

En la Fase 3, `/panel` presenta un panel funcional según el rol. Los administradores usan `/api/admin/panel`, que verifica el token de Auth, el correo, el rol y el estado activo de la cuenta antes de acceder a Firestore: consulta cuentas, guarda perfiles académicos, crea cursos con su código de matrícula, regenera códigos, matricula estudiantes, envía avisos y cambia ajustes de asistencia. Los docentes usan `/api/teacher/panel`, con la misma verificación de identidad y un ámbito limitado a los cursos donde `teacherUid` coincide con su cuenta; desde ahí consultan cursos, estudiantes, horarios e historial de sesiones, y abren o cierran sesiones de clase reutilizando los comandos del servidor. Los estudiantes usan `/api/student/panel`, que deriva todo el ámbito de su propio UID: perfil, matrículas, docentes, horarios, asistencia, notificaciones y sesiones activas del día. No existe ningún parámetro para consultar a otro estudiante y el panel no permite escribir asistencias. El claim `role` se reconcilia en el servidor con `users/{uid}.role` (documento que solo el administrador o el servidor pueden cambiar); el registro público crea el perfil como `estudiante` y el cliente refresca su token tras sincronizarlo.

En la gestión de horarios, `/api/admin/panel` también lista `schedules` y permite crearlos (con `requestId` idempotente), editarlos, activarlos/desactivarlos y eliminarlos. El servidor valida rol `administrador`, curso existente y activo, día `0–6`, horas `HH:MM` en `America/Lima` y vigencia coherente; rechaza cambios sobre horarios con versiones persistidas o historial incompatible. La UI muestra los horarios agrupados por curso, refresca el listado tras cada operación y el motor de ocurrencias y la preparación de sesiones leen el documento actualizado en la siguiente consulta.

La auto-matrícula usa `POST /api/student/enroll`: exige token verificado, correo confirmado, rol `estudiante`, cuenta y perfil académico activos, y un `enrollmentCode` válido de un curso activo. El servidor aplica un límite de intentos por estudiante e IP y crea la matrícula con `studentId = actor.uid` e ID determinista `courseId_studentId`; si ya estaba activa responde sin duplicar y si estaba retirada la reactiva. La UI del estudiante ofrece el flujo «Unirme con código» en «Mis cursos» y refresca el panel al completar la matrícula.

En la Fase 4 el docente propietario o un administrador activo emiten tokens QR desde `/api/attendance/qr/token`. El token tiene el formato `AQ1.<franjaBase36>.<sesión>.<HMAC>` y se firma con HMAC-SHA256 por franjas configurables según `qrWindowSeconds`; `QR_TOKEN_SECRET` existe solo en el servidor y en emuladores se usa un secreto de desarrollo independiente. El estudiante escanea desde `/api/attendance/qr/scan`: el servidor deriva `studentId` de `actor.uid`, verifica la firma, la franja actual, la sesión activa, el curso, la matrícula y la ventana de puntualidad, y escribe la asistencia en una transacción con ID determinista. El GPS es complementario (`advisory`) salvo que una sesión configure `location.mode = "enforce"`. El Monitor QR (`GET /api/attendance/qr/monitor` y la pestaña homónima de los paneles) deriva las sesiones activas del horario en `America/Lima`, prepara las sesiones sin intervención manual, alterna entre clases simultáneas y muestra un estado de espera limpio cuando no hay clase en curso. La vista docente prioriza cursos, listas de asistencia y reportes, y conserva el QR renovable y las asistencias en tiempo real.

En la etapa 5B, los contratos de `src/shared/models/scheduling.ts` y sus
mappers permiten persistir versiones de horarios, calendario, excepciones y
auditoría. `POST /api/academic/scheduling` acepta estas mutaciones solo después
de verificar el token, correo, rol y titularidad del curso; las Security Rules
deniegan lectura y escritura directa de esas colecciones. Los horarios vigentes
se adaptan como versión 1 sin migración masiva, y las nuevas versiones,
excepciones y cambios de calendario quedan limitados a fechas futuras. La
transacción no reescribe sesiones ni asistencias. Esta etapa todavía no conecta
el resolvedor a los paneles ni prepara sesiones o ausencias automáticamente.

En la etapa 5C, `GET /api/academic/occurrences` consulta en servidor los
horarios legados y versionados, el calendario y las excepciones para una fecha.
El ámbito se deriva de los cursos del docente autenticado; el administrador
puede consultar todos los cursos o seleccionar uno. Las entradas pasan por los
mappers y la validación de 5B antes de llamar a `resolveOccurrencesForDate()`.
La respuesta informa conflictos sin duplicar claves de sesión y combina el
estado temporal del resolvedor con cierres ya persistidos. Es una lectura: no
crea sesiones ni modifica asistencias, y deja el endpoint disponible para una
integración posterior con el panel docente y el modo kiosco.

En la etapa 5D, al cargar el panel docente se envía un `POST` autenticado para
preparar sesiones del día dentro de los 10 minutos previos al inicio o durante
la clase. El servidor resuelve de nuevo cada ocurrencia dentro de una
transacción antes de crearla con el ID histórico determinista; omite
cancelaciones y conflictos, no modifica sesiones manuales ni escribe
asistencias. Las sesiones automáticas avanzan según la hora del servidor en
`America/Lima`, y el endpoint de QR solo emite tokens dentro de la ventana
vigente.

En la etapa 5E, `GET /api/academic/reports` aplica filtros de fechas,
curso y periodo en servidor. Docentes solo consultan cursos de su titularidad;
administración puede obtener estadísticas agregadas por docente, curso,
estudiante y periodo. Los reportes muestran la lista completa de matrículas
vigentes en la fecha de cada sesión, estado, hora de registro y origen.
`POST /api/academic/reports` procesa ausencias bajo demanda después del cierre
de la ventana, sin reemplazar asistencias existentes. Las correcciones requieren
personal autorizado, motivo y una auditoría inmutable. La exportación XLSX/PDF
usa los mismos filtros y permisos. No hay un invocador programado: no se afirma
que las ausencias se generen desatendidamente.

## Reglas académicas

- La ventana se calcula desde el inicio de la sesión en `America/Lima`. Con los valores predeterminados, los primeros 10 minutos son presente, los 10 siguientes tardanza y el registro cierra al minuto 20. El token QR tiene una vigencia fija de 30 segundos y solo se acepta la franja actual.
- Los docentes operan las sesiones de sus cursos. Cada estudiante registra y consulta su asistencia y debe tener matrícula activa. El alta pública solo asigna el rol estudiante. La matrícula es una operación separada.
- El tiempo del servidor determina la validez de la sesión y del QR. Una sesión cancelada, suspendida o con error no genera ausencias automáticas.
- El cierre y las operaciones programadas deben tolerar reintentos. Las correcciones deben registrar responsable, fecha y motivo.
- Los futuros ensayos de demostración deben distinguir sus registros de los reales. Las funciones puras permiten probar presente, tardanza y cierre sin esperar el tiempo real.

## Integración prevista

Authentication verifica la identidad. Firestore guarda los datos. Storage
custodiará archivos privados. Las operaciones sensibles se validan en Route
Handlers de Next.js con identidad, rol y ámbito explícitos; Cloud Functions y
Cloud Scheduler no se despliegan en la configuración inicial Spark. La etapa
5D es preparación bajo demanda, no un proceso desatendido. Para ejecución
realmente programada hace falta un invocador externo autenticado y un servidor
Next.js disponible; ninguno está configurado aquí. Preparar una sesión tampoco
despliega una pantalla de kiosco: la visualización del QR sigue siendo una
función de interfaz separada.
El [modelo de datos](DATABASE.md) y la [configuración Firebase](FIREBASE.md)
documentan esa transición.
