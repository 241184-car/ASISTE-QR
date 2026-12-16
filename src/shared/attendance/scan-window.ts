import { classifyAttendance } from './rules'

export type QrScanTimingResult =
  | { ok: true; classification: 'presente' | 'tardanza' }
  | { ok: false; reason: 'not-started' | 'block-closed' | 'window-closed' }

export function effectiveQrCloseMs(
  registrationClosesAt: Date | string,
  closesAt?: Date | string | null,
): number {
  const registration =
    registrationClosesAt instanceof Date
      ? registrationClosesAt.getTime()
      : new Date(registrationClosesAt).getTime()
  const blockClose =
    closesAt === undefined || closesAt === null
      ? Number.NaN
      : closesAt instanceof Date
        ? closesAt.getTime()
        : new Date(closesAt).getTime()
  if (!Number.isFinite(registration)) return blockClose
  if (!Number.isFinite(blockClose)) return registration
  return Math.min(registration, blockClose)
}

export type QrWindowPhase = 'not-started' | 'open' | 'closed'

/**
 * Deriva el estado de presentación del QR con la hora del servidor y el cierre
 * real del bloque/registro. Evita pedir tokens cuando la ventana ya terminó.
 */
export function qrWindowPhaseAt(input: {
  startsAt: Date | string
  registrationClosesAt: Date | string
  closesAt?: Date | string | null
  now: Date | string
}): QrWindowPhase {
  const nowMs = input.now instanceof Date ? input.now.getTime() : new Date(input.now).getTime()
  const startsMs =
    input.startsAt instanceof Date
      ? input.startsAt.getTime()
      : new Date(input.startsAt).getTime()
  if (!Number.isFinite(nowMs) || !Number.isFinite(startsMs)) return 'closed'
  if (nowMs < startsMs) return 'not-started'
  const effectiveClose = effectiveQrCloseMs(input.registrationClosesAt, input.closesAt)
  if (!Number.isFinite(effectiveClose) || nowMs >= effectiveClose) return 'closed'
  return 'open'
}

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
