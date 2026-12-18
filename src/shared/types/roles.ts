export const APP_ROLES = ['administrador', 'docente', 'estudiante', 'monitor'] as const

export type AppRole = (typeof APP_ROLES)[number]

export const STAFF_ROLES: readonly AppRole[] = ['administrador', 'docente']

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === 'string' && (APP_ROLES as readonly string[]).includes(value)
}

export function isStaffRole(value: unknown) {
  return isAppRole(value) && STAFF_ROLES.includes(value)
}

export function isAdminRole(value: unknown) {
  return value === 'administrador'
}
