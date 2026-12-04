'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

export default function AutomationRecovery() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState('')

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const response = await fetch('/api/automation/run', { method: 'POST' })
            const body = (await response.json()) as {
              ok: boolean
              message?: string
              result?: Record<string, number>
            }
            setMessage(
              body.ok
                ? `Recuperación completada: ${body.result?.prepared || 0} preparadas, ${body.result?.closed || 0} cerradas.`
                : body.message || 'No se pudo ejecutar.',
            )
            if (body.ok) router.refresh()
          })
        }
        className="rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
      >
        {pending ? 'Ejecutando…' : 'Ejecutar recuperación ahora'}
      </button>
      {message && <p className="text-xs text-slate-500">{message}</p>}
    </div>
  )
}
