'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { User } from 'firebase/auth'
import { isFirebaseConfigured } from '@/frontend/lib/firebase/client'
import {
  loadProfile,
  subscribeToAuth,
  type AppProfile,
} from '@/frontend/modules/authentication/services/auth-client'

type AuthContextValue = {
  user: User | null
  profile: AppProfile | null
  loading: boolean
  configured: boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<AppProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const configured = isFirebaseConfigured()

  const refreshProfile = useCallback(async () => {
    if (!user) return
    const next = await loadProfile(user.uid)
    setProfile(next)
  }, [user])

  useEffect(() => {
    const unsubscribe = subscribeToAuth((state) => {
      setUser(state.user)
      setProfile(state.profile)
      setLoading(false)
    })

    return unsubscribe
  }, [])

  const value = useMemo<AuthContextValue & { refreshProfile: () => Promise<void> }>(
    () => ({ user, profile, loading, configured, refreshProfile }),
    [user, profile, loading, configured, refreshProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth debe usarse dentro de <AuthProvider>.')
  }
  return context as AuthContextValue & { refreshProfile: () => Promise<void> }
}
