/**
 * Migra los datos de Firestore a PostgreSQL (Neon/Vercel) conservando los IDs
 * históricos y el orden de dependencias.
 *
 * Uso:
 *   pnpm db:migrate-firestore            # simulación (solo lectura de Firestore)
 *   pnpm db:migrate-firestore --apply    # escribe en PostgreSQL con upserts
 *   pnpm db:migrate-firestore --only=users,teachers
 *   pnpm db:migrate-firestore --apply --allow-invalid
 *
 * Es idempotente: cada documento se inserta o actualiza por su clave primaria,
 * por lo que puede repetirse tras corregir datos o reintentar una ejecución.
 */
import { config } from 'dotenv'
import { pathToFileURL } from 'node:url'
import { FieldPath } from 'firebase-admin/firestore'
import { COLLECTIONS, SETTINGS_COLLECTION } from '../src/shared/models/collections.ts'
import {
  convertAcademicCalendar,
  convertAttendance,
  convertAttendanceAudit,
  convertAttendanceSettings,
  convertAttendanceTick,
  convertCourse,
  convertEnrollment,
  convertEnrollmentCode,
  convertEnrollmentRateLimit,
  convertNotification,
  convertQrRateLimit,
  convertSchedule,
  convertScheduleAudit,
  convertScheduleException,
  convertScheduleVersion,
  convertSession,
  convertStudent,
  convertTeacher,
  convertUser,
  MigrationDataError,
} from './migration-mappers.mjs'

// Carga .env.local/.env sin sobrescribir variables ya inyectadas por Vercel.
config({ path: ['.env.local', '.env'], quiet: true })

const PAGE_SIZE = 500
const WRITE_BATCH_SIZE = 50
const MAX_REPORTED_ERRORS = 10

const TABLES = [
  {
    table: 'users',
    source: { type: 'collection', name: COLLECTIONS.users },
    model: 'user',
    key: 'uid',
    convert: convertUser,
  },
  {
    table: 'teachers',
    source: { type: 'collection', name: COLLECTIONS.teachers },
    model: 'teacher',
    key: 'uid',
    convert: convertTeacher,
  },
  {
    table: 'students',
    source: { type: 'collection', name: COLLECTIONS.students },
    model: 'student',
    key: 'uid',
    convert: convertStudent,
  },
  {
    table: 'courses',
    source: { type: 'collection', name: COLLECTIONS.courses },
    model: 'course',
    key: 'id',
    convert: convertCourse,
  },
  {
    table: 'enrollment_codes',
    source: { type: 'collection', name: COLLECTIONS.enrollmentCodes },
    model: 'enrollmentCode',
    key: 'code',
    convert: convertEnrollmentCode,
  },
  {
    table: 'enrollments',
    source: { type: 'collection', name: COLLECTIONS.enrollments },
    model: 'enrollment',
    key: 'id',
    convert: convertEnrollment,
    nestedKey: 'activePeriods',
  },
  {
    table: 'schedules',
    source: { type: 'collection', name: COLLECTIONS.schedules },
    model: 'schedule',
    key: 'id',
    convert: convertSchedule,
  },
  {
    table: 'schedule_versions',
    source: { type: 'collection', name: COLLECTIONS.scheduleVersions },
    model: 'scheduleVersion',
    key: 'id',
    convert: convertScheduleVersion,
  },
  {
    table: 'academic_calendar',
    source: { type: 'collection', name: COLLECTIONS.academicCalendar },
    model: 'academicCalendarEntry',
    key: 'id',
    convert: convertAcademicCalendar,
  },
  {
    table: 'schedule_exceptions',
    source: { type: 'collection', name: COLLECTIONS.scheduleExceptions },
    model: 'scheduleException',
    key: 'id',
    convert: convertScheduleException,
  },
  {
    table: 'schedule_audit',
    source: { type: 'collection', name: COLLECTIONS.scheduleAudit },
    model: 'scheduleAuditEntry',
    key: 'id',
    convert: convertScheduleAudit,
  },
  {
    table: 'sessions',
    source: { type: 'collection', name: COLLECTIONS.sessions },
    model: 'classSession',
    key: 'id',
    convert: convertSession,
  },
  {
    table: 'attendance',
    source: { type: 'collection', name: COLLECTIONS.attendance },
    model: 'attendance',
    key: 'id',
    convert: convertAttendance,
  },
  {
    table: 'attendance_audit',
    source: { type: 'collection', name: COLLECTIONS.attendanceAudit },
    model: 'attendanceAudit',
    key: 'id',
    convert: convertAttendanceAudit,
  },
  {
    table: 'notifications',
    source: { type: 'collection', name: COLLECTIONS.notifications },
    model: 'notification',
    key: 'id',
    convert: convertNotification,
  },
  {
    table: 'enrollment_rate_limits',
    source: { type: 'collection', name: COLLECTIONS.enrollmentRateLimits },
    model: 'enrollmentRateLimit',
    key: 'key',
    convert: convertEnrollmentRateLimit,
  },
  {
    table: 'qr_rate_limits',
    source: { type: 'collection', name: COLLECTIONS.qrRateLimits },
    model: 'qrRateLimit',
    key: 'uid',
    convert: convertQrRateLimit,
  },
  {
    table: 'attendance_settings',
    source: {
      type: 'doc',
      collection: SETTINGS_COLLECTION,
      docId: 'attendance',
    },
    model: 'attendanceSettings',
    key: 'id',
    convert: convertAttendanceSettings,
  },
  {
    table: 'attendance_tick',
    source: {
      type: 'doc',
      collection: SETTINGS_COLLECTION,
      docId: 'attendance-tick',
    },
    model: 'attendanceTick',
    key: 'id',
    convert: convertAttendanceTick,
  },
]

