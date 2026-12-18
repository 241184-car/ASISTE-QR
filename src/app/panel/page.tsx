import RouteGuard from '@/frontend/modules/authentication/components/route-guard'
import PanelContent from '@/frontend/modules/admin/components/panel-content'

export default function PanelPage() {
  return (
    <RouteGuard allow={['administrador', 'docente', 'estudiante']}>
      <PanelContent />
    </RouteGuard>
  )
}
