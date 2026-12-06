const ID_PART = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/

/**
 * Firestore no impone unicidad por campo. Los documentos que deben ser únicos
 * usan un ID determinista construido con partes validadas.
 */
export function assertIdPart(value: string, label = 'id'): string {
  if (!ID_PART.test(value)) {
    throw new Error(`Identificador inválido para ${label}.`)
  }
  return value
}

export function assertDateKey(value: string): string {
  if (!DATE_KEY.test(value)) {
    throw new Error('La fecha debe tener el formato YYYY-MM-DD.')
  }
  return value
}

export function enrollmentDocId(courseId: string, studentId: string): string {
  return `${assertIdPart(courseId, 'courseId')}_${assertIdPart(studentId, 'studentId')}`
}

export function sessionDocId(scheduleId: string, dateKey: string): string {
  return `${assertIdPart(scheduleId, 'scheduleId')}_${assertDateKey(dateKey)}`
}

export function scheduleVersionDocId(scheduleId: string, version: number): string {
  if (!Number.isSafeInteger(version) || version < 1) {
    throw new Error('La versión del horario debe ser un entero positivo.')
  }
  return `${assertIdPart(scheduleId, 'scheduleId')}_v${version}`
}

export function scheduleExceptionDocId(scheduleId: string, dateKey: string): string {
  return `${assertIdPart(scheduleId, 'scheduleId')}_${assertDateKey(dateKey)}`
}

export function attendanceDocId(sessionId: string, studentId: string): string {
  return `${assertIdPart(sessionId, 'sessionId')}_${assertIdPart(studentId, 'studentId')}`
}

export function attendanceAuditDocId(attendanceId: string, requestId: string): string {
  return `${attendanceId}_${assertIdPart(requestId, 'requestId')}`
}
