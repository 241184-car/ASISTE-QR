'use client'

import { LogOut, ShieldCheck } from 'lucide-react'
import { useAuth } from '@/frontend/modules/authentication/components/auth-provider'
import { signOutApp } from '@/frontend/modules/authentication/services/auth-client'
import type { AppRole } from '@/shared/types/roles'

const roleLabels: Record<AppRole, string> = {
  administrador: 'Administrador general',
  docente: 'Docente',
  estudiante: 'Estudiante',
  monitor: 'Monitor de sala',
}

export default function SessionSummary() {
  const { user, profile } = useAuth()

  if (!user || !profile) return null

  return (
    <main className="grid min-h-screen place-items-center bg-[#F3F6F9] px-6">
      <section className="w-full max-w-xl rounded-3xl border border-slate-100 bg-white p-8 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#1769AA]">
              Sesión verificada
            </p>
            <h1 className="mt-2 text-3xl font-extrabold text-[#102A43]">
              {profile.fullName || user.email}
            </h1>
            <p className="mt-1 text-sm text-slate-500">{profile.email || user.email}</p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
            <ShieldCheck className="size-4" /> {roleLabels[profile.role]}
          </span>
        </div>

        <dl className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <dt className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">UID</dt>
            <dd className="mt-1 break-all font-mono text-xs text-slate-700">{user.uid}</dd>
          </div>
          <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
            <dt className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Estado</dt>
            <dd className="mt-1 text-sm font-semibold text-slate-700">{profile.status}</dd>
          </div>
        </dl>

        <p className="mt-6 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm leading-6 text-slate-600">
          Identidad verificada, rol leído desde Firestore y rutas protegidas. El panel académico ya
          está disponible según tu rol.
        </p>

        <button
          type="button"
          onClick={() => void signOutApp()}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#102A43] px-5 py-3 text-sm font-bold text-white hover:bg-[#0b1f33]"
        >
          <LogOut className="size-4" /> Cerrar sesión
        </button>
      </section>
    </main>
  )
}