function parseArgs(argv) {
  const options = { apply: false, allowInvalid: false, only: null, help: false }
  for (const arg of argv) {
    if (arg === '--apply') options.apply = true
    else if (arg === '--allow-invalid') options.allowInvalid = true
    else if (arg === '--help' || arg === '-h') options.help = true
    else if (arg.startsWith('--only=')) {
      options.only = arg
        .slice('--only='.length)
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    } else {
      throw new Error(`Argumento no reconocido: ${arg}`)
    }
  }
  return options
}

function printHelp() {
  console.log(`Migración Firestore -> PostgreSQL

Opciones:
  --apply            Escribe en PostgreSQL (por defecto solo simula).
  --only=a,b         Limita la migración a las tablas indicadas.
  --allow-invalid    Termina con código 0 aunque se omitan documentos inválidos.
  --help             Muestra esta ayuda.

Tablas: ${TABLES.map((item) => item.table).join(', ')}

Variables: DATABASE_URL (PostgreSQL) y credenciales de Firebase Admin o
emuladores (FIRESTORE_EMULATOR_HOST / FIREBASE_PROJECT_ID).`)
}

async function readRemoteDocs(db, source) {
  if (source.type === 'doc') {
    const snapshot = await db.collection(source.collection).doc(source.docId).get()
    return snapshot.exists ? [snapshot] : []
  }
  const docs = []
  let cursor = null
  for (;;) {
    let query = db.collection(source.name).orderBy(FieldPath.documentId()).limit(PAGE_SIZE)
    if (cursor) query = query.startAfter(cursor)
    const snapshot = await query.get()
    if (snapshot.empty) break
    docs.push(...snapshot.docs)
    if (snapshot.size < PAGE_SIZE) break
    cursor = snapshot.docs[snapshot.docs.length - 1]
  }
  return docs
}

function upsertArgs(descriptor, row) {
  const where = { [descriptor.key]: row[descriptor.key] }
  if (descriptor.nestedKey) {
    const { [descriptor.nestedKey]: children, ...fields } = row
    return {
      where,
      create: { ...fields, [descriptor.nestedKey]: { create: children } },
      update: { ...fields, [descriptor.nestedKey]: { deleteMany: {}, create: children } },
    }
  }
  return { where, create: row, update: row }
}

