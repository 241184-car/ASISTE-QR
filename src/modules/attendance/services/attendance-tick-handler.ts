import 'server-only'
import { NextResponse } from 'next/server'
import {
  executeAttendanceTick,
  type AttendanceTickRunner,
} from '@/modules/attendance/services/attendance-tick-endpoint'

export function createAttendanceTickHandler(
  runTick?: AttendanceTickRunner,
): (request: Request) => Promise<NextResponse> {
  return async function handleAttendanceTick(request: Request) {
    const result = await executeAttendanceTick(request, runTick)
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { 'Cache-Control': 'private, no-store' },
    })
  }
}
