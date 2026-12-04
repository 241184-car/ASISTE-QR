import { redirect } from 'next/navigation'
import LoginForm from '@/frontend/features/auth/login-form'
import { appAuth } from '@/backend/auth/app-auth'

export default async function LoginPage() {
  const user = await appAuth.currentUser()
  if (user) redirect('/panel')

  return (
    <main className="grid min-h-screen bg-[#F3F6F9] lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden overflow-hidden bg-[#102A43] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-28 top-20 size-96 rounded-full border border-white/10" />
        <div className="absolute -right-10 top-40 size-60 rounded-full border border-[#50a5e8]/20" />
        <div className="absolute bottom-0 left-0 h-48 w-full bg-[linear-gradient(180deg,transparent,rgba(23,105,170,.2))]" />
        <p className="relative text-sm font-semibold uppercase tracking-[0.18em] text-blue-200">
          Facultad de Ingeniería
        </p>
        <div className="relative max-w-xl">
          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 py-2 text-xs font-bold uppercase tracking-[0.14em] text-blue-100">
            Control inteligente y automatizado
          </div>
          <h2 className="text-5xl font-extrabold leading-[1.08] tracking-tight">
            La asistencia académica, simple y segura.
          </h2>
          <p className="mt-6 max-w-lg text-lg leading-8 text-blue-100/80">
            Sesiones automatizadas, códigos QR dinámicos y reportes confiables para toda la
            comunidad universitaria.
          </p>
        </div>
        <div className="relative grid grid-cols-3 gap-4">
          {[
            ['30 s', 'Renovación QR'],
            ['3 roles', 'Acceso seguro'],
            ['24/7', 'Automatización'],
          ].map(([value, label]) => (
            <div key={label} className="border-l border-white/20 pl-4">
              <p className="text-xl font-extrabold">{value}</p>
              <p className="mt-1 text-xs text-blue-200">{label}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="flex items-center justify-center px-6 py-12 sm:px-12">
        <LoginForm />
      </section>
    </main>
  )
}
