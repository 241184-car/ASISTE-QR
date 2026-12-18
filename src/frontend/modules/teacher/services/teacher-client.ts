'use client'

import type {
  TeacherActionResponse,
  TeacherPanelSnapshot,
  TeacherSessionDetail,
} from '@/shared/contracts/teacher'

export type TokenProvider = () => Promise<string>

type ErrorBody = { message?: string }

async function request<T>(token: TokenProvider, query = '', body?: Record<string, unknown>) {
  const response = await fetch('/api/teacher/panel' + query, {
    cache: 'no-store',
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + (await token()),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const payload = (await response.json().catch(() => ({}))) as T & ErrorBody
  if (!response.ok) {
    throw new Error(payload.message || 'No se pudo completar la solicitud.')
  }
  return payload as T
}

export function fetchTeacherPanel(token: TokenProvider) {
  return request<TeacherActionResponse>(token, '', { action: 'prepare-sessions' }).then(() =>
    request<TeacherPanelSnapshot>(token),
  )
}

export function fetchTeacherSession(token: TokenProvider, sessionId: string) {
  return request<TeacherSessionDetail>(token, '?' + new URLSearchParams({ sessionId }))
}

export function runTeacherAction(token: TokenProvider, body: Record<string, unknown>) {
  return request<TeacherActionResponse>(token, '', body)
}
