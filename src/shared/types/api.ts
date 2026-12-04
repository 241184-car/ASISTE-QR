import type { AppRole } from '@/shared/types/roles'

export type ApiFailure = {
  ok: false
  message: string
  code?: string
}

export type LoginResponse = { ok: true; role: AppRole } | ApiFailure

export type AttendanceRecordStatus = 'presente' | 'tardanza'

export type AttendanceRegisterResponse =
  | {
      ok: true
      message: string
      status: AttendanceRecordStatus
      validationId: string
      registeredAt: string
    }
  | ApiFailure

export type AutomationRunResult = {
  prepared: number
  activated: number
  rotated: number
  closed: number
  skipped: number
  failed: number
}

export type AutomationRunResponse = { ok: true; result: AutomationRunResult } | ApiFailure
