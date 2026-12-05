'use client'

import Link from 'next/link'
import { useActionState, useState } from 'react'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import { unavailableAuthAction, type AuthAction, type AuthState } from '../services/auth-form'

const initialState: AuthState = {}

export default function LoginForm({
  login,
  recover,
}: {
  login?: AuthAction
  recover?: AuthAction
}) {
  const [showPassword, setShowPassword] = useState(false)
  const [forgot, setForgot] = useState(false)
  const submit = forgot ? recover : login
  const [state, action, pending] = useActionState(submit ?? unavailableAuthAction, initialState)

  return (
    <div className="w-full max-w-md">
      <div className="mb-8">
        <div className="mb-7 flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-[#1769AA] font-black text-white shadow-lg shadow-blue-900/20">
            AQ
          </div>
          <div>
            <p className="text-xl font-extrabold tracking-tight text-[#102A43]">
              ASISTE <span className="text-[#1769AA]">QR</span>
            </p>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
              Universidad Nacional Micaela Bastidas
            </p>
          </div>
        </div>
        <p className="mb-2 text-sm font-bold uppercase tracking-[0.14em] text-[#1769AA]">
          Plataforma académica
        </p>
        <h1 className="text-3xl font-extrabold tracking-tight text-[#102A43]">
          {forgot ? 'Recupera tu acceso' : 'Bienvenido de nuevo'}
        </h1>
        <p className="mt-3 leading-6 text-slate-500">
          {forgot
            ? 'Ingresa tu correo institucional para solicitar el enlace de recuperación.'
            : 'Ingresa con tu cuenta institucional para gestionar tu asistencia.'}
        </p>
      </div>

      <form action={action}>
        {!submit && (
          <p role="status" className="mb-4 text-sm text-slate-600">
            El acceso con Firebase todavía no está habilitado.
          </p>
        )}
        <fieldset disabled={!submit} className="space-y-5">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-[#102A43]">
              Correo institucional
            </span>
            <span className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 shadow-sm transition focus-within:border-[#1769AA] focus-within:ring-4 focus-within:ring-blue-100">
              <Mail className="size-5 text-slate-400" aria-hidden="true" />
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="usuario@unamba.edu.pe"
                className="h-13 min-w-0 flex-1 bg-transparent text-sm text-[#102A43] outline-none placeholder:text-slate-400"
              />
            </span>
          </label>

          {!forgot && (
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-[#102A43]">Contraseña</span>
              <span className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 shadow-sm transition focus-within:border-[#1769AA] focus-within:ring-4 focus-within:ring-blue-100">
                <LockKeyhole className="size-5 text-slate-400" aria-hidden="true" />
                <input
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="current-password"
                  placeholder="Mínimo 8 caracteres"
                  className="h-13 min-w-0 flex-1 bg-transparent text-sm text-[#102A43] outline-none placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-[#1769AA]"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                </button>
              </span>
            </label>
          )}

          {state.error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {state.error}
            </p>
          )}
          {state.message && (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              {state.message}
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="flex h-13 w-full items-center justify-center gap-2 rounded-xl bg-[#1769AA] px-5 text-sm font-bold text-white shadow-lg shadow-blue-900/15 transition hover:bg-[#125b95] disabled:cursor-wait disabled:opacity-60"
          >
            {pending ? 'Procesando…' : forgot ? 'Solicitar recuperación' : 'Iniciar sesión'}
            {!pending && <ArrowRight className="size-4" aria-hidden="true" />}
          </button>
        </fieldset>
      </form>

      <button
        type="button"
        onClick={() => setForgot((value) => !value)}
        className="mt-5 w-full text-center text-sm font-semibold text-[#1769AA] hover:underline"
      >
        {forgot ? 'Volver al inicio de sesión' : '¿Olvidaste tu contraseña?'}
      </button>
      {!forgot && (
        <p className="mt-4 text-center text-sm text-slate-600">
          ¿Aún no tienes cuenta?{' '}
          <Link href="/registro" className="font-semibold text-[#1769AA] hover:underline">
            Registrarse
          </Link>
        </p>
      )}
    </div>
  )
}
