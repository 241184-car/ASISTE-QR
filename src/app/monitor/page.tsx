import type { Metadata } from 'next'
import RouteGuard from '@/frontend/modules/authentication/components/route-guard'
import MonitorKiosk from '@/frontend/modules/attendance/components/monitor-kiosk'

export const metadata: Metadata = {
  title: 'Monitor QR | ASISTE QR',
  robots: { index: false, follow: false },
}

export default function MonitorPage() {
  return (
    <RouteGuard allow={['monitor']}>
      <MonitorKiosk />
    </RouteGuard>
  )
}
