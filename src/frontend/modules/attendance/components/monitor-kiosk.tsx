'use client'

import { useCallback, useEffect, useState } from 'react'
import { LogOut, Maximize2, Minimize2 } from 'lucide-react'
import { useAuth } from '@/frontend/modules/authentication/components/auth-provider'
import { signOutApp } from '@/frontend/modules/authentication/services/auth-client'
import { QrMonitor } from '@/frontend/modules/attendance/components/qr-monitor'

export default function MonitorKiosk() {
  const { user, profile } = useAuth()
  const [fullscreen, setFullscreen] = useState(false)

  const token = useCallback(async () => {
    if (!user) throw new Error('Inicia sesión para continuar.')
    return user.getIdToken()
  }, [user])

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', sync)
    sync()
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined)
      return
    }
    void document.documentElement.requestFullscreen().catch(() => undefined)
  }

  return (
    <main className="min-h-screen bg-[#F3F6F9]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-[#1769AA] font-black text-white shadow-sm">
              AQ
            </span>
            <div>
              <p className="text-lg font-extrabold tracking-tight text-[#102A43]">
                ASISTE <span className="text-[#1769AA]">QR</span>
              </p>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                Monitor de sala
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {profile?.fullName && (
              <span className="hidden text-sm font-semibold text-slate-600 sm:inline">
                {profile.fullName}
              </span>
            )}
            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-[#102A43] hover:bg-slate-50"
            >
              {fullscreen ? (
                <Minimize2 className="size-4" aria-hidden="true" />
              ) : (
                <Maximize2 className="size-4" aria-hidden="true" />
              )}
              {fullscreen ? 'Salir de proyección' : 'Proyectar'}
            </button>
            <button
              type="button"
              onClick={() => void signOutApp()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"
            >
              <LogOut className="size-4" aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>
      <section className="px-4 py-6 sm:px-6">
        <QrMonitor token={token} kiosk />
      </section>
    </main>
  )
}
