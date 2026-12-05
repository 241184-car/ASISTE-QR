import RouteGuard from '@/modules/authentication/components/route-guard'
import PanelContent from '@/modules/admin/components/panel-content'

export default function PanelPage() {
  return (
    <RouteGuard allow={['administrador', 'docente', 'estudiante']}>
      <PanelContent />
    </RouteGuard>
  )
}
