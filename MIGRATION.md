# Migración de ASISTE QR: Figma Cloud → Supabase + Vercel

> **Estado:** Fase 0 completada. Fase 1 **no iniciada**.
> **Regla:** no se cambia el adaptador de base de datos, no se elimina Figma Cloud
> y no se migran datos hasta superar el _gate_ de la sección 6.

---

## 1. Resumen de la Fase 0

| Entregable                   | Resultado                                                          |
| ---------------------------- | ------------------------------------------------------------------ |
| Respaldo completo del código | `asisteqr-pre-supabase-20261204-141537.zip`                        |
| Verificación de restauración | 118 archivos, 0 faltantes, 0 diferencias SHA-256                   |
| Restauración funcional       | `pnpm install`, `pnpm typecheck` y `pnpm test` (12/12) OK          |
| Línea base Git               | commit `6241e77`, tag `pre-supabase`, árbol limpio                 |
| Línea base técnica           | typecheck OK, tests 12/12, formato OK, build falla por `FIGMA_EID` |
| Acceso a datos de Figma      | **no verificable desde este checkout** (ver sección 4)             |
| Estrategia de migración      | documentada con dos escenarios y validaciones                      |

---

## 2. Respaldo

### 2.1 Archivo

| Dato          | Valor                                                                                                                                                       |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ruta temporal | `C:\Users\USUARIO\AppData\Local\Temp\opencode\asisteqr-backups\asisteqr-pre-supabase-20261204-141537.zip`                                                   |
| Copia durable | `C:\Users\USUARIO\OneDrive\Documentos\1.UNAMBA\SEMESTRE 26-2\03_AIS63_Gerencia_de_Proyectos_TI\BACKUPS-ASISTE-QR\asisteqr-pre-supabase-20261204-141537.zip` |
| Instrucciones | `BACKUPS-ASISTE-QR\LEEME-RESTAURACION.txt`                                                                                                                  |
| Tamaño        | 224 237 bytes                                                                                                                                               |
| SHA-256       | `9295F9B5BC26FBE673E7446D0A0F0848DDBC209A517DFA6EB756A20D8F684119`                                                                                          |
| Archivos      | 118                                                                                                                                                         |
| Contenido     | `src`, `.figma`, `scripts`, `tests`, `public`, configuración, lockfile y documentación                                                                      |
| Excluido      | `node_modules`, `.next`, `.git`, `tsconfig.tsbuildinfo` (reproducibles)                                                                                     |

El respaldo **no** incluye `node_modules` ni `.next`: se reconstruyen con
`pnpm install --frozen-lockfile`. El lockfile sí está incluido.

### 2.2 Verificación de integridad

Se extrajo el ZIP en una carpeta temporal y se comparó cada archivo contra el
original:

```text
CHECKED=118
MISSING_ORIG=0
HASH_DIFF=0
```

### 2.3 Verificación funcional de la restauración

En la copia restaurada:

```text
pnpm install --frozen-lockfile   → OK (583 paquetes)
pnpm typecheck                   → OK
pnpm test                        → 12/12 aprobadas
```

Esto demuestra que el respaldo no solo se abre: **se puede ejecutar**.

### 2.4 Cómo restaurar

```powershell
Expand-Archive -LiteralPath "C:\Users\USUARIO\AppData\Local\Temp\opencode\asisteqr-backups\asisteqr-pre-supabase-20261204-141537.zip" -DestinationPath "C:\ruta\restaurada" -Force
cd "C:\ruta\restaurada"
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
```

### 2.5 Respaldo Git

```text
commit 3813cf7  docs: record durable backup location
commit ed942c5  docs: phase 0 backup and migration strategy
commit 6241e77  chore: baseline before Figma Cloud migration
tag    pre-supabase
```

El tag permite volver exactamente al estado anterior a la migración:

```powershell
git checkout pre-supabase
```

Además se guardó un _bundle_ con todo el historial:

| Dato      | Valor                                                                       |
| --------- | --------------------------------------------------------------------------- |
| Archivo   | `BACKUPS-ASISTE-QR\asisteqr-phase0-20261204-143918.bundle`                  |
| SHA-256   | `C78FC8518AF2A4EC04E127533E13A911FB41A09DDCC54D44E8EE4D697016E747`          |
| Restaurar | `git clone ".\asisteqr-phase0-20261204-143918.bundle" "C:\ruta\restaurada"` |

Verificado: el clon restaura HEAD `3813cf7`, el tag `pre-supabase` y pasa
`pnpm install --frozen-lockfile`, `pnpm typecheck` y 12/12 tests.

> El repositorio es local. No se ha publicado en GitHub ni se ha hecho push.

---

## 3. Línea base técnica

