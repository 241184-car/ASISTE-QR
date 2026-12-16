import { classifyAttendance } from './rules'

export type QrScanTimingResult =
  | { ok: true; classification: 'presente' | 'tardanza' }
  | { ok: false; reason: 'not-started' | 'block-closed' | 'window-closed' }

/**
 * Evalúa si un bloque permite registrar asistencia en el instante dado.
 * El fin del bloque (`closesAt`) bloquea aunque la ventana 0-20 siga abierta.
 */
export function evaluateQrScanTiming(input: {
  startsAt: Date
  closesAt: Date
  now: Date
  presentMinutes: number
  lateMinutes: number
}): QrScanTimingResult {
  const nowMs = input.now.getTime()
  const startsMs = input.startsAt.getTime()
  const closesMs = input.closesAt.getTime()

  if (!Number.isFinite(nowMs) || !Number.isFinite(startsMs) || nowMs < startsMs) {
    return { ok: false, reason: 'not-started' }
  }
  if (!Number.isFinite(closesMs) || nowMs >= closesMs) {
    return { ok: false, reason: 'block-closed' }
  }

  const classification = classifyAttendance(
    input.startsAt,
    input.now,
    input.presentMinutes,
    input.lateMinutes,
  )
  if (classification === 'not_started') {
    return { ok: false, reason: 'not-started' }
  }
  if (classification === 'cerrado') {
    return { ok: false, reason: 'window-closed' }
  }
  return { ok: true, classification }
}
