import { createAttendanceTickHandler } from '@/backend/modules/attendance/services/attendance-tick-handler'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const handleAttendanceTick = createAttendanceTickHandler()

// Vercel Cron invoca los endpoints programados con GET; los schedulers
// externos pueden seguir usando POST con el mismo Bearer.
export const GET = handleAttendanceTick
export const POST = handleAttendanceTick