Ejecutada sobre el proyecto original el 2026-12-04:

| Comando             | Resultado                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| `node -v`           | `v24.16.0` (por debajo de `^24.22.3 \|\| >=26.13.1`)                                                   |
| `pnpm -v`           | `12.11.2`                                                                                              |
| `pnpm typecheck`    | OK                                                                                                     |
| `pnpm test`         | 12/12                                                                                                  |
| `pnpm format:check` | OK (86 archivos)                                                                                       |
| `pnpm build`        | **FALLA**: `FigmaEnvironmentError: Environment ID could not be resolved` en `src/payload.config.ts:19` |

El fallo de build es de infraestructura (falta `FIGMA_EID`), no de TypeScript ni
de las pruebas.

---

## 4. Acceso a los datos actuales de Figma Cloud

### 4.1 Evidencia recogida

| Comprobación                                 | Resultado                                                                                                              |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `FIGMA_EID`                                  | no definido                                                                                                            |
| `FIGMA_PROJECT_ID`, `FIGMA_ENVIRONMENT_NAME` | no definidos                                                                                                           |
| `FIGMA_CONTENT_API_*`                        | no definidos                                                                                                           |
| `PAYLOAD_SECRET`, `DATABASE_URL`             | no definidos                                                                                                           |
| `.env` / `.env.local`                        | no existen (solo `.env.example`)                                                                                       |
| `.figma/make/payload.json`                   | `{}`                                                                                                                   |
| `payloadcms-figma` CLI                       | comandos `login`, `init`, `bootstrap`, `env`, `deploy`, `upgrade`, `upload-schema`, `debug`; **ninguno exporta datos** |
| `pnpm build`                                 | falla al resolver el entorno de Figma                                                                                  |
| Servidor de desarrollo                       | no está corriendo; al arrancarlo, `/login` compila pero el backend lanza `FigmaEnvironmentError`                       |

### 4.2 Conclusión

**Desde este checkout no hay acceso verificable a la base de datos de Figma
Cloud.** No se puede afirmar que esté vacía ni que tenga datos: simplemente no
hay credenciales ni backend conectado en este entorno de shell.

Tampoco existe un comando oficial de exportación en el CLI de Figma. La
exportación solo es posible si el backend está conectado y se consulta con
Payload (Local API o REST) o si la plataforma ofrece una vista de datos.

### 4.3 Lo que falta para verificar

Una de estas tres opciones, **sin pegar secretos en el chat**:

1. **Abrir el preview de Figma Make** y entrar a `/admin`. Si carga, revisar los
   conteos de `users`, `estudiantes`, `docentes`, `cursos`, `matriculas`,
   `horarios`, `sesiones`, `asistencias` y `media`.
2. **Conectar el backend en la plataforma** para que se genere
   `.figma/make/payload.json` con el entorno real y volver a ejecutar la
   verificación desde el shell.
3. **Confirmar explícitamente** que el proyecto nunca tuvo datos reales (solo
   DEMO) y aceptar iniciar PostgreSQL vacío con seed.

> No se ejecutará `payloadcms-figma init`, `login` ni `deploy` en Fase 0: son
> operaciones de escritura sobre la plataforma y no forman parte de esta fase.

---

## 5. Estrategia de migración

### 5.1 Escenario A — existen datos y se pueden exportar

1. **Exportar** cada colección y global con Payload Local API o REST, en NDJSON,
   paginando de 100 en 100, con `overrideAccess: true`.
2. **Exportar archivos** de `media` (URL + bytes) y calcular SHA-256.
3. **Manifiesto** con conteos por colección y hashes.
4. **Verificar IDs**: si son UUID, usar `idType: 'uuid'` y
   `allowIDOnCreate: true`; si no, generar UUIDv5 deterministas y conservar un
   mapa `legacy_id → uuid` para remapear relaciones.
5. **Importar en orden de dependencias**:
   `admins/users → estudiantes/docentes → cursos → matriculas → horarios →
   calendario → sesiones → codigos-qr → asistencias → eventos →
   inscripciones → notificaciones → automatizaciones → auditoria →
   folders/tags/media`.
6. **Validar** conteos, relaciones huérfanas y restricciones únicas con SQL.
7. **Ensayo en staging** (segundo proyecto Supabase Free) y comparación contra
   el manifiesto.
8. **Cutover** solo cuando el staging coincida y Vercel esté verificado.

### 5.2 Escenario B — no existen datos reales

1. Crear el esquema con migraciones de Payload.
2. Crear el primer `admins` desde variables de entorno (sin credenciales en el
   repositorio).
3. Ejecutar el seed DEMO solo con `ALLOW_DEMO_SEED=true` y fuera de producción.
4. Mantener Figma Cloud intacto hasta validar Vercel.

