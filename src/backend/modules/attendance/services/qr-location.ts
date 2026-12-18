import 'server-only'
import { HttpError } from '@/backend/lib/firebase/server-auth'
import type { QrLocationInput, QrLocationStatus } from '@/shared/contracts/attendance'

export type QrLocationConfig = {
  latitude: number
  longitude: number
  radiusMeters: number
  mode: 'advisory' | 'enforce'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function numberInRange(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  if (value < min || value > max) return null
  return value
}

/**
 * Configuración opcional de geocerca. Se lee de la sesión y, si no existe, del
 * curso. Sin configuración el GPS queda como señal complementaria.
 */
export function readQrLocationConfig(value: unknown): QrLocationConfig | null {
  if (!isRecord(value)) return null
  const latitude = numberInRange(value.latitude, -90, 90)
  const longitude = numberInRange(value.longitude, -180, 180)
  const radiusMeters = numberInRange(value.radiusMeters, 10, 5000)
  if (latitude === null || longitude === null || radiusMeters === null) return null
  return {
    latitude,
    longitude,
    radiusMeters,
    mode: value.mode === 'enforce' ? 'enforce' : 'advisory',
  }
}

export function parseQrLocationInput(value: unknown): QrLocationInput | null {
  if (value === undefined || value === null) return null
  if (!isRecord(value)) {
    throw new HttpError(400, 'invalid-argument', 'La ubicación enviada no es válida.')
  }
  const latitude = numberInRange(value.latitude, -90, 90)
  const longitude = numberInRange(value.longitude, -180, 180)
  if (latitude === null || longitude === null) {
    throw new HttpError(400, 'invalid-argument', 'Las coordenadas enviadas no son válidas.')
  }
  const accuracy = numberInRange(value.accuracy, 0, 100_000)
  return {
    latitude,
    longitude,
    ...(accuracy !== null ? { accuracy } : {}),
  }
}

function haversineMeters(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
): number {
  const earthRadius = 6_371_000
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180
  const deltaLat = toRadians(to.latitude - from.latitude)
  const deltaLon = toRadians(to.longitude - from.longitude)
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(deltaLon / 2) ** 2
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(a)))
}

export function classifyQrLocation(
  config: QrLocationConfig | null,
  input: QrLocationInput | null,
): { status: QrLocationStatus; accuracyMeters: number | null } {
  if (!config) return { status: 'no_configurado', accuracyMeters: null }
  if (!input) return { status: 'no_disponible', accuracyMeters: null }

  const distance = haversineMeters(config, input)
  const status: QrLocationStatus =
    distance <= config.radiusMeters
      ? 'dentro'
      : distance <= config.radiusMeters * 1.5
        ? 'cerca'
        : 'fuera'

  return {
    status,
    accuracyMeters: input.accuracy === undefined ? null : Math.round(input.accuracy),
  }
}

/** Solo bloquea cuando el curso activa explícitamente el modo `enforce`. */
export function assertQrLocationAllowed(
  config: QrLocationConfig | null,
  status: QrLocationStatus,
): void {
  if (config?.mode === 'enforce' && status !== 'dentro') {
    throw new HttpError(
      403,
      'location-required',
      'Debes estar dentro del aula y compartir tu ubicación para registrar asistencia.',
    )
  }
}
