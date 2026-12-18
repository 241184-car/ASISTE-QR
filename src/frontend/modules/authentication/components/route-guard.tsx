'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Loader2, MailWarning, ShieldAlert, ShieldX } from 'lucide-react'
import { useAuth } from '@/frontend/modules/authentication/components/auth-provider'
import {
  refreshVerification,
  resendVerification,
  signOutApp,
} from '@/frontend/modules/authentication/services/auth-client'
import type { AppRole } from '@/shared/types/roles'

const shell = 'grid min-h-screen place-items-center bg-[#F3F6F9] px-6'

function Notice({
  icon,
  title,
  message,
  children,
}: {
  icon: React.ReactNode
  title: string
  message: string
  children?: React.ReactNode
}) {
  return (
    <main className={shell}>
      <section className="w-full max-w-md rounded-3xl border border-slate-100 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-blue-50 text-[#1769AA]">
          {icon}
        </div>
        <h1 className="mt-4 text-2xl font-extrabold text-[#102A43]">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">{message}</p>
        {children}
      </section>
    </main>
  )
}

export default function RouteGuard({
  allow,
  children,
}: {
  allow: readonly AppRole[]
  children: React.ReactNode
}) {
  const router = useRouter()
  const { user, profile, loading, configured, refreshProfile } = useAuth()
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')

  const redirectToMonitor =
    profile?.role === 'monitor' && profile.status === 'activo' && !allow.includes('monitor')
  const monitorWithoutEmailVerification = profile?.role === 'monitor' && profile.status === 'activo'

  useEffect(() => {
    if (!loading && configured && !user) {
      router.replace('/login')
    }
  }, [configured, loading, router, user])

  useEffect(() => {
    if (redirectToMonitor) {
      router.replace('/monitor')
    }
  }, [redirectToMonitor, router])

  if (!configured) {
    return (
      <Notice
        icon={<ShieldAlert className="size-6" />}
        title="Firebase no está configurado"
        message="Completa las variables NEXT_PUBLIC_FIREBASE_* en .env.local y reinicia el servidor."
      />
    )
  }

  if (loading) {
    return (
      <main className={shell}>
        <p className="flex items-center gap-3 text-sm font-semibold text-slate-600">
          <Loader2 className="size-5 animate-spin text-[#1769AA]" /> Verificando tu sesión…
        </p>
      </main>
    )
  }

  if (!user) {
    return (
      <main className={shell}>
        <p className="text-sm font-semibold text-slate-600">Redirigiendo al inicio de sesión…</p>
      </main>
    )
  }

  if (!user.emailVerified && !monitorWithoutEmailVerification) {
    return (
      <Notice
        icon={<MailWarning className="size-6" />}
        title="Verifica tu correo"
        message={`Enviamos un enlace de verificación a ${user.email ?? 'tu correo'}. Debes verificarlo antes de entrar al panel.`}
      >
        <div className="mt-6 space-y-3">
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setPending(true)
              setNotice('')
              void refreshVerification()
                .then((verified) => {
                  if (!verified) setNotice('Aún no aparece verificado. Revisa tu bandeja y spam.')
                })
                .finally(() => setPending(false))
            }}
            className="w-full rounded-xl bg-[#1769AA] px-5 py-3 text-sm font-bold text-white hover:bg-[#125b95] disabled:opacity-60"
          >
            {pending ? 'Comprobando…' : 'Ya verifiqué mi correo'}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setPending(true)
              setNotice('')
              void resendVerification()
                .then((result) => setNotice(result.ok ? 'Correo reenviado.' : result.error))
                .finally(() => setPending(false))
            }}
            className="w-full rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            Reenviar verificación
          </button>
          <button
            type="button"
            onClick={() => void signOutApp()}
            className="w-full text-center text-sm font-semibold text-slate-500 hover:underline"
          >
            Cerrar sesión
          </button>
        </div>
        {notice && <p className="mt-4 text-sm font-semibold text-slate-600">{notice}</p>}
      </Notice>
    )
  }

  if (!profile) {
    return (
      <Notice
        icon={<ShieldX className="size-6" />}
        title="Perfil incompleto"
        message="Tu cuenta existe, pero no tiene un perfil con rol asignado. Un administrador debe completarlo."
      >
        <div className="mt-6 space-y-3">
          <button
            type="button"
            onClick={() => void refreshProfile()}
            className="w-full rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            Volver a comprobar
          </button>
          <button
            type="button"
            onClick={() => void signOutApp()}
            className="w-full text-center text-sm font-semibold text-slate-500 hover:underline"
          >
            Cerrar sesión
          </button>
          <Link href="/login" className="block text-center text-sm font-semibold text-[#1769AA]">
            Ir al inicio de sesión
          </Link>
        </div>
      </Notice>
    )
  }

  if (profile.status === 'pendiente') {
    return (
      <Notice
        icon={<ShieldX className="size-6" />}
        title="Cuenta pendiente de aprobación"
        message={
          profile.role === 'docente'
            ? 'Tu cuenta docente está pendiente de revisión. Un administrador debe aprobarla antes de que puedas acceder a las funciones docentes.'
            : 'Tu cuenta está pendiente de aprobación por un administrador.'
        }
      >
        <button
          type="button"
          onClick={() => void signOutApp()}
          className="mt-6 w-full rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
        >
          Cerrar sesión
        </button>
      </Notice>
    )
  }

  if (profile.status !== 'activo') {
    return (
      <Notice
        icon={<ShieldX className="size-6" />}
        title="Cuenta inactiva"
        message="Tu cuenta está deshabilitada. Contacta al administrador del sistema."
      >
        <button
          type="button"
          onClick={() => void signOutApp()}
          className="mt-6 w-full rounded-xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
        >
          Cerrar sesión
        </button>
      </Notice>
    )
  }

  if (!allow.includes(profile.role)) {
    if (redirectToMonitor) {
      return (
        <main className={shell}>
          <p className="text-sm font-semibold text-slate-600">Redirigiendo al monitor de sala…</p>
        </main>
      )
    }
    return (
      <Notice
        icon={<ShieldX className="size-6" />}
        title="Acceso restringido"
        message="Tu rol no tiene permiso para esta sección."
      >
        <Link
          href="/panel"
          className="mt-6 inline-block rounded-xl bg-[#1769AA] px-5 py-3 text-sm font-bold text-white hover:bg-[#125b95]"
        >
          Volver al panel
        </Link>
      </Notice>
    )
  }

  return <>{children}</>
}
