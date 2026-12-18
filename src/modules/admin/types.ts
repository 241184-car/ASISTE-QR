export const ADMIN_RESOURCES = [
  'users',
  'students',
  'teachers',
  'courses',
  'enrollments',
  'notifications',
  'schedules',
  'settings',
] as const
export type AdminResource = (typeof ADMIN_RESOURCES)[number]

export function isAdminResource(value: unknown): value is AdminResource {
  return ADMIN_RESOURCES.some((resource) => resource === value)
}

export type AdminSchedule = {
  courseId: string
  dayOfWeek: number
  startTime: string
  endTime: string
  classroom: string
  validFrom: string
  validTo: string | null
}

export type AdminRow = {
  id: string
  title: string
  detail: string
  status?: string
  role?: string
  code?: string
  schedule?: AdminSchedule
}

export type AdminSettings = {
  presentMinutes: number
  lateMinutes: number
  qrWindowSeconds: number
}

export type AdminPageData = {
  rows: AdminRow[]
  nextCursor: string | null
  settings?: AdminSettings | null
}
