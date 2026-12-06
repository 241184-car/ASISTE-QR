import type { Enrollment } from '@/shared/models/academic'

export function isEnrollmentActiveAt(enrollment: Enrollment, at: Date): boolean {
  const timestamp = at.getTime()
  if (!Number.isFinite(timestamp)) return false

  return enrollment.activePeriods.some(
    (period) =>
      period.startedAt.getTime() <= timestamp &&
      (period.endedAt === null || timestamp < period.endedAt.getTime()),
  )
}
