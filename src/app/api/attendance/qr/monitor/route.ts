import { NextResponse } from 'next/server'
import { HttpError } from '@/backend/lib/firebase/server-auth'
import { verifyQrStaff } from '@/backend/modules/attendance/services/qr-access'
import { readQrMonitor } from '@/backend/modules/attendance/services/qr-monitor'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

function failure(error: unknown) {
  if (error instanceof HttpError) {
    return json({ message: error.message, code: error.code }, error.status)
  }
  return json({ message: 'No se pudo consultar el monitor QR.' }, 500)
}

export async function GET(request: Request) {
  try {
    const actor = await verifyQrStaff(request)
    return json(await readQrMonitor(actor))
  } catch (error) {
    return failure(error)
  }
}
