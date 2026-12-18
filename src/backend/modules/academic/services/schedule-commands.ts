import 'server-only'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { HttpError, requireRoles, type ServerActor } from '@/backend/lib/firebase/server-auth'
import {
  mapAcademicCalendarRecord,
  mapCourse,
  mapLegacyScheduleVersion,
  mapSchedule,
  mapScheduleAuditEntry,
  mapScheduleExceptionRecord,
  mapScheduleVersion,
} from '@/backend/modules/academic/services/mappers'
import { validateOccurrenceInputs } from '@/shared/attendance/occurrence-input'
import {
  addDateKeyDays,
  isDateKey,
  isTime,
  limaWeekday,
  selectScheduleVersion,
  type ScheduleVersion,
} from '@/shared/attendance/occurrences'
import { limaDateParts } from '@/shared/attendance/rules'
import {
  isAcademicCalendarKind,
  isScheduleExceptionType,
  type AcademicCalendarKind,
  type ScheduleExceptionType,
  type ScheduleVersionRecord,
} from '@/shared/models/scheduling'
import { COLLECTIONS } from '@/shared/models/collections'
import {
  assertIdPart,
  scheduleExceptionDocId,
  scheduleVersionDocId,
  sessionDocId,
} from '@/shared/models/ids'
import type { AppRole } from '@/shared/types/roles'

const STAFF: readonly AppRole[] = ['administrador', 'docente']
const ADMIN: readonly AppRole[] = ['administrador']

type ScheduleVersionInput = {
  scheduleId: string
  version: number
  dayOfWeek: number
  startTime: string
  endTime: string
  classroom?: string
  validFrom: string
  validTo?: string | null
  status: 'activo' | 'inactivo'
  reason: string
}

type ScheduleExceptionInput = {
  scheduleId: string
  dateKey: string
  type: ScheduleExceptionType
  newDateKey?: string
  newStartTime?: string
  newEndTime?: string
  classroom?: string
  reason: string
}

type AcademicCalendarInput = {
  requestId: string
  dateKey: string
  kind: AcademicCalendarKind
  courseIds?: string[]
  reason: string
}

type ScheduleFieldsInput = {
  courseId: string
  dayOfWeek: number
  startTime: string
  endTime: string
  classroom?: string
  validFrom: string
  validTo?: string | null
  status: string
}

type CreateScheduleInput = ScheduleFieldsInput & { requestId: string }

type UpdateScheduleInput = {
  scheduleId: string
  courseId?: string
  dayOfWeek?: number
  startTime?: string
  endTime?: string
  classroom?: string
  validFrom?: string
  validTo?: string | null
  status?: string
}

function badRequest(message: string): never {
  throw new HttpError(400, 'invalid-argument', message)
}

function notFound(message: string): never {
  throw new HttpError(404, 'not-found', message)
}

function conflict(message: string): never {
  throw new HttpError(409, 'conflict', message)
}

function requireMatchingAudit(
  snapshot: { exists: boolean; id: string; data: () => unknown },
  target: 'schedule-version' | 'schedule-exception' | 'academic-calendar',
  action: 'version-created' | 'exception-created' | 'calendar-entry-created',
): void {
  const entry = snapshot.exists ? mapScheduleAuditEntry(snapshot.id, snapshot.data()) : null
  if (!entry || entry.target !== target || entry.action !== action) {
    conflict('El registro de auditoría asociado no es válido.')
  }
}

function requiredId(value: unknown, label: string): string {
  if (typeof value !== 'string') badRequest(`El identificador de ${label} no es válido.`)
  try {
    return assertIdPart(value, label)
  } catch {
    return badRequest(`El identificador de ${label} no es válido.`)
  }
}

function requiredReason(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > 500) {
    badRequest('El motivo debe tener entre 1 y 500 caracteres.')
  }
  return value.trim()
}

function timeSeconds(value: string): number {
  const [hours, minutes, seconds = '0'] = value.split(':')
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
}

function normalizeScheduleVersionInput(input: ScheduleVersionInput): ScheduleVersion {
  const scheduleId = requiredId(input.scheduleId, 'horario')
  if (!Number.isSafeInteger(input.version) || input.version < 2) {
    badRequest('La versión nueva debe ser un entero desde 2.')
  }
  if (!Number.isInteger(input.dayOfWeek) || input.dayOfWeek < 0 || input.dayOfWeek > 6) {
    badRequest('El día de la semana debe estar entre 0 y 6.')
  }
  if (!isTime(input.startTime) || !isTime(input.endTime)) {
    badRequest('Las horas del horario no son válidas.')
  }
  if (timeSeconds(input.endTime) <= timeSeconds(input.startTime)) {
    badRequest('La hora de fin debe ser posterior a la hora de inicio.')
  }
  if (!isDateKey(input.validFrom)) badRequest('La vigencia debe usar una fecha válida.')
  if (
    input.validTo !== undefined &&
    input.validTo !== null &&
    (!isDateKey(input.validTo) || input.validTo < input.validFrom)
  ) {
    badRequest('La fecha final de vigencia no es válida.')
  }
  if (input.status !== 'activo' && input.status !== 'inactivo') {
    badRequest('El estado del horario no es válido.')
  }
  if (input.classroom !== undefined && typeof input.classroom !== 'string') {
    badRequest('El aula del horario no es válida.')
  }

  const today = limaDateParts(new Date()).dateKey
  if (input.validFrom <= today) {
    badRequest('Las nuevas versiones solo pueden entrar en vigor en una fecha futura.')
  }

  return {
    scheduleId,
    version: input.version,
    courseId: 'pending-course',
    teacherUid: 'pending-teacher',
    dayOfWeek: input.dayOfWeek,
    startTime: input.startTime,
    endTime: input.endTime,
    classroom: input.classroom?.trim() ?? '',
    validFrom: input.validFrom,
    validTo: input.validTo ?? null,
    status: input.status,
  }
}

