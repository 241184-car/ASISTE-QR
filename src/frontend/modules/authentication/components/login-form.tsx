'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
  QrCode,
  ShieldCheck,
} from 'lucide-react'
import { useAuth } from '@/frontend/modules/authentication/components/auth-provider'
import { sendReset, signInApp } from '@/frontend/modules/authentication/services/auth-client'

/**
 * Formulario de acceso a ASISTE QR.
 *
 * La tarjeta usa vidrio esmerilado sobre el fondo azul de la página y conserva la lógica
 * original de autenticación: inicio de sesión, recuperación de contraseña, redirección según
 * el perfil y estados de error/carga. Los comentarios por bloque explican la intención de
 * cada zona para facilitar la sustentación del proyecto.
 */
export default function LoginForm() {
  const router = useRouter()
  const { user, profile, loading } = useAuth()
  const [showPassword, setShowPassword] = useState(false)
  const [forgot, setForgot] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  // Si ya existe una sesión activa y verificada, evita mostrar el login y redirige al panel.
  useEffect(() => {
    if (!loading && user && profile) {
      const activeMonitor = profile.role === 'monitor' && profile.status === 'activo'
      if (user.emailVerified || activeMonitor) {
        router.replace(profile.role === 'monitor' ? '/monitor' : '/panel')
      }
    }
  }, [loading, profile, router, user])

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email') ?? '')
    const password = String(data.get('password') ?? '')

    setError('')
    setMessage('')
    setPending(true)

    void (async () => {
      const result = forgot ? await sendReset(email) : await signInApp(email, password)
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (forgot) {
        setMessage('Si el correo existe, recibirás un enlace para restablecer tu contraseña.')
        return
      }
      router.replace('/panel')
    })().finally(() => setPending(false))
  }

  return (
    <div className="login-card-enter relative w-full overflow-hidden rounded-[28px] border border-white/70 bg-white/95 p-6 shadow-[0_32px_80px_-24px_rgba(2,12,27,0.75)] backdrop-blur-xl sm:p-8">
      {/* Línea superior de marca: aporta color y sensación de producto terminado. */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#1769AA] via-sky-400 to-[#1769AA]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 size-40 rounded-full bg-blue-100/70 blur-2xl"
      />

      <div className="relative mb-7 flex items-start justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50/80 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#1769AA]">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            {forgot ? 'Recuperar acceso' : 'Acceso institucional'}
          </span>
          <h1 className="mt-4 text-[1.7rem] font-extrabold leading-tight tracking-tight text-[#102A43] sm:text-3xl">
            {forgot ? 'Recupera tu acceso' : 'Bienvenido de nuevo'}
          </h1>
          <p className="mt-2.5 text-sm leading-6 text-slate-500">
            {forgot
              ? 'Ingresa tu correo institucional para solicitar el enlace de recuperación.'
              : 'Ingresa con tu cuenta institucional para gestionar tu asistencia.'}
          </p>
        </div>
        <div className="hidden size-12 shrink-0 place-items-center rounded-2xl bg-[#102A43] text-white shadow-lg shadow-blue-950/25 sm:grid">
          <QrCode className="size-6" aria-hidden="true" />
        </div>
      </div>

      <form method="post" onSubmit={handleSubmit}>
        <fieldset disabled={pending} className="space-y-5">
          {/* Correo institucional */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label htmlFor="login-email" className="text-sm font-semibold text-[#102A43]">
                Correo institucional
              </label>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                @unamba.edu.pe
              </span>
            </div>
            <div className="group flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 transition focus-within:border-[#1769AA] focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-100/80">
              <Mail
                className="size-5 shrink-0 text-slate-400 transition group-focus-within:text-[#1769AA]"
                aria-hidden="true"
              />
              <input
                id="login-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="usuario@unamba.edu.pe"
                className="h-13 min-w-0 flex-1 bg-transparent text-sm text-[#102A43] outline-none placeholder:text-slate-400"
              />
            </div>
          </div>

          {/* Contraseña con botón para mostrar u ocultar el valor */}
          {!forgot && (
            <div>
              <label
                htmlFor="login-password"
                className="mb-2 block text-sm font-semibold text-[#102A43]"
              >
                Contraseña
              </label>
              <div className="group flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 transition focus-within:border-[#1769AA] focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-100/80">
                <LockKeyhole
                  className="size-5 shrink-0 text-slate-400 transition group-focus-within:text-[#1769AA]"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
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
                  className="rounded-xl p-1.5 text-slate-400 transition hover:bg-blue-50 hover:text-[#1769AA]"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                </button>
              </div>
            </div>
          )}

          {/* Mensajes de error y de éxito con iconos para mejorar la lectura rápida */}
          {error && (
            <p
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}
          {message && (
            <p
              role="status"
              className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-5 text-emerald-700"
            >
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{message}</span>
            </p>
          )}

          {/* Acción principal */}
          <button
            type="submit"
            disabled={pending}
            className="group flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#1769AA] to-[#0f5a94] px-5 text-sm font-bold text-white shadow-[0_16px_32px_-12px_rgba(23,105,170,0.75)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 disabled:cursor-wait disabled:opacity-60"
          >
            {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
            {pending ? 'Procesando…' : forgot ? 'Solicitar recuperación' : 'Iniciar sesión'}
            {!pending && (
              <ArrowRight
                className="size-4 transition group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            )}
          </button>
        </fieldset>
      </form>

      {/* Enlace para alternar entre inicio de sesión y recuperación */}
      <button
        type="button"
        onClick={() => {
          setForgot((value) => !value)
          setError('')
          setMessage('')
        }}
        className="mt-5 w-full text-center text-sm font-semibold text-[#1769AA] underline-offset-4 hover:underline"
      >
        {forgot ? 'Volver al inicio de sesión' : '¿Olvidaste tu contraseña?'}
      </button>

      {!forgot && (
        <div className="mt-6 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3.5 text-center">
          <p className="text-sm text-slate-600">
            ¿Aún no tienes cuenta?{' '}
            <Link
              href="/registro"
              className="font-bold text-[#1769AA] underline-offset-4 hover:underline"
            >
              Registrarse
            </Link>
          </p>
        </div>
      )}

      {/* Pie de tarjeta: refuerza la confianza del usuario antes de iniciar sesión */}
      <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-slate-400">
        <LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />
        <span>Acceso protegido con cuentas institucionales verificadas</span>
      </div>
    </div>
  )
}
