import { createAttendanceTickHandler } from '@/backend/modules/attendance/services/attendance-tick-handler'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = createAttendanceTickHandler()
