# Arquitectura — ASISTE QR

## 1. Principios

1. **El backend es la única autoridad.** Reglas de puntualidad, elegibilidad,
   duplicados, tokens y auditoría se calculan en el servidor.
2. **Las rutas de Next.js son delgadas.** `page.tsx` renderiza; `route.ts` y los
   Server Actions traducen HTTP/formularios a llamadas de servicio.
3. **Los componentes de cliente no importan backend.** Solo consumen Server
   Actions o endpoints HTTP.
4. **Payload es la capa de datos.** Sus colecciones, hooks y Local API cumplen el
   rol de repositorio; no se duplica el acceso a datos en otra capa.
5. **La plataforma no se toca.** `buildFigmaConfig()`, `src/app/(payload)/` y los
   scripts `.figma/make/*` se mantienen intactos.

---

## 2. Arquitectura anterior

```text
src/
├── access/          # reglas de acceso
├── collections/     # Academic.ts (542 líneas) y Operations.ts (170 líneas)
├── globals/
├── jobs/            # 1 archivo de 560 líneas
├── lib/             # app-auth, dashboard-data, attendance-rules, payload
└── app/(frontend)/
    ├── actions/     # server actions
    ├── api/         # route handlers
    ├── login/       # page + login-form
    └── panel/       # page + 6 componentes + panel-app (≈1000 líneas)
```

Problemas:

- Mezcla de dominio, infraestructura y UI en `src/lib` y `src/app`.
- Colecciones gigantes con varios dominios en un archivo.
- Componentes de UI dentro de la carpeta de rutas.
- Sin contratos compartidos explícitos entre capas.

---

## 3. Arquitectura nueva

```text
src/
├── app/
│   ├── (frontend)/
│   │   ├── actions/            # Adaptadores: formularios → servicios
│   │   ├── api/
│   │   │   ├── app-auth/login/ # POST login JSON
│   │   │   ├── asistencia/     # POST registro QR
│   │   │   └── automation/run/ # POST recuperación (admin)
│   │   ├── login/page.tsx      # Render + import del feature
│   │   ├── panel/page.tsx      # Render + import del feature
│   │   └── page.tsx            # Redirección por sesión
│   └── (payload)/              # Gestionado por Payload (no editar)
├── backend/
│   ├── access/app-access.ts    # adminOnly, staffOnly, signedIn…
│   ├── auth/app-auth.ts        # cookie JWT de la app
│   ├── collections/
│   │   ├── admins.ts, users.ts, media.ts, folders.ts, tags.ts
│   │   ├── academic/           # estudiantes, docentes, cursos, matrículas…
│   │   ├── operations/         # eventos, notificaciones, auditoría…
│   │   └── shared/fields.ts    # campos reutilizables
│   ├── config/
│   │   ├── collections.ts      # registro único de colecciones
│   │   ├── globals.ts          # registro de globals
│   │   └── jobs.ts             # tareas y autoRun
│   ├── globals/attendance-settings.ts
│   ├── jobs/process-attendance.ts
│   ├── services/
│   │   ├── attendance-service.ts   # motor de registro QR
│   │   └── dashboard-service.ts    # consultas por rol
│   └── validations/attendance.ts
├── frontend/
│   └── features/
│       ├── admin/              # datos DEMO, calendario, configuración
│       ├── attendance/         # corrección de asistencia
│       ├── auth/               # login form
│       ├── automation/         # recuperación manual
│       ├── dashboard/          # panel principal por rol
│       └── qr/                 # proyector/renovador de QR
├── shared/
│   ├── attendance/rules.ts     # reglas puras (sin dependencias)
│   ├── constants/attendance.ts
│   ├── types/{api,roles}.ts
│   └── utils/relations.ts
├── lib/                        # helpers de plataforma
└── payload.config.ts           # entrada delgada
```

### Regla de dependencias

