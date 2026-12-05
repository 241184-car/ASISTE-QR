# Modelo de datos de ASISTE QR

El esquema siguiente se propone para Cloud Firestore. El repositorio aún no escribe estos documentos. Los [esquemas históricos](../src/migrations/) permiten interpretar datos anteriores durante una recuperación autorizada.

| Colección o ruta prevista | Entidades y relaciones |
| --- | --- |
| `users/{uid}` | Cuenta de aplicación asociada al UID de Firebase Auth, estado y rol |
| `students/{id}`, `teachers/{id}` | Perfil académico asociado a `userUid`; código institucional, nombre y estado |
| `courses/{id}` | Código, nombre, periodo, ciclo, sección, estado y docente responsable |
| `enrollments/{courseId}_{studentId}` | Estudiante, curso, vigencia y estado de matrícula |
| `schedules/{id}`, `calendarExceptions/{id}` | Horarios, aula, recurrencia y excepciones del calendario académico |
| `sessions/{id}` | Curso, horario de origen, responsable, inicio, cierre, estado y resultado de automatización |
| `sessions/{id}/qrTokens/{tokenId}` | Hash del token, expiración y revocación. Acceso restringido al backend |
| `sessions/{id}/attendance/{studentId}` | Estudiante, curso, estado, hora, origen y referencia de validación |
| `users/{uid}/notifications/{id}` | Notificación privada, tipo y estado de lectura |
| `auditLogs/{id}`, `automationRuns/{id}` | Cambios auditados e historial de ejecuciones |
| `settings/attendance` | Duraciones, anticipación y habilitación de automatización |
| `media/{id}` | Referencia a un objeto en Storage con propietario y metadatos |

Eventos e inscripciones a eventos forman parte del dominio histórico. Su activación y prioridad se confirmarán durante la reconstrucción.

## Integridad y acceso

- Conservar los UUID académicos cuando se importen datos. Mantener la correspondencia entre la identidad anterior y el UID de Auth.
- Validar el rol y el ámbito del curso en cada operación privilegiada. Mantener separadas las cuentas administrativas del sistema anterior y el rol administrador de aplicación.
- Generar una sola sesión por horario y ocurrencia. Registrar como máximo una asistencia por sesión y estudiante. El registro y el cierre deben coordinarse mediante transacciones o escrituras idempotentes.
- Las asistencias se clasifican como presente, tardanza, ausente o justificado. Las correcciones quedan auditadas y los cierres repetidos preservan los registros existentes.
- Definir los índices conforme se implementen consultas reales. Mantener las marcas de tiempo como instantes y aplicar `America/Lima` en las vistas y reglas académicas.

Los archivos históricos y datos de ensayo quedan fuera de la ejecución de Next.js. La recuperación de registros de Figma Cloud o del origen anterior requiere acceso autorizado, inventario y validación de relaciones y archivos.

El ensayo anterior del 4 de diciembre de 2026 verificó el esquema PostgreSQL y el almacenamiento con datos sintéticos. No importó datos académicos reales y dejó pendiente el inventario de Figma Cloud. El ZIP existente se conserva porque el historial visible de Git no cubre todas sus rutas.
