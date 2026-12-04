'use client'

import { resetPasswordAction } from '@/app/(frontend)/actions/auth'
import Link from 'next/link'
import { useActionState } from 'react'

export default function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPasswordAction.bind(null, token), {})

  return (
    <main className="grid min-h-screen place-items-center bg-[#F3F6F9] px-6 py-10">
      <form action={action} className="w-full max-w-md space-y-5">
        <h1 className="text-3xl font-extrabold text-[#102A43]">Restablecer contraseña</h1>
        <label className="block font-semibold text-[#102A43]">
          Nueva contraseña
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            className="mt-2 block w-full rounded-xl border border-slate-300 bg-white p-3"
          />
        </label>
        <label className="block font-semibold text-[#102A43]">
          Confirma tu nueva contraseña
          <input
            name="confirmation"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            className="mt-2 block w-full rounded-xl border border-slate-300 bg-white p-3"
          />
        </label>
        {state.error && (
          <p role="alert" className="text-sm text-red-700">
            {state.error}
          </p>
        )}
        <button
          disabled={pending}
          className="w-full rounded-xl bg-[#1769AA] px-4 py-3 font-semibold text-white disabled:opacity-60"
        >
          {pending ? 'Guardando…' : 'Guardar contraseña'}
        </button>
        <Link href="/login" className="block text-center text-sm font-semibold text-[#1769AA]">
          Volver al inicio de sesión
        </Link>
      </form>
    </main>
  )
}
