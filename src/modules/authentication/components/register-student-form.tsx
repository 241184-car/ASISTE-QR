'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { unavailableAuthAction, type AuthAction } from '../services/auth-form'

const inputClass =
  'mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 focus:border-[#1769AA] focus:outline-none focus:ring-2 focus:ring-blue-100'

export default function RegisterStudentForm({ submit }: { submit?: AuthAction }) {
  const [state, action, pending] = useActionState(submit ?? unavailableAuthAction, {})

  return (
    <main className="grid min-h-screen place-items-center bg-[#F3F6F9] px-5 py-10">
      <section className="w-full max-w-md rounded-3xl border border-slate-100 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-3xl font-extrabold text-[#102A43]">Regístrate en ASISTE QR</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Crea tu cuenta de estudiante. Para marcar asistencia, coordina tu matrícula con un
          administrador.
        </p>
        {state.message ? (
          <p role="status" className="mt-6 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
            {state.message}
          </p>
        ) : (
          <form action={action} className="mt-6">
            {!submit && (
              <p role="status" className="mb-4 text-sm text-slate-600">
                El registro todavía no está habilitado.
              </p>
            )}
            <fieldset disabled={!submit} className="space-y-4">
              <label className="block text-sm font-semibold text-[#102A43]">
                Nombre completo
                <input
                  name="fullName"
                  autoComplete="name"
                  minLength={2}
                  maxLength={120}
                  required
                  className={inputClass}
                />
              </label>
              <label className="block text-sm font-semibold text-[#102A43]">
                Correo
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                  className={inputClass}
                />
              </label>
              <label className="block text-sm font-semibold text-[#102A43]">
                Contraseña
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  className={inputClass}
                />
              </label>
              <label className="block text-sm font-semibold text-[#102A43]">
                Confirma tu contraseña
                <input
                  name="confirmation"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  className={inputClass}
                />
              </label>
              {state.error && (
                <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                  {state.error}
                </p>
              )}
              <button
                disabled={pending}
                className="w-full rounded-xl bg-[#1769AA] px-4 py-3 font-semibold text-white hover:bg-[#125b95] disabled:opacity-60"
              >
                {pending ? 'Creando cuenta…' : 'Crear cuenta'}
              </button>
            </fieldset>
          </form>
        )}
        <Link
          href="/login"
          className="mt-5 block text-center text-sm font-semibold text-[#1769AA] hover:underline"
        >
          {state.message ? 'Iniciar sesión' : 'Ya tengo una cuenta'}
        </Link>
      </section>
    </main>
  )
}
