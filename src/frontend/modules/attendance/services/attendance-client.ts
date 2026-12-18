'use client'

import type {
  QrLocationInput,
  QrScanResponse,
  QrTokenResponse,
} from '@/shared/contracts/attendance'

export type QrTokenProvider = () => Promise<string>

export class AttendanceRequestError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'AttendanceRequestError'
    this.status = status
    this.code = code
  }
}

async function request<T>(path: string, token: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  const payload = (await response.json().catch(() => ({}))) as T & {
    message?: string
    code?: string
  }
  if (!response.ok) {
    throw new AttendanceRequestError(
      response.status,
      payload.code || 'request-failed',
      payload.message || 'No se pudo completar la solicitud.',
    )
  }
  return payload as T
}

export async function requestQrToken(
  getToken: QrTokenProvider,
  sessionId: string,
): Promise<QrTokenResponse> {
  return request<QrTokenResponse>('/api/attendance/qr/token', await getToken(), { sessionId })
}

export async function submitQrScan(
  getToken: QrTokenProvider,
  token: string,
  location?: QrLocationInput,
): Promise<QrScanResponse> {
  return request<QrScanResponse>('/api/attendance/qr/scan', await getToken(), {
    token,
    ...(location ? { location } : {}),
  })
}
