'use client'

import { useCallback } from 'react'
import { useAuth } from '@/modules/authentication/components/auth-provider'
import SessionSummary from '@/modules/authentication/components/session-summary'
import AdminPanel from './admin-panel'
import TeacherPanel from '@/modules/teacher/components/teacher-panel'
import StudentPanel from '@/modules/student/components/student-panel'

export default function PanelContent() {
  const { user, profile } = useAuth()
  const token = useCallback(() => {
    if (!user) throw new Error('Inicia sesión para continuar.')
    return user.getIdToken()
  }, [user])

  if (user && profile?.role === 'administrador') {
    return <AdminPanel key={user.uid} token={token} />
  }
  if (user && profile?.role === 'docente') {
    return <TeacherPanel key={user.uid} token={token} />
  }
  if (user && profile?.role === 'estudiante') {
    return <StudentPanel key={user.uid} token={token} />
  }
  return <SessionSummary />
}
