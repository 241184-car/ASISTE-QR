import { redirect } from 'next/navigation'
import PanelApp from '@/frontend/features/dashboard/panel-app'
import { appAuth } from '@/backend/auth/app-auth'
import { getDashboardData } from '@/backend/services/dashboard-service'

export default async function PanelPage() {
  const user = await appAuth.currentUser()
  if (!user) redirect('/login')

  const data = await getDashboardData(user)
  return <PanelApp data={data} />
}
