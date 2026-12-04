# Contribuir — ASISTE QR

Proyecto desarrollado por tres integrantes. Este documento define propiedad del
código, flujo de trabajo y verificaciones para evitar incompatibilidades.

---

## 1. Responsabilidades

### Desarrollador principal

- Backend, base de datos y modelo de datos (Payload).
- API, autenticación, autorización y seguridad.
- PostgreSQL en Supabase y almacenamiento S3 opcional.
- Servicios (`src/backend/services/`), colecciones, access, jobs y validaciones.
- Revisión final de contratos (`src/shared/`).

### Jon — módulo QR

- Generación de tokens y temporizador de 30 s.
- Escáner (`BarcodeDetector`) y respaldo manual.
- Renovación/invalidación de tokens y prevención de duplicados.
- Automatizaciones QR (`process-attendance.ts`).
- Pruebas del módulo QR.

### Jhojan — frontend

- Dashboards por rol.
- Formularios CRUD y tablas.
- Reportes, exportación CSV/PDF (impresión) y Excel/CSV.
- Componentes en `src/frontend/features/`.
- Estados de carga, vacío y error.

> Los límites son de **propiedad principal**, no exclusividad. Un cambio que
> cruce capas debe coordinarse con el responsable del contrato afectado.

---

## 2. Puesta en marcha

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

- Node `^24.22.3 || >=26.13.1`, pnpm `^9–^12`.
- Copia `.env.example` a `.env.local` y configura los valores en privado.
- Nunca subas `.env.local`.
- El backend requiere PostgreSQL. Consulta [MIGRACION.md](MIGRACION.md).

---

## 3. Flujo de Git

```text
main        ← estable, protegida
develop     ← integración (opcional si el equipo es pequeño)
feature/*   ← una rama por funcionalidad
fix/*       ← correcciones
docs/*      ← documentación
```

Convención de ramas:

```text
feature/jon-qr-rotation
feature/jhojan-reports-export
fix/backend-attendance-duplicate
docs/architecture-update
```

Commits (Conventional Commits):

```text
feat(qr): renovar token cada 30 segundos
fix(attendance): rechazar matrícula inactiva
docs(api): documentar /api/asistencia
refactor(backend): extraer servicio de asistencia
test(qr): cubrir token expirado
```

Reglas:

- No hacer `git push` a `main` directamente.
- No reescribir historia compartida.
- Un PR = un tema.
- No subir secretos, capturas con credenciales ni `.env.local`.
- Verifica migraciones y respaldos antes de publicar.

---

## 4. Contratos y compatibilidad

Antes de cambiar una interfaz compartida:

1. Actualizar `src/shared/types/` y `src/shared/constants/`.
2. Avisar a los otros dos integrantes.
3. Actualizar `API.md` si cambia un endpoint o un Server Action.
4. Actualizar `DATABASE.md` si cambia el modelo.
5. Ejecutar `pnpm verify`.

### Reglas de importación

| Capa                     | Puede importar                                 |
| ------------------------ | ---------------------------------------------- |
| `frontend/features`      | `shared/*`, `app/(frontend)/actions/*`         |
| `app/(frontend)/api`     | `backend/*`, `shared/*`                        |
| `app/(frontend)/actions` | `backend/*`, `shared/*`                        |
| `backend/services`       | `backend/collections`, `backend/*`, `shared/*` |
| `backend/collections`    | `backend/access`, `shared/*`                   |
| `shared/*`               | **solo** `shared/*` y librerías puras          |

Prohibido:

- Importar `backend/services` desde un componente `'use client'`.
- Importar `payload` en código de cliente.
- Duplicar reglas académicas en el navegador.
- Editar `src/app/(payload)/`, `src/payload-types.ts` o `importMap.js`.

---

## 5. Verificación obligatoria

Antes de abrir un PR:

```powershell
pnpm typecheck
pnpm test
pnpm verify
```

Y si el cambio toca UI:

- Abrir `/login` y `/panel`.
- Probar en Chrome/Edge y en una ventana de incógnito.
- Verificar estados vacíos, errores y responsive.

Si el cambio toca backend:

- Probar el flujo con una cuenta real de cada rol.
- Confirmar que un estudiante no ve datos de otro.
- Confirmar que un docente solo opera sus sesiones.
- Confirmar que un duplicado se rechaza y se audita.

Si el cambio toca el esquema:

- Revisar `DATABASE.md`.
- No eliminar/renombrar campos ni añadir `required`/`unique` sin confirmación.
- No ejecutar migraciones destructivas.
- No borrar datos de demostración sin autorización.

---

## 6. Checklist por área

### Backend

- [ ] `access` explícito en colecciones privadas.
- [ ] `overrideAccess: false` + `user` en operaciones de usuario.
- [ ] Validación de entrada en servidor.
- [ ] Respuestas estructuradas (`ok`, `message`).
- [ ] Auditoría en acciones críticas.
- [ ] Sin secretos en código.

### QR (Jon)

- [ ] Token de 32 bytes (`base64url`).
- [ ] Expiración de 30 s por defecto.
- [ ] Token anterior invalidado al rotar.
- [ ] Token vencido rechazado.
- [ ] Duplicado rechazado (unique + verificación).
- [ ] Pruebas en `tests/attendance-rules.test.mjs`.

### Frontend (Jhojan)

- [ ] Sin `use client` innecesario.
- [ ] Sin importaciones de backend en cliente.
- [ ] Estados de carga, vacío y error.
- [ ] Textos en español y fechas `America/Lima`.
- [ ] Responsive y accesible.
- [ ] Datos DEMO etiquetados.

---

## 7. Datos de demostración

- Se cargan desde **Configuración → Cargar datos DEMO** (solo administrador).
- Son idempotentes: no modifican registros existentes.
- Si una cuenta existe con otro rol, el proceso se detiene con error.
- La contraseña DEMO es pública a propósito; no usar en producción.
- Nunca borrar datos reales para “limpiar” la demo.

---

## 8. Formato y estilo

- Formateador: `oxfmt` (`pnpm format`, `pnpm format:check`).
- Archivos gestionados por la plataforma no se formatean manualmente.
- TypeScript estricto; evitar `any` salvo en bordes de Payload.
- Nombres de archivo en `kebab-case`; componentes en `PascalCase`.
- Comentarios solo para decisiones no obvias.

---

## 9. Revisión de código

Un PR se aprueba cuando:

1. `pnpm verify` pasa.
2. No rompe contratos existentes.
3. No introduce secretos ni datos ficticios presentados como reales.
4. Respeta los límites de capas.
5. Actualiza la documentación correspondiente.
6. Tiene una descripción clara del cambio y cómo probarlo.

---

## 10. Publicar en GitHub (primera vez)

```powershell
git init
git add .
git status               # verificar que .env.local y node_modules no aparecen
git commit -m "chore: base reorganizada de ASISTE QR"
git branch -M main
git remote add origin https://github.com/<organizacion>/<repositorio>.git
git push -u origin main
```

Después:

1. Proteger `main`.
2. Crear `develop` si se usará integración continua.
3. Configurar revisores (mínimo uno).
4. No otorgar acceso de escritura directa a `main`.
