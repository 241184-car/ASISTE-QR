'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Bell,
  BookOpen,
  ClipboardCheck,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  QrCode,
  RefreshCw,
  UserRound,
  X,
} from 'lucide-react'
import { useAuth } from '@/frontend/modules/authentication/components/auth-provider'
import { signOutApp } from '@/frontend/modules/authentication/services/auth-client'
import type { StudentPanelSnapshot, StudentSection } from '@/shared/contracts/student'
import { fetchStudentPanel, type TokenProvider } from '../services/student-client'
import StudentDashboard from './student-dashboard'
import { CoursesSection } from './student-academics'
import { AttendanceSection } from './student-attendance'
import { ProfileSection } from './student-profile'
import { NotificationsSection } from './student-notifications'
import { QrSection } from './student-qr'
import { Avatar } from './student-ui'
import { ErrorBanner, LoadingBlock } from '@/frontend/modules/teacher/components/ui'

const sections: {
  id: StudentSection
  title: string
  subtitle: string
  icon: typeof LayoutDashboard
}[] = [
  {
    id: 'resumen',
    title: 'Resumen',
    subtitle: 'Tu asistencia, cursos y actividad académica.',
    icon: LayoutDashboard,
  },
  {
    id: 'cursos',
    title: 'Mis cursos',
    subtitle: 'Cursos matriculados, docentes y horarios.',
    icon: BookOpen,
  },
  {
    id: 'asistencia',
    title: 'Mi asistencia',
    subtitle: 'Historial de presentes, tardanzas, ausencias y justificaciones.',
    icon: ClipboardCheck,
  },
  {
    id: 'perfil',
    title: 'Mi perfil',
    subtitle: 'Datos personales y matrícula.',
    icon: UserRound,
  },
  {
    id: 'notificaciones',
    title: 'Notificaciones',
    subtitle: 'Avisos de docentes y comunicados académicos.',
    icon: Bell,
  },
  {
    id: 'qr',
    title: 'Escáner QR',
    subtitle: 'Escanea el código QR de tus sesiones activas.',
    icon: QrCode,
  },
]