function requireScheduleOwner(
  actor: ServerActor,
  schedule: { courseId: string },
  course: { teacherUid: string; status: string },
): void {
  if (course.status !== 'activo') conflict('El curso debe estar activo para cambiar su horario.')
  if (actor.role === 'docente' && course.teacherUid !== actor.uid) {
    throw new HttpError(403, 'forbidden', 'El horario no pertenece a uno de tus cursos.')
  }
  if (actor.role !== 'administrador' && actor.role !== 'docente') {
    throw new HttpError(403, 'forbidden', 'No tienes permisos para cambiar este horario.')
  }
  if (!schedule.courseId || !course.teacherUid) notFound('El horario o el curso no son válidos.')
}

function versionFromRecord(record: ScheduleVersionRecord): ScheduleVersion {
  return {
    scheduleId: record.scheduleId,
    version: record.version,
    courseId: record.courseId,
    teacherUid: record.teacherUid,
    dayOfWeek: record.dayOfWeek,
    startTime: record.startTime,
    endTime: record.endTime,
    classroom: record.classroom,
    validFrom: record.validFrom,
    validTo: record.validTo,
    status: record.status,
  }
}

function mapVersions(
  scheduleId: string,
  scheduleData: unknown,
  teacherUid: string,
  documents: Array<{ id: string; data: () => unknown }>,
): { records: ScheduleVersionRecord[]; legacy: ScheduleVersionRecord | null } {
  const records = documents.map((document) => {
    const record = mapScheduleVersion(document.id, document.data())
    if (!record || record.scheduleId !== scheduleId) {
      conflict('Hay una versión de horario persistida con datos inválidos.')
    }
    return record
  })

  const hasLegacyVersion = records.some((record) => record.version === 1)
  const legacy =
    hasLegacyVersion || !scheduleData
      ? null
      : mapLegacyScheduleVersion(scheduleId, scheduleData, teacherUid)
  if (!hasLegacyVersion && scheduleData && !legacy) {
    conflict('El horario legado no puede convertirse en una versión válida.')
  }

  return { records, legacy }
}

function hasSameVersion(
  record: ScheduleVersionRecord,
  draft: ScheduleVersion,
  teacherUid: string,
  courseId: string,
): boolean {
  return (
    record.scheduleId === draft.scheduleId &&
    record.version === draft.version &&
    record.courseId === courseId &&
    record.teacherUid === teacherUid &&
    record.dayOfWeek === draft.dayOfWeek &&
    record.startTime === draft.startTime &&
    record.endTime === draft.endTime &&
    record.classroom === draft.classroom &&
    record.validFrom === draft.validFrom &&
    record.status === draft.status
  )
}

function normalizeScheduleStatus(value: unknown): 'activo' | 'inactivo' {
  if (value !== 'activo' && value !== 'inactivo') {
    badRequest('El estado del horario no es válido.')
  }
  return value
}

function normalizeScheduleFields(input: ScheduleFieldsInput) {
  const courseId = requiredId(input.courseId, 'curso')
  if (!Number.isInteger(input.dayOfWeek) || input.dayOfWeek < 0 || input.dayOfWeek > 6) {
    badRequest('El día de la semana debe estar entre 0 (domingo) y 6 (sábado).')
  }
  if (
    typeof input.startTime !== 'string' ||
    typeof input.endTime !== 'string' ||
    !isTime(input.startTime) ||
    !isTime(input.endTime)
  ) {
    badRequest('Las horas del horario deben usar el formato HH:MM en America/Lima.')
  }
  if (timeSeconds(input.endTime) <= timeSeconds(input.startTime)) {
    badRequest('La hora de fin debe ser posterior a la hora de inicio.')
  }
  if (typeof input.validFrom !== 'string' || !isDateKey(input.validFrom)) {
    badRequest('La fecha de inicio de vigencia no es válida.')
  }
  let validTo: string | null = null
  if (input.validTo !== undefined && input.validTo !== null && input.validTo !== '') {
    if (typeof input.validTo !== 'string' || !isDateKey(input.validTo)) {
      badRequest('La fecha final de vigencia no es válida.')
    }
    if (input.validTo < input.validFrom) {
      badRequest('La fecha final de vigencia debe ser igual o posterior al inicio.')
    }
    validTo = input.validTo
  }
  if (input.classroom !== undefined && typeof input.classroom !== 'string') {
    badRequest('El aula del horario no es válida.')
  }
  const classroom = (input.classroom ?? '').trim()
  if (classroom.length > 120) badRequest('El aula del horario es demasiado larga.')

  return {
    courseId,
    dayOfWeek: input.dayOfWeek,
    startTime: input.startTime,
    endTime: input.endTime,
    classroom,
    validFrom: input.validFrom,
    validTo,
    status: normalizeScheduleStatus(input.status),
  }
}

