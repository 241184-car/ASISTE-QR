import type { DemoStartMode } from '@/shared/attendance/rules'

export const ATTENDANCE_RECORD_STATUSES = [
  'presente',
  'tardanza',
  'ausente',
  'justificado',
] as const

export type AttendanceRecordStatus = (typeof ATTENDANCE_RECORD_STATUSES)[number]

export function isAttendanceRecordStatus(value: unknown): value is AttendanceRecordStatus {
  return (
    typeof value === 'string' && (ATTENDANCE_RECORD_STATUSES as readonly string[]).includes(value)
  )
}

export function isDemoMode(value: unknown): value is DemoStartMode {
  return value === 'ahora' || value === 'tardanza' || value === 'cerrado'
}

export type TokenValidation =
  | { ok: true; token: string }
  | { ok: false; message: string; status: number }

export function validateQrToken(value: unknown): TokenValidation {
  const token = typeof value === 'string' ? value.trim() : ''
  if (token.length < 32 || token.length > 200) {
    return { ok: false, message: 'Código QR no válido.', status: 400 }
  }
  return { ok: true, token }
}

export type CredentialValidation =
  | { ok: true; email: string; password: string }
  | { ok: false; message: string; status: number }

export function validateCredentials(
  emailValue: unknown,
  passwordValue: unknown,
): CredentialValidation {
  const email = typeof emailValue === 'string' ? emailValue.trim().toLowerCase() : ''
  const password = typeof passwordValue === 'string' ? passwordValue : ''
  if (!email.includes('@') || password.length < 8) {
    return { ok: false, message: 'Datos de acceso no válidos.', status: 400 }
  }
  return { ok: true, email, password }
}
