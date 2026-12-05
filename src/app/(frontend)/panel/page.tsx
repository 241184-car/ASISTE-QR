import RouteGuard from '@/modules/authentication/components/route-guard'
import SessionSummary from '@/modules/authentication/components/session-summary'

export default function PanelPage() {
  return (
    <RouteGuard allow={['administrador', 'docente', 'estudiante']}>
      <SessionSummary />
    </RouteGuard>
  )
}
