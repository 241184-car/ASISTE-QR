'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { DatabaseZap, KeyRound } from 'lucide-react'
import { seedDemoData, type DemoSeedState } from '@/app/(frontend)/actions/demo-seed'

export default function DemoSeed() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [state, setState] = useState<DemoSeedState | null>(null)

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 shadow-sm">
      <div className="flex items-start gap-4">
        <div className="rounded-xl bg-amber-100 p-3 text-amber-700">
          <DatabaseZap className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-700">
            Solo para demostración
          </p>
          <h2 className="mt-1 text-lg font-extrabold text-[#102A43]">Datos y cuentas DEMO</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Crea (si no existen) un administrador, un docente, un estudiante, un curso, un horario y
            una matrícula de ejemplo. No modifica registros existentes.
          </p>
        </div>
      </div>

      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm('¿Cargar los datos DEMO? No se borrará ningún registro existente.')) {
            return
          }
          startTransition(async () => {
            const result = await seedDemoData()
            setState(result)
            if (result.ok) router.refresh()
          })
        }}
        className="mt-5 rounded-xl bg-amber-600 px-5 py-3 text-sm font-bold text-white shadow-md hover:bg-amber-700 disabled:opacity-60"
      >
        {pending ? 'Cargando datos DEMO…' : 'Cargar datos DEMO'}
      </button>

      {state && (
        <div className="mt-4 space-y-3">
          <p
            className={`rounded-xl border px-4 py-3 text-sm font-semibold ${
              state.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {state.message}
          </p>
          {state.credentials && (
            <div className="rounded-xl border border-amber-200 bg-white p-4">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700">
                <KeyRound className="size-4" /> Cuentas DEMO
              </p>
              <ul className="mt-3 space-y-1 text-sm text-slate-600">
                {state.credentials.map((credential) => (
                  <li key={credential.email}>
                    <span className="font-bold">{credential.role}:</span> {credential.email} ·{' '}
                    <span className="font-mono">{credential.password}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-slate-400">
                Si las cuentas ya existían, conservan la contraseña que tenían.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
