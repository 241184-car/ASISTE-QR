# Arquitectura de ASISTE QR

## Aplicación actual

| Ruta o directorio                      | Responsabilidad                                                                                                               |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `src/app/(frontend)/`                  | Rutas, layout, metadatos y estilos de Next.js                                                                                 |
| `src/modules/`                         | Autenticación, administración, docentes, estudiantes, cursos, matrículas, sesiones, asistencia, QR, reportes y notificaciones |
| `src/shared/`                          | Roles y reglas puras de tiempo, QR y asistencia                                                                               |
| `src/lib/firebase/client.ts`           | Inicialización bajo demanda del SDK web de Firebase                                                                           |
| `functions/`                           | Directorio previsto para el código de Cloud Functions                                                                         |
| `.figma/`, `src/lib/site-*`, `public/` | Integración de diseño, metadatos configurables y recursos                                                                     |
| `tests/`                               | Pruebas de las reglas de asistencia                                                                                           |

Las rutas componen las pantallas. La Fase 1 conecta Authentication con Firestore para el registro público como estudiante, la verificación de correo, la sesión persistente y las guardas por rol. La Fase 2 aporta los modelos, reglas y comandos de Firestore.

En la Fase 3, `/panel` presenta un panel funcional según el rol. Los administradores usan `/api/admin/panel`, que verifica el token de Auth, el correo, el rol y el estado activo de la cuenta antes de acceder a Firestore: consulta cuentas, guarda perfiles académicos, crea cursos, matricula estudiantes, envía avisos y cambia ajustes de asistencia. Los docentes usan `/api/teacher/panel`, con la misma verificación de identidad y un ámbito limitado a los cursos donde `teacherUid` coincide con su cuenta; desde ahí consultan cursos, estudiantes, horarios e historial de sesiones, y abren o cierran sesiones de clase reutilizando los comandos del servidor. Los estudiantes usan `/api/student/panel`, que deriva todo el ámbito de su propio UID: perfil, matrículas, docentes, horarios, asistencia, notificaciones y sesiones activas del día. No existe ningún parámetro para consultar a otro estudiante y el panel no permite escribir asistencias. La generación del token QR permanece reservada a la Fase 4. El cambio de custom claims sigue a cargo del entorno administrativo.

## Reglas académicas

- La ventana se calcula desde el inicio de la sesión en `America/Lima`. Con los valores predeterminados, los primeros 10 minutos son presente, los 10 siguientes tardanza y el registro cierra al minuto 20. El QR tiene una vigencia inicial de 30 segundos.
- Los docentes operan las sesiones de sus cursos. Cada estudiante registra y consulta su asistencia y debe tener matrícula activa. El alta pública solo asigna el rol estudiante. La matrícula es una operación separada.
- El tiempo del servidor determina la validez de la sesión y del QR. Una sesión cancelada, suspendida o con error no genera ausencias automáticas.
- El cierre y las operaciones programadas deben tolerar reintentos. Las correcciones deben registrar responsable, fecha y motivo.
- Los futuros ensayos de demostración deben distinguir sus registros de los reales. Las funciones puras permiten probar presente, tardanza y cierre sin esperar el tiempo real.

## Integración prevista

Authentication verificará la identidad. Firestore guardará los datos. Storage custodiará archivos privados. Las operaciones sensibles se validarán en Cloud Functions con identidad, rol, curso o recurso asignado y App Check cuando corresponda. El [modelo de datos](DATABASE.md) y la [configuración Firebase](FIREBASE.md) documentan esa transición.
