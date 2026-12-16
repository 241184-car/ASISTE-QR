export const ADMIN_RESOURCES = [
  'users',
  'students',
  'teachers',
  'courses',
  'enrollments',
  'notifications',
  'settings',
] as const
export type AdminResource = (typeof ADMIN_RESOURCES)[number]

export function isAdminResource(value: unknown): value is AdminResource {
  return ADMIN_RESOURCES.some((resource) => resource === value)
}

export type AdminRow = {
  id: string
  title: string
  detail: string
  status?: string
  role?: string
  code?: string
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
