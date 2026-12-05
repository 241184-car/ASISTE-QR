'use client'

import type { StudentActionResponse, StudentPanelSnapshot } from '../student-data'

export type TokenProvider = () => Promise<string>

type ErrorBody = { message?: string }

async function request<T>(token: TokenProvider, body?: Record<string, unknown>) {
  const response = await fetch('/api/student/panel', {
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

export function fetchStudentPanel(token: TokenProvider) {
  return request<StudentPanelSnapshot>(token)
}

export function runStudentAction(token: TokenProvider, body: Record<string, unknown>) {
  return request<StudentActionResponse>(token, body)
}
