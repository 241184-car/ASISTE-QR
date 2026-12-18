'use client'

import { useActionState } from 'react'
type AttendanceSettingsState = { ok: boolean; message?: string; errors?: Record<string, string> }

type Settings = {
  timezone: string
  presentMinutes: number
  lateMinutes: number
  qrLifetimeSeconds: number
  preparationLeadMinutes: number
  automationEnabled: boolean
}

const initialState: AttendanceSettingsState = { ok: false }

export default function SettingsForm({
  settings,
  updateAttendanceSettings,
}: {
  settings: Settings
  updateAttendanceSettings: (
    previous: AttendanceSettingsState,
    data: FormData,
  ) => Promise<AttendanceSettingsState>
}) {
  const [state, action, pending] = useActionState(updateAttendanceSettings, initialState)

  const fields = [
    {
      name: 'presentMinutes',
      label: 'Ventana de presente',
      suffix: 'minutos',
      value: settings.presentMinutes,
    },
    {
      name: 'lateMinutes',
      label: 'Ventana de tardanza',
      suffix: 'minutos',
      value: settings.lateMinutes,
    },
    {
      name: 'qrLifetimeSeconds',
      label: 'Vigencia del código QR',
      suffix: 'segundos',
      value: settings.qrLifetimeSeconds,
    },
    {
      name: 'preparationLeadMinutes',
      label: 'Preparación anticipada',
      suffix: 'minutos',
      value: settings.preparationLeadMinutes,
    },
  ]

  return (
    <form action={action} className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#1769AA]">
          Reglas oficiales
        </p>
        <h2 className="mt-2 text-xl font-extrabold">Automatización de asistencia</h2>
        <p className="mt-2 text-sm text-slate-500">
          Los cambios se aplican a las nuevas sesiones preparadas por el motor.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((field) => (
          <label key={field.name} className="block">
            <span className="mb-2 block text-sm font-semibold">{field.label}</span>
            <span className="flex items-center rounded-xl border border-slate-200 bg-slate-50 px-4 focus-within:border-[#1769AA] focus-within:ring-4 focus-within:ring-blue-100">
              <input
                name={field.name}
                type="number"
                defaultValue={field.value}
                required
                className="h-12 min-w-0 flex-1 bg-transparent text-sm font-bold outline-none"
              />
              <span className="text-xs font-semibold text-slate-400">{field.suffix}</span>
            </span>
            {state.errors?.[field.name] && (
              <span className="mt-1 block text-xs text-red-600">{state.errors[field.name]}</span>
            )}
          </label>
        ))}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm font-semibold">Zona horaria oficial</p>
          <p className="mt-2 font-extrabold text-[#1769AA]">{settings.timezone}</p>
        </div>
        <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
          <span>
            <span className="block text-sm font-semibold">Motor automático</span>
            <span className="mt-1 block text-xs text-slate-400">Preparación, QR y cierre</span>
          </span>
          <input
            name="automationEnabled"
            type="checkbox"
            defaultChecked={settings.automationEnabled}
            className="size-5 accent-[#1769AA]"
          />
        </label>
      </div>
      {state.message && (
        <p
          className={`mt-5 rounded-xl border px-4 py-3 text-sm font-semibold ${
            state.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="mt-6 rounded-xl bg-[#1769AA] px-5 py-3 text-sm font-bold text-white shadow-md hover:bg-[#125b95] disabled:opacity-60"
      >
        {pending ? 'Guardando…' : 'Guardar configuración'}
      </button>
    </form>
  )
}
