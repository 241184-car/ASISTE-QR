'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  confirmReset,
  verifyResetCode,
} from '@/frontend/modules/authentication/services/auth-client'

export default function ResetPasswordForm({ oobCode }: { oobCode: string | null }) {
  const [checking, setChecking] = useState(true)
  const [email, setEmail] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!oobCode) {
      setChecking(false)
      setError('Falta el código de recuperación en el enlace.')
      return
    }

    let active = true
    void verifyResetCode(oobCode)
      .then((value) => {
        if (active) setEmail(value)
      })
      .finally(() => {
        if (active) setChecking(false)
      })

    return () => {
      active = false
    }
  }, [oobCode])

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!oobCode) return

    const data = new FormData(event.currentTarget)
    const password = String(data.get('password') ?? '')
    const confirmation = String(data.get('confirmation') ?? '')

    setError('')
    setMessage('')

    if (password !== confirmation) {
      setError('Las contraseñas no coinciden.')
      return
    }

    setPending(true)
    void confirmReset(oobCode, password)
      .then((result) => {
        if (!result.ok) {
          setError(result.error)
          return
        }
        setMessage('Contraseña actualizada. Ya puedes iniciar sesión.')
      })
      .finally(() => setPending(false))
  }

  const invalid = !checking && !email && !message

  return (
    <main className="grid min-h-screen place-items-center bg-[#F3F6F9] px-6 py-10">
      <form method="post" onSubmit={handleSubmit} className="w-full max-w-md">
        <h1 className="text-3xl font-extrabold text-[#102A43]">Restablecer contraseña</h1>

        {checking && (
          <p role="status" className="mt-4 text-sm text-slate-600">
            Validando el enlace…
          </p>
        )}

        {email && (
          <p role="status" className="mt-3 text-sm text-slate-600">
            Cuenta: <strong>{email}</strong>
          </p>
        )}

        {invalid && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error || 'El enlace no es válido o expiró. Solicita uno nuevo.'}
          </p>
        )}

        {message ? (
          <p role="status" className="mt-6 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
            {message}
          </p>
        ) : (
          <fieldset disabled={!email || pending} className="mt-6 space-y-5">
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
            {error && email && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button
              disabled={pending}
              className="w-full rounded-xl bg-[#1769AA] px-4 py-3 font-semibold text-white disabled:opacity-60"
            >
              {pending ? 'Guardando…' : 'Guardar contraseña'}
            </button>
          </fieldset>
        )}

        <Link href="/login" className="mt-6 block text-center text-sm font-semibold text-[#1769AA]">
          Volver al inicio de sesión
        </Link>
      </form>
    </main>
  )
}
