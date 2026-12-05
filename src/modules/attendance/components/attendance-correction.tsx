'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

export default function AttendanceCorrection({
  id,
  status,
  correctAttendance,
}: {
  id: string
  status: string
  correctAttendance: (id: string, status: string) => Promise<{ ok: boolean; message: string }>
}) {
  const router = useRouter()
  const [value, setValue] = useState(status)
  const [message, setMessage] = useState('')
  const [pending, startTransition] = useTransition()

  return (
    <div className="flex items-center gap-2">
      <select
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold outline-none"
      >
        <option value="presente">Presente</option>
        <option value="tardanza">Tardanza</option>
        <option value="ausente">Ausente</option>
        <option value="justificado">Justificado</option>
      </select>
      <button
        type="button"
        disabled={pending || value === status}
        title={message}
        onClick={() =>
          startTransition(async () => {
            const result = await correctAttendance(id, value)
            setMessage(result.message)
            if (result.ok) router.refresh()
          })
        }
        className="h-9 rounded-lg bg-[#1769AA] px-3 text-xs font-bold text-white disabled:opacity-40"
      >
        {pending ? '…' : 'Guardar'}
      </button>
    </div>
  )
}
