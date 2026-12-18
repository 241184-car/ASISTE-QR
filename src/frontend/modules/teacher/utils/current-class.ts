import type { TeacherOccurrenceView } from '@/shared/contracts/teacher'

export type CurrentClassPhase = 'activa' | 'proxima' | 'finalizada' | 'cancelada'

export type CurrentClassState = {
  occurrence: TeacherOccurrenceView
  phase: CurrentClassPhase
  effectiveClosesAt: string
  countdownSeconds: number
}

function toMillis(value: string): number {
  return new Date(value).getTime()
}

export function effectiveOccurrenceCloseMs(
  occurrence: Pick<TeacherOccurrenceView, 'registrationClosesAt' | 'endsAt'>,
): number {
  const registration = toMillis(occurrence.registrationClosesAt)
  const blockEnd = toMillis(occurrence.endsAt)
  if (!Number.isFinite(registration)) return blockEnd
  if (!Number.isFinite(blockEnd)) return registration
  return Math.min(registration, blockEnd)
}

export function occurrencePhase(
  occurrence: Pick<
    TeacherOccurrenceView,
    'status' | 'startsAt' | 'registrationClosesAt' | 'endsAt'
  >,
  nowMs: number,
): CurrentClassPhase {
  if (occurrence.status === 'cancelada') return 'cancelada'
  if (occurrence.status === 'cerrada') return 'finalizada'
  if (!Number.isFinite(nowMs)) {
    if (occurrence.status === 'activa') return 'activa'
    if (occurrence.status === 'programada') return 'proxima'
    return 'finalizada'
  }
  const startsAt = toMillis(occurrence.startsAt)
  const effectiveClose = effectiveOccurrenceCloseMs(occurrence)
  if (!Number.isFinite(startsAt) || !Number.isFinite(effectiveClose)) return 'finalizada'
  if (nowMs < startsAt) return 'proxima'
  if (nowMs < effectiveClose) return 'activa'
  return 'finalizada'
}

function countdownFor(phase: CurrentClassPhase, occurrence: TeacherOccurrenceView, nowMs: number) {
  if (phase === 'activa') {
    return Math.max(0, Math.ceil((effectiveOccurrenceCloseMs(occurrence) - nowMs) / 1000))
  }
  if (phase === 'proxima') {
    return Math.max(0, Math.ceil((toMillis(occurrence.startsAt) - nowMs) / 1000))
  }
  return 0
}

function startMs(occurrence: TeacherOccurrenceView): number {
  const value = toMillis(occurrence.startsAt)
  return Number.isFinite(value) ? value : 0
}

/**
 * Elige la clase relevante de hoy: primero una ocurrencia en curso, luego la
 * próxima y, si ya terminaron todas, la última finalizada. Las canceladas solo
 * se muestran cuando no hay otra clase no cancelada.
 */
export function selectCurrentClass(
  occurrences: readonly TeacherOccurrenceView[],
  nowMs: number,
): CurrentClassState | null {
  if (occurrences.length === 0) return null

  const states: CurrentClassState[] = occurrences.map((occurrence) => {
    const phase = occurrencePhase(occurrence, nowMs)
    return {
      occurrence,
      phase,
      effectiveClosesAt: new Date(effectiveOccurrenceCloseMs(occurrence)).toISOString(),
      countdownSeconds: countdownFor(phase, occurrence, nowMs),
    }
  })

  const active = states
    .filter((state) => state.phase === 'activa')
    .sort((left, right) => startMs(left.occurrence) - startMs(right.occurrence))[0]
  if (active) return active

  const upcoming = states
    .filter((state) => state.phase === 'proxima')
    .sort((left, right) => startMs(left.occurrence) - startMs(right.occurrence))[0]
  if (upcoming) return upcoming

  const finished = states
    .filter((state) => state.phase === 'finalizada')
    .sort((left, right) => startMs(right.occurrence) - startMs(left.occurrence))[0]
  if (finished) return finished

  return (
    states
      .filter((state) => state.phase === 'cancelada')
      .sort((left, right) => startMs(left.occurrence) - startMs(right.occurrence))[0] ?? null
  )
}

export function formatRemaining(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
