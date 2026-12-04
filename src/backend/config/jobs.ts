import { processAttendanceTask } from '@/backend/jobs/process-attendance'

/**
 * Payload's in-process cron only runs in production. In development the
 * administrator triggers the same service through `/api/automation/run`.
 */
export const attendanceAutoRun =
  process.env.NODE_ENV === 'production'
    ? [
        {
          cron: '*/15 * * * * *',
          queue: 'attendance',
          limit: 5,
        },
      ]
    : []

export const jobs = {
  tasks: [processAttendanceTask],
  autoRun: attendanceAutoRun,
  deleteJobOnComplete: true,
}
