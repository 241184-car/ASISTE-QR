'use client'

import { useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/frontend/modules/authentication/components/auth-provider'
import SessionSummary from '@/frontend/modules/authentication/components/session-summary'
import AdminPanel from './admin-panel'
import TeacherPanel from '@/frontend/modules/teacher/components/teacher-panel'
import StudentPanel from '@/frontend/modules/student/components/student-panel'

export default function PanelContent() {
  const router = useRouter()
  const { user, profile } = useAuth()
  const token = useCallback(() => {
    if (!user) throw new Error('Inicia sesión para continuar.')
    return user.getIdToken()
  }, [user])

  useEffect(() => {
    if (profile?.role === 'monitor') router.replace('/monitor')
  }, [profile?.role, router])

  if (user && profile?.role === 'administrador') {
    return <AdminPanel key={user.uid} token={token} />
  }
  if (user && profile?.role === 'docente') {
    return <TeacherPanel key={user.uid} token={token} />
  }
  if (user && profile?.role === 'estudiante') {
    return <StudentPanel key={user.uid} token={token} />
  }
  if (user && profile?.role === 'monitor') {
    return (
      <main className="grid min-h-screen place-items-center bg-[#F3F6F9] px-6">
        <p className="text-sm font-semibold text-slate-600">Redirigiendo al monitor de sala…</p>
      </main>
    )
  }
  return <SessionSummary />
}