function sameScheduleFields(
  schedule: {
    courseId: string
    dayOfWeek: number
    startTime: string
    endTime: string
    classroom: string
    validFrom: string
    validTo: string | null
    status: 'activo' | 'inactivo'
  },
  fields: ReturnType<typeof normalizeScheduleFields>,
): boolean {
  return (
    schedule.courseId === fields.courseId &&
    schedule.dayOfWeek === fields.dayOfWeek &&
    schedule.startTime === fields.startTime &&
    schedule.endTime === fields.endTime &&
    schedule.classroom === fields.classroom &&
    schedule.validFrom === fields.validFrom &&
    schedule.validTo === fields.validTo &&
    schedule.status === fields.status
  )
}

export async function createSchedule(
  actor: ServerActor,
  input: CreateScheduleInput,
): Promise<{ id: string; created: boolean }> {
  requireRoles(actor, ADMIN)
  const scheduleId = requiredId(input.requestId, 'horario')
  const fields = normalizeScheduleFields(input)
  const db = getAdminFirestore()
  const scheduleRef = db.collection(COLLECTIONS.schedules).doc(scheduleId)

  return db.runTransaction(async (transaction) => {
    const [scheduleSnapshot, courseSnapshot] = await Promise.all([
      transaction.get(scheduleRef),
      transaction.get(db.collection(COLLECTIONS.courses).doc(fields.courseId)),
    ])
    if (!courseSnapshot.exists) notFound('El curso del horario no existe.')
    const course = mapCourse(courseSnapshot.id, courseSnapshot.data())
    if (!course) conflict('El curso del horario tiene datos inválidos.')
    if (course.status !== 'activo') {
      conflict('El curso debe estar activo para registrar horarios.')
    }

    if (scheduleSnapshot.exists) {
      const existing = mapSchedule(scheduleSnapshot.id, scheduleSnapshot.data())
      if (!existing) conflict('El horario existente tiene datos inválidos.')
      if (!sameScheduleFields(existing, fields)) {
        conflict('Ya existe un horario distinto con ese identificador.')
      }
      return { id: scheduleId, created: false }
    }

    transaction.create(scheduleRef, {
      ...fields,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { id: scheduleId, created: true }
  })
}

export async function updateSchedule(
  actor: ServerActor,
  input: UpdateScheduleInput,
): Promise<{ id: string; updated: boolean }> {
  requireRoles(actor, ADMIN)
  const scheduleId = requiredId(input.scheduleId, 'horario')
  const db = getAdminFirestore()
  const scheduleRef = db.collection(COLLECTIONS.schedules).doc(scheduleId)

  return db.runTransaction(async (transaction) => {
    const scheduleSnapshot = await transaction.get(scheduleRef)
    if (!scheduleSnapshot.exists) notFound('El horario no existe.')
    const existing = mapSchedule(scheduleSnapshot.id, scheduleSnapshot.data())
    if (!existing) conflict('El horario no tiene datos válidos.')

    const fields = normalizeScheduleFields({
      courseId: input.courseId ?? existing.courseId,
      dayOfWeek: input.dayOfWeek ?? existing.dayOfWeek,
      startTime: input.startTime ?? existing.startTime,
      endTime: input.endTime ?? existing.endTime,
      classroom: input.classroom !== undefined ? input.classroom : existing.classroom,
      validFrom: input.validFrom ?? existing.validFrom,
      validTo: input.validTo !== undefined ? input.validTo : existing.validTo,
      status: input.status ?? existing.status,
    })

    const [courseSnapshot, versionsSnapshot] = await Promise.all([
      transaction.get(db.collection(COLLECTIONS.courses).doc(fields.courseId)),
      transaction.get(
        db.collection(COLLECTIONS.scheduleVersions).where('scheduleId', '==', scheduleId).limit(1),
      ),
    ])
    if (!courseSnapshot.exists) notFound('El curso del horario no existe.')
    const course = mapCourse(courseSnapshot.id, courseSnapshot.data())
    if (!course) conflict('El curso del horario tiene datos inválidos.')
    if (course.status !== 'activo') {
      conflict('El curso debe estar activo para actualizar sus horarios.')
    }
    if (versionsSnapshot.size > 0) {
      conflict(
        'El horario ya tiene versiones persistidas; los cambios deben hacerse mediante el versionado de horarios.',
      )
    }
    if (sameScheduleFields(existing, fields)) return { id: scheduleId, updated: false }

    const changesCore =
      existing.courseId !== fields.courseId ||
      existing.dayOfWeek !== fields.dayOfWeek ||
      existing.startTime !== fields.startTime ||
      existing.endTime !== fields.endTime ||
      existing.classroom !== fields.classroom ||
      existing.validFrom !== fields.validFrom ||
      existing.validTo !== fields.validTo
    if (changesCore) {
      const [sessionsSnapshot, exceptionsSnapshot] = await Promise.all([
        transaction.get(
          db.collection(COLLECTIONS.sessions).where('scheduleId', '==', scheduleId).limit(1),
        ),
        transaction.get(
          db
            .collection(COLLECTIONS.scheduleExceptions)
            .where('scheduleId', '==', scheduleId)
            .limit(1),
        ),
      ])
      if (sessionsSnapshot.size > 0) {
        conflict('No se puede cambiar el horario porque ya tiene sesiones registradas.')
      }
      if (exceptionsSnapshot.size > 0) {
        conflict('No se puede cambiar el horario porque ya tiene excepciones registradas.')
      }
    }

    transaction.update(scheduleRef, {
      ...fields,
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { id: scheduleId, updated: true }
  })
}

export async function setScheduleStatus(
  actor: ServerActor,
  input: { scheduleId: string; status: string },
): Promise<{ id: string; updated: boolean }> {
  requireRoles(actor, ADMIN)
  const scheduleId = requiredId(input.scheduleId, 'horario')
  const status = normalizeScheduleStatus(input.status)
  const db = getAdminFirestore()
  const scheduleRef = db.collection(COLLECTIONS.schedules).doc(scheduleId)

  return db.runTransaction(async (transaction) => {
    const scheduleSnapshot = await transaction.get(scheduleRef)
    if (!scheduleSnapshot.exists) notFound('El horario no existe.')
    const existing = mapSchedule(scheduleSnapshot.id, scheduleSnapshot.data())
    if (!existing) conflict('El horario no tiene datos válidos.')

    const [courseSnapshot, versionsSnapshot] = await Promise.all([
      transaction.get(db.collection(COLLECTIONS.courses).doc(existing.courseId)),
      transaction.get(
        db.collection(COLLECTIONS.scheduleVersions).where('scheduleId', '==', scheduleId).limit(1),
      ),
    ])
    if (!courseSnapshot.exists) notFound('El curso del horario no existe.')
    const course = mapCourse(courseSnapshot.id, courseSnapshot.data())
    if (!course) conflict('El curso del horario tiene datos inválidos.')
    if (course.status !== 'activo') {
      conflict('El curso debe estar activo para cambiar el estado de sus horarios.')
    }
    if (versionsSnapshot.size > 0) {
      conflict(
        'El horario ya tiene versiones persistidas; el estado debe cambiarse mediante el versionado de horarios.',
      )
    }
    if (existing.status === status) return { id: scheduleId, updated: false }

    transaction.update(scheduleRef, {
      status,
      updatedAt: FieldValue.serverTimestamp(),
    })
    return { id: scheduleId, updated: true }
  })
}

export async function deleteSchedule(
  actor: ServerActor,
  input: { scheduleId: string },
): Promise<{ id: string; deleted: boolean }> {
  requireRoles(actor, ADMIN)
  const scheduleId = requiredId(input.scheduleId, 'horario')
  const db = getAdminFirestore()
  const scheduleRef = db.collection(COLLECTIONS.schedules).doc(scheduleId)

  return db.runTransaction(async (transaction) => {
    const scheduleSnapshot = await transaction.get(scheduleRef)
    if (!scheduleSnapshot.exists) notFound('El horario no existe.')
    const existing = mapSchedule(scheduleSnapshot.id, scheduleSnapshot.data())
    if (!existing) conflict('El horario no tiene datos válidos.')

    const [versionsSnapshot, sessionsSnapshot, exceptionsSnapshot] = await Promise.all([
      transaction.get(
        db.collection(COLLECTIONS.scheduleVersions).where('scheduleId', '==', scheduleId).limit(1),
      ),
      transaction.get(
        db.collection(COLLECTIONS.sessions).where('scheduleId', '==', scheduleId).limit(1),
      ),
      transaction.get(
        db
          .collection(COLLECTIONS.scheduleExceptions)
          .where('scheduleId', '==', scheduleId)
          .limit(1),
      ),
    ])
    if (versionsSnapshot.size > 0) {
      conflict('No se puede eliminar un horario con versiones persistidas.')
    }
    if (sessionsSnapshot.size > 0) {
      conflict('No se puede eliminar un horario con sesiones registradas.')
    }
    if (exceptionsSnapshot.size > 0) {
      conflict('No se puede eliminar un horario con excepciones registradas.')
    }

    transaction.delete(scheduleRef)
    return { id: scheduleId, deleted: true }
  })
}

export async function createScheduleVersion(
  actor: ServerActor,
  input: ScheduleVersionInput,
): Promise<{ id: string; version: number; created: boolean }> {
  requireRoles(actor, STAFF)
  const draft = normalizeScheduleVersionInput(input)
  const reason = requiredReason(input.reason)
  const db = getAdminFirestore()
  const scheduleRef = db.collection(COLLECTIONS.schedules).doc(draft.scheduleId)
  const futureSessionsQuery = db
    .collection(COLLECTIONS.sessions)
    .where('scheduleId', '==', draft.scheduleId)
    .where('dateKey', '>=', draft.validFrom)
    .orderBy('dateKey')
    .limit(500)
  const versionsQuery = db
    .collection(COLLECTIONS.scheduleVersions)
    .where('scheduleId', '==', draft.scheduleId)
    .limit(200)

  return db.runTransaction(async (transaction) => {
    const scheduleSnapshot = await transaction.get(scheduleRef)
    if (!scheduleSnapshot.exists) notFound('El horario no existe.')
    const schedule = mapSchedule(scheduleSnapshot.id, scheduleSnapshot.data())
    if (!schedule) conflict('El horario legado no tiene datos válidos.')

    const courseRef = db.collection(COLLECTIONS.courses).doc(schedule.courseId)
    const [courseSnapshot, versionsSnapshot, futureSessionsSnapshot] = await Promise.all([
      transaction.get(courseRef),
      transaction.get(versionsQuery),
      transaction.get(futureSessionsQuery),
    ])
    if (!courseSnapshot.exists) notFound('El curso del horario no existe.')
    const course = mapCourse(courseSnapshot.id, courseSnapshot.data())
    if (!course) conflict('El curso del horario no tiene datos válidos.')
    requireScheduleOwner(actor, schedule, course)
    const { records, legacy } = mapVersions(
      schedule.id,
      scheduleSnapshot.data(),
      course.teacherUid,
      versionsSnapshot.docs,
    )
    if (versionsSnapshot.size >= 200 || futureSessionsSnapshot.size >= 500) {
      conflict('Hay demasiados registros para validar el cambio de horario con seguridad.')
    }
    const allVersions = [...records, ...(legacy ? [legacy] : [])]
    const currentValidation = validateOccurrenceInputs({
      versions: allVersions.map(versionFromRecord),
    })
    if (!currentValidation.ok) {
      conflict('Las versiones actuales tienen duplicados o rangos incompatibles.')
    }

    const maxVersion = allVersions.reduce((max, version) => Math.max(max, version.version), 0)
    const versionId = scheduleVersionDocId(schedule.id, draft.version)
    const versionRef = db.collection(COLLECTIONS.scheduleVersions).doc(versionId)
    const existing = records.find((record) => record.version === draft.version)
    const auditRef = db.collection(COLLECTIONS.scheduleAudit).doc(versionId)
    const auditSnapshot = await transaction.get(auditRef)

    if (existing) {
      if (!hasSameVersion(existing, draft, course.teacherUid, course.id)) {
        conflict('El número de versión ya está usado por otro horario.')
      }
      if (!auditSnapshot.exists) {
        conflict('Falta la auditoría de la versión de horario persistida.')
      }
      requireMatchingAudit(auditSnapshot, 'schedule-version', 'version-created')
      return { id: versionId, version: draft.version, created: false }
    }

    if (auditSnapshot.exists) {
      conflict('El identificador de auditoría ya está asociado a otro cambio.')
    }
    if (futureSessionsSnapshot.size > 0) {
      conflict('No se puede cambiar un horario con una sesión ya materializada en esa fecha.')
    }

    if (draft.version !== maxVersion + 1) {
      conflict(`La siguiente versión disponible es ${maxVersion + 1}.`)
    }

    const previous = allVersions.reduce<ScheduleVersionRecord | null>(
      (latest, version) => (!latest || version.version > latest.version ? version : latest),
      null,
    )
    if (!previous || draft.validFrom <= previous.validFrom) {
      conflict('La nueva versión debe comenzar después de la versión vigente.')
    }

    const previousValidTo = addDateKeyDays(draft.validFrom, -1)
    if (previousValidTo < previous.validFrom) {
      conflict('La nueva fecha de vigencia se solapa con el inicio de la versión anterior.')
    }

    const previousNext: ScheduleVersionRecord = {
      ...previous,
      validTo:
        previous.validTo === null || previous.validTo >= draft.validFrom
          ? previousValidTo
          : previous.validTo,
    }
    const nextVersion: ScheduleVersion = {
      ...draft,
      courseId: course.id,
      teacherUid: course.teacherUid,
    }
    const nextValidation = validateOccurrenceInputs({
      versions: [
        ...allVersions
          .filter((version) => version.version !== previous.version)
          .map(versionFromRecord),
        versionFromRecord(previousNext),
        nextVersion,
      ],
    })
    if (!nextValidation.ok) {
      conflict('La nueva versión se solapa con otro rango vigente.')
    }

    const versionData = {
      ...nextVersion,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    }
    if (legacy && previous.version === legacy.version) {
      transaction.set(db.collection(COLLECTIONS.scheduleVersions).doc(legacy.id), {
        ...versionFromRecord(previousNext),
        createdAt: Timestamp.fromDate(legacy.createdAt),
        createdBy: null,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: actor.uid,
      })
    } else {
      transaction.update(db.collection(COLLECTIONS.scheduleVersions).doc(previous.id), {
        validTo: previousNext.validTo,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: actor.uid,
      })
    }
    transaction.create(versionRef, versionData)
    transaction.create(auditRef, {
      target: 'schedule-version',
      targetId: versionId,
      action: 'version-created',
      actorUid: actor.uid,
      actorRole: actor.role,
      scheduleId: schedule.id,
      courseId: course.id,
      previousVersion: previous.version,
      version: draft.version,
      effectiveFrom: draft.validFrom,
      dateKey: null,
      reason,
      createdAt: FieldValue.serverTimestamp(),
    })

    return { id: versionId, version: draft.version, created: true }
  })
}

function normalizeExceptionInput(input: ScheduleExceptionInput): ScheduleExceptionInput {
  const scheduleId = requiredId(input.scheduleId, 'horario')
  if (!isDateKey(input.dateKey)) badRequest('La fecha de la excepción no es válida.')
  if (!isScheduleExceptionType(input.type)) badRequest('El tipo de excepción no es válido.')
  if (input.newDateKey !== undefined && !isDateKey(input.newDateKey)) {
    badRequest('La fecha reprogramada no es válida.')
  }
  if (
    (input.newDateKey !== undefined && typeof input.newDateKey !== 'string') ||
    (input.newStartTime !== undefined && typeof input.newStartTime !== 'string') ||
    (input.newEndTime !== undefined && typeof input.newEndTime !== 'string') ||
    (input.classroom !== undefined && typeof input.classroom !== 'string') ||
    (input.newStartTime !== undefined && !isTime(input.newStartTime)) ||
    (input.newEndTime !== undefined && !isTime(input.newEndTime)) ||
    (input.newStartTime !== undefined &&
      input.newEndTime !== undefined &&
      timeSeconds(input.newEndTime) <= timeSeconds(input.newStartTime))
  ) {
    badRequest('El nuevo rango de horas no es válido.')
  }
  if (
    input.type === 'cancelada' &&
    (input.newDateKey !== undefined ||
      input.newStartTime !== undefined ||
      input.newEndTime !== undefined ||
      input.classroom !== undefined)
  ) {
    badRequest('Una cancelación no puede incluir datos de reprogramación.')
  }
  const today = limaDateParts(new Date()).dateKey
  if (input.dateKey <= today || (input.newDateKey && input.newDateKey <= today)) {
    badRequest('Las excepciones solo pueden afectar fechas futuras.')
  }

  return {
    ...input,
    scheduleId,
    reason: requiredReason(input.reason),
  }
}

function sameException(
  record: ReturnType<typeof mapScheduleExceptionRecord>,
  input: ScheduleExceptionInput,
): boolean {
  return Boolean(
    record &&
    record.scheduleId === input.scheduleId &&
    record.dateKey === input.dateKey &&
    record.type === input.type &&
    record.newDateKey === (input.newDateKey ?? null) &&
    record.newStartTime === (input.newStartTime ?? null) &&
    record.newEndTime === (input.newEndTime ?? null) &&
    record.classroom === (input.classroom ?? null) &&
    record.reason === input.reason,
  )
}

export async function createScheduleException(
  actor: ServerActor,
  rawInput: ScheduleExceptionInput,
): Promise<{ id: string; created: boolean }> {
  requireRoles(actor, STAFF)
  const input = normalizeExceptionInput(rawInput)
  const db = getAdminFirestore()
  const scheduleRef = db.collection(COLLECTIONS.schedules).doc(input.scheduleId)
  const exceptionId = scheduleExceptionDocId(input.scheduleId, input.dateKey)
  const exceptionRef = db.collection(COLLECTIONS.scheduleExceptions).doc(exceptionId)
  const auditRef = db.collection(COLLECTIONS.scheduleAudit).doc(exceptionId)
  const versionsQuery = db
    .collection(COLLECTIONS.scheduleVersions)
    .where('scheduleId', '==', input.scheduleId)
    .limit(200)
  const exceptionsQuery = db
    .collection(COLLECTIONS.scheduleExceptions)
    .where('scheduleId', '==', input.scheduleId)
    .limit(500)
  const affectedDates = [...new Set([input.dateKey, input.newDateKey].filter(Boolean) as string[])]

  return db.runTransaction(async (transaction) => {
    const scheduleSnapshot = await transaction.get(scheduleRef)
    if (!scheduleSnapshot.exists) notFound('El horario no existe.')
    const schedule = mapSchedule(scheduleSnapshot.id, scheduleSnapshot.data())
    if (!schedule) conflict('El horario no tiene datos válidos.')

    const courseRef = db.collection(COLLECTIONS.courses).doc(schedule.courseId)
    const [courseSnapshot, versionsSnapshot, exceptionsSnapshot, existingSnapshot, auditSnapshot] =
      await Promise.all([
        transaction.get(courseRef),
        transaction.get(versionsQuery),
        transaction.get(exceptionsQuery),
        transaction.get(exceptionRef),
        transaction.get(auditRef),
      ])
    if (!courseSnapshot.exists) notFound('El curso del horario no existe.')
    const course = mapCourse(courseSnapshot.id, courseSnapshot.data())
    if (!course) conflict('El curso del horario no tiene datos válidos.')
    requireScheduleOwner(actor, schedule, course)

    const { records, legacy } = mapVersions(
      schedule.id,
      scheduleSnapshot.data(),
      course.teacherUid,
      versionsSnapshot.docs,
    )
    const versions = [...records, ...(legacy ? [legacy] : [])].map(versionFromRecord)
    const currentExceptions = exceptionsSnapshot.docs.map((document) => {
      const record = mapScheduleExceptionRecord(document.id, document.data())
      if (!record) conflict('Hay una excepción de horario persistida con datos inválidos.')
      return record
    })
    if (versionsSnapshot.size >= 200 || exceptionsSnapshot.size >= 500) {
      conflict('Hay demasiadas versiones o excepciones para validar este cambio con seguridad.')
    }

    if (existingSnapshot.exists) {
      const existing = mapScheduleExceptionRecord(existingSnapshot.id, existingSnapshot.data())
      if (!sameException(existing, input)) {
        conflict('Ya existe una excepción distinta para ese horario y fecha.')
      }
      if (!auditSnapshot.exists) {
        conflict('Falta la auditoría de la excepción persistida.')
      }
      requireMatchingAudit(auditSnapshot, 'schedule-exception', 'exception-created')
      return { id: exceptionId, created: false }
    }
    if (auditSnapshot.exists) {
      conflict('El identificador de auditoría ya está asociado a otro cambio.')
    }

    const sourceVersion = selectScheduleVersion(versions, schedule.id, input.dateKey)
    if (!sourceVersion || sourceVersion.dayOfWeek !== limaWeekday(input.dateKey)) {
      badRequest('La fecha original no corresponde a un horario vigente.')
    }
    if (
      input.newDateKey &&
      input.newDateKey !== input.dateKey &&
      !selectScheduleVersion(versions, schedule.id, input.newDateKey)
    ) {
      badRequest('No hay una versión del horario vigente en la fecha reprogramada.')
    }

    const resolverInput = validateOccurrenceInputs({
      versions,
      exceptions: [
        ...currentExceptions.map((record) => ({
          scheduleId: record.scheduleId,
          dateKey: record.dateKey,
          type: record.type,
          ...(record.newDateKey ? { newDateKey: record.newDateKey } : {}),
          ...(record.newStartTime ? { newStartTime: record.newStartTime } : {}),
          ...(record.newEndTime ? { newEndTime: record.newEndTime } : {}),
          ...(record.classroom ? { classroom: record.classroom } : {}),
          reason: record.reason,
        })),
        {
          scheduleId: input.scheduleId,
          dateKey: input.dateKey,
          type: input.type,
          ...(input.newDateKey ? { newDateKey: input.newDateKey } : {}),
          ...(input.newStartTime ? { newStartTime: input.newStartTime } : {}),
          ...(input.newEndTime ? { newEndTime: input.newEndTime } : {}),
          ...(input.classroom ? { classroom: input.classroom } : {}),
          reason: input.reason,
        },
      ],
    })
    if (!resolverInput.ok) {
      conflict('La excepción duplicaría una fecha o reprogramaría dos clases al mismo destino.')
    }

    const affectedSessionRefs = affectedDates.map((dateKey) =>
      db.collection(COLLECTIONS.sessions).doc(sessionDocId(schedule.id, dateKey)),
    )
    const affectedSessionSnapshots = await Promise.all(
      affectedSessionRefs.map((reference) => transaction.get(reference)),
    )
    const attendanceSnapshots = await Promise.all(
      affectedSessionRefs.map((reference) =>
        transaction.get(
          db.collection(COLLECTIONS.attendance).where('sessionId', '==', reference.id).limit(1),
        ),
      ),
    )
    if (
      affectedSessionSnapshots.some((snapshot) => snapshot.exists) ||
      attendanceSnapshots.some((snapshot) => !snapshot.empty)
    ) {
      conflict('No se puede modificar una fecha con una sesión o asistencia ya registrada.')
    }

    transaction.create(exceptionRef, {
      scheduleId: input.scheduleId,
      dateKey: input.dateKey,
      type: input.type,
      newDateKey: input.newDateKey ?? null,
      newStartTime: input.newStartTime ?? null,
      newEndTime: input.newEndTime ?? null,
      classroom: input.classroom?.trim() ?? null,
      reason: input.reason,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    })
    transaction.create(auditRef, {
      target: 'schedule-exception',
      targetId: exceptionId,
      action: 'exception-created',
      actorUid: actor.uid,
      actorRole: actor.role,
      scheduleId: schedule.id,
      courseId: course.id,
      previousVersion: null,
      version: null,
      effectiveFrom: null,
      dateKey: input.dateKey,
      reason: input.reason,
      createdAt: FieldValue.serverTimestamp(),
    })

    return { id: exceptionId, created: true }
  })
}

function normalizeCalendarInput(input: AcademicCalendarInput): AcademicCalendarInput {
  const requestId = requiredId(input.requestId, 'solicitud')
  if (!isDateKey(input.dateKey)) badRequest('La fecha del calendario no es válida.')
  if (!isAcademicCalendarKind(input.kind)) badRequest('El tipo de calendario no es válido.')
  if (input.dateKey <= limaDateParts(new Date()).dateKey) {
    badRequest('El calendario solo se puede modificar para fechas futuras.')
  }
  const courseIds = input.courseIds ?? []
  if (
    !Array.isArray(courseIds) ||
    courseIds.length > 100 ||
    !courseIds.every((courseId) => typeof courseId === 'string') ||
    new Set(courseIds).size !== courseIds.length
  ) {
    badRequest('La lista de cursos del calendario no es válida.')
  }
  for (const courseId of courseIds) requiredId(courseId, 'curso')
  if (typeof input.reason !== 'string') badRequest('El motivo del calendario no es válido.')

  return {
    requestId,
    dateKey: input.dateKey,
    kind: input.kind,
    courseIds: [...courseIds].sort(),
    reason: requiredReason(input.reason),
  }
}

function sameCalendarEntry(
  record: ReturnType<typeof mapAcademicCalendarRecord>,
  input: AcademicCalendarInput,
): boolean {
  return Boolean(
    record &&
    record.dateKey === input.dateKey &&
    record.kind === input.kind &&
    record.active &&
    record.reason === input.reason &&
    record.courseIds.join(',') === (input.courseIds ?? []).join(','),
  )
}

function sameCalendarScope(
  existing: ReturnType<typeof mapAcademicCalendarRecord>,
  input: AcademicCalendarInput,
): boolean {
  return Boolean(
    existing &&
    existing.active &&
    existing.dateKey === input.dateKey &&
    [...existing.courseIds].sort().join(',') === (input.courseIds ?? []).join(','),
  )
}

export async function createAcademicCalendarEntry(
  actor: ServerActor,
  rawInput: AcademicCalendarInput,
): Promise<{ id: string; created: boolean }> {
  requireRoles(actor, ADMIN)
  const input = normalizeCalendarInput(rawInput)
  const db = getAdminFirestore()
  const entryRef = db.collection(COLLECTIONS.academicCalendar).doc(input.requestId)
  const auditRef = db.collection(COLLECTIONS.scheduleAudit).doc(input.requestId)
  const sessionsQuery = db
    .collection(COLLECTIONS.sessions)
    .where('dateKey', '==', input.dateKey)
    .limit(500)
  const calendarQuery = db
    .collection(COLLECTIONS.academicCalendar)
    .where('dateKey', '==', input.dateKey)
    .limit(500)

  return db.runTransaction(async (transaction) => {
    const [existingSnapshot, auditSnapshot] = await Promise.all([
      transaction.get(entryRef),
      transaction.get(auditRef),
    ])
    if (existingSnapshot.exists) {
      const existing = mapAcademicCalendarRecord(existingSnapshot.id, existingSnapshot.data())
      if (!sameCalendarEntry(existing, input)) {
        conflict('El identificador de calendario ya contiene otra entrada.')
      }
      if (!auditSnapshot.exists) {
        conflict('Falta la auditoría de la entrada de calendario persistida.')
      }
      requireMatchingAudit(auditSnapshot, 'academic-calendar', 'calendar-entry-created')
      return { id: input.requestId, created: false }
    }
    if (auditSnapshot.exists) {
      conflict('El identificador de auditoría ya está asociado a otro cambio.')
    }

    const [coursesSnapshot, sessionsSnapshot, calendarSnapshot] = await Promise.all([
      input.courseIds?.length
        ? transaction.getAll(
            ...input.courseIds.map((courseId) => db.collection(COLLECTIONS.courses).doc(courseId)),
          )
        : Promise.resolve([]),
      transaction.get(sessionsQuery),
      transaction.get(calendarQuery),
    ])
    if (
      coursesSnapshot.some((snapshot) => !snapshot.exists || snapshot.get('status') !== 'activo')
    ) {
      conflict('Todas las referencias del calendario deben ser cursos existentes y activos.')
    }
    if (sessionsSnapshot.size >= 500) {
      conflict('Hay demasiadas sesiones en esa fecha para validar el cambio de calendario.')
    }
    if (calendarSnapshot.size >= 500) {
      conflict('Hay demasiadas entradas de calendario en esa fecha para validar el cambio.')
    }
    const calendarEntries = calendarSnapshot.docs.map((document) => {
      const entry = mapAcademicCalendarRecord(document.id, document.data())
      if (!entry) conflict('Hay una entrada de calendario persistida con datos inválidos.')
      return entry
    })
    if (calendarEntries.some((entry) => sameCalendarScope(entry, input))) {
      conflict('Ya existe una entrada activa para esa fecha y ámbito de cursos.')
    }
    const targetSessions = sessionsSnapshot.docs.filter(
      (document) =>
        input.courseIds?.length === 0 ||
        input.courseIds?.includes(String(document.get('courseId'))),
    )
    if (targetSessions.length > 0) {
      conflict('No se puede cambiar el calendario de una fecha con sesiones ya materializadas.')
    }

    transaction.create(entryRef, {
      dateKey: input.dateKey,
      kind: input.kind,
      courseIds: input.courseIds ?? [],
      reason: input.reason,
      active: true,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    })
    transaction.create(auditRef, {
      target: 'academic-calendar',
      targetId: input.requestId,
      action: 'calendar-entry-created',
      actorUid: actor.uid,
      actorRole: actor.role,
      scheduleId: null,
      courseId: input.courseIds?.length === 1 ? input.courseIds[0] : null,
      previousVersion: null,
      version: null,
      effectiveFrom: null,
      dateKey: input.dateKey,
      reason: input.reason,
      createdAt: FieldValue.serverTimestamp(),
    })

    return { id: input.requestId, created: true }
  })
}