export default function StudentPanel({ token }: { token: TokenProvider }) {
  const { user, profile } = useAuth()
  const [section, setSection] = useState<StudentSection>('resumen')
  const [snapshot, setSnapshot] = useState<StudentPanelSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)

  const load = useCallback(
    async (mode: 'initial' | 'refresh' = 'refresh') => {
      if (mode === 'initial') setLoading(true)
      else setRefreshing(true)
      setError('')
      try {
        setSnapshot(await fetchStudentPanel(token))
      } catch (reason) {
        setError(
          reason instanceof Error ? reason.message : 'No se pudo cargar el panel del estudiante.',
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [token],
  )

  useEffect(() => {
    void load('initial')
  }, [load])

  function navigate(next: StudentSection) {
    setSection(next)
    setMenuOpen(false)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const meta = sections.find((item) => item.id === section) ?? sections[0]
  const name = snapshot?.profile?.fullName || profile?.fullName || user?.displayName || 'Estudiante'
  const email = snapshot?.profile?.email || profile?.email || user?.email || 'Cuenta estudiantil'
  const photoUrl = snapshot?.profile?.photoUrl ?? user?.photoURL ?? null
  const unread = snapshot?.stats.unreadNotifications ?? 0

  return (
    <main className="min-h-screen bg-[#F3F6F9] lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      {menuOpen && (
        <button
          type="button"
          aria-label="Cerrar menú"
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside
        id="student-sidebar"
        className={
          'fixed inset-y-0 left-0 z-40 flex w-72 flex-col gap-5 overflow-y-auto bg-[#102A43] p-5 text-white transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 ' +
          (menuOpen ? 'translate-x-0' : '-translate-x-full')
        }
        aria-label="Menú del panel del estudiante"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-[#1769AA] font-black">
              AQ
            </span>
            <span className="text-lg font-extrabold">ASISTE QR</span>
          </div>
          <button
            type="button"
            className="grid size-9 place-items-center rounded-lg text-blue-100 hover:bg-white/10 lg:hidden"
            onClick={() => setMenuOpen(false)}
            aria-label="Cerrar menú"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
          <div className="flex items-center gap-2.5">
            <Avatar name={name} photoUrl={photoUrl} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{name}</p>
              <p className="truncate text-[11px] text-blue-100/70">{email}</p>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="inline-flex rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-400/20">
              Rol estudiante
            </span>
            {snapshot?.profile?.code && snapshot.profile.code !== '—' && (
              <span className="inline-flex rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-blue-100">
                {snapshot.profile.code}
              </span>
            )}
          </div>
        </div>

        <nav className="flex flex-col gap-1" aria-label="Secciones del panel del estudiante">
          {sections.map((item) => {
            const Icon = item.icon
            const active = section === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                className={
                  'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ' +
                  (active ? 'bg-[#1769AA] text-white' : 'text-blue-100 hover:bg-white/10')
                }
                onClick={() => navigate(item.id)}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1">{item.title}</span>
                {item.id === 'notificaciones' && unread > 0 && (
                  <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                    {unread > 99 ? '99+' : unread}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <button
          type="button"
          className="mt-auto flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-blue-100 hover:bg-white/10"
          onClick={() => void signOutApp()}
        >
          <LogOut className="size-4" aria-hidden="true" /> Cerrar sesión
        </button>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-[#F3F6F9]/95 px-4 py-3 backdrop-blur sm:px-6 lg:static lg:border-0 lg:bg-transparent lg:px-8 lg:pb-0 lg:pt-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menú"
              aria-controls="student-sidebar"
            >
              <Menu className="size-5" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1769AA]">
                Panel del estudiante
              </p>
              <h1 className="truncate text-xl font-extrabold text-[#102A43] sm:text-3xl">
                {meta.title}
              </h1>
              <p className="hidden text-sm text-slate-500 sm:block">{meta.subtitle}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void load('refresh')}
                disabled={refreshing}
                className="grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                aria-label="Actualizar datos"
                title="Actualizar datos"
              >
                <RefreshCw className={'size-4 ' + (refreshing ? 'animate-spin' : '')} />
              </button>
              <span className="hidden items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-3 ring-1 ring-slate-200 md:flex">
                <Avatar name={name} photoUrl={photoUrl} size="sm" />
                <span className="max-w-[150px] truncate text-xs font-bold text-slate-700">
                  {name}
                </span>
              </span>
            </div>
          </div>
        </header>

        <div className="px-4 pb-12 pt-5 sm:px-6 lg:px-8">
          {refreshing && (
            <p
              role="status"
              className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-500"
            >
              <Loader2 className="size-3.5 animate-spin text-[#1769AA]" /> Actualizando datos…
            </p>
          )}

          {loading && !snapshot ? (
            <LoadingBlock label="Cargando tu panel académico…" />
          ) : error && !snapshot ? (
            <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
              <ErrorBanner message={error} onRetry={() => void load('initial')} />
            </div>
          ) : snapshot ? (
            <div className="space-y-4">
              {error && (
                <ErrorBanner
                  message={error}
                  onRetry={() => void load('refresh')}
                  retrying={refreshing}
                />
              )}
              {section === 'resumen' && (
                <StudentDashboard snapshot={snapshot} onNavigate={navigate} />
              )}
              {section === 'cursos' && (
                <CoursesSection
                  snapshot={snapshot}
                  token={token}
                  onRefresh={() => load('refresh')}
                />
              )}
              {section === 'asistencia' && <AttendanceSection snapshot={snapshot} />}
              {section === 'perfil' && <ProfileSection snapshot={snapshot} />}
              {section === 'notificaciones' && (
                <NotificationsSection
                  snapshot={snapshot}
                  token={token}
                  onRefresh={() => load('refresh')}
                />
              )}
              {section === 'qr' && (
                <QrSection snapshot={snapshot} onRefresh={() => void load('refresh')} />
              )}
            </div>
          ) : null}
        </div>
      </div>
    </main>
  )
}