async function writeRows(prisma, descriptor, rows) {
  const errors = []
  const delegate = prisma[descriptor.model]
  for (let start = 0; start < rows.length; start += WRITE_BATCH_SIZE) {
    const batch = rows.slice(start, start + WRITE_BATCH_SIZE)
    try {
      await prisma.$transaction(
        batch.map((row) => {
          const args = upsertArgs(descriptor, row)
          return delegate.upsert(args)
        }),
      )
    } catch {
      // Un lote puede fallar por un documento inválido para PostgreSQL (por
      // ejemplo, un correo duplicado que Firestore permitía). Se reintenta
      // documento por documento para registrar solo los fallos reales.
      for (const row of batch) {
        try {
          await delegate.upsert(upsertArgs(descriptor, row))
        } catch (error) {
          errors.push({
            id: String(row[descriptor.key]),
            message: error instanceof Error ? error.message.split('\n')[0] : String(error),
          })
        }
      }
    }
  }
  return errors
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 2
    return
  }
  if (options.help) {
    printHelp()
    return
  }

  const selected = options.only
    ? TABLES.filter((item) => options.only.includes(item.table))
    : TABLES
  if (options.only) {
    const unknown = options.only.filter((name) => !TABLES.some((item) => item.table === name))
    if (unknown.length > 0) {
      console.error(`Tablas desconocidas: ${unknown.join(', ')}`)
      process.exitCode = 2
      return
    }
  }
  if (selected.length === 0) {
    console.error('No hay tablas seleccionadas para migrar.')
    process.exitCode = 2
    return
  }

  // Importaciones diferidas: la CLI de Prisma/Firebase solo se inicializa al
  // ejecutar la migración y después de cargar el entorno.
  const [{ getAdminFirestore }, { getPrisma }] = await Promise.all([
    import('../src/backend/lib/firebase/admin.ts'),
    import('../src/backend/lib/db.ts'),
  ])

  const db = getAdminFirestore()
  const prisma = getPrisma()
  let hasProblems = false
  let totalRead = 0
  let totalValid = 0
  let totalInvalid = 0
  let totalWritten = 0

  console.log(
    `[migración] modo=${options.apply ? 'APLICAR' : 'simulación'} tablas=${selected.length}`,
  )

  try {
    for (const descriptor of selected) {
      const docs = await readRemoteDocs(db, descriptor.source)
      const rows = []
      const errors = []

      for (const snapshot of docs) {
        try {
          rows.push(descriptor.convert(snapshot.id, snapshot.data() ?? {}))
        } catch (error) {
          errors.push({
            id: snapshot.id,
            message:
              error instanceof MigrationDataError
                ? error.message
                : `error inesperado: ${error instanceof Error ? error.message : String(error)}`,
          })
        }
      }

      let written = 0
      let dbCount = null
      if (options.apply) {
        const writeErrors = rows.length > 0 ? await writeRows(prisma, descriptor, rows) : []
        errors.push(...writeErrors)
        written = rows.length - writeErrors.length
        dbCount = await prisma[descriptor.model].count()
      }

      totalRead += docs.length
      totalValid += rows.length
      totalInvalid += errors.length
      totalWritten += written

      if (errors.length > 0) hasProblems = true
      const parts = [
        `leídos=${docs.length}`,
        `válidos=${rows.length}`,
        `inválidos=${errors.length}`,
      ]
      if (options.apply) parts.push(`escritos=${written}`, `en_base=${dbCount}`)
      console.log(`[migración] ${descriptor.table}: ${parts.join(' ')}`)
      for (const error of errors.slice(0, MAX_REPORTED_ERRORS)) {
        console.error(`  - ${error.id}: ${error.message}`)
      }
      if (errors.length > MAX_REPORTED_ERRORS) {
        console.error(`  ... y ${errors.length - MAX_REPORTED_ERRORS} problemas más`)
      }
    }

    console.log(
      `[migración] resumen: leídos=${totalRead} válidos=${totalValid} inválidos=${totalInvalid}` +
        (options.apply ? ` escritos=${totalWritten}` : ''),
    )
    if (!options.apply) {
      console.log('[migración] simulación sin escrituras. Ejecuta con --apply para aplicar.')
    }
    if (hasProblems && !options.allowInvalid) {
      console.error(
        '[migración] hubo documentos omitidos o rechazados por PostgreSQL. Revisa los mensajes anteriores; usa --allow-invalid para no fallar por ellos.',
      )
      process.exitCode = 1
    }
  } finally {
    await prisma.$disconnect()
  }
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  main().catch((error) => {
    console.error('[migración] error fatal:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
}
