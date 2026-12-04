# Frontend — ASISTE QR

El frontend es responsable de la experiencia: login, dashboard por rol, escáner
QR, proyección de códigos, tablas, formularios y reportes. No calcula reglas
académicas ni escribe datos directamente.

```text
src/frontend/features/
├── admin/          # datos DEMO, calendario, configuración de asistencia
├── attendance/     # corrección manual de asistencia
├── auth/           # formulario de login
├── automation/     # recuperación manual de automatizaciones
├── dashboard/      # panel principal (role-aware)
└── qr/             # proyección, renovación y cierre de sesión QR
```

Las rutas de Next.js quedan delgadas:

| Ruta     | Archivo                         | Responsabilidad                                           |
| -------- | ------------------------------- | --------------------------------------------------------- |
| `/login` | `app/(frontend)/login/page.tsx` | Redirige si hay sesión y renderiza `LoginForm`.           |
| `/panel` | `app/(frontend)/panel/page.tsx` | Exige sesión, carga datos por rol y renderiza `PanelApp`. |
| `/`      | `app/(frontend)/page.tsx`       | Redirección según sesión.                                 |

---

## 1. Límites cliente/servidor

- Los componentes usan `'use client'` solo cuando necesitan estado, efectos,
  cámara o eventos.
- Los datos llegan ya calculados desde `panel/page.tsx`
  (`getDashboardData`), no se consulta Payload desde el navegador.
- Las mutaciones usan **Server Actions** (`app/(frontend)/actions/`) o
  `fetch` a los Route Handlers.
- Nunca se importa `backend/services` desde un componente de cliente (solo
  `import type` cuando se necesita el tipo de los datos).
- Todo lo sensible (token QR, matrícula, duplicados) se valida en el servidor.

---

## 2. Feature `auth`

`login-form.tsx`:

- `useActionState` con `loginAction` y `forgotPasswordAction`.
- Muestra error de credenciales, cuenta inactiva y bloqueo temporal.
- Botón para mostrar/ocultar contraseña.
- Diseño responsive de dos columnas (branding + formulario).

`loginAction` redirige a `/panel` al éxito; el formulario no maneja la cookie.

---

## 3. Feature `dashboard`

`panel-app.tsx` es el shell del panel:

- **Sidebar** con secciones por rol.
- **Navbar** con usuario, rol y cierre de sesión.
- **Inicio:** indicadores (usuarios, cursos, sesiones activas, porcentaje).
- **Mis cursos / Cursos:** según rol.
- **Horarios:** tabla de bloques.
- **Sesiones:** estado, ventana de registro y conteos.
- **Asistencias:** tabla con corrección para staff.
- **Reportes:** resumen, exportación CSV e impresión.
- **Eventos, notificaciones, automatizaciones, calendario.**
- **Configuración:** solo administrador (incluye datos DEMO).

Reglas de presentación:

- Docente ve solo sus cursos/sesiones/asistencias.
- Estudiante ve solo sus cursos matriculados y su historial.
- Los estados vacíos explican qué falta, sin inventar datos.
- Los mensajes de éxito/error son visibles y en español.

El dashboard es **role-aware** en lugar de tres aplicaciones separadas: evita
duplicar navegación y mantiene un único contrato de datos.

---

## 4. Feature `qr`

`qr-console.tsx` (docente/administrador):

- Selecciona curso y modo de demostración:
  - `Ahora` → PRESENTE
  - `Hace 11 min` → TARDANZA
  - `Hace 21 min` → CERRADO
- Crea una sesión real (`startDemoSession`) y muestra el QR (`qrcode.react`).
- Cuenta regresiva de renovación (30 s) y botón de rotación manual.
- Botón **Cerrar y calcular ausencias**.

El escáner del estudiante vive en `panel-app.tsx` (sección **Escanear QR**):

- `BarcodeDetector` en Chrome/Edge.
- Evita reenviar el mismo token en cada frame.
- Campo manual de token como respaldo.
- Envía `POST /api/asistencia` y muestra el resultado del servidor.

---

## 5. Feature `admin`

- `demo-seed.tsx`: botón **Cargar datos DEMO** (solo admin) con confirmación,
  estado de carga y credenciales resultantes.
- `calendar-form.tsx`: registra feriados/suspensiones.
- `settings-form.tsx`: ventanas de presente/tardanza, vida del QR, anticipación y
  automatización.

---

## 6. Feature `attendance` y `automation`

- `attendance-correction.tsx`: cambio de estado con `useTransition`; el servidor
  valida el rol y audita el cambio.
- `automation-recovery.tsx`: ejecuta la recuperación manual y muestra el resumen.

---

## 7. Diseño

- **Tailwind CSS 4** con utilidades directamente en JSX.
- Tokens y estilos globales en `src/app/(frontend)/styles.css`.
- Paleta institucional (`#102A43`, `#1769AA`, `#50A5E8`) y fondo `#F3F6F9`.
- Componentes: tarjetas, tablas, badges de estado, formularios, sidebar y navbar.
- Responsive: una columna en móvil; sidebar fijo en escritorio.
- Iconografía: `lucide-react`.
- QR: `qrcode.react`.
- Accesibilidad: etiquetas en formularios, foco visible, textos de estado.

---

## 8. Cómo añadir una pantalla

1. Crear el componente en `src/frontend/features/<capacidad>/`.
2. Si necesita datos, obtenerlos en el `page.tsx` de servidor y pasarlos como
   props ya normalizadas.
3. Si necesita mutar, crear un Server Action en `app/(frontend)/actions/` o un
   Route Handler en `app/(frontend)/api/`.
4. No importar `payload` ni `backend/services` en el cliente.
5. Añadir estados de carga, vacío y error.
6. Verificar `pnpm typecheck` y navegar la ruta en el navegador.

## 9. Convenciones

- Nombres de archivos en `kebab-case`.
- Componentes en `PascalCase`.
- Textos de interfaz en español.
- Fechas y horas de la universidad en `America/Lima`.
- No usar datos ficticios como si fueran reales; los DEMO se etiquetan.
