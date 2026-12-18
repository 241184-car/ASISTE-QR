'use client'

import Link from 'next/link'
import { useState } from 'react'
import {
  registerStudent,
  validateStudentRegistration,
} from '@/frontend/modules/authentication/services/auth-client'

const inputClass =
  'mt-2 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 focus:border-[#1769AA] focus:outline-none focus:ring-2 focus:ring-blue-100'

export default function RegisterStudentForm() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const input = {
      fullName: String(data.get('fullName') ?? ''),
      email: String(data.get('email') ?? ''),
      code: String(data.get('code') ?? ''),
      program: String(data.get('program') ?? ''),
      password: String(data.get('password') ?? ''),
      confirmation: String(data.get('confirmation') ?? ''),
    }

    setError('')
    setMessage('')

    const validation = validateStudentRegistration(input)
    if (validation) {
      setError(validation)
      return
    }

    setPending(true)
    void registerStudent(input)
      .then((result) => {
        if (!result.ok) {
          setError(result.error)
          return
        }
        setMessage(
          'Cuenta creada. Revisa tu correo institucional para verificar la dirección antes de iniciar sesión.',
        )
      })
      .finally(() => setPending(false))
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#F3F6F9] px-5 py-10">
      <section className="w-full max-w-md rounded-3xl border border-slate-100 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-3xl font-extrabold text-[#102A43]">Regístrate en ASISTE QR</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Crea tu cuenta de estudiante con tu código institucional y carrera. Un administrador te
          matriculará en tus cursos para que puedas marcar asistencia.
        </p>
        {message ? (
          <p role="status" className="mt-6 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
            {message}
          </p>
        ) : (
          <form method="post" onSubmit={handleSubmit} className="mt-6">
            <fieldset disabled={pending} className="space-y-4">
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
                Código institucional
                <input
                  name="code"
                  maxLength={40}
                  required
                  placeholder="Ej. 241184"
                  className={inputClass}
                />
              </label>
              <label className="block text-sm font-semibold text-[#102A43]">
                Programa o carrera
                <input
                  name="program"
                  minLength={2}
                  maxLength={120}
                  required
                  placeholder="Ej. Ingeniería de Sistemas"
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
              {error && (
                <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                  {error}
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
          {message ? 'Iniciar sesión' : 'Ya tengo una cuenta'}
        </Link>
      </section>
    </main>
  )
}