### 5.3 Reglas de preservación

- No se eliminan colecciones ni se cambian slugs.
- No se renombran campos.
- No se cambian tipos ni cardinalidades sin análisis previo.
- Los IDs se conservan o se remapean con un mapa explícito y verificable.
- Los archivos se migran con su relación `media`.
- Cualquier cambio destructivo requiere confirmación aparte.

### 5.4 Validaciones obligatorias antes del cutover

```text
conteo_origen(colección) == conteo_destino(colección)
asistencias.session   → existe en sesiones
asistencias.student   → existe en users
matriculas.course     → existe en cursos
sesiones.course       → existe en cursos
codigos-qr.session    → existe en sesiones
inscripciones.event  → existe en eventos
media.url             → archivo descargable
```

Si una validación falla, **no se avanza**.

---

## 6. Gate para iniciar la Fase 1

La Fase 1 no comienza hasta que se cumpla **todo** esto:

- [x] Respaldo creado y restaurado con hashes idénticos.
- [x] Restauración funcional (`install`, `typecheck`, `test`).
- [x] Tag Git `pre-supabase`.
- [ ] Acceso a datos de Figma verificado (o confirmación explícita de que no hay datos).
- [ ] Proyecto Supabase Free de **staging** creado.
- [ ] `@payloadcms/db-postgres@4.0.0-beta.11` probado contra ese staging.
- [ ] Estrategia de IDs decidida con una muestra real (UUID vs mapa).
- [ ] Almacenamiento elegido (Supabase Storage vs Vercel Blob).
- [ ] Plan de rollback aceptado.

---

## 7. Compatibilidad verificada

| Paquete                           | Versión         | Estado                                 |
| --------------------------------- | --------------- | -------------------------------------- |
| `payload`                         | `4.0.0-beta.11` | actual                                 |
| `@payloadcms/db-postgres`         | `4.0.0-beta.11` | peer exacto `payload@4.0.0-beta.11` ✅ |
| `@payloadcms/storage-s3`          | `4.0.0-beta.11` | compatible (Supabase Storage S3) ✅    |
| `@payloadcms/storage-vercel-blob` | `4.0.0-beta.11` | compatible ✅                          |
| `@payloadcms/email-resend`        | `4.0.0-beta.11` | compatible ✅                          |

No se subirá a `latest` (3.94.2) ni a `beta.12` durante la migración: se
mantiene el pin exacto para no alterar el esquema ni los tipos.

---

## 8. Almacenamiento: comparación para decidir en Fase 1

| Criterio                  | Supabase Storage                                   | Vercel Blob                       |
| ------------------------- | -------------------------------------------------- | --------------------------------- |
| Coste                     | Free (1 GB)                                        | Free (1 GB aprox.)                |
| Integración Payload       | `@payloadcms/storage-s3` (endpoint S3 de Supabase) | `@payloadcms/storage-vercel-blob` |
| Configuración             | Media (bucket, claves S3, región)                  | Baja (token de Vercel)            |
| Proveedor único con la BD | Sí                                                 | No                                |
| Portabilidad futura       | Alta                                               | Media                             |
| Mantenimiento             | Un panel                                           | Dos paneles                       |

**Recomendación preliminar:** Supabase Storage si el endpoint S3 funciona con la
versión beta del adaptador; Vercel Blob como respaldo si la integración S3
presenta fricción. La decisión se toma en Fase 1 con una prueba real de subida,
lectura y borrado.

---

## 9. Scheduler y QR

- El QR de 30 s se calculará con HMAC por franja (`floor(now/30)`), sin cron de
  30 s.
- Las sesiones se crearán/cerrarán con `cron-job.org` cada minuto contra un
  endpoint protegido por `CRON_SECRET`.
- `ensureSessionState` corregirá el estado de forma perezosa si el cron se
  retrasa.
- No se depende del navegador del docente.

---

## 10. Rollback

1. Código: `git checkout pre-supabase` o restaurar el ZIP.
2. Base: conservar Figma Cloud intacto hasta validar Vercel.
3. Supabase: si el staging falla, eliminar el proyecto de prueba (no el de
   producción, que aún no existe).
4. Datos: no se borra nada en Figma durante la migración.
5. Si el cutover falla, volver a Figma Cloud y repetir el ensayo.

---

## 11. Próximo paso

Entregar la verificación de acceso a datos (sección 4.3). Con esa respuesta se
decide:

- **A:** exportar y migrar conservando IDs.
- **B:** crear PostgreSQL vacío y sembrar DEMO.

Sin esa verificación, la Fase 1 permanece bloqueada por diseño.
