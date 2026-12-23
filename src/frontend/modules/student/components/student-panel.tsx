'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  Bell,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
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

/**
 * Definición de las secciones del panel del estudiante.
 * `subtitle` se muestra en la cabecera para explicar qué encontrará el alumno en cada vista.
 */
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

/**
 * Agrupación del menú para ordenar la navegación por propósito.
 * La identidad del estudiante usa tonos verde azulado (teal/cyan) para diferenciarse
 * visualmente del panel docente y del administrativo.
 */
const navGroups: { label: string; ids: StudentSection[] }[] = [
  { label: 'Vista general', ids: ['resumen'] },
  { label: 'Mi actividad', ids: ['cursos', 'asistencia', 'qr'] },
  { label: 'Mi cuenta', ids: ['perfil', 'notificaciones'] },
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

  // Al abrir Notificaciones se refresca la bandeja para mostrar avisos recién enviados.
  useEffect(() => {
    if (section === 'notificaciones') void load('refresh')
  }, [section, load])

  function navigate(next: StudentSection) {
    setSection(next)
    setMenuOpen(false)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const meta = sections.find((item) => item.id === section) ?? sections[0]
  const ActiveIcon = meta.icon
  const name = snapshot?.profile?.fullName || profile?.fullName || user?.displayName || 'Estudiante'
  const email = snapshot?.profile?.email || profile?.email || user?.email || 'Cuenta estudiantil'
  const photoUrl = snapshot?.profile?.photoUrl ?? user?.photoURL ?? null
  const unread = snapshot?.stats.unreadNotifications ?? 0

  return (
    <main className="min-h-screen bg-[#EEF5F5] lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      {menuOpen && (
        <button
          type="button"
          aria-label="Cerrar menú"
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-sm lg:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}

      {/* Barra lateral: en escritorio queda fija; en móvil se desliza como panel lateral. */}
      <aside
        id="student-sidebar"
        className={
          'fixed inset-y-0 left-0 z-40 flex w-72 flex-col gap-5 overflow-x-hidden overflow-y-auto bg-gradient-to-b from-[#06222b] via-[#0b3340] to-[#08222f] p-5 text-white shadow-2xl shadow-slate-950/40 transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 lg:shadow-none ' +
          (menuOpen ? 'translate-x-0' : '-translate-x-full')
        }
        aria-label="Menú del panel del estudiante"
      >
        {/* Los halos decorativos van dentro de un contenedor con overflow oculto para que no
            generen scroll en la barra lateral. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -right-20 top-24 size-60 rounded-full bg-teal-400/20 blur-3xl" />
          <div className="absolute -bottom-16 -left-16 size-48 rounded-full bg-cyan-400/10 blur-3xl" />
        </div>

        <div className="relative flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-teal-400 to-cyan-600 text-sm font-black shadow-lg shadow-teal-950/40 ring-1 ring-white/20">
              AQ
            </span>
            <div>
              <p className="text-lg font-extrabold tracking-tight">
                ASISTE <span className="text-emerald-300">QR</span>
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-teal-100/60">
                Panel del estudiante
              </p>
            </div>
          </div>
          <button
            type="button"
            className="grid size-9 place-items-center rounded-xl text-teal-50 transition hover:bg-white/10 lg:hidden"
            onClick={() => setMenuOpen(false)}
            aria-label="Cerrar menú"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="relative rounded-2xl border border-white/10 bg-white/[0.06] p-3.5 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <Avatar name={name} photoUrl={photoUrl} size="sm" />
            <div className="min-w-0">
              <p className="line-clamp-2 text-[13px] font-bold leading-tight">{name}</p>
              <p className="mt-0.5 truncate text-[10px] text-teal-100/65">{email}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-2.5 py-1 text-[10px] font-bold text-emerald-200 ring-1 ring-emerald-300/20">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-300" />
              Rol estudiante
            </span>
            {snapshot?.profile?.code && snapshot.profile.code !== '—' && (
              <span className="inline-flex rounded-full bg-white/10 px-2.5 py-1 font-mono text-[10px] font-bold text-teal-50">
                {snapshot.profile.code}
              </span>
            )}
          </div>
        </div>

        <nav
          aria-label="Secciones del panel del estudiante"
          className="relative flex flex-1 flex-col gap-4"
        >
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-teal-100/40">
                {group.label}
              </p>
              <div className="flex flex-col gap-1">
                {group.ids.map((id) => {
                  const item = sections.find((entry) => entry.id === id)
                  if (!item) return null
                  const Icon = item.icon
                  const active = section === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      className={
                        'group flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ' +
                        (active
                          ? 'bg-gradient-to-r from-teal-500 to-cyan-600 text-white shadow-lg shadow-teal-950/30'
                          : 'text-teal-50/75 hover:bg-white/10 hover:text-white')
                      }
                      onClick={() => navigate(item.id)}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span className="flex-1">{item.title}</span>
                      {item.id === 'notificaciones' && unread > 0 && (
                        <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow-sm ring-2 ring-[#0b3340]">
                          {unread > 99 ? '99+' : unread}
                        </span>
                      )}
                      {active && (
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-200" />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <button
          type="button"
          className="relative flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm font-bold text-teal-50 transition hover:bg-white/10"
          onClick={() => void signOutApp()}
        >
          <LogOut className="size-4" aria-hidden="true" /> Cerrar sesión
        </button>
      </aside>

      <div className="min-w-0">
        {/* Cabecera fija: muestra el módulo activo, notificaciones, actualización y perfil. */}
        <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-[#EEF5F5]/85 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-6xl items-center gap-3">
            <button
              type="button"
              className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-teal-200 hover:text-teal-700 lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menú"
              aria-controls="student-sidebar"
            >
              <Menu className="size-5" />
            </button>
            <span className="hidden size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-teal-500 to-cyan-600 text-white shadow-lg shadow-teal-900/15 sm:grid">
              <ActiveIcon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-teal-700">
                <GraduationCap className="size-3.5" aria-hidden="true" />
                Panel del estudiante
              </p>
              <h1 className="truncate text-xl font-extrabold tracking-tight text-[#102A43] sm:text-3xl">
                {meta.title}
              </h1>
              <p className="hidden text-sm text-slate-500 sm:block">{meta.subtitle}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('notificaciones')}
                className="relative grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-teal-200 hover:text-teal-700"
                aria-label={
                  unread > 0 ? `Notificaciones: ${unread} sin leer` : 'Ver notificaciones'
                }
                title="Notificaciones"
              >
                <Bell className="size-4" aria-hidden="true" />
                {unread > 0 && (
                  <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-rose-500 px-1 py-0.5 text-[10px] font-extrabold text-white ring-2 ring-[#EEF5F5]">
                    {unread > 99 ? '99+' : unread}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => void load('refresh')}
                disabled={refreshing}
                className="grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-teal-200 hover:text-teal-700 disabled:opacity-60"
                aria-label="Actualizar datos"
                title="Actualizar datos"
              >
                <RefreshCw
                  className={'size-4 ' + (refreshing ? 'animate-spin' : '')}
                  aria-hidden="true"
                />
              </button>
              <span className="hidden items-center gap-2 rounded-full border border-white bg-white py-1.5 pl-1.5 pr-3 shadow-sm ring-1 ring-slate-200 md:flex">
                <Avatar name={name} photoUrl={photoUrl} size="sm" />
                <span className="max-w-[150px] truncate text-xs font-bold text-slate-700">
                  {name}
                </span>
              </span>
            </div>
          </div>
        </header>

        <div className="mx-auto w-full max-w-6xl px-4 pb-12 pt-5 sm:px-6 lg:px-8 lg:pb-16">
          {refreshing && (
            <p
              role="status"
              className="mb-4 flex items-center gap-2 text-xs font-semibold text-slate-500"
            >
              <Loader2 className="size-3.5 animate-spin text-teal-600" aria-hidden="true" />{' '}
              Actualizando datos…
            </p>
          )}

          {loading && !snapshot ? (
            <LoadingBlock label="Cargando tu panel académico…" />
          ) : error && !snapshot ? (
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_18px_45px_-30px_rgba(15,42,67,0.35)]">
              <ErrorBanner message={error} onRetry={() => void load('initial')} />
            </div>
          ) : snapshot ? (
            <div className="space-y-5">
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