```text
app/(frontend) ──► frontend/features        (UI)
      │
      ├────────► app/(frontend)/actions     (server actions)
      │                 │
      └────────► app/(frontend)/api         (route handlers)
                        │
                        ▼
                 backend/services           (server-only)
                        │
                        ▼
                 backend/collections + globals + jobs
                        │
                        ▼
                 Payload Local API (repositorio)

shared/* ◄── backend y frontend (solo código puro)
```

- `shared/` nunca importa de `backend/` ni de `frontend/`.
- `frontend/` nunca importa `backend/services` salvo tipos (`import type`).
- `services` importan `payload` y `collections`; son `server-only`.
- `app/(payload)/` no se modifica.

> **Sobre `repositories/`:** Payload ya es la capa de repositorio (colecciones,
> hooks, índices y Local API). Añadir una segunda capa de repositorios genéricos
> duplicaría consultas y aumentaría el riesgo de divergencia. Los servicios
> concentran las consultas y son el único punto que habla con Payload.

---

## 4. Flujo de autenticación

```text
/login (form)
  → loginAction (server action)
    → appAuth.login(email, password)
      → payload.login({ collection: 'users' })
      → cookie httpOnly `app-session` (JWT, 8 h)
  → redirect('/panel')

Cada request a /panel:
  panel/page.tsx → appAuth.currentUser()
    → payload.auth({ headers: Authorization: JWT … })
    → fallback verificado con jose (compatibilidad Payload 4 beta)
    → si no hay usuario: redirect('/login')
```

- `admins` es exclusivo del panel CMS (Figma SSO).
- `users` es la cuenta de la aplicación (`administrador`/`docente`/`estudiante`).
- Contraseña: mínimo 8 caracteres; bloqueo tras 8 intentos durante 15 minutos.

---

## 5. Flujo de registro de asistencia

```text
Estudiante escanea QR
  → POST /api/asistencia { token }
    → appAuth.currentUser()  (debe ser estudiante)
    → attendance-service.registerAttendance()
        1. valida formato del token
        2. busca token activo y no expirado
        3. carga sesión + configuración
        4. classifyAttendance(startsAt, now, 10, 10)  → America/Lima
        5. rechaza sesión no activa / no iniciada / cerrada
        6. verifica matrícula activa en el curso
        7. rechaza duplicado (y audita)
        8. crea `asistencias` con hora del servidor
    → 200 { ok, status: 'presente' | 'tardanza', validationId }
```

Códigos de respuesta: `400` token inválido, `401` no autorizado, `403` sin
matrícula, `409` sesión cerrada/duplicado, `410` token expirado.

---

## 6. Flujo de automatización

`backend/jobs/process-attendance.ts` expone:

- `runAttendanceAutomation({ payload, req, now })`
- `closeAttendanceSession(payload, req, sessionId, now)`
- `processAttendanceTask` (tarea Payload con reintentos y exclusión mutua)

Cada 15 s en producción (cron de Payload) o manualmente desde
`POST /api/automation/run`:

1. Detecta horarios del día y excepciones del calendario.
2. Prepara sesiones `programada`, `cancelada` o `suspendida`.
3. Activa sesiones al iniciar y genera el primer QR.
4. Renueva el QR cuando expira e invalida el anterior.
5. Cierra sesiones al vencer el registro y calcula ausencias.
6. Registra notificaciones y auditoría.

En desarrollo `autoRun` está vacío a propósito; se usa el botón
**Ejecutar recuperación ahora** o el panel QR.

---

## 7. Decisiones y límites

| Decisión                                | Motivo                                                    |
| --------------------------------------- | --------------------------------------------------------- |
| No añadir `db`, `secret` ni migraciones | Figma Cloud es dueño de la base, el secreto y el runtime. |
| No tocar `src/app/(payload)/`           | Generado/gestionado por Payload.                          |
| No usar datos estáticos como respaldo   | Se perdería la integridad y la autoría real.              |
| No bajar `engines.node`                 | El rango declarado es un requisito real del toolchain.    |
| `lib/payload.ts` se mantiene            | Contrato de la plantilla (`findBySlug`, `findByField`).   |
| Componentes por capacidad, no por rol   | Un dashboard role-aware evita duplicar vistas.            |
