/**
 * Canonical attendance defaults shared by the UI and the automation service.
 *
 * The timezone and day-name constants are owned by `@/shared/attendance/rules`
 * because that module must stay self-contained for the Node test runner.
 */
export const ATTENDANCE_DEFAULTS = {
  timezone: 'America/Lima',
  presentMinutes: 10,
  lateMinutes: 10,
  qrLifetimeSeconds: 30,
  preparationLeadMinutes: 10,
} as const
