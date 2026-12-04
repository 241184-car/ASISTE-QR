import { redirect } from 'next/navigation'
import { appAuth } from '@/backend/auth/app-auth'

export default async function HomePage() {
  const user = await appAuth.currentUser()
  redirect(user ? '/panel' : '/login')
}
