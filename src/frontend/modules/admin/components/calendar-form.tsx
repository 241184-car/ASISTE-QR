'use client'

import { useActionState } from 'react'
type CalendarState = { ok: boolean; message?: string }

const initialState: CalendarState = { ok: false }

export default function CalendarForm({
  createCalendarException,
}: {
  createCalendarException: (previous: CalendarState, data: FormData) => Promise<CalendarState>
}) {
  const [state, action, pending] = useActionState(createCalendarException, initialState)

  return (
    <form action={action} className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-extrabold">Calendario y días no laborables</h2>
      <p className="mt-2 text-sm text-slate-500">
        Las sesiones omitidas por estas reglas nunca generan ausencias.
      </p>
      <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_1.5fr_auto]">
        <input
          name="date"
          type="date"
          required
          className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-[#1769AA]"
        />
        <select
          name="kind"
          className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-[#1769AA]"
        >
          <option value="feriado">Feriado</option>
          <option value="cancelacion">Cancelación</option>
          <option value="suspension">Suspensión</option>
        </select>
        <input
          name="reason"
          required
          placeholder="Motivo"
          className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm outline-none focus:border-[#1769AA]"
        />
        <button
          type="submit"
          disabled={pending}
          className="h-11 rounded-xl bg-[#102A43] px-4 text-sm font-bold text-white disabled:opacity-60"
        >
          {pending ? 'Guardando…' : 'Agregar'}
        </button>
      </div>
      {state.message && (
        <p
          className={`mt-4 text-sm font-semibold ${state.ok ? 'text-emerald-600' : 'text-red-600'}`}
        >
          {state.message}
        </p>
      )}
    </form>
  )
}
